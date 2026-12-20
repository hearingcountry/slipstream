import type {
  RaceDetailResponse,
  TiCornersRaw,
  TiRcmRaw,
  TiSessionInfo,
} from "@shared/types";
import { TRACK_STATUS_MAP } from "@shared/f1-constants";
import {
  computeSessionMedianLap,
  parseIsoUtcMs,
  parseRcmMessages,
  toNum,
  type DriverMeta,
  type ParsedLap,
  type ParsedOvertakeEvent,
  type ParsedOvertakesResult,
  type ParsedRcmRow,
  type TrackStatusBand,
} from "./race-utils";

// ============================================================
// Public Types
// ============================================================

export type ReplayTrackStatusCode = "1" | "2" | "4" | "5" | "6" | "7";

export interface NormPoint {
  x: number;
  y: number;
}

export interface ReplayCornerMarker {
  cornerNumber: number;
  label: string;
  trackX: number;
  trackY: number;
  nx: number;
  ny: number;
}

export interface ReplaySectorMarker {
  label: "S1" | "S2";
  u: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface ReplayTrackGeometry {
  /** Normalized [0..1, 0..1] aspect-preserving closed track polyline */
  points: NormPoint[];
  /** Monotonic normalized parameter u in [0, 1] matching points[] */
  u: number[];
  /** Whether parameterization came from real TrackTime (vs arc-length fallback) */
  usesTrackTime: boolean;
  /** Content bounding box inside [0..1, 0..1] for tight canvas framing */
  contentBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  /** Start/Finish line geometry at u = 0 */
  startFinish: {
    x: number;
    y: number;
    tx: number;
    ty: number;
    nx: number;
    ny: number;
  };
  /** Normalized Sector 1 and Sector 2 checkpoints */
  uS1: number;
  uS2: number;
  sectorMarkers: ReplaySectorMarker[];
  /** Optional pit lane polyline parameterized by arc-length s in [0, 1] */
  pitLane: {
    points: NormPoint[];
    s: number[];
    uEntry: number;
    uExit: number;
    sSF: number;
  } | null;
  /** Circuit corners with outward normals */
  corners: ReplayCornerMarker[];
  /** Mini-sector index -> approximate normalized track u */
  miniSectorToU: Map<number, number>;
  circuitName: string | null;
}

export interface ReplayDriverLapSegment {
  lap: number;
  tStart: number;
  tS1: number;
  tS2: number;
  tEnd: number;
  compound: string;
  tyreLife: number | null;
  position: number | null;
  prevLapPosition: number | null;
  isPitIn: boolean;
  isPitOut: boolean;
  pitInSec: number | null;
  pitOutSec: number | null;
  status: string;
}

export interface ReplayDriverTimeline {
  driverCode: string;
  fullName: string;
  shortName: string;
  teamName: string;
  teamColor: string;
  driverNumber: string | null;
  isTeammateSecond: boolean;
  gridPosition: number;
  isPitLaneStart: boolean;
  finishOrder: number;
  didRetire: boolean;
  reasonRetired: string | null;
  laps: ReplayDriverLapSegment[];
  /** Fast direct lookup: lapNumber -> segment */
  lapByNumber: Map<number, ReplayDriverLapSegment>;
  firstLapStart: number;
  lastLapEnd: number;
  maxLapCompleted: number;
}

export interface ReplayTrackStatusEvent {
  time: number;
  status: ReplayTrackStatusCode;
  message: string;
}

export interface ReplayScBandFraction {
  status: "4" | "5" | "6";
  shortLabel: "SC" | "RED" | "VSC";
  color: string;
  startFrac: number;
  endFrac: number;
  startTime: number;
  endTime: number;
}

export interface ReplayTimedOvertake {
  index: number;
  timeSec: number;
  lap: number | null;
  overtaker: string;
  overtaken: string;
  position: number | null;
  miniSector: number | null;
}

export interface ReplayTimedRcm {
  id: string;
  sessionSec: number;
  timeUtc: string;
  message: string;
  flag: string | null;
  lap: number | null;
  category: string;
  driverNumber: string | null;
  badgeType: ParsedRcmRow["badgeType"];
}

export interface ReplayLapMarker {
  lap: number;
  sessionSec: number;
  frac: number;
}

export interface RaceReplayModel {
  track: ReplayTrackGeometry;
  drivers: ReplayDriverTimeline[];
  driverByCode: Map<string, ReplayDriverTimeline>;
  /** Alphabetically stable list of driver codes for zero-reorder GPU DOM rows */
  stableDriverCodes: string[];
  raceStartTime: number;
  raceEndTime: number;
  raceDurationSec: number;
  totalLaps: number;
  medianLapSec: number;
  trackStatusEvents: ReplayTrackStatusEvent[];
  scBandsFraction: ReplayScBandFraction[];
  overtakes: ReplayTimedOvertake[];
  rcmEvents: ReplayTimedRcm[];
  lapMarkers: ReplayLapMarker[];
}

export interface SampledCarState {
  driverCode: string;
  teamColor: string;
  x: number;
  y: number;
  /** 0-indexed live rank (0 = P1) */
  rank: number;
  /** 0-indexed previous rank for movement indication */
  prevRank: number;
  lap: number;
  u: number;
  progress: number;
  compound: string;
  tyreLife: number | null;
  inPit: boolean;
  retired: boolean;
  retiredForSec: number;
  finished: boolean;
  gapToLeaderSec: number | null;
  lapsDown: number;
  isLeader: boolean;
}

export interface SampledActiveOvertake {
  index: number;
  timeSec: number;
  ageSec: number;
  /** 0 -> 1 animation expansion progress */
  progress: number;
  lap: number | null;
  overtaker: string;
  overtaken: string;
  overtakerColor: string;
  position: number | null;
  x: number;
  y: number;
}

export interface SampledRaceState {
  sessionSec: number;
  elapsedSec: number;
  progressFrac: number;
  cars: SampledCarState[];
  leaderLap: number;
  totalLaps: number;
  trackStatus: ReplayTrackStatusCode;
  activeOvertakes: SampledActiveOvertake[];
  latestRcm: ReplayTimedRcm | null;
  latestRcmAgeSec: number | null;
}

export interface BuildRaceReplayInput {
  corners: TiCornersRaw | null;
  parsedLaps: ParsedLap[];
  driverMap: Map<string, DriverMeta>;
  sessionInfo: TiSessionInfo | null;
  parsedOvertakes: ParsedOvertakesResult | null;
  rcm: TiRcmRaw | null;
  trackStatusBands?: TrackStatusBand[];
  raceDetail?: RaceDetailResponse | null;
  activeSession?: string;
}

// ============================================================
// Math & Geometry Utilities
// ============================================================

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function findNearestPointIndex(points: NormPoint[], x: number, y: number): {
  index: number;
  dist: number;
} {
  let bestIdx = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    const dx = points[i].x - x;
    const dy = points[i].y - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return { index: bestIdx, dist: Math.sqrt(bestDistSq) };
}

/** Binary search: largest index i with arr[i] <= target (clamped to [0, len - 2]) */
function binarySearchInterval(arr: number[], target: number): number {
  const n = arr.length;
  if (n <= 1) return 0;
  if (target <= arr[0]) return 0;
  if (target >= arr[n - 1]) return n - 2;

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** Sample normalized closed-loop track polyline at u in [0, 1] */
export function sampleTrackAtU(
  track: ReplayTrackGeometry,
  rawU: number,
): { x: number; y: number; tx: number; ty: number } {
  const u = ((rawU % 1) + 1) % 1;
  const pts = track.points;
  const uArr = track.u;
  const idx = binarySearchInterval(uArr, u);
  const nextIdx = Math.min(pts.length - 1, idx + 1);
  const u0 = uArr[idx];
  const u1 = uArr[nextIdx];
  const span = u1 - u0;
  const alpha = span > 1e-9 ? clamp01((u - u0) / span) : 0;

  const p0 = pts[idx];
  const p1 = pts[nextIdx];
  const x = lerp(p0.x, p1.x, alpha);
  const y = lerp(p0.y, p1.y, alpha);

  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len > 1e-7) {
    return { x, y, tx: dx / len, ty: dy / len };
  }
  return {
    x,
    y,
    tx: track.startFinish.tx,
    ty: track.startFinish.ty,
  };
}

/** Sample normalized pit lane polyline at arc-length fraction s in [0, 1] */
function samplePitAtS(
  pitLane: NonNullable<ReplayTrackGeometry["pitLane"]>,
  rawS: number,
): NormPoint {
  const s = clamp01(rawS);
  const pts = pitLane.points;
  const sArr = pitLane.s;
  const idx = binarySearchInterval(sArr, s);
  const nextIdx = Math.min(pts.length - 1, idx + 1);
  const s0 = sArr[idx];
  const s1 = sArr[nextIdx];
  const span = s1 - s0;
  const alpha = span > 1e-9 ? clamp01((s - s0) / span) : 0;
  return {
    x: lerp(pts[idx].x, pts[nextIdx].x, alpha),
    y: lerp(pts[idx].y, pts[nextIdx].y, alpha),
  };
}

// ============================================================
// Track Geometry Builder
// ============================================================

function buildTrackGeometry(corners: TiCornersRaw | null): ReplayTrackGeometry | null {
  const rawX = corners?.TrackX;
  const rawY = corners?.TrackY;
  if (!Array.isArray(rawX) || !Array.isArray(rawY)) return null;

  const rawLen = Math.min(rawX.length, rawY.length);
  if (rawLen < 20) return null;

  const rotDeg = toNum(corners?.Rotation) ?? 0;
  const rad = (rotDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const rotateRaw = (ox: number, oy: number): NormPoint => ({
    x: ox * cosR - oy * sinR,
    y: -(ox * sinR + oy * cosR),
  });

  const rawTrackTime = Array.isArray(corners?.TrackTime) ? corners.TrackTime : null;
  const rawMiniSector = Array.isArray(corners?.MiniSectorIndex)
    ? corners.MiniSectorIndex
    : null;

  const rotatedTrack: NormPoint[] = [];
  const alignedTrackTimes: Array<number | null> = [];
  const alignedMiniSectors: Array<number | null> = [];

  for (let i = 0; i < rawLen; i++) {
    const ox = toNum(rawX[i]);
    const oy = toNum(rawY[i]);
    if (ox == null || oy == null) continue;
    rotatedTrack.push(rotateRaw(ox, oy));
    alignedTrackTimes.push(rawTrackTime ? toNum(rawTrackTime[i]) : null);
    alignedMiniSectors.push(rawMiniSector ? toNum(rawMiniSector[i]) : null);
  }

  if (rotatedTrack.length < 20) return null;

  // Compute bounding box from track (+ close pit lane points so nothing clips)
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of rotatedTrack) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const rawTrackSpan = Math.max(maxX - minX, maxY - minY, 1);

  const rotatedPit: NormPoint[] = [];
  if (Array.isArray(corners?.PitLaneX) && Array.isArray(corners?.PitLaneY)) {
    const pitLen = Math.min(corners.PitLaneX.length, corners.PitLaneY.length);
    for (let i = 0; i < pitLen; i++) {
      const px = toNum(corners.PitLaneX[i]);
      const py = toNum(corners.PitLaneY[i]);
      if (px == null || py == null) continue;
      const rp = rotateRaw(px, py);
      // Guard against stray corrupted pit coordinates far from track
      if (
        rp.x >= minX - rawTrackSpan * 0.25 &&
        rp.x <= maxX + rawTrackSpan * 0.25 &&
        rp.y >= minY - rawTrackSpan * 0.25 &&
        rp.y <= maxY + rawTrackSpan * 0.25
      ) {
        rotatedPit.push(rp);
        if (rp.x < minX) minX = rp.x;
        if (rp.x > maxX) maxX = rp.x;
        if (rp.y < minY) minY = rp.y;
        if (rp.y > maxY) maxY = rp.y;
      }
    }
  }

  const spanX = Math.max(maxX - minX, 1e-3);
  const spanY = Math.max(maxY - minY, 1e-3);
  const maxSpan = Math.max(spanX, spanY);
  const scale = 1 / maxSpan;
  const normW = spanX * scale;
  const normH = spanY * scale;
  const padX = (1 - normW) / 2;
  const padY = (1 - normH) / 2;

  const toNorm = (rp: NormPoint): NormPoint => ({
    x: padX + (rp.x - minX) * scale,
    y: padY + (rp.y - minY) * scale,
  });

  const baseNormPoints = rotatedTrack.map(toNorm);

  // Check if TrackTime is valid & monotonic enough for realistic speed parameterization
  let usesTrackTime = false;
  const validTimesCount = alignedTrackTimes.reduce<number>(
    (acc, t) => acc + (t != null ? 1 : 0),
    0,
  );

  let points: NormPoint[] = [];
  let uArr: number[] = [];

  if (validTimesCount >= baseNormPoints.length * 0.9) {
    let backwardsSteps = 0;
    let firstValid: number | null = null;
    let lastValid: number | null = null;
    let prevValid: number | null = null;

    for (const t of alignedTrackTimes) {
      if (t == null) continue;
      if (firstValid == null) firstValid = t;
      if (prevValid != null && t < prevValid - 0.05) backwardsSteps += 1;
      prevValid = t;
      lastValid = t;
    }

    if (
      firstValid != null &&
      lastValid != null &&
      lastValid - firstValid >= 10 &&
      backwardsSteps <= Math.max(2, Math.floor(baseNormPoints.length * 0.05))
    ) {
      usesTrackTime = true;
      const monoTimes: number[] = [];
      let runningT = firstValid;
      for (let i = 0; i < baseNormPoints.length; i++) {
        const rawT = alignedTrackTimes[i];
        if (rawT != null && rawT >= runningT) {
          runningT = rawT;
        }
        points.push(baseNormPoints[i]);
        monoTimes.push(runningT);
      }

      const closingDist = Math.hypot(
        points[0].x - points[points.length - 1].x,
        points[0].y - points[points.length - 1].y,
      );
      const avgDt = (runningT - firstValid) / Math.max(1, points.length - 1);
      if (closingDist > 1e-4) {
        points.push({ x: points[0].x, y: points[0].y });
        monoTimes.push(runningT + Math.max(avgDt, 0.05));
      }

      const totalT = Math.max(monoTimes[monoTimes.length - 1] - firstValid, 1e-3);
      uArr = monoTimes.map((t) => clamp01((t - firstValid) / totalT));
      uArr[0] = 0;
      uArr[uArr.length - 1] = 1;
    }
  }

  // Fallback: cumulative Euclidean arc-length around closed loop
  if (!usesTrackTime) {
    points = baseNormPoints.slice();
    const closingDist = Math.hypot(
      points[0].x - points[points.length - 1].x,
      points[0].y - points[points.length - 1].y,
    );
    if (closingDist > 1e-4) {
      points.push({ x: points[0].x, y: points[0].y });
    }

    const cumLen: number[] = [0];
    for (let i = 1; i < points.length; i++) {
      cumLen.push(
        cumLen[i - 1] +
          Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y),
      );
    }
    const totalArc = Math.max(cumLen[cumLen.length - 1], 1e-5);
    uArr = cumLen.map((d) => clamp01(d / totalArc));
    uArr[0] = 0;
    uArr[uArr.length - 1] = 1;
  }

