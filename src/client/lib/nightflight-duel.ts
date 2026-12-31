// Racing laps of different seasons on one circuit: which laps meet, and whether they drove the same track.
import type { TiTelemetryPayload } from "@shared/types";
import { battleDelta, lapTimeAtProgress, lookupLapProgressAtTime, projectPointOntoSplineXZ, sampleFrameAtProgress } from "./nightflight-track";
import type {
  BuiltCircuit3D, CircuitCorner3D, NightFlightCameraMode, NightFlightDriverLap, NightFlightLapEntry, NightFlightLineup,
} from "./nightflight-types";

export const lapKey = (season: number, driverCode: string) => `${season}-${driverCode}`;

/** "VER", or "VER 24" as soon as laps of several seasons share the track. */
export const lapLabel = (lap: Pick<NightFlightLapEntry, "driverCode" | "season">, withSeason: boolean) =>
  withSeason ? `${lap.driverCode} ${String(lap.season).slice(-2)}` : lap.driverCode;

// ---------------------------------------------------------------------------
// URL state: ?vs= holds who is on track, ?driver= the selected car, ?mode= the camera
// ---------------------------------------------------------------------------

export const LINEUP_WORD: Record<NightFlightLineup, string | null> = {
  solo: null, battle: "battle", teammates: "teammate", seasons: "season", poles: "poles", all: "top10",
};

