import { FIRST_TELEMETRY_SEASON } from "@shared/f1-constants";
import type {
  CircuitEraPolePoint,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiTelemetryPayload,
  TiWeather,
} from "@shared/types";
import { parseSessionDriverLaps, type DriverLapGroup } from "@/lib/telemetry-math";

/**
 * Circuit DNA from lap data. Nothing here is stored in our database: each value is read from the
 * TracingInsights files (speed traps, one telemetry lap, the corner map, session weather) of the
 * latest qualifying sessions at the venue. A value that cannot be read is null, never zero.
 */

/** Qualifying sessions read per venue: the latest ones with a pole time. Each costs a laps file and one telemetry lap. */
export const LAP_SAMPLE_RACES = 3;
/** Wider than the sample so a race with a broken file can be replaced by an older one. */
const LAP_CANDIDATES = 5;

/** Speed readings outside this are timing glitches, not cars. */
const SPEED_MIN_KPH = 100;
const SPEED_MAX_KPH = 450;
/** A braking zone must shed this much speed to count as heavy braking. */
const HEAVY_DROP_KPH = 50;
/** Two brake presses closer than this along the lap are one zone. */
const ZONE_MERGE_M = 40;
/** Telemetry z is in tenths of a metre (Spa 1023 = 102 m, Monaco 419 = 42 m); this many samples are needed for a range. */
const MIN_Z_SAMPLES = 50;
/** Rain in at least this share of weather samples makes a session wet (same rule as the race weather chart). */
const WET_SHARE = 0.05;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export interface LapSampleRace {
  year: number;
  round: number;
  /** Highest speed-trap or finish-line reading of the session (km/h). */
  topSpeedKph: number | null;
  /** Heavy braking zones on the fastest clean lap. Null when that lap has no usable brake channel. */
  brakingZones: number | null;
  /** Most speed shed in one zone on that lap (km/h). */
  maxBrakeDropKph: number | null;
  /** Highest minus lowest point of that lap (m). */
  elevationRangeM: number | null;
  trackTempC: number | null;
  wet: boolean | null;
}

export interface CornerMix {
  low: number;
  medium: number;
  high: number;
  /** Share of the lap on straights, 0..100. */
  straightPct: number;
  /** Season of the layout the corner map was drawn for. */
  layoutYear: number | null;
}

export interface LapSample {
  races: LapSampleRace[];
  corners: { year: number; mix: CornerMix } | null;
  /** True when no corner map could be read because every request failed, not because the maps are empty. */
  cornersFailed: boolean;
  /** Candidate races whose files could not be read (network or missing). Null rows then mean "could not check", not "none". */
  failed: number;
  /** Qualifying sessions since 2018 that were considered at all. */
  candidates: number;
}

export function topSpeedKph(groups: DriverLapGroup[]): number | null {
  let best: number | null = null;
  for (const g of groups) {
    for (const lap of g.laps) {
      for (const v of [lap.speedTrapKph, lap.finishLineKph, lap.speedI1Kph, lap.speedI2Kph]) {
        if (finite(v) && v >= SPEED_MIN_KPH && v <= SPEED_MAX_KPH && (best == null || v > best)) best = v;
      }
    }
  }
  return best;
}

/** The fastest clean timed lap of the session: the lap whose telemetry is read. */
export function fastestCleanLap(groups: DriverLapGroup[]): { driverCode: string; lapNumber: number } | null {
  let best: { driverCode: string; lapNumber: number; time: number } | null = null;
  for (const g of groups) {
    for (const lap of g.laps) {
      if (!lap.isCleanFlyingLap || !finite(lap.lapTimeSec)) continue;
      if (!best || lap.lapTimeSec < best.time) best = { driverCode: g.driverCode, lapNumber: lap.lapNumber, time: lap.lapTimeSec };
    }
  }
  return best ? { driverCode: best.driverCode, lapNumber: best.lapNumber } : null;
}

/** Heavy braking zones on one lap. Null (not 0) when the lap has no brake channel or the columns do not line up. */
export function brakingZones(tel: TiTelemetryPayload["tel"] | null | undefined): { count: number; maxDropKph: number } | null {
  if (!tel) return null;
  const { brake, speed, distance } = tel;
  const n = speed?.length ?? 0;
  if (n < 20 || brake?.length !== n || distance?.length !== n) return null;
  // The channel is on/off (0 and 1, or true and false) in the files we read, so any value above 0 is braking
  const on = brake.map((b) => Number(b) > 0);
  if (!on.some(Boolean)) return null;

  // Runs of brake-on samples, then merge runs that are close along the lap
  const runs: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    const last = runs[runs.length - 1];
    if (last && distance[i] - distance[last.end] <= ZONE_MERGE_M) last.end = i;
    else runs.push({ start: i, end: i });
  }

  let count = 0;
  let maxDropKph = 0;
  for (const run of runs) {
    const seg = speed.slice(run.start, run.end + 1).filter(finite);
    if (seg.length === 0) continue;
    const drop = seg[0] - Math.min(...seg);
    if (drop >= HEAVY_DROP_KPH) {
      count++;
      maxDropKph = Math.max(maxDropKph, drop);
    }
  }
  return { count, maxDropKph };
}

/** Height range of one lap in metres, from telemetry z. Null when z is missing or flat. */
export function elevationRangeM(z: Array<number | null> | undefined): number | null {
  const values = (z ?? []).filter(finite);
  if (values.length < MIN_Z_SAMPLES) return null;
  const range = (Math.max(...values) - Math.min(...values)) / 10;
  return range > 0 ? range : null;
}