  // Track centroid for inward/outward normal orientation
  let centroidX = 0;
  let centroidY = 0;
  for (let i = 0; i < baseNormPoints.length; i++) {
    centroidX += baseNormPoints[i].x;
    centroidY += baseNormPoints[i].y;
  }
  centroidX /= baseNormPoints.length;
  centroidY /= baseNormPoints.length;

  // Start / Finish line tangent & normal at u = 0
  const sfNextIdx = Math.min(points.length - 1, Math.max(1, Math.floor(points.length * 0.01)));
  const sfDx = points[sfNextIdx].x - points[0].x;
  const sfDy = points[sfNextIdx].y - points[0].y;
  const sfLen = Math.hypot(sfDx, sfDy) || 1;
  const sfTx = sfDx / sfLen;
  const sfTy = sfDy / sfLen;
  const startFinish = {
    x: points[0].x,
    y: points[0].y,
    tx: sfTx,
    ty: sfTy,
    nx: -sfTy,
    ny: sfTx,
  };

  // Helper to compute unit normal at a track vertex index
  const getNormalAtIndex = (idx: number, outward: boolean): { nx: number; ny: number } => {
    const nBase = baseNormPoints.length;
    const prevIdx = (idx - 3 + nBase) % nBase;
    const nextIdx = (idx + 3) % nBase;
    const tx = baseNormPoints[nextIdx].x - baseNormPoints[prevIdx].x;
    const ty = baseNormPoints[nextIdx].y - baseNormPoints[prevIdx].y;
    const len = Math.hypot(tx, ty) || 1;
    let nx = -ty / len;
    let ny = tx / len;
    const toCenterX = centroidX - baseNormPoints[idx].x;
    const toCenterY = centroidY - baseNormPoints[idx].y;
    const dotInward = nx * toCenterX + ny * toCenterY;
    if (outward ? dotInward > 0 : dotInward < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { nx, ny };
  };

  // Locate Sector 1 and Sector 2 fractional checkpoints from SectorX/Y
  let uS1 = 1 / 3;
  let uS2 = 2 / 3;
  const sectorMarkers: ReplaySectorMarker[] = [];

  if (Array.isArray(corners?.SectorX) && Array.isArray(corners?.SectorY)) {
    const secLen = Math.min(corners.SectorX.length, corners.SectorY.length);
    const snapped: Array<{ u: number; idx: number }> = [];
    for (let i = 0; i < secLen; i++) {
      const sx = toNum(corners.SectorX[i]);
      const sy = toNum(corners.SectorY[i]);
      if (sx == null || sy == null) continue;
      const np = toNorm(rotateRaw(sx, sy));
      const nearest = findNearestPointIndex(baseNormPoints, np.x, np.y);
      if (nearest.dist > 0.14) continue;
      const uVal = uArr[nearest.index] ?? 0;
      // Ignore duplicates of Start/Finish
      if (uVal < 0.06 || uVal > 0.94) continue;
      if (snapped.some((s) => Math.abs(s.u - uVal) < 0.05)) continue;
      snapped.push({ u: uVal, idx: nearest.index });
    }
    snapped.sort((a, b) => a.u - b.u);
    if (
      snapped.length >= 2 &&
      snapped[0].u >= 0.1 &&
      snapped[1].u <= 0.92 &&
      snapped[1].u - snapped[0].u >= 0.08
    ) {
      uS1 = snapped[0].u;
      uS2 = snapped[1].u;
    }
  }

  // Build exact S1 & S2 visual markers on track
  const s1Idx = binarySearchInterval(uArr, uS1);
  const s2Idx = binarySearchInterval(uArr, uS2);
  const s1Norm = getNormalAtIndex(Math.min(s1Idx, baseNormPoints.length - 1), false);
  const s2Norm = getNormalAtIndex(Math.min(s2Idx, baseNormPoints.length - 1), false);
  const s1Pt = baseNormPoints[Math.min(s1Idx, baseNormPoints.length - 1)];
  const s2Pt = baseNormPoints[Math.min(s2Idx, baseNormPoints.length - 1)];
  sectorMarkers.push(
    { label: "S1", u: uS1, x: s1Pt.x, y: s1Pt.y, nx: s1Norm.nx, ny: s1Norm.ny },
    { label: "S2", u: uS2, x: s2Pt.x, y: s2Pt.y, nx: s2Norm.nx, ny: s2Norm.ny },
  );

  // Build Pit Lane geometry (if present)
  let pitLane: ReplayTrackGeometry["pitLane"] = null;
  if (rotatedPit.length >= 4) {
    const rawPitNorm = rotatedPit.map(toNorm);
    const dedupPit: NormPoint[] = [rawPitNorm[0]];
    for (let i = 1; i < rawPitNorm.length; i++) {
      const prev = dedupPit[dedupPit.length - 1];
      if (Math.hypot(rawPitNorm[i].x - prev.x, rawPitNorm[i].y - prev.y) > 1e-5) {
        dedupPit.push(rawPitNorm[i]);
      }
    }

    if (dedupPit.length >= 4) {
      let pitPts = dedupPit;
      const startSnap = findNearestPointIndex(baseNormPoints, pitPts[0].x, pitPts[0].y);
      const endSnap = findNearestPointIndex(
        baseNormPoints,
        pitPts[pitPts.length - 1].x,
        pitPts[pitPts.length - 1].y,
      );
      let uEntryRaw = uArr[startSnap.index] ?? 0.92;
      let uExitRaw = uArr[endSnap.index] ?? 0.08;

      // Ensure pit lane runs from pit entry (late lap) to pit exit (early next lap)
      if (uEntryRaw < 0.35 && uExitRaw > 0.65) {
        pitPts = [...pitPts].reverse();
        const tmp = uEntryRaw;
        uEntryRaw = uExitRaw;
        uExitRaw = tmp;
      }

      const pitCum: number[] = [0];
      for (let i = 1; i < pitPts.length; i++) {
        pitCum.push(
          pitCum[i - 1] +
            Math.hypot(pitPts[i].x - pitPts[i - 1].x, pitPts[i].y - pitPts[i - 1].y),
        );
      }
      const pitTotalLen = Math.max(pitCum[pitCum.length - 1], 1e-5);
      const pitS = pitCum.map((d) => clamp01(d / pitTotalLen));
      pitS[0] = 0;
      pitS[pitS.length - 1] = 1;

      const sfPitSnap = findNearestPointIndex(pitPts, startFinish.x, startFinish.y);
      const sSF = clamp(pitS[sfPitSnap.index] ?? 0.5, 0.25, 0.75);
      const uEntry = uEntryRaw >= 0.72 && uEntryRaw <= 0.99 ? uEntryRaw : 0.91;
      const uExit = uExitRaw >= 0.01 && uExitRaw <= 0.28 ? uExitRaw : 0.08;

      pitLane = {
        points: pitPts,
        s: pitS,
        uEntry,
        uExit,
        sSF,
      };
    }
  }

  // Extract Corner Numbers with outward normals
  const cornerMarkers: ReplayCornerMarker[] = [];
  if (
    Array.isArray(corners?.CornerNumber) &&
    Array.isArray(corners?.X) &&
    Array.isArray(corners?.Y)
  ) {
    const cLen = Math.min(
      corners.CornerNumber.length,
      corners.X.length,
      corners.Y.length,
    );
    const seenLabels = new Set<string>();
    for (let i = 0; i < cLen; i++) {
      const cNum = toNum(corners.CornerNumber[i]);
      const cx = toNum(corners.X[i]);
      const cy = toNum(corners.Y[i]);
      if (cNum == null || cx == null || cy == null) continue;
      const letter =
        Array.isArray(corners.CornerLetter) && corners.CornerLetter[i]
          ? String(corners.CornerLetter[i]).trim()
          : "";
      const label = `T${Math.round(cNum)}${letter}`;
      if (seenLabels.has(label)) continue;
      seenLabels.add(label);

      const np = toNorm(rotateRaw(cx, cy));
      const nearest = findNearestPointIndex(baseNormPoints, np.x, np.y);
      const snapped = baseNormPoints[nearest.index];
      const { nx, ny } = getNormalAtIndex(nearest.index, true);
      cornerMarkers.push({
        cornerNumber: Math.round(cNum),
        label,
        trackX: snapped.x,
        trackY: snapped.y,
        nx,
        ny,
      });
    }
  }

  // Build MiniSectorIndex -> median normalized u lookup (for overtake ping fallbacks)
  const miniSectorToU = new Map<number, number>();
  const miniBuckets = new Map<number, number[]>();
  for (let i = 0; i < baseNormPoints.length; i++) {
    const m = alignedMiniSectors[i];
    if (m == null) continue;
    const key = Math.round(m);
    const arr = miniBuckets.get(key) ?? [];
    arr.push(uArr[i] ?? 0);
    miniBuckets.set(key, arr);
  }
  for (const [mKey, vals] of miniBuckets.entries()) {
    if (vals.length === 0) continue;
    vals.sort((a, b) => a - b);
    miniSectorToU.set(mKey, vals[Math.floor(vals.length / 2)]);
  }

  return {
    points,
    u: uArr,
    usesTrackTime,
    contentBounds: {
      minX: padX,
      maxX: padX + normW,
      minY: padY,
      maxY: padY + normH,
    },
    startFinish,
    uS1,
    uS2,
    sectorMarkers,
    pitLane,
    corners: cornerMarkers,
    miniSectorToU,
    circuitName: corners?.CircuitName ?? null,
  };
}

// ============================================================
// Track Status Events & SC Bands Builder
// ============================================================

function normalizeStatusCode(raw: string | null | undefined): ReplayTrackStatusCode | null {
  if (!raw) return null;
  const s = raw.trim();
  if (s === "1" || s === "2" || s === "4" || s === "5" || s === "6" || s === "7") {
    return s;
  }
  // Composite status string (e.g. "12", "14"): pick highest severity
  if (s.includes("5")) return "5";
  if (s.includes("4")) return "4";
  if (s.includes("6")) return "6";
  if (s.includes("7")) return "7";
  if (s.includes("2")) return "2";
  if (s.includes("1")) return "1";
  return null;
}

function buildTrackStatusTimeline(
  sessionInfo: TiSessionInfo | null,
  raceStartTime: number,
  raceEndTime: number,
  lapMarkers: ReplayLapMarker[],
  fallbackBands?: TrackStatusBand[],
): {
  events: ReplayTrackStatusEvent[];
  scBandsFraction: ReplayScBandFraction[];
} {
  const events: ReplayTrackStatusEvent[] = [];
  const ts = sessionInfo?.track_status;

  if (ts && Array.isArray(ts.Time) && Array.isArray(ts.Status)) {
    const n = Math.min(ts.Time.length, ts.Status.length);
    for (let i = 0; i < n; i++) {
      const t = toNum(ts.Time[i]);
      const code = normalizeStatusCode(ts.Status[i]);
      if (t == null || !code) continue;
      const msg =
        Array.isArray(ts.Message) && typeof ts.Message[i] === "string"
          ? ts.Message[i]
          : (TRACK_STATUS_MAP[code]?.label ?? "All Clear");
      events.push({ time: t, status: code, message: msg });
    }
    events.sort((a, b) => a.time - b.time);
  }

  const duration = Math.max(1, raceEndTime - raceStartTime);
  const scBandsFraction: ReplayScBandFraction[] = [];

  if (events.length > 0) {
    let openStatus: "4" | "5" | "6" | null = null;
    let openStart = raceStartTime;

    const pushBand = (status: "4" | "5" | "6", t0: number, t1: number) => {
      const clippedStart = Math.max(raceStartTime, t0);
      const clippedEnd = Math.min(raceEndTime, t1);
      if (clippedEnd <= clippedStart + 0.5) return;
      const shortLabel = status === "4" ? "SC" : status === "5" ? "RED" : "VSC";
      const color =
        status === "4" ? "#F97316" : status === "5" ? "#EF4444" : "#F59E0B";
      scBandsFraction.push({
        status,
        shortLabel,
        color,
        startFrac: clamp01((clippedStart - raceStartTime) / duration),
        endFrac: clamp01((clippedEnd - raceStartTime) / duration),
        startTime: clippedStart,
        endTime: clippedEnd,
      });
    };

    for (const ev of events) {
      const mapped: "4" | "5" | "6" | null =
        ev.status === "4"
          ? "4"
          : ev.status === "5"
            ? "5"
            : ev.status === "6" || ev.status === "7"
              ? "6"
              : null;

      if (mapped !== openStatus) {
        if (openStatus !== null) {
          pushBand(openStatus, openStart, ev.time);
        }
        openStatus = mapped;
        openStart = ev.time;
      }
    }

    if (openStatus !== null) {
      pushBand(openStatus, openStart, raceEndTime);
    }
  } else if (fallbackBands && fallbackBands.length > 0 && lapMarkers.length > 0) {
    const lapTimeMap = new Map<number, number>();
    for (const m of lapMarkers) lapTimeMap.set(m.lap, m.sessionSec);

    for (const band of fallbackBands) {
      const startSec = lapTimeMap.get(band.startLap) ?? raceStartTime;
      const endSec = lapTimeMap.get(band.endLap + 1) ?? raceEndTime;
      if (endSec <= startSec) continue;
      scBandsFraction.push({
        status: band.status,
        shortLabel:
          band.status === "4" ? "SC" : band.status === "5" ? "RED" : "VSC",
        color: band.color,
        startFrac: clamp01((startSec - raceStartTime) / duration),
        endFrac: clamp01((endSec - raceStartTime) / duration),
        startTime: startSec,
        endTime: endSec,
      });
    }
  }

  return { events, scBandsFraction };
}

// ============================================================
// Main Model Builder
// ============================================================

const RETIRED_STATUS_TEXTS = new Set(["R", "DNF", "DNS", "DSQ", "DQ", "NC", "W", "EX"]);

export function buildRaceReplayModel(input: BuildRaceReplayInput): RaceReplayModel | null {
  const {
    corners,
    parsedLaps,
    driverMap,
    sessionInfo,
    parsedOvertakes,
    rcm,
    trackStatusBands,
    raceDetail,
    activeSession = "Race",
  } = input;

  const track = buildTrackGeometry(corners);
  if (!track || parsedLaps.length === 0) return null;

  // Group and deduplicate laps per driver
  const rawByDriver = new Map<string, Map<number, ParsedLap>>();
  for (const lap of parsedLaps) {
    if (lap.lap < 1) continue;
    let drvMap = rawByDriver.get(lap.driverCode);
    if (!drvMap) {
      drvMap = new Map<number, ParsedLap>();
      rawByDriver.set(lap.driverCode, drvMap);
    }
    const existing = drvMap.get(lap.lap);
    if (
      !existing ||
      (existing.sessionTimeSec == null && lap.sessionTimeSec != null) ||
      (existing.timeSec == null && lap.timeSec != null)
    ) {
      drvMap.set(lap.lap, lap);
    }
  }

  if (rawByDriver.size === 0) return null;

  const medianLapSec = computeSessionMedianLap(parsedLaps) ?? 90;

  // Determine race lights-out anchor (raceStartTime)
  let minLap1End = Number.POSITIVE_INFINITY;
  const lap1StartCandidates: number[] = [];
  let maxCompletedLap = 1;

  for (const drvLapsMap of rawByDriver.values()) {
    for (const l of drvLapsMap.values()) {
      if (l.lap > maxCompletedLap) maxCompletedLap = l.lap;
      if (l.lap === 1) {
        if (l.sessionTimeSec != null && l.sessionTimeSec < minLap1End) {
          minLap1End = l.sessionTimeSec;
        }
        if (l.lapStartTimeSec != null && l.lapStartTimeSec > 0) {
          lap1StartCandidates.push(l.lapStartTimeSec);
        } else if (
          l.sessionTimeSec != null &&
          l.timeSec != null &&
          l.timeSec > 15 &&
          l.sessionTimeSec > l.timeSec
        ) {
          lap1StartCandidates.push(l.sessionTimeSec - l.timeSec);
        }
      }
    }
  }

  const hasAbsoluteSessionTimes = Number.isFinite(minLap1End);
  const rawSessionStart = toNum(sessionInfo?.session_start_time);

  let raceStartTime = 0;
  if (hasAbsoluteSessionTimes) {
    if (
      rawSessionStart != null &&
      rawSessionStart > 0 &&
      rawSessionStart < minLap1End - 15 &&
      minLap1End - rawSessionStart < 600
    ) {
      raceStartTime = rawSessionStart;
    } else if (lap1StartCandidates.length > 0) {
      lap1StartCandidates.sort((a, b) => a - b);
      raceStartTime = lap1StartCandidates[Math.floor(lap1StartCandidates.length / 2)];
    } else {
      raceStartTime = Math.max(0, minLap1End - medianLapSec * 1.06);
    }
  }

  const scheduledLaps =
    activeSession === "Race"
      ? (raceDetail?.race.laps ?? raceDetail?.race.scheduledLaps ?? 0)
      : 0;
  const totalLaps = Math.max(
    1,
    maxCompletedLap,
    sessionInfo?.total_laps ?? 0,
    scheduledLaps,
  );

  // Build per-driver sorted timelines
  const drivers: ReplayDriverTimeline[] = [];

  for (const [code, lapsMap] of rawByDriver.entries()) {
    const sortedLaps = [...lapsMap.values()].sort((a, b) => a.lap - b.lap);
    if (sortedLaps.length === 0) continue;

    const meta = driverMap.get(code);
    const isPitLaneStart = meta?.gridPositionText?.toUpperCase() === "PL";
    const gridPos =
      meta?.gridPosition != null && meta.gridPosition > 0
        ? meta.gridPosition
        : isPitLaneStart
          ? 22
          : (sortedLaps[0].position ?? meta?.finishOrder ?? 20);

    const segments: ReplayDriverLapSegment[] = [];
    const lapByNumber = new Map<number, ReplayDriverLapSegment>();
    let prevEnd: number | null = null;
    let prevPos: number | null = gridPos;

    for (let i = 0; i < sortedLaps.length; i++) {
      const l = sortedLaps[i];
      const fallbackDur =
        l.timeSec != null && l.timeSec > 5 ? l.timeSec : medianLapSec;

      let tEnd: number;
      if (l.sessionTimeSec != null && (prevEnd == null || l.sessionTimeSec > prevEnd + 1)) {
        tEnd = l.sessionTimeSec;
      } else if (prevEnd != null) {
        tEnd = prevEnd + fallbackDur;
      } else if (l.lapStartTimeSec != null) {
        tEnd = l.lapStartTimeSec + fallbackDur;
      } else {
        tEnd = raceStartTime + l.lap * fallbackDur;
      }

      let tStart: number;
      if (i > 0 && prevEnd != null && l.lap === sortedLaps[i - 1].lap + 1) {
        tStart = prevEnd;
      } else if (i === 0 && l.lap === 1) {
        if (
          l.lapStartTimeSec != null &&
          l.lapStartTimeSec >= raceStartTime - 5 &&
          l.lapStartTimeSec < tEnd - 10
        ) {
          tStart = l.lapStartTimeSec;
        } else if (
          l.timeSec != null &&
          l.timeSec > 15 &&
          tEnd - l.timeSec >= raceStartTime - 5 &&
          tEnd - l.timeSec <= raceStartTime + 35
        ) {
          tStart = tEnd - l.timeSec;
        } else {
          tStart = raceStartTime;
        }
      } else if (
        l.lapStartTimeSec != null &&
        l.lapStartTimeSec < tEnd - 5 &&
        (prevEnd == null || l.lapStartTimeSec >= prevEnd)
      ) {
        tStart = l.lapStartTimeSec;
      } else {
        tStart = Math.max(prevEnd ?? raceStartTime, tEnd - fallbackDur);
      }

      if (tEnd <= tStart + 1) {
        tEnd = tStart + Math.max(10, fallbackDur);
      }

      const dur = tEnd - tStart;

      // Piece-wise sector timing knots [tStart, tS1, tS2, tEnd] -> [0, uS1, uS2, 1]
      let tS1 = tStart + dur * track.uS1;
      let tS2 = tStart + dur * track.uS2;

      const s1 = l.s1 != null && l.s1 > 3 ? l.s1 : null;
      const s2 = l.s2 != null && l.s2 > 3 ? l.s2 : null;
      const s3 = l.s3 != null && l.s3 > 3 ? l.s3 : null;

      if (s1 != null && s2 != null && s3 != null) {
        const sSum = s1 + s2 + s3;
        if (sSum > 10 && sSum >= dur * 0.85 && sSum <= dur * 1.15) {
          const ratio = dur / sSum;
          tS1 = tStart + s1 * ratio;
          tS2 = tS1 + s2 * ratio;
        }
      } else if (s1 == null && s2 != null && s3 != null && s2 + s3 < dur - 5) {
        // Common on Lap 1 standing start (S1 omitted by FIA timing, S2 & S3 exact)
        const derivedS1 = dur - s2 - s3;
        if (derivedS1 > 5 && derivedS1 / dur >= 0.08 && derivedS1 / dur <= 0.72) {
          tS1 = tStart + derivedS1;
          tS2 = tEnd - s3;
        }
      } else if (s1 != null && s2 != null && s1 + s2 < dur - 5) {
        tS1 = tStart + s1;
        tS2 = tStart + s1 + s2;
      } else if (s1 != null && s1 < dur - 10) {
        tS1 = tStart + s1;
        const remRatio = (track.uS2 - track.uS1) / Math.max(0.05, 1 - track.uS1);
        tS2 = tS1 + (tEnd - tS1) * remRatio;
      }

      // Guarantee strict monotonicity tStart < tS1 < tS2 < tEnd
      const eps = Math.min(0.5, dur * 0.02);
      tS1 = clamp(tS1, tStart + eps, tEnd - eps * 2);
      tS2 = clamp(tS2, tS1 + eps, tEnd - eps);

      const seg: ReplayDriverLapSegment = {
        lap: l.lap,
        tStart,
        tS1,
        tS2,
        tEnd,
        compound: l.compound,
        tyreLife: l.tyreLife,
        position: l.position != null ? Math.round(l.position) : null,
        prevLapPosition: prevPos,
        isPitIn: l.isPitIn,
        isPitOut: l.isPitOut,
        pitInSec: l.pitInSec,
        pitOutSec: l.pitOutSec,
        status: l.status,
      };

      segments.push(seg);
      lapByNumber.set(seg.lap, seg);
      prevEnd = tEnd;
      if (seg.position != null) prevPos = seg.position;
    }

    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];

    drivers.push({
      driverCode: code,
      fullName: meta?.fullName ?? code,
      shortName: meta?.shortName ?? code,
      teamName: meta?.teamName ?? sortedLaps[0].teamName,
      teamColor: meta?.teamColor ?? sortedLaps[0].teamColor,
      driverNumber: meta?.driverNumber ?? sortedLaps[0].driverNumber,
      isTeammateSecond: meta?.isTeammateSecond ?? false,
      gridPosition: gridPos,
      isPitLaneStart,
      finishOrder: meta?.finishOrder ?? 999,
      didRetire: false, // refined below once winnerFinishTime is known
      reasonRetired: meta?.reasonRetired ?? null,
      laps: segments,
      lapByNumber,
      firstLapStart: firstSeg.tStart,
      lastLapEnd: lastSeg.tEnd,
      maxLapCompleted: lastSeg.lap,
    });
  }