export function parseDriverParam(raw: string | null): string | null {
  const code = raw?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** `2024-VER` names one lap; a bare word leaves the choice of opponent to the page. Anything else means solo. */
export function parseVsParam(raw: string | null, pageSeason: number): { lineup: NightFlightLineup; season: number | null; code: string | null } {
  const text = raw?.trim() ?? "", lap = /^(\d{4})-([a-z]{3})$/i.exec(text);
  if (lap && Number(lap[1]) >= 1950 && Number(lap[1]) <= 2035) {
    const season = Number(lap[1]);
    return { lineup: season === pageSeason ? "battle" : "seasons", season, code: lap[2].toUpperCase() };
  }
  const word = (Object.keys(LINEUP_WORD) as NightFlightLineup[]).find((l) => LINEUP_WORD[l] === text.toLowerCase());
  return { lineup: word ?? "solo", season: null, code: null };
}

/** The helicopter unless the link says otherwise; "track" and "onboard" are the names older links use. */
export function parseCameraParam(raw: string | null): NightFlightCameraMode {
  const name = raw?.trim().toLowerCase();
  if (name === "track") return "orbit";
  if (name === "onboard") return "chase";
  return name === "chase" || name === "tcam" || name === "cockpit" ? name : "heli";
}

export const cameraParam = (camera: NightFlightCameraMode) => (camera === "heli" ? null : camera === "orbit" ? "track" : camera);

/** Earlier seasons first, nearest one leading, then later ones: "one season earlier" is the natural first opponent. */
export function orderSeasons<T extends { seasonYear: number }>(races: T[], pageSeason: number): T[] {
  // shortcut: a circuit that held two races in one season offers only the first, add the round to ?vs= if the second is ever wanted
  const first = [...races].sort((a, b) => a.seasonYear - b.seasonYear)
    .filter((r, i, all) => r.seasonYear !== pageSeason && r.seasonYear !== all[i - 1]?.seasonYear);
  return [...first.filter((r) => r.seasonYear < pageSeason).reverse(), ...first.filter((r) => r.seasonYear > pageSeason)];
}

/**
 * The corner whose exit this lap has passed most recently, and the duel gap there: positive while the driver is ahead.
 * Shown from that exit until the next apex, so each exit gets its own line. Nothing carries over the line from the lap before.
 */
export function cornerExitGap(
  driver: NightFlightDriverLap, rival: NightFlightDriverLap, corners: CircuitCorner3D[], progress: number,
): { corner: CircuitCorner3D; gapSec: number } | null {
  for (let k = 0; k < corners.length; k++) {
    const corner = corners[k], nextApex = k + 1 < corners.length ? corners[k + 1].progress : Infinity;
    if (corner.exitProgress <= progress && progress < nextApex) {
      const gapSec = lapTimeAtProgress(rival, corner.exitProgress) - lapTimeAtProgress(driver, corner.exitProgress);
      return { corner, gapSec };
    }
  }
  return null;
}

/** A gap that comes straight from official timing: the end of a sector or the finish line. Every other gap is read off the GPS trace. */
export interface TimedGap { point: "s1" | "s2" | "line"; progress: number; gapSec: number }

/** How far the trace may stray from the timing before the point is no longer "the same number". */
const TIMED_TOLERANCE_SEC = 0.05;

/**
 * Where the duel gap is a difference of official times, positive while the driver is ahead.
 * A sector end counts only if both laps have the sector times and the trace agrees with them there (laps are pinned to the sector lines);
 * otherwise the trace and the timing would show two numbers, and the point stays an estimate.
 */
export function timedGaps(driver: NightFlightDriverLap, rival: NightFlightDriverLap): TimedGap[] {
  const cumulative = (lap: NightFlightDriverLap, n: 1 | 2) =>
    lap.s1Sec == null ? null : n === 1 ? lap.s1Sec : lap.s2Sec == null ? null : lap.s1Sec + lap.s2Sec;
  const out: TimedGap[] = [];
  for (const [point, n] of [["s1", 1], ["s2", 2]] as const) {
    const mine = cumulative(driver, n), theirs = cumulative(rival, n);
    if (mine == null || theirs == null || !(mine > 0 && mine < driver.lapTimeSec) || driver.samples.length < 2) continue;
    const progress = lookupLapProgressAtTime(driver.samples, mine);
    const traced = lapTimeAtProgress(rival, progress) - lapTimeAtProgress(driver, progress);
    if (Math.abs(traced - (theirs - mine)) <= TIMED_TOLERANCE_SEC) out.push({ point, progress, gapSec: theirs - mine });
  }
  if (Number.isFinite(driver.lapTimeSec) && Number.isFinite(rival.lapTimeSec)) out.push({ point: "line", progress: 1, gapSec: rival.lapTimeSec - driver.lapTimeSec });
  return out;
}

/** A stretch of the lap where the duel gap swung sharply in favour of one car. */
export interface DuelKeyMoment {
  /** Lap progress 0..1 at the start of the swing so seeking there shows the moment unfold. */
  progress: number;
  /** Nearby corner label (e.g. "T4") or formatted lap time (e.g. "0:42"). */
  label: string;
  /** Seconds gained during this stretch: positive when `driver` gained, negative when `rival` gained. */
  gainSec: number;
  gainer: "driver" | "rival";
}

const KEY_MOMENT_POINTS = 120;
const KEY_MOMENT_WINDOW = 5;
const KEY_MOMENT_MIN_SWING_SEC = 0.02;
const KEY_MOMENT_MIN_SEPARATION = 0.1;

function formatMomentTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

/** Up to `maxMoments` biggest non-overlapping delta-swing moments around the lap, ordered chronologically. */
export function keyMoments(
  driver: NightFlightDriverLap,
  rival: NightFlightDriverLap,
  corners: CircuitCorner3D[],
  maxMoments = 3,
): DuelKeyMoment[] {
  if (driver.samples.length < 2 || rival.samples.length < 2 || maxMoments <= 0) return [];
  const delta = battleDelta(driver, rival, KEY_MOMENT_POINTS);
  if (delta.length <= KEY_MOMENT_WINDOW) return [];

  const candidates: Array<{ progress: number; midProgress: number; swing: number }> = [];
  for (let i = 0; i <= KEY_MOMENT_POINTS - KEY_MOMENT_WINDOW; i++) {
    const swing = delta[i + KEY_MOMENT_WINDOW] - delta[i];
    if (Math.abs(swing) < KEY_MOMENT_MIN_SWING_SEC) continue;
    candidates.push({
      progress: i / KEY_MOMENT_POINTS,
      midProgress: (i + KEY_MOMENT_WINDOW / 2) / KEY_MOMENT_POINTS,
      swing,
    });
  }
  candidates.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));

  const picked: typeof candidates = [];
  for (const cand of candidates) {
    if (picked.length >= maxMoments) break;
    if (picked.some((p) => Math.abs(p.midProgress - cand.midProgress) < KEY_MOMENT_MIN_SEPARATION)) continue;
    picked.push(cand);
  }
  picked.sort((a, b) => a.progress - b.progress);

  return picked.map(({ progress, midProgress, swing }) => {
    let bestCorner: CircuitCorner3D | null = null;
    let bestDist = Infinity;
    for (const c of corners) {
      const d = Math.abs(c.progress - midProgress);
      if (d < bestDist) { bestDist = d; bestCorner = c; }
    }
    const label = bestCorner && bestDist <= 0.045
      ? bestCorner.label
      : formatMomentTime(lapTimeAtProgress(driver, progress));
    return {
      progress,
      label,
      gainSec: swing,
      gainer: swing >= 0 ? "driver" : "rival",
    };
  });
}

// ---------------------------------------------------------------------------
// Alignment and layout
// ---------------------------------------------------------------------------