const SPEED_CLASS = { low: "low", medium: "medium", high: "high" } as const;

/** Corner sections of the track map by speed class, and the share of the lap on straights. Null without a usable map. */
export function cornerMix(corners: TiCornersRaw | null | undefined): CornerMix | null {
  const types = corners?.SectionType;
  const starts = corners?.SectionStartPercent;
  const ends = corners?.SectionEndPercent;
  if (!types || !starts || !ends || types.length < 2 || starts.length !== types.length || ends.length !== types.length) return null;

  const mix: CornerMix = { low: 0, medium: 0, high: 0, straightPct: 0, layoutYear: finite(corners?.LayoutYear) ? corners.LayoutYear : null };
  let total = 0;
  let straight = 0;
  for (let i = 0; i < types.length; i++) {
    const span = ends[i] - starts[i];
    if (!finite(span) || span <= 0) continue;
    total += span;
    const kind = String(types[i]).toLowerCase();
    if (kind === "straight") straight += span;
    else if (kind in SPEED_CLASS) mix[kind as keyof typeof SPEED_CLASS]++;
  }
  if (total <= 0 || mix.low + mix.medium + mix.high === 0) return null;
  mix.straightPct = (straight / total) * 100;
  return mix;
}

const isWet = (v: unknown) => v === true || v === 1 || v === "True" || v === "true";

/** Median track temperature and whether it rained, from one session. Stray 0 °C sensor samples are dropped in a warm session. */
export function sessionWeather(weather: TiWeather | null | undefined): { trackTempC: number | null; wet: boolean | null } {
  const temps = (weather?.wTT ?? []).map(Number).filter(finite);
  const warm = temps.filter((v) => v !== 0);
  const usable = warm.length > 0 && warm.length < temps.length && Math.min(...warm) > 10 ? warm : temps;
  const sorted = [...usable].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const trackTempC = sorted.length === 0 ? null : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const rain = weather?.wR ?? [];
  const wet = rain.length === 0 ? null : rain.filter(isWet).length / rain.length >= WET_SHARE;
  return { trackTempC, wet };
}

export interface LapSource {
  getSessionLaps: (year: number, round: number, session: string) => Promise<SessionLapsBundleResponse>;
  getLapTelemetry: (year: number, round: number, session: string, driver: string, lap: number) => Promise<TiTelemetryPayload>;
  getSessionCorners: (year: number, round: number, session: string) => Promise<TiCornersRaw>;
}

const SESSION = "Qualifying";

async function readRace(point: CircuitEraPolePoint, source: LapSource): Promise<LapSampleRace> {
  const bundle = await source.getSessionLaps(point.year, point.round, SESSION);
  const groups = parseSessionDriverLaps(bundle);
  const race: LapSampleRace = {
    year: point.year,
    round: point.round,
    topSpeedKph: topSpeedKph(groups),
    brakingZones: null,
    maxBrakeDropKph: null,
    elevationRangeM: null,
    ...sessionWeather(bundle.weather),
  };
  const lap = fastestCleanLap(groups);
  if (lap) {
    // A missing telemetry lap loses braking and elevation for this race only
    const payload = await source.getLapTelemetry(point.year, point.round, SESSION, lap.driverCode, lap.lapNumber).catch(() => null);
    const zones = brakingZones(payload?.tel);
    race.brakingZones = zones?.count ?? null;
    race.maxBrakeDropKph = zones?.maxDropKph ?? null;
    race.elevationRangeM = elevationRangeM(payload?.tel?.z);
  }
  return race;
}

/** The newest qualifying sessions with telemetry, newest first. A pole time proves the session ran. */
export function lapCandidates(points: CircuitEraPolePoint[]): CircuitEraPolePoint[] {
  return points
    .filter((p) => p.year >= FIRST_TELEMETRY_SEASON && finite(p.poleMillis) && p.poleMillis > 0)
    .sort((a, b) => b.year - a.year || b.round - a.round)
    .slice(0, LAP_CANDIDATES);
}

export async function loadLapSample(points: CircuitEraPolePoint[], source: LapSource): Promise<LapSample> {
  const candidates = lapCandidates(points);
  // Read the newest sessions; a session whose files fail is replaced by the next older one
  const races: LapSampleRace[] = [];
  let failed = 0;
  for (let next = 0; races.length < LAP_SAMPLE_RACES && next < candidates.length; ) {
    const batch = candidates.slice(next, next + LAP_SAMPLE_RACES - races.length);
    next += batch.length;
    for (const r of await Promise.allSettled(batch.map((p) => readRace(p, source)))) {
      if (r.status === "fulfilled") races.push(r.value);
      else failed++;
    }
  }

  // One corner map per venue: the newest session that has one
  let corners: LapSample["corners"] = null;
  let cornerErrors = 0;
  for (const p of candidates) {
    const raw = await source.getSessionCorners(p.year, p.round, SESSION).catch(() => {
      cornerErrors++;
      return null;
    });
    const mix = cornerMix(raw);
    if (mix) {
      corners = { year: p.year, mix };
      break;
    }
  }
  const cornersFailed = corners == null && candidates.length > 0 && cornerErrors === candidates.length;
  return { races, corners, cornersFailed, failed, candidates: candidates.length };
}