  if (drivers.length === 0) return null;

  // Determine winner finish time & mark retired drivers accurately
  let winnerFinishTime = Number.POSITIVE_INFINITY;
  for (const d of drivers) {
    if (d.maxLapCompleted === maxCompletedLap && d.lastLapEnd < winnerFinishTime) {
      winnerFinishTime = d.lastLapEnd;
    }
  }
  if (!Number.isFinite(winnerFinishTime)) {
    winnerFinishTime = Math.max(...drivers.map((d) => d.lastLapEnd));
  }

  let raceEndTime = winnerFinishTime;
  for (const d of drivers) {
    const meta = driverMap.get(d.driverCode);
    const posText = meta?.finishPositionText?.toUpperCase() ?? "";
    const explicitRetired =
      Boolean(meta?.reasonRetired) || RETIRED_STATUS_TEXTS.has(posText);
    const stoppedEarly =
      d.maxLapCompleted < maxCompletedLap &&
      d.lastLapEnd < winnerFinishTime - Math.max(12, medianLapSec * 0.25);

    d.didRetire = explicitRetired || stoppedEarly;

    if (!d.didRetire && d.lastLapEnd <= winnerFinishTime + medianLapSec * 1.6) {
      if (d.lastLapEnd > raceEndTime) raceEndTime = d.lastLapEnd;
    }
  }