export interface LapFit {
  /** Metres to add to the lap's x and z so it lies on this circuit. */
  dx: number;
  dz: number;
  /** Distance from the centreline once aligned. */
  medianM: number;
  p95M: number;
  /** Longest unbroken stretch more than 12 m from the centreline. */
  strayM: number;
  /** "gaps": the lap's own positions are incomplete, which says nothing about the layout. */
  verdict: "same" | "layout" | "gaps";
}

const OFF_TRACK_M = 12;
// Measured on pole laps of 29 circuits, 2018-2026: unchanged layouts stray at most 25 m, the smallest real change (Barcelona T10, 2021) 75 m
const MAX_STRAY_M = 50;

/**
 * The position origin moves between seasons (60 m at Barcelona, 530 m at Yas Marina), never the orientation.
 * Finds that shift by least squares on the distance to the centreline, ignoring the worst quarter so a rebuilt corner cannot pull the rest along.
 */
export function fitLapToCircuit(tel: TiTelemetryPayload["tel"], circuit: BuiltCircuit3D): LapFit {
  const { origin, frames } = circuit;
  const pts: Array<{ x: number; z: number; s: number }> = [];
  let s = 0;
  for (let i = 0; i < Math.min(tel.x.length, tel.y.length); i++) {
    // Loose checks: dropped samples arrive as null or as an exact 0, 0
    if (!Number.isFinite(tel.x[i]) || !Number.isFinite(tel.y[i]) || (!tel.x[i] && !tel.y[i])) continue;
    const x = (tel.x[i] - origin.cx) * origin.scale, z = -(tel.y[i] - origin.cy) * origin.scale, prev = pts[pts.length - 1];
    if (prev) s += Math.hypot(x - prev.x, z - prev.z);
    pts.push({ x, z, s });
  }
  const driven = Number(tel.distance?.[tel.distance.length - 1]) || circuit.totalLengthM;
  if (pts.length < 16 || s < 1) return { dx: 0, dz: 0, medianM: Infinity, p95M: Infinity, strayM: Infinity, verdict: "gaps" };

  // Start from matching centres of gravity, weighted by distance because slow corners hold more samples
  const mean = (axis: "x" | "z") => pts.reduce((sum, p, i) => (i ? sum + ((p[axis] + pts[i - 1][axis]) / 2) * (p.s - pts[i - 1].s) : 0), 0) / s;
  let dx = frames.reduce((sum, f) => sum + f.pos[0], 0) / frames.length - mean("x");
  let dz = frames.reduce((sum, f) => sum + f.pos[2], 0) / frames.length - mean("z");

  const offsets = () => pts.map((p) => {
    // Searching near the same share of the lap keeps crossovers and parallel straights apart
    const { progress, dist } = projectPointOntoSplineXZ(frames, p.x + dx, p.z + dz, p.s / s, 0.08, Infinity);
    return { p, dist, f: sampleFrameAtProgress(circuit, progress) };
  });
  let fit = offsets();
  for (let pass = 0; pass < 25; pass++) {
    let xx = 0, xz = 0, zz = 0, xe = 0, ze = 0;
    for (const { p, f } of [...fit].sort((a, b) => a.dist - b.dist).slice(0, Math.ceil(fit.length * 0.75))) {
      const len = Math.hypot(f.right[0], f.right[2]) || 1, nx = f.right[0] / len, nz = f.right[2] / len;
      const e = (f.pos[0] - p.x - dx) * nx + (f.pos[2] - p.z - dz) * nz;
      xx += nx * nx; xz += nx * nz; zz += nz * nz; xe += nx * e; ze += nz * e;
    }
    const det = xx * zz - xz * xz;
    if (Math.abs(det) < 1e-6) break;
    const stepX = (zz * xe - xz * ze) / det, stepZ = (xx * ze - xz * xe) / det;
    dx += stepX; dz += stepZ;
    fit = offsets();
    if (Math.hypot(stepX, stepZ) < 0.01) break;
  }

  let strayM = 0, run = 0;
  for (let i = 1; i < fit.length; i++) {
    run = fit[i].dist > OFF_TRACK_M ? run + fit[i].p.s - fit[i - 1].p.s : 0;
    strayM = Math.max(strayM, run);
  }
  const sorted = fit.map((o) => o.dist).sort((a, b) => a - b), at = (q: number) => sorted[Math.floor((sorted.length - 1) * q)];
  // A path much shorter than the distance the car drove has holes in it (Austin and Suzuka 2018: 10%; whole laps: at most 5%)
  const verdict = s < driven * 0.93 ? "gaps" : strayM > MAX_STRAY_M ? "layout" : "same";
  return { dx, dz, medianM: at(0.5), p95M: at(0.95), strayM, verdict };
}