  // Ensure raceStartTime isn't after earliest lap start
  const earliestStart = Math.min(...drivers.map((d) => d.firstLapStart));
  if (earliestStart < raceStartTime && raceStartTime - earliestStart < 30) {
    raceStartTime = earliestStart;
  }
  raceEndTime = Math.max(raceEndTime, raceStartTime + 30);
  const raceDurationSec = raceEndTime - raceStartTime;

  // Build leader lap start markers (for scrubber ticks & RCM fallback alignment)
  const lapStartSamples = new Map<number, number[]>();
  for (const d of drivers) {
    for (const seg of d.laps) {
      const arr = lapStartSamples.get(seg.lap) ?? [];
      arr.push(seg.tStart);
      lapStartSamples.set(seg.lap, arr);
    }
  }

  const lapMarkers: ReplayLapMarker[] = [];
  const lapStartTimeByLap = new Map<number, number>();
  for (let lap = 1; lap <= totalLaps; lap++) {
    const arr = lapStartSamples.get(lap);
    if (!arr || arr.length === 0) continue;
    arr.sort((a, b) => a - b);
    const leaderT = arr[0];
    lapStartTimeByLap.set(lap, leaderT);
    lapMarkers.push({
      lap,
      sessionSec: leaderT,
      frac: clamp01((leaderT - raceStartTime) / raceDurationSec),
    });
  }

  // Track status events + scrubber SC/VSC/RED bands
  const { events: trackStatusEvents, scBandsFraction } = buildTrackStatusTimeline(
    sessionInfo,
    raceStartTime,
    raceEndTime,
    lapMarkers,
    trackStatusBands,
  );

  // Prepare timed overtakes sorted by timeSec
  const overtakes: ReplayTimedOvertake[] = [];
  const rawEvents: ParsedOvertakeEvent[] = parsedOvertakes?.events ?? [];
  if (rawEvents.length > 0) {
    let maxEvT = Number.NEGATIVE_INFINITY;
    for (const ev of rawEvents) {
      if (ev.timeSec != null && ev.timeSec > maxEvT) maxEvT = ev.timeSec;
    }
    // Auto-detect relative elapsed timestamps vs absolute session timestamps
    const isRelativeToRaceStart =
      raceStartTime > 600 &&
      Number.isFinite(maxEvT) &&
      maxEvT < raceStartTime * 0.75 &&
      maxEvT <= raceDurationSec * 1.25;

    for (const ev of rawEvents) {
      if (ev.timeSec == null) continue;
      const adjustedT = isRelativeToRaceStart ? ev.timeSec + raceStartTime : ev.timeSec;
      overtakes.push({
        index: ev.index,
        timeSec: adjustedT,
        lap: ev.lap,
        overtaker: ev.overtaker,
        overtaken: ev.overtaken,
        position: ev.position,
        miniSector: ev.miniSector,
      });
    }
    overtakes.sort((a, b) => a.timeSec - b.timeSec);
  }

  // Prepare timed Race Control Messages sorted by sessionSec
  const rcmEvents: ReplayTimedRcm[] = [];
  const parsedRcm = parseRcmMessages(rcm);
  if (parsedRcm.length > 0) {
    const t0Ms = parseIsoUtcMs(sessionInfo?.t0_date);
    for (const row of parsedRcm) {
      let sec: number | null = null;
      if (t0Ms != null) {
        const msgMs = parseIsoUtcMs(row.time);
        if (msgMs != null) {
          sec = (msgMs - t0Ms) / 1000;
        }
      }
      if (sec == null && row.lap != null) {
        sec =
          row.lap <= 0
            ? raceStartTime - 60
            : (lapStartTimeByLap.get(row.lap) ?? null);
      }
      if (sec == null) continue;
      // Only include messages relevant to the race window (from 10m pre-start to 5m post-finish)
      if (sec < raceStartTime - 600 || sec > raceEndTime + 300) continue;

      rcmEvents.push({
        id: row.id,
        sessionSec: sec,
        timeUtc: row.time,
        message: row.message,
        flag: row.flag,
        lap: row.lap,
        category: row.category,
        driverNumber: row.driverNumber,
        badgeType: row.badgeType,
      });
    }
    rcmEvents.sort((a, b) => a.sessionSec - b.sessionSec);
  }

  const driverByCode = new Map<string, ReplayDriverTimeline>();
  for (const d of drivers) {
    driverByCode.set(d.driverCode, d);
  }

  const stableDriverCodes = drivers
    .map((d) => d.driverCode)
    .sort((a, b) => a.localeCompare(b));

  return {
    track,
    drivers,
    driverByCode,
    stableDriverCodes,
    raceStartTime,
    raceEndTime,
    raceDurationSec,
    totalLaps,
    medianLapSec,
    trackStatusEvents,
    scBandsFraction,
    overtakes,
    rcmEvents,
    lapMarkers,
  };
}

// ============================================================
// Piece-Wise Interpolation & Pit-Lane Routing Helpers
// ============================================================

function interpolateLapU(
  seg: ReplayDriverLapSegment,
  t: number,
  uS1: number,
  uS2: number,
): number {
  if (t <= seg.tStart) return 0;
  if (t >= seg.tEnd) return 1;
  if (t <= seg.tS1) {
    return uS1 * ((t - seg.tStart) / Math.max(1e-4, seg.tS1 - seg.tStart));
  }
  if (t <= seg.tS2) {
    return (
      uS1 +
      (uS2 - uS1) * ((t - seg.tS1) / Math.max(1e-4, seg.tS2 - seg.tS1))
    );
  }
  return uS2 + (1 - uS2) * ((t - seg.tS2) / Math.max(1e-4, seg.tEnd - seg.tS2));
}

/** Inverse mapping: given lap segment & fractional u in [0, 1], return exact sessionSec */
function inverseLapTimeAtU(
  seg: ReplayDriverLapSegment,
  u: number,
  uS1: number,
  uS2: number,
): number {
  const c = clamp01(u);
  if (c <= uS1) {
    return seg.tStart + (seg.tS1 - seg.tStart) * (c / Math.max(1e-4, uS1));
  }
  if (c <= uS2) {
    return (
      seg.tS1 +
      (seg.tS2 - seg.tS1) * ((c - uS1) / Math.max(1e-4, uS2 - uS1))
    );
  }
  return (
    seg.tS2 +
    (seg.tEnd - seg.tS2) * ((c - uS2) / Math.max(1e-4, 1 - uS2))
  );
}

function sampleCarSegmentPosition(
  track: ReplayTrackGeometry,
  seg: ReplayDriverLapSegment,
  t: number,
): { x: number; y: number; u: number; inPit: boolean } {
  const pit = track.pitLane;
  const uBase = interpolateLapU(seg, t, track.uS1, track.uS2);

  // 1. Handle Pit-Out Lap (rejoining from pit lane at start of lap)
  if (seg.isPitOut) {
    const hasExactPitOut =
      seg.pitOutSec != null &&
      seg.pitOutSec > seg.tStart + 0.5 &&
      seg.pitOutSec < seg.tEnd - 2;
    const uExit = pit ? pit.uExit : 0.08;

    if (hasExactPitOut && seg.pitOutSec != null) {
      const pitExitT = seg.pitOutSec;
      if (t <= pitExitT) {
        const pitDur = Math.max(1, pitExitT - seg.tStart);
        let alpha: number;
        if (pitDur > 45) {
          // Red flag or long garage stop: wait in pit box until final 14s
          const releaseWindow = 14;
          if (t < pitExitT - releaseWindow) {
            alpha = 0.25;
          } else {
            alpha = 0.25 + 0.75 * ((t - (pitExitT - releaseWindow)) / releaseWindow);
          }
        } else {
          alpha = clamp01((t - seg.tStart) / pitDur);
        }

        const uOut = alpha * uExit;
        if (pit) {
          const pitPt = samplePitAtS(pit, lerp(pit.sSF, 1, alpha));
          // Smooth merge onto track over final 12%
          if (alpha > 0.88) {
            const blend = smoothstep01((alpha - 0.88) / 0.12);
            const trkPt = sampleTrackAtU(track, uExit);
            return {
              x: lerp(pitPt.x, trkPt.x, blend),
              y: lerp(pitPt.y, trkPt.y, blend),
              u: uOut,
              inPit: true,
            };
          }
          return { x: pitPt.x, y: pitPt.y, u: uOut, inPit: true };
        }
        const trkPt = sampleTrackAtU(track, uOut);
        return { x: trkPt.x, y: trkPt.y, u: uOut, inPit: true };
      }

      // After pit exit: advance smoothly along main track from uExit to 1.0
      const postFrac = clamp01((t - pitExitT) / Math.max(1, seg.tEnd - pitExitT));
      const uTrack = uExit + postFrac * (1 - uExit);
      // If pitOutSec happened before S1, also respect S2/S3 knots smoothly
      const uResolved =
        pitExitT < seg.tS1 && uExit < track.uS1
          ? t <= seg.tS1
            ? uExit + (track.uS1 - uExit) * ((t - pitExitT) / Math.max(1, seg.tS1 - pitExitT))
            : uBase
          : uTrack;
      const trkPt = sampleTrackAtU(track, uResolved);
      return { x: trkPt.x, y: trkPt.y, u: uResolved, inPit: false };
    }

    // Fallback when pitOutSec is absent
    if (uBase <= uExit) {
      const alpha = clamp01(uBase / Math.max(0.01, uExit));
      if (pit) {
        const pitPt = samplePitAtS(pit, lerp(pit.sSF, 1, alpha));
        if (alpha > 0.86) {
          const blend = smoothstep01((alpha - 0.86) / 0.14);
          const trkPt = sampleTrackAtU(track, uExit);
          return {
            x: lerp(pitPt.x, trkPt.x, blend),
            y: lerp(pitPt.y, trkPt.y, blend),
            u: uBase,
            inPit: true,
          };
        }
        return { x: pitPt.x, y: pitPt.y, u: uBase, inPit: true };
      }
      const trkPt = sampleTrackAtU(track, uBase);
      return { x: trkPt.x, y: trkPt.y, u: uBase, inPit: true };
    }
  }

  // 2. Handle Pit-In Lap (entering pit lane near end of lap)
  if (seg.isPitIn) {
    const hasExactPitIn =
      seg.pitInSec != null &&
      seg.pitInSec > seg.tStart + 2 &&
      seg.pitInSec < seg.tEnd - 0.5;
    const uEntry = pit ? pit.uEntry : 0.91;

    if (hasExactPitIn && seg.pitInSec != null) {
      const pitEnterT = seg.pitInSec;
      if (t >= pitEnterT) {
        const alpha = clamp01((t - pitEnterT) / Math.max(0.5, seg.tEnd - pitEnterT));
        const uIn = uEntry + alpha * (1 - uEntry);
        if (pit) {
          const pitPt = samplePitAtS(pit, lerp(0, pit.sSF, alpha));
          if (alpha < 0.14) {
            const blend = smoothstep01(alpha / 0.14);
            const trkPt = sampleTrackAtU(track, uEntry);
            return {
              x: lerp(trkPt.x, pitPt.x, blend),
              y: lerp(trkPt.y, pitPt.y, blend),
              u: uIn,
              inPit: true,
            };
          }
          return { x: pitPt.x, y: pitPt.y, u: uIn, inPit: true };
        }
        const trkPt = sampleTrackAtU(track, uIn);
        return { x: trkPt.x, y: trkPt.y, u: uIn, inPit: true };
      }

      // Before pit entry: follow main track up to uEntry
      const uResolved =
        pitEnterT > seg.tS2 && uEntry > track.uS2
          ? t <= seg.tS2
            ? uBase
            : track.uS2 +
              (uEntry - track.uS2) * ((t - seg.tS2) / Math.max(1, pitEnterT - seg.tS2))
          : uEntry * clamp01((t - seg.tStart) / Math.max(1, pitEnterT - seg.tStart));
      const trkPt = sampleTrackAtU(track, uResolved);
      return { x: trkPt.x, y: trkPt.y, u: uResolved, inPit: false };
    }

    // Fallback when pitInSec is absent
    if (uBase >= uEntry) {
      const alpha = clamp01((uBase - uEntry) / Math.max(0.01, 1 - uEntry));
      if (pit) {
        const pitPt = samplePitAtS(pit, lerp(0, pit.sSF, alpha));
        if (alpha < 0.14) {
          const blend = smoothstep01(alpha / 0.14);
          const trkPt = sampleTrackAtU(track, uEntry);
          return {
            x: lerp(trkPt.x, pitPt.x, blend),
            y: lerp(trkPt.y, pitPt.y, blend),
            u: uBase,
            inPit: true,
          };
        }
        return { x: pitPt.x, y: pitPt.y, u: uBase, inPit: true };
      }
      const trkPt = sampleTrackAtU(track, uBase);
      return { x: trkPt.x, y: trkPt.y, u: uBase, inPit: true };
    }
  }

  // 3. Normal Racing Track Position
  const trkPt = sampleTrackAtU(track, uBase);
  return { x: trkPt.x, y: trkPt.y, u: uBase, inPit: false };
}

/** Binary search for the lap segment containing sessionSec */
function findDriverLapAtTime(
  laps: ReplayDriverLapSegment[],
  t: number,
): ReplayDriverLapSegment {
  let lo = 0;
  let hi = laps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (laps[mid].tEnd < t) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return laps[lo];
}

// ============================================================
// Fast Real-Time Sampler (< 0.2ms for all 22 cars)
// ============================================================

export function sampleRaceStateAtTime(
  model: RaceReplayModel,
  rawSessionSec: number,
  prevRankMap?: ReadonlyMap<string, number>,
): SampledRaceState {
  const t = clamp(rawSessionSec, model.raceStartTime, model.raceEndTime);
  const elapsedSec = Math.max(0, t - model.raceStartTime);
  const progressFrac = clamp01(elapsedSec / Math.max(1, model.raceDurationSec));

  // 1. Track status at time t (binary search)
  let trackStatus: ReplayTrackStatusCode = "1";
  const tsEvents = model.trackStatusEvents;
  if (tsEvents.length > 0 && t >= tsEvents[0].time) {
    let lo = 0;
    let hi = tsEvents.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (tsEvents[mid].time <= t) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    trackStatus = tsEvents[lo].status;
  }

  // 2. Sample every driver car position & progress
  const cars: SampledCarState[] = new Array(model.drivers.length);
  const startGridFade = clamp01(1 - elapsedSec / 7.5);

  for (let i = 0; i < model.drivers.length; i++) {
    const drv = model.drivers[i];
    const firstLap = drv.laps[0];
    const lastLap = drv.laps[drv.laps.length - 1];

    let x: number;
    let y: number;
    let u: number;
    let lapNum: number;
    let progress: number;
    let compound: string;
    let tyreLife: number | null;
    let inPit = false;
    let retired = false;
    let retiredForSec = 0;
    let finished = false;
    let fallbackPrevRank = Math.max(0, drv.gridPosition - 1);

    if (t <= firstLap.tStart) {
      // Waiting on starting grid / pit lane
      lapNum = firstLap.lap;
      u = 0;
      progress = Math.max(0, 0.0001 - drv.gridPosition * 1e-6);
      compound = firstLap.compound;
      tyreLife = firstLap.tyreLife;
      if (drv.isPitLaneStart && model.track.pitLane) {
        const pt = samplePitAtS(model.track.pitLane, model.track.pitLane.sSF);
        x = pt.x;
        y = pt.y;
        inPit = true;
      } else {
        const gridOffsetU = (drv.gridPosition - 1) * 0.002;
        const pt = sampleTrackAtU(model.track, 1 - gridOffsetU);
        x = pt.x;
        y = pt.y;
      }
    } else if (t > lastLap.tEnd) {
      lapNum = lastLap.lap;
      compound = lastLap.compound;
      tyreLife = lastLap.tyreLife;
      fallbackPrevRank =
        lastLap.position != null
          ? Math.max(0, lastLap.position - 1)
          : Math.max(0, drv.finishOrder - 1);

      if (drv.didRetire) {
        retired = true;
        retiredForSec = t - lastLap.tEnd;
        u = 0;
        // Sink retired cars cleanly to bottom ordered by laps completed then official order
        progress = -1000 + lastLap.lap - drv.finishOrder * 0.001;
        if (lastLap.isPitIn && model.track.pitLane) {
          const pt = samplePitAtS(model.track.pitLane, model.track.pitLane.sSF);
          x = pt.x;
          y = pt.y;
          inPit = true;
        } else {
          const pt = sampleTrackAtU(model.track, 0.015);
          x = pt.x + model.track.startFinish.nx * 0.012;
          y = pt.y + model.track.startFinish.ny * 0.012;
        }
      } else {
        finished = true;
        u = 1;
        // Exact continuous progress: finished on lap L beats running on lap L (progress < L)
        // and earlier finish time beats later finish time on the same lap L!
        const finishTimeBonus =
          1 / (1 + Math.max(0, lastLap.tEnd - model.raceStartTime));
        progress = lastLap.lap + 0.0001 + finishTimeBonus * 0.0001;
        const coastU = (0.006 + Math.min(20, drv.finishOrder) * 0.0022) % 1;
        const pt = sampleTrackAtU(model.track, coastU);
        x = pt.x;
        y = pt.y;
      }
    } else {
      const seg = findDriverLapAtTime(drv.laps, t);
      lapNum = seg.lap;
      compound = seg.compound;
      tyreLife = seg.tyreLife;
      fallbackPrevRank =
        seg.prevLapPosition != null
          ? Math.max(0, seg.prevLapPosition - 1)
          : Math.max(0, drv.gridPosition - 1);

      const pos = sampleCarSegmentPosition(model.track, seg, t);
      u = pos.u;
      inPit = pos.inPit;
      progress = seg.lap - 1 + u;

      // Subtle standing-start grid stagger during first 7.5s of Lap 1
      if (seg.lap === 1 && startGridFade > 0.01 && !inPit) {
        const staggerU = (drv.gridPosition - 1) * 0.002 * startGridFade;
        const visPt = sampleTrackAtU(model.track, u - staggerU);
        x = visPt.x;
        y = visPt.y;
      } else {
        x = pos.x;
        y = pos.y;
      }
    }

    cars[i] = {
      driverCode: drv.driverCode,
      teamColor: drv.teamColor,
      x,
      y,
      rank: i,
      prevRank: prevRankMap?.get(drv.driverCode) ?? fallbackPrevRank,
      lap: lapNum,
      u,
      progress,
      compound,
      tyreLife,
      inPit,
      retired,
      retiredForSec,
      finished,
      gapToLeaderSec: null,
      lapsDown: 0,
      isLeader: false,
    };
  }

  // 3. Live Race Ranking Sort
  cars.sort((a, b) => {
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    if (a.progress !== b.progress) return b.progress - a.progress;
    const da = model.driverByCode.get(a.driverCode);
    const db = model.driverByCode.get(b.driverCode);
    return (da?.finishOrder ?? 999) - (db?.finishOrder ?? 999);
  });

  // 4. Assign ranks & compute accurate live time gaps to leader
  const leader = cars[0];
  const leaderTimeline = leader
    ? model.driverByCode.get(leader.driverCode) ?? null
    : null;
  const leaderProgress = leader?.progress ?? 0;
  const leaderLap = leader ? clamp(leader.lap, 1, model.totalLaps) : 1;

  const carByCode = new Map<string, SampledCarState>();

  for (let rank = 0; rank < cars.length; rank++) {
    const car = cars[rank];
    car.rank = rank;
    car.isLeader = rank === 0 && !car.retired;
    carByCode.set(car.driverCode, car);

    if (car.retired) {
      car.gapToLeaderSec = null;
      car.lapsDown = 0;
      continue;
    }

    if (car.isLeader) {
      car.gapToLeaderSec = 0;
      car.lapsDown = 0;
      continue;
    }

    const carTimeline = model.driverByCode.get(car.driverCode);

    if (car.finished && leader?.finished && leaderTimeline && carTimeline) {
      if (car.lap < leader.lap) {
        car.lapsDown = leader.lap - car.lap;
        car.gapToLeaderSec = null;
      } else {
        car.lapsDown = 0;
        car.gapToLeaderSec = Math.max(0, carTimeline.lastLapEnd - leaderTimeline.lastLapEnd);
      }
      continue;
    }

    const progressDiff = Math.max(0, leaderProgress - car.progress);
    if (progressDiff >= 0.995) {
      car.lapsDown = Math.max(1, Math.floor(progressDiff + 0.005));
      car.gapToLeaderSec = null;
      continue;
    }

    car.lapsDown = 0;
    // Exact time gap: when did the leader cross this car's exact (lap, u)?
    let computedGap: number | null = null;
    if (leaderTimeline) {
      const targetLap = Math.max(1, Math.floor(car.progress) + 1);
      const targetU = clamp01(car.progress - Math.floor(car.progress));
      const leaderSeg = leaderTimeline.lapByNumber.get(targetLap);
      if (leaderSeg) {
        const tLeaderAtPos = inverseLapTimeAtU(
          leaderSeg,
          targetU,
          model.track.uS1,
          model.track.uS2,
        );
        const rawGap = t - tLeaderAtPos;
        if (Number.isFinite(rawGap) && rawGap >= 0 && rawGap < model.medianLapSec * 3) {
          computedGap = rawGap;
        }
      }
    }

    car.gapToLeaderSec =
      computedGap != null ? computedGap : progressDiff * model.medianLapSec;
  }

  // 5. Active Overtakes in [t - 3s, t + 1s] (binary search)
  const activeOvertakes: SampledActiveOvertake[] = [];
  const otList = model.overtakes;
  if (otList.length > 0) {
    const winStart = t - 3;
    const winEnd = t + 1;
    let lo = 0;
    let hi = otList.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (otList[mid].timeSec < winStart) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }

    for (let i = lo; i < otList.length && otList[i].timeSec <= winEnd; i++) {
      const ev = otList[i];
      const overtakerCar = carByCode.get(ev.overtaker);
      let ox: number;
      let oy: number;
      if (overtakerCar) {
        ox = overtakerCar.x;
        oy = overtakerCar.y;
      } else if (
        ev.miniSector != null &&
        model.track.miniSectorToU.has(ev.miniSector)
      ) {
        const pt = sampleTrackAtU(
          model.track,
          model.track.miniSectorToU.get(ev.miniSector) ?? 0,
        );
        ox = pt.x;
        oy = pt.y;
      } else {
        ox = model.track.startFinish.x;
        oy = model.track.startFinish.y;
      }

      const ageSec = t - ev.timeSec;
      const animProgress = clamp01((ageSec + 0.4) / 3.4);
      activeOvertakes.push({
        index: ev.index,
        timeSec: ev.timeSec,
        ageSec,
        progress: animProgress,
        lap: ev.lap,
        overtaker: ev.overtaker,
        overtaken: ev.overtaken,
        overtakerColor:
          overtakerCar?.teamColor ??
          model.driverByCode.get(ev.overtaker)?.teamColor ??
          "#10b981",
        position: ev.position,
        x: ox,
        y: oy,
      });
    }
  }

  // 6. Latest Race Control Message at or before t (binary search)
  let latestRcm: ReplayTimedRcm | null = null;
  let latestRcmAgeSec: number | null = null;
  const rcmList = model.rcmEvents;
  if (rcmList.length > 0 && t >= rcmList[0].sessionSec) {
    let lo = 0;
    let hi = rcmList.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (rcmList[mid].sessionSec <= t) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    latestRcm = rcmList[lo];
    latestRcmAgeSec = Math.max(0, t - latestRcm.sessionSec);
  }

  return {
    sessionSec: t,
    elapsedSec,
    progressFrac,
    cars,
    leaderLap,
    totalLaps: model.totalLaps,
    trackStatus,
    activeOvertakes,
    latestRcm,
    latestRcmAgeSec,
  };
}

/** Format elapsed race clock as HH:MM:SS */
export function formatReplayRaceClock(elapsedSec: number): string {
  if (!Number.isFinite(elapsedSec) || elapsedSec < 0) return "00:00:00";
  const total = Math.floor(elapsedSec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
