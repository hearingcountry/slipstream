import * as THREE from "three";
import type {
  RaceDetailResponse,
  SessionLapsBundleResponse,
  TiCornersRaw,
  TiTelemetryPayload,
} from "@shared/types";
import type {
  BuiltCircuit3D,
  CircuitCorner3D,
  NightFlightDriverLap,
  NightFlightFrameSnapshot,
  NightFlightLapEntry,
  SplineFrame3D,
  StraightZone3D,
  TelemetrySample3D,
} from "./nightflight-types";

// ============================================================================
// Public Input / Output Types
// ============================================================================

export interface NightFlightDriverPayloadInput extends NightFlightLapEntry {
  payload: TiTelemetryPayload;
  /** The lap before this one; its last seconds become the run-up to the line. */
  previousLap: TiTelemetryPayload | null;
}

export interface BuildNightFlightDataArgs {
  raceDetail: RaceDetailResponse;
  lapsBundle: SessionLapsBundleResponse | null;
  cornersRaw: TiCornersRaw | null;
  /** The lap that draws the track; without one the corner map does. */
  pole: NightFlightDriverPayloadInput | null;
}

export interface SampledDriverState3D extends TelemetrySample3D {
  tangent: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  sector: 1 | 2 | 3;
  curvature: number;
}

// ============================================================================
// Constants
// ============================================================================

const SPLINE_FRAME_COUNT = 420;
const TRACK_HALF_WIDTH_M = 6.75; // 13.5m FIA F1 circuit ribbon width
/** Circuits far from that width. Monaco measures 8 to 15 m, 10 m in the middle, and its hairpin is too tight for 13.5 m. */
const HALF_WIDTH_BY_CIRCUIT: Record<string, number> = { monaco: 5.4 };
/** Lap progress at the two portals. */
const TUNNELS: Record<string, [from: number, to: number]> = { monaco: [0.446, 0.557] };
/** Pit lanes as [metres from the line, metres to the right]. Only 2026 has a trace, not even for every circuit; the rest is read off in and out laps, without the detours of long entries and exits. */
const PIT_LANES: Record<string, Array<[s: number, lat: number]>> = {
  monaco: [[-318, 9], [-290, 11.8], [125, 11.8], [160, 10.6], [184, 8.2]],
  "marina-bay": [[-215, -9.8], [-170, -11], [-116, -15], [-58, -17.5], [0, -16.5], [104, -15], [232, -15.3], [300, -13.5], [370, -11], [430, -9.8]],
  austin: [[-230, -9], [-180, -14], [388, -11.8], [440, -9]],
  bahrain: [[-250, 9], [-200, 13], [250, 13], [320, 9]],
  baku: [[-160, -9], [-125, -11], [259, -10.5], [290, -9]],
  catalunya: [[-400, 9], [-342, 13.5], [-232, 17.4], [24, 16.5], [309, 19.1], [458, 9]],
  hungaroring: [[-390, 9], [-343, 11], [-180, 20], [-7, 15.9], [305, 16.4], [440, 9]],
  imola: [[-200, 9], [-160, 12.3], [-60, 13.9], [100, 18.3], [180, 18.6], [300, 15], [400, 9]],
  interlagos: [[-230, -9], [-183, -18], [-133, -16], [49, -19.4], [218, -19.2], [310, -9]],
  jeddah: [[-250, -9], [-200, -12], [200, -12], [260, -9]],
  "las-vegas": [[-279, -9], [-240, -10.5], [38, -10.5], [239, -15.2], [285, -9]],
  lusail: [[-320, 9], [-241, 18.9], [248, 17.5], [439, 19.1], [540, 9]],
  madring: [[-200, 9], [-140, 11.6], [-60, 12.2], [180, 11.7], [320, 9]],
  melbourne: [[-450, 9], [-390, 18.6], [-134, 15.3], [-29, 20.8], [75, 16.8], [130, 9]],
  "mexico-city": [[-210, 9], [-150, 11], [-23, 22.8], [343, 18], [450, 9]],
  miami: [[-130, 9], [-36, 16.3], [133, 14.2], [280, 9]],
  montreal: [[-330, -9], [-300, -11], [60, -12], [110, -9]],
  monza: [[-279, 9], [-191, 14.3], [-139, 16.4], [296, 21.2], [400, 9]],
  sepang: [[-300, 9], [-240, 14], [-20, 12.3], [140, 13.6], [380, 15.9], [510, 9]],
  shanghai: [[-80, 9], [-20, 16], [382, 17.1], [450, 9]],
  silverstone: [[-150, 9], [-60, 26], [64, 30], [293, 25.9], [516, 25.9], [590, 9]],
  "spa-francorchamps": [[-180, 9], [-106, 20], [-46, 13.4], [180, 17], [250, 9]],
  spielberg: [[-240, 9], [-177, 18], [405, 18], [519, 9]],
  suzuka: [[-260, 9], [-156, 17.1], [343, 16.6], [470, 9]],
  "yas-marina": [[-200, 9], [-150, 19], [-80, 18.8], [0, 15], [310, 11.5], [335, 9]], // the tunnel its exit takes below turn 1 is left out
  zandvoort: [[-150, 9], [-120, 16], [-68, 14.5], [162, 10.5], [261, 17], [340, 9]],
};
/** Circuits where the 2026 trace wanders over the track: the list above goes first. */
const POOR_PIT_TRACE = new Set(["monaco", "marina-bay"]);
const DECIMETER_TO_METER = 0.1;
const Z_SMOOTH_RADIUS = 6;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// ============================================================================
// Numeric & Geometry Primitives
// ============================================================================

function toFinite(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toBool(val: unknown): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val > 0;
  if (typeof val === "string") {
    const s = val.trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes";
  }
  return false;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrap01(u: number): number {
  const m = u % 1;
  return m < 0 ? m + 1 : m;
}

function signedWrapDelta(from: number, to: number): number {
  let d = wrap01(to) - wrap01(from);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function forwardWrapDelta(from: number, to: number): number {
  const f = wrap01(from);
  const t = wrap01(to);
  return t >= f ? t - f : 1 - f + t;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * (p1 - p2) + p3 - p0) * t * t * t);
}

export function extractSurname(fullName: string, fallbackCode: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return fallbackCode;
  const parts = cleaned.replace(/\s+Jr\.?$/i, "").split(/\s+/);
  return parts[parts.length - 1] || fallbackCode;
}

/**
 * Cyclic Gaussian smoothing for closed-loop arrays (e.g. GPS elevation Z).
 */
function smoothCyclicGaussian(values: number[], radius: number, sigma = 2.6): number[] {
  const n = values.length;
  if (n < 3 || radius <= 0) return values.slice();

  const weights: number[] = [];
  let weightSum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    weights.push(w);
    weightSum += w;
  }

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -radius; k <= radius; k++) {
      const idx = (((i + k) % n) + n) % n;
      acc += values[idx] * weights[k + radius];
    }
    out[i] = acc / weightSum;
  }
  return out;
}

/**
 * Open-ended Gaussian smoothing for linear arrays (e.g. driver telemetry Z or pit lane Y).
 */
function smoothLinearGaussian(values: number[], radius: number, sigma = 2.0): number[] {
  const n = values.length;
  if (n < 3 || radius <= 0) return values.slice();

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    let wSum = 0;
    for (let k = -radius; k <= radius; k++) {
      const idx = clamp(i + k, 0, n - 1);
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      acc += values[idx] * w;
      wSum += w;
    }
    out[i] = acc / wSum;
  }
  return out;
}

/**
 * Normalizes DRS / 2026 Straight Mode telemetry flags cleanly.
 * Legacy FastF1 uses codes 10/12/14 for open; 2026 uses binary 0/1.
 */
function normalizeDrsFlags(rawDrs: unknown[] | undefined, seasonYear?: number): boolean[] {
  if (!rawDrs || rawDrs.length === 0) return [];

  let maxVal = 0;
  let onesCount = 0;
  let strictlyBinary = true;

  const nums = new Array<number>(rawDrs.length);
  for (let i = 0; i < rawDrs.length; i++) {
    const n = toFinite(rawDrs[i]) ?? (toBool(rawDrs[i]) ? 1 : 0);
    nums[i] = n;
    if (n > maxVal) maxVal = n;
    if (n !== 0 && n !== 1) strictlyBinary = false;
    if (n === 1) onesCount++;
  }

  if (maxVal >= 8 || !strictlyBinary) {
    return nums.map((n) => n >= 10);
  }

  const activeRatio = nums.length > 0 ? onesCount / nums.length : 0;
  const allowBinary =
    (seasonYear != null && seasonYear >= 2026) || (activeRatio > 0.005 && activeRatio < 0.85);

  if (!allowBinary) {
    return nums.map(() => false);
  }
  return nums.map((n) => n === 1);
}

/**
 * Normalizes FastF1 brake channel (booleans, 0..1, or 0..100) into 0..100.
 */
function normalizeBrakeSeries(rawBrake: Array<number | boolean> | undefined, len: number): number[] {
  const out = new Array<number>(len).fill(0);
  if (!rawBrake || rawBrake.length === 0) return out;

  let maxNum = 0;
  let hasNumeric = false;
  for (let i = 0; i < Math.min(len, rawBrake.length); i++) {
    const v = rawBrake[i];
    if (typeof v === "number" && Number.isFinite(v)) {
      hasNumeric = true;
      if (v > maxNum) maxNum = v;
    }
  }

  const scaleToPercent = !hasNumeric || maxNum <= 1.05 ? 100 : 1;
  for (let i = 0; i < Math.min(len, rawBrake.length); i++) {
    const v = rawBrake[i];
    if (typeof v === "boolean") {
      out[i] = v ? 100 : 0;
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[i] = clamp(v * scaleToPercent, 0, 100);
    } else {
      out[i] = toBool(v) ? 100 : 0;
    }
  }
  return out;
}

/**
 * Sanitizes GPS Z array against missing/null values and high-altitude 0-dropouts
 * (e.g. Mexico City / Interlagos / Spielberg where a single dropout to 0 creates a 700m cliff).
 */
function sanitizeElevationSeries(rawZ: Array<number | null> | undefined, len: number): {
  values: number[];
  hasValidElevation: boolean;
} {
  const validVals: number[] = [];
  const parsed: Array<number | null> = new Array(len).fill(null);

  if (rawZ && rawZ.length > 0) {
    for (let i = 0; i < Math.min(len, rawZ.length); i++) {
      const z = toFinite(rawZ[i]);
      if (z != null) {
        parsed[i] = z;
        validVals.push(z);
      }
    }
  }

  if (validVals.length < Math.max(8, len * 0.25)) {
    return { values: new Array<number>(len).fill(0), hasValidElevation: false };
  }

  const sorted = validVals.slice().sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length * 0.5)];
  const q25 = sorted[Math.floor(sorted.length * 0.25)];
  const q75 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = Math.max(10, q75 - q25);
  const outlierThresh = Math.max(2500, iqr * 8); // 250m+ jump from median

  // Mark gross outliers (including 0-dropouts on elevated circuits) as null
  for (let i = 0; i < len; i++) {
    const z = parsed[i];
    if (z == null) continue;
    if (Math.abs(z - med) > outlierThresh || (Math.abs(z) < 1e-4 && Math.abs(med) > 250)) {
      parsed[i] = null;
    }
  }

  // Fill gaps by linear interpolation from valid neighbors
  const filled = new Array<number>(len).fill(med);
  let lastValidIdx = -1;
  for (let i = 0; i < len; i++) {
    if (parsed[i] != null) {
      const val = parsed[i] as number;
      if (lastValidIdx === -1) {
        for (let j = 0; j <= i; j++) filled[j] = val;
      } else {
        const startVal = filled[lastValidIdx];
        const span = i - lastValidIdx;
        for (let j = lastValidIdx + 1; j <= i; j++) {
          filled[j] = lerp(startVal, val, (j - lastValidIdx) / span);
        }
      }
      lastValidIdx = i;
    }
  }
  if (lastValidIdx !== -1 && lastValidIdx < len - 1) {
    const tailVal = filled[lastValidIdx];
    for (let j = lastValidIdx + 1; j < len; j++) filled[j] = tailVal;
  }

  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < len; i++) {
    if (filled[i] < minZ) minZ = filled[i];
    if (filled[i] > maxZ) maxZ = filled[i];
  }

  const hasValidElevation = Number.isFinite(minZ) && Number.isFinite(maxZ) && maxZ - minZ > 1;
  return { values: filled, hasValidElevation };
}

interface RawPathPoint {
  x: number;
  y: number;
  z: number;
  speed: number | null;
}

/**
 * Filters out NaN and isolated (0,0) telemetry dropouts while preserving legitimate loop geometry.
 */
function extractRawPathFromTelemetry(payload: TiTelemetryPayload): {
  points: RawPathPoint[];
  hasElevation: boolean;
} {
  const tel = payload.tel;
  const n = Math.min(tel.x?.length ?? 0, tel.y?.length ?? 0);
  if (n < 16) return { points: [], hasElevation: false };

  const { values: zClean, hasValidElevation } = sanitizeElevationSeries(tel.z, n);

  const finiteXs: number[] = [];
  const finiteYs: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = toFinite(tel.x[i]);
    const y = toFinite(tel.y[i]);
    if (x != null && y != null) {
      finiteXs.push(x);
      finiteYs.push(y);
    }
  }
  if (finiteXs.length < 16) return { points: [], hasElevation: false };

  finiteXs.sort((a, b) => a - b);
  finiteYs.sort((a, b) => a - b);
  const medX = finiteXs[Math.floor(finiteXs.length * 0.5)];
  const medY = finiteYs[Math.floor(finiteYs.length * 0.5)];
  const originDistFromMedian = Math.hypot(medX, medY);

  const points: RawPathPoint[] = [];
  for (let i = 0; i < n; i++) {
    const x = toFinite(tel.x[i]);
    const y = toFinite(tel.y[i]);
    if (x == null || y == null) continue;
    // Skip classic FastF1 (0, 0) coordinate glitch when track isn't right on (0, 0)
    if (Math.hypot(x, y) < 1e-3 && originDistFromMedian > 500) continue;

    const spd = toFinite(tel.speed?.[i]);
    points.push({
      x,
      y,
      z: hasValidElevation ? zClean[i] : 0,
      speed: spd != null && spd >= 0 ? spd : null,
    });
  }

  return { points, hasElevation: hasValidElevation };
}

function extractRawPathFromCorners(cornersRaw: TiCornersRaw | null): RawPathPoint[] {
  if (!cornersRaw?.TrackX || !cornersRaw?.TrackY) return [];
  const n = Math.min(cornersRaw.TrackX.length, cornersRaw.TrackY.length);
  if (n < 16) return [];

  const points: RawPathPoint[] = [];
  for (let i = 0; i < n; i++) {
    const x = toFinite(cornersRaw.TrackX[i]);
    const y = toFinite(cornersRaw.TrackY[i]);
    if (x == null || y == null) continue;
    points.push({ x, y, z: 0, speed: null });
  }
  return points;
}

/**
 * Graceful synthetic Grand Prix loop fallback if both telemetry and TrackX/TrackY are missing.
 */
function buildSyntheticFallbackPath(): RawPathPoint[] {
  const count = 180;
  const points: RawPathPoint[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // Stylish asymmetric GP circuit shape (~4.8 km perimeter in decimeters)
    const rx = 6800 + 1800 * Math.cos(2 * a) + 750 * Math.sin(3 * a);
    const ry = 4200 + 1100 * Math.sin(2 * a - 0.5) - 650 * Math.cos(4 * a);
    points.push({
      x: Math.cos(a) * rx,
      y: Math.sin(a) * ry,
      z: 0,
      speed: null,
    });
  }
  return points;
}

// ============================================================================
// Spline Projection Helpers
// ============================================================================

function findNearestFrameXZ(
  frames: SplineFrame3D[],
  x3d: number,
  z3d: number,
): { index: number; dist: number } {
  let bestIdx = 0;
  let bestSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < frames.length; i++) {
    const p = frames[i].pos;
    const dx = p[0] - x3d;
    const dz = p[2] - z3d;
    const sq = dx * dx + dz * dz;
    if (sq < bestSq) {
      bestSq = sq;
      bestIdx = i;
    }
  }
  return { index: bestIdx, dist: Math.sqrt(bestSq) };
}

/**
 * Projects a 3D point (x3d, z3d) onto the closed spline with sub-frame precision.
 * When `hintProgress` is provided, searches within `±windowProgress` first so figure-8
 * crossovers (Suzuka) and adjacent hairpins (Monaco) never mis-snap.
 */
export function projectPointOntoSplineXZ(
  frames: SplineFrame3D[],
  x3d: number,
  z3d: number,
  hintProgress: number | null = null,
  windowProgress = 0.1,
  maxHintSnapDist = 85,
): { progress: number; frameIndex: number; dist: number } {
  const n = frames.length;
  let bestIdx = 0;
  let bestSq = Number.POSITIVE_INFINITY;

  if (hintProgress != null) {
    const centerIdx = Math.round(wrap01(hintProgress) * n) % n;
    const halfSpan = Math.max(4, Math.ceil(windowProgress * n));
    for (let offset = -halfSpan; offset <= halfSpan; offset++) {
      const idx = (((centerIdx + offset) % n) + n) % n;
      const p = frames[idx].pos;
      const dx = p[0] - x3d;
      const dz = p[2] - z3d;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        bestIdx = idx;
      }
    }
    if (Math.sqrt(bestSq) > maxHintSnapDist) {
      const globalBest = findNearestFrameXZ(frames, x3d, z3d);
      bestIdx = globalBest.index;
      bestSq = globalBest.dist * globalBest.dist;
    }
  } else {
    const globalBest = findNearestFrameXZ(frames, x3d, z3d);
    bestIdx = globalBest.index;
    bestSq = globalBest.dist * globalBest.dist;
  }

  // Refine sub-segment projection onto [bestIdx - 1, bestIdx] and [bestIdx, bestIdx + 1]
  const prevIdx = (bestIdx - 1 + n) % n;
  const nextIdx = (bestIdx + 1) % n;
  const pPrev = frames[prevIdx].pos;
  const pCurr = frames[bestIdx].pos;
  const pNext = frames[nextIdx].pos;

  const projectSeg = (ax: number, az: number, bx: number, bz: number) => {
    const abx = bx - ax;
    const abz = bz - az;
    const abSq = abx * abx + abz * abz;
    if (abSq < 1e-8) return { t: 0, sq: (x3d - ax) ** 2 + (z3d - az) ** 2 };
    const t = clamp(((x3d - ax) * abx + (z3d - az) * abz) / abSq, 0, 1);
    const px = ax + abx * t;
    const pz = az + abz * t;
    return { t, sq: (x3d - px) ** 2 + (z3d - pz) ** 2 };
  };

  const sBefore = projectSeg(pPrev[0], pPrev[2], pCurr[0], pCurr[2]);
  const sAfter = projectSeg(pCurr[0], pCurr[2], pNext[0], pNext[2]);

  let refinedProgress: number;
  let refinedSq: number;
  if (sBefore.sq < sAfter.sq) {
    refinedProgress = wrap01((prevIdx + sBefore.t) / n);
    refinedSq = sBefore.sq;
  } else {
    refinedProgress = wrap01((bestIdx + sAfter.t) / n);
    refinedSq = sAfter.sq;
  }

  return {
    progress: refinedProgress,
    frameIndex: bestIdx,
    dist: Math.sqrt(refinedSq),
  };
}

function isProgressInZone(progress: number, zone: StraightZone3D): boolean {
  const u = wrap01(progress);
  const s = wrap01(zone.startProgress);
  const e = wrap01(zone.endProgress);
  if (s <= e) {
    return u >= s && u <= e;
  }
  // Wrap-around zone spanning across Start/Finish line
  return u >= s || u <= e;
}

// ============================================================================
// Core Circuit & Driver Telemetry Builder
// ============================================================================

/** Steeply banked corners: [corner number, banking in degrees]. The telemetry has no roll, so the real values are listed here. */
const BANKED_CORNERS: Record<string, Array<[number, number]>> = {
  zandvoort: [[3, 18], [14, 18]], // Hugenholtzbocht and the final Arie Luyendyk bend
  "mexico-city": [[17, 10]], // Peralta, the banked last corner into the Foro Sol stadium (about 10 deg, approximate)
  monza: [[11, 4]], // Curva Parabolica, slight banking (approximate)
};

/** Rolls the frames of each listed corner toward the inside, along the stretch where the lap actually curves. */
function applyBanking(frames: SplineFrame3D[], corners: CircuitCorner3D[], circuitId: string): void {
  const list = BANKED_CORNERS[circuitId];
  if (!list) return;
  const n = frames.length, w = new Float32Array(n);
  for (const [num, deg] of list) {
    const c = corners.find((k) => k.number === num && !k.letter) ?? corners.find((k) => k.number === num);
    if (!c) continue;
    const mid = Math.round(wrap01(c.progress) * n) % n, dir = Math.sign(frames[mid].curvature) || 1;
    const on = (i: number) => frames[(i + n) % n].curvature * dir > 0.0025;
    let a = mid, b = mid;
    while (a > mid - 45 && on(a - 1)) a--;
    while (b < mid + 45 && on(b + 1)) b++;
    for (let i = a; i <= b; i++) w[(i + n) % n] += dir * deg * (Math.PI / 180);
  }
  const bank = smoothCyclicGaussian(Array.from(w), 5, 2.5);
  frames.forEach((f, i) => { if (Math.abs(bank[i]) > 1e-3) f.bank = bank[i]; });
}

/**
 * Where two parts of a lap share one avenue (Baku: both ways along Neftchilar, 9.5 m from line to line), the driven lines lie closer than two roads are wide.
 * Moves both apart, evenly, until a wall fits between them. Crossings, bridges and circuits without such a stretch stay as they are.
 */
function keepRoadsApart(pts: THREE.Vector3[], halfWidthM: number): void {
  const n = pts.length, apart = 2 * halfWidthM + 3, dir = pts.map((_, i) => new THREE.Vector3().subVectors(pts[(i + 1) % n], pts[(i + n - 1) % n]).setY(0).normalize());
  const push = pts.map((p, i) => {
    let near = apart, move = 0;
    pts.forEach((q, j) => {
      const along = Math.abs(i - j), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near && Math.min(along, n - along) > 8 && Math.abs(q.y - p.y) < 3 && Math.abs(dir[i].dot(dir[j])) > 0.9) {
        near = d;
        move = ((d - apart) / 2) * (Math.sign(dz * dir[i].x - dx * dir[i].z) || 1); // metres to the right, away from the other road
      }
    });
    return move;
  });
  if (!push.some(Boolean)) return;
  const held = push.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].map((k) => push[(i + k + n) % n]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)));
  smoothCyclicGaussian(held, 3, 1.6).forEach((m, i) => { pts[i].x -= dir[i].z * m; pts[i].z += dir[i].x * m; });
}

export function buildNightFlightData({ raceDetail, lapsBundle, cornersRaw, pole }: BuildNightFlightDataArgs): {
  circuit: BuiltCircuit3D;
  poleLap: NightFlightDriverLap | null;
} {
  // 1. Choose primary path geometry (prefer pole telemetry; fallback to TrackX/TrackY)
  const extracted = pole ? extractRawPathFromTelemetry(pole.payload) : null;
  const primaryDriver = extracted && extracted.points.length >= 24 ? pole : null;
  let rawPath: RawPathPoint[] = primaryDriver && extracted ? extracted.points : [];
  let hasElevation = primaryDriver && extracted ? extracted.hasElevation : false;

  if (rawPath.length < 24) {
    const trackFallback = extractRawPathFromCorners(cornersRaw);
    if (trackFallback.length >= 20) {
      rawPath = trackFallback;
      hasElevation = false;
    } else {
      rawPath = buildSyntheticFallbackPath();
      hasElevation = false;
    }
  }

  // 2. Compute coordinate origin (cx, cy, minZ, scale, zScale)
  let minRawX = Number.POSITIVE_INFINITY;
  let maxRawX = Number.NEGATIVE_INFINITY;
  let minRawY = Number.POSITIVE_INFINITY;
  let maxRawY = Number.NEGATIVE_INFINITY;
  let minRawZ = Number.POSITIVE_INFINITY;
  let maxRawZ = Number.NEGATIVE_INFINITY;

  for (const pt of rawPath) {
    if (pt.x < minRawX) minRawX = pt.x;
    if (pt.x > maxRawX) maxRawX = pt.x;
    if (pt.y < minRawY) minRawY = pt.y;
    if (pt.y > maxRawY) maxRawY = pt.y;
    if (hasElevation) {
      if (pt.z < minRawZ) minRawZ = pt.z;
      if (pt.z > maxRawZ) maxRawZ = pt.z;
    }
  }

  const cx = 0.5 * (minRawX + maxRawX);
  const cy = 0.5 * (minRawY + maxRawY);
  const rawZSpan = hasElevation ? maxRawZ - minRawZ : 0;
  const minZ = hasElevation && rawZSpan > 1 ? minRawZ : 0;
  // True height wherever the circuit has any; only nearly flat ones (under ~30 m: Zandvoort, Monza) are lifted, up to 1.4x, so their slopes still read.
  // Nothing on the calendar climbs more than about 105 m, so a taller span is a bad reading.
  const spanM = Math.max(1, rawZSpan * DECIMETER_TO_METER);
  const zScale = hasElevation && rawZSpan > 1 ? DECIMETER_TO_METER * Math.min(clamp(30 / spanM, 1, 1.4), 130 / spanM) : 0;

  // Transform raw path into Three.js right-handed Y-up meters
  const transformedRaw: THREE.Vector3[] = rawPath.map(
    (p) =>
      new THREE.Vector3(
        (p.x - cx) * DECIMETER_TO_METER,
        zScale > 0 ? (p.z - minZ) * zScale : 0,
        -(p.y - cy) * DECIMETER_TO_METER,
      ),
  );

  // Deduplicate near-identical consecutive points to avoid micro-kinks at slow hairpins
  const dedupePoints = (pts: THREE.Vector3[], minDistM: number): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    for (const p of pts) {
      const prev = out[out.length - 1], before = out[out.length - 2], step = prev ? prev.distanceTo(p) : Infinity;
      // Nobody turns round on a lap: a position a few metres behind the last one is GPS noise, and would fold the road over itself (Lusail 2026)
      if (before && step < 40 && (p.x - prev.x) * (prev.x - before.x) + (p.z - prev.z) * (prev.z - before.z) < 0) continue;
      if (step >= minDistM) {
        out.push(p.clone());
      }
    }
    return out;
  };

  let controlPts = dedupePoints(transformedRaw, 5.5);
  if (controlPts.length < 70) {
    controlPts = dedupePoints(transformedRaw, 2.0);
  }
  if (controlPts.length < 24) {
    controlPts = transformedRaw.map((p) => p.clone());
  }

  // Trim overlapping tail near the Start/Finish seam so closed Catmull-Rom never loops back
  if (controlPts.length > 24) {
    const startPt = controlPts[0];
    const startDir = new THREE.Vector3().subVectors(controlPts[1], startPt).normalize();
    while (controlPts.length > 24) {
      const last = controlPts[controlPts.length - 1];
      const dToStart = last.distanceTo(startPt);
      if (dToStart < 4.5) {
        controlPts.pop();
        continue;
      }
      if (dToStart < 38) {
        const rel = new THREE.Vector3().subVectors(last, startPt);
        if (rel.dot(startDir) > 1.5) {
          controlPts.pop();
          continue;
        }
      }
      break;
    }
  }

  // 3. Build closed-loop arc-length-uniform spline (N = 420 frames)
  const curve = new THREE.CatmullRomCurve3(controlPts, true, "centripetal");
  curve.arcLengthDivisions = 2400;

  const sampledPts: THREE.Vector3[] = [];
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    const u = i / SPLINE_FRAME_COUNT;
    sampledPts.push(curve.getPointAt(u));
  }

  // Gentle 1-pass cyclic XZ micro-jitter polish + cyclic Gaussian elevation smoothing (radius 6)
  const rawXArr = sampledPts.map((p) => p.x);
  const rawYArr = sampledPts.map((p) => p.y);
  const rawZArr = sampledPts.map((p) => p.z);

  const smoothX = smoothCyclicGaussian(rawXArr, 1, 0.75);
  const smoothZ = smoothCyclicGaussian(rawZArr, 1, 0.75);
  // The GPS height has single-sample spikes: a 5-frame cyclic median drops them (wider crests and dips survive), then the Gaussian rounds the slope
  const despiked = rawYArr.map((_, i) => [-2, -1, 0, 1, 2].map((k) => rawYArr[(i + k + SPLINE_FRAME_COUNT) % SPLINE_FRAME_COUNT]).sort((a, b) => a - b)[2]);
  const smoothY = zScale > 0 ? smoothCyclicGaussian(despiked, Z_SMOOTH_RADIUS, 2.5) : rawYArr;

  // Normalize smoothed elevation floor cleanly to y >= 0
  let minSmoothY = Number.POSITIVE_INFINITY;
  let maxSmoothY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    if (smoothY[i] < minSmoothY) minSmoothY = smoothY[i];
    if (smoothY[i] > maxSmoothY) maxSmoothY = smoothY[i];
  }
  const yFloorShift = Number.isFinite(minSmoothY) ? minSmoothY : 0;
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    smoothY[i] = zScale > 0 ? smoothY[i] - yFloorShift : 0;
  }

  const finalPts: THREE.Vector3[] = new Array(SPLINE_FRAME_COUNT);
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    finalPts[i] = new THREE.Vector3(smoothX[i], smoothY[i], smoothZ[i]);
  }

  if (raceDetail.race.circuitId === "baku") keepRoadsApart(finalPts, TRACK_HALF_WIDTH_M);

  // Measure cumulative arc lengths around the closed loop
  const sMetersArr = new Array<number>(SPLINE_FRAME_COUNT).fill(0);
  let totalLengthM = 0;
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    sMetersArr[i] = totalLengthM;
    const nextPt = finalPts[(i + 1) % SPLINE_FRAME_COUNT];
    totalLengthM += finalPts[i].distanceTo(nextPt);
  }
  totalLengthM = Math.max(100, totalLengthM);

  // Compute stabilized world-up-aligned frames & signed horizontal curvature (rad/m)
  const tangents: THREE.Vector3[] = new Array(SPLINE_FRAME_COUNT);
  const rights: THREE.Vector3[] = new Array(SPLINE_FRAME_COUNT);
  const ups: THREE.Vector3[] = new Array(SPLINE_FRAME_COUNT);
  const rawCurvature = new Array<number>(SPLINE_FRAME_COUNT).fill(0);

  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    const pPrev = finalPts[(i - 1 + SPLINE_FRAME_COUNT) % SPLINE_FRAME_COUNT];
    const pCurr = finalPts[i];
    const pNext = finalPts[(i + 1) % SPLINE_FRAME_COUNT];

    const tangent = new THREE.Vector3().subVectors(pNext, pPrev);
    if (tangent.lengthSq() < 1e-8) {
      tangent.set(1, 0, 0);
    } else {
      tangent.normalize();
    }

    const right = new THREE.Vector3().crossVectors(tangent, WORLD_UP);
    if (right.lengthSq() < 1e-8) {
      right.set(1, 0, 0);
    } else {
      right.normalize();
    }

    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    tangents[i] = tangent;
    rights[i] = right;
    ups[i] = up;

    // Signed horizontal curvature in XZ plane: positive = Left turn, negative = Right turn
    const dx1 = pCurr.x - pPrev.x;
    const dz1 = pCurr.z - pPrev.z;
    const dx2 = pNext.x - pCurr.x;
    const dz2 = pNext.z - pCurr.z;
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);
    if (l1 > 1e-4 && l2 > 1e-4) {
      const v1x = dx1 / l1;
      const v1z = dz1 / l1;
      const v2x = dx2 / l2;
      const v2z = dz2 / l2;
      const crossY = v1z * v2x - v1x * v2z;
      const dotXZ = v1x * v2x + v1z * v2z;
      const dTheta = Math.atan2(crossY, dotXZ);
      const ds = 0.5 * (l1 + l2);
      rawCurvature[i] = dTheta / Math.max(0.5, ds);
    }
  }

  const smoothCurvature = smoothCyclicGaussian(rawCurvature, 2, 1.15);

  // Build preliminary frames array
  const frames: SplineFrame3D[] = new Array(SPLINE_FRAME_COUNT);
  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    const p = finalPts[i];
    const t = tangents[i];
    const r = rights[i];
    const u = ups[i];
    frames[i] = {
      progress: sMetersArr[i] / totalLengthM,
      sMeters: sMetersArr[i],
      pos: [p.x, p.y, p.z],
      tangent: [t.x, t.y, t.z],
      right: [r.x, r.y, r.z],
      up: [u.x, u.y, u.z],
      sector: 1,
      curvature: smoothCurvature[i],
      speedHintKph: 200,
      isStraightZone: false,
    };
  }

  // Compute circuit XZ bounds & bounding radius
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZBound = Number.POSITIVE_INFINITY;
  let maxZBound = Number.NEGATIVE_INFINITY;
  let maxRadiusSq = 0;

  for (const f of frames) {
    const [fx, , fz] = f.pos;
    if (fx < minX) minX = fx;
    if (fx > maxX) maxX = fx;
    if (fz < minZBound) minZBound = fz;
    if (fz > maxZBound) maxZBound = fz;
    const rSq = fx * fx + fz * fz;
    if (rSq > maxRadiusSq) maxRadiusSq = rSq;
  }
  const boundsRadius = Math.max(
    120,
    Math.sqrt(maxRadiusSq),
    0.5 * Math.hypot(maxX - minX, maxZBound - minZBound),
  );

  // 4. Transform the pole telemetry into TelemetrySample3D[]
  const origin = {
    cx,
    cy,
    minZ,
    scale: DECIMETER_TO_METER,
    zScale,
  };

  const trackHalfWidthM = HALF_WIDTH_BY_CIRCUIT[raceDetail.race.circuitId] ?? TRACK_HALF_WIDTH_M;
  const primaryLap = pole ? buildDriverLap(pole, frames, totalLengthM, origin, trackHalfWidthM) : null;

  // 5. Map speedHintKph & maxSpeedKph from pole telemetry (or curvature physics fallback)
  let maxSpeedKph = 0;
  if (primaryLap && primaryLap.samples.length >= 16) {
    const speedAcc = new Array<number>(SPLINE_FRAME_COUNT).fill(0);
    const speedCnt = new Array<number>(SPLINE_FRAME_COUNT).fill(0);
    for (const s of primaryLap.samples) {
      if (s.speed > maxSpeedKph) maxSpeedKph = s.speed;
      const idx = Math.floor(wrap01(s.progress) * SPLINE_FRAME_COUNT) % SPLINE_FRAME_COUNT;
      speedAcc[idx] += s.speed;
      speedCnt[idx] += 1;
    }

    const rawFrameSpeeds = new Array<number | null>(SPLINE_FRAME_COUNT).fill(null);
    for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
      if (speedCnt[i] > 0) {
        rawFrameSpeeds[i] = speedAcc[i] / speedCnt[i];
      }
    }

    // Fill any empty frame slots by cyclic linear interpolation
    const filledSpeeds = fillCyclicNulls(rawFrameSpeeds, 200);
    const smoothedSpeeds = smoothCyclicGaussian(filledSpeeds, 2, 1.2);
    for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
      frames[i].speedHintKph = Math.round(clamp(smoothedSpeeds[i], 40, 380) * 10) / 10;
    }
  } else {
    // Curvature-based speed heuristic when no telemetry payloads exist
    const estimated = frames.map((f) => {
      const absK = Math.abs(f.curvature);
      const vMs = Math.sqrt(26 / Math.max(absK, 0.0028));
      return clamp(vMs * 3.6, 76, 326);
    });
    const smoothed = smoothCyclicGaussian(estimated, 5, 2.2);
    for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
      frames[i].speedHintKph = Math.round(smoothed[i] * 10) / 10;
      if (frames[i].speedHintKph > maxSpeedKph) maxSpeedKph = frames[i].speedHintKph;
    }
  }
  maxSpeedKph = Math.round(maxSpeedKph);

  // 6. Compute exact Sector 1 / 2 / 3 boundaries
  const sectorBoundaries = resolveSectorBoundaries(
    frames,
    cornersRaw,
    primaryDriver,
    primaryLap,
    lapsBundle,
    origin,
    boundsRadius,
  );

  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    const u = frames[i].progress;
    frames[i].sector = u < sectorBoundaries[0] ? 1 : u < sectorBoundaries[1] ? 2 : 3;
  }

  // 7. Build Corners (CircuitCorner3D[])
  const corners = buildCircuitCorners(
    frames,
    totalLengthM,
    cornersRaw,
    primaryLap,
    origin,
  );

  applyBanking(frames, corners, raceDetail.race.circuitId);

  // 8. Build Pit Lane 3D coordinates (pitLanePoints)
  const { circuitId } = raceDetail.race, knownPit = PIT_LANES[circuitId];
  const pitTrace = POOR_PIT_TRACE.has(circuitId) ? [] : buildPitLanePoints(frames, cornersRaw, origin, boundsRadius);
  const pitLanePoints = knownPit && pitTrace.length === 0 ? layPitLane(knownPit, frames, totalLengthM) : pitTrace;

  // 9. Build Straight Mode / DRS Zones & longestStraight
  const straightZones = buildStraightZones(
    frames,
    totalLengthM,
    cornersRaw,
    primaryLap,
    origin,
    boundsRadius,
  );

  for (let i = 0; i < SPLINE_FRAME_COUNT; i++) {
    frames[i].isStraightZone = straightZones.some((z) => isProgressInZone(frames[i].progress, z));
  }

  const longestStraight = computeLongestStraight(frames, totalLengthM, straightZones, corners);

  // Real-world elevation swing in meters (computed from sanitized raw Z or smoothed 3D swing)
  const elevationSwingM =
    hasElevation && rawZSpan > 1
      ? Math.round(rawZSpan * DECIMETER_TO_METER * 10) / 10
      : 0;

  const circuit: BuiltCircuit3D = {
    frames,
    totalLengthM: Math.round(totalLengthM * 10) / 10,
    trackHalfWidthM,
    tunnel: TUNNELS[raceDetail.race.circuitId],
    sectorBoundaries,
    corners,
    pitLanePoints,
    straightZones,
    longestStraight,
    elevationSwingM,
    maxSpeedKph,
    origin,
    bounds: {
      minX,
      maxX,
      minZ: minZBound,
      maxZ: maxZBound,
      radius: boundsRadius,
    },
  };

  return { circuit, poleLap: primaryLap };
}

// ============================================================================
// Driver Lap Telemetry Processing
// ============================================================================

const RUN_UP_SEC = 10;
const NO_SHIFT = { dx: 0, dz: 0 };

/** A further lap on a circuit that is already built; `shift` moves a lap from another season onto it. */
export function buildLapOnCircuit(
  input: NightFlightDriverPayloadInput, circuit: BuiltCircuit3D, reference: NightFlightDriverLap | null, shift = NO_SHIFT,
): NightFlightDriverLap {
  const lap = buildDriverLap(input, circuit.frames, circuit.totalLengthM, circuit.origin, circuit.trackHalfWidthM, shift);
  return reference ? { ...lap, samples: pinToSectors(lap, reference, circuit.frames, circuit.totalLengthM) } : lap;
}

function buildDriverLap(
  { payload, previousLap, ...entry }: NightFlightDriverPayloadInput,
  frames: SplineFrame3D[],
  totalLengthM: number,
  origin: BuiltCircuit3D["origin"],
  halfWidthM: number,
  shift = NO_SHIFT,
): NightFlightDriverLap {
  const rows = projectTelemetry(payload.tel, frames, totalLengthM, origin, shift, entry.season);
  if (rows.length < 4) return { ...entry, lapTimeSec: Math.max(1, entry.lapTimeSec || 80), samples: [], runUp: [], gearRatios: [] };

  const tStart = rows[0].timeSec;
  const rawDuration = rows[rows.length - 1].timeSec - tStart;
  const targetLapTime = entry.lapTimeSec > 1 ? entry.lapTimeSec : rawDuration > 1 ? rawDuration : 80;
  const timeScale = rawDuration > 1 ? targetLapTime / rawDuration : 1;

  // Normalize timeSec monotonically across 0..lapTimeSec
  const samples: TelemetrySample3D[] = [];
  let prevTime = -1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let tNorm = rawDuration > 1 ? (r.timeSec - tStart) * timeScale : (i / Math.max(1, rows.length - 1)) * targetLapTime;
    tNorm = clamp(tNorm, 0, targetLapTime);
    if (samples.length > 0 && tNorm <= prevTime + 1e-5) {
      tNorm = Math.min(targetLapTime, prevTime + 1e-4);
      if (tNorm <= prevTime) continue;
    }
    prevTime = tNorm;
    samples.push({ ...r, timeSec: tNorm });
  }

  const gearRatios = measureGearRatios(samples);
  const before = previousLap ? extractRunUp(previousLap.tel, samples[0], frames, totalLengthM, origin, shift, entry.season) : [];
  const driven = alignGears(smoothLapMotion([...before, ...samples], frames, totalLengthM, targetLapTime, halfWidthM), gearRatios);
  const line = driven.findIndex((s) => s.timeSec >= 0);
  return {
    ...entry,
    lapTimeSec: targetLapTime,
    samples: driven.slice(line),
    runUp: line > 0 ? driven.slice(0, line + 1) : [],
    gearRatios,
  };
}

/** The last seconds of the lap before, timed back from the line. Empty unless they run cleanly on track into this lap's start. */
export function extractRunUp(
  tel: TiTelemetryPayload["tel"], start: Pick<TelemetrySample3D, "x" | "z">,
  frames: SplineFrame3D[], totalLengthM: number, origin: BuiltCircuit3D["origin"], shift: { dx: number; dz: number }, seasonYear: number,
): TelemetrySample3D[] {
  const n = tel?.time?.length ?? 0, end = toFinite(tel?.time?.[n - 1]);
  if (end == null) return [];
  // The wait in the garage can be 10,000 samples long: cut the tail off before doing any work on it
  const from = tel.time.findIndex((t) => t >= end - RUN_UP_SEC - 0.5);
  const tail = Object.fromEntries(
    Object.entries(tel).map(([name, values]) => [name, Array.isArray(values) ? values.slice(from) : values]),
  ) as unknown as TiTelemetryPayload["tel"];
  const rows = projectTelemetry(tail, frames, totalLengthM, origin, shift, seasonYear)
    .map((r) => ({ ...r, timeSec: r.timeSec - end }));
  const last = rows[rows.length - 1];
  const isClean = rows.length >= 16 && rows[0].timeSec <= -RUN_UP_SEC
    && Math.hypot(last.x - start.x, last.z - start.z) < 60
    && rows.every((r, i) => {
      const f = frameAt(frames, totalLengthM, r.progress).pos;
      return r.speed > 15 && Math.hypot(r.x - f[0], r.z - f[2]) < 25 && (i === 0 || r.timeSec - rows[i - 1].timeSec < 1.5);
    });
  // The sample on the line belongs to the lap itself
  return isClean ? rows.filter((r) => r.timeSec < -0.02) : [];
}

export const runUpSec = (lap: NightFlightDriverLap | null): number => (lap?.runUp.length ? -lap.runUp[0].timeSec : 0);

/** Raw telemetry rows placed on the circuit, in time order; `timeSec` is still the file's own clock. */
function projectTelemetry(
  tel: TiTelemetryPayload["tel"], frames: SplineFrame3D[], totalLengthM: number,
  origin: BuiltCircuit3D["origin"], shift: { dx: number; dz: number }, seasonYear: number,
): TelemetrySample3D[] {
  const n = Math.min(tel?.x?.length ?? 0, tel?.y?.length ?? 0, tel?.time?.length ?? 0);
  if (n < 4) return [];
  const drsFlags = normalizeDrsFlags(tel.drs, seasonYear);
  const brakePct = normalizeBrakeSeries(tel.brake, n);
  // Estimate distance span for progress hint seeding (prevents Suzuka bridge jump)
  let maxDist = 0;
  for (let i = 0; i < n; i++) {
    const d = toFinite(tel.distance?.[i]);
    if (d != null && d > maxDist) maxDist = d;
  }
  const distDivisor = maxDist > 500 ? maxDist : totalLengthM;

  // Compute median XY to drop (0, 0) telemetry coordinate glitches
  const validX: number[] = [];
  const validY: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = toFinite(tel.x[i]);
    const y = toFinite(tel.y[i]);
    if (x != null && y != null) {
      validX.push(x);
      validY.push(y);
    }
  }
  validX.sort((a, b) => a - b);
  validY.sort((a, b) => a - b);
  const medX = validX.length > 0 ? validX[Math.floor(validX.length * 0.5)] : origin.cx;
  const medY = validY.length > 0 ? validY[Math.floor(validY.length * 0.5)] : origin.cy;
  const medDistFromOrigin = Math.hypot(medX, medY);

  const rows: TelemetrySample3D[] = [];
  let prevProgress: number | null = null;

  for (let i = 0; i < n; i++) {
    const rawT = toFinite(tel.time[i]);
    const rawX = toFinite(tel.x[i]);
    const rawY = toFinite(tel.y[i]);
    if (rawT == null || rawX == null || rawY == null) continue;
    if (Math.hypot(rawX, rawY) < 1e-3 && medDistFromOrigin > 500) continue;

    const x3d = (rawX - origin.cx) * origin.scale + shift.dx;
    const z3d = -(rawY - origin.cy) * origin.scale + shift.dz;

    // Seed progress hint from rel_distance, distance, or previous sample
    let hint: number | null = prevProgress;
    const relD = toFinite(tel.rel_distance?.[i]);
    if (relD != null && relD >= -0.05 && relD <= 1.05) {
      hint = wrap01(relD);
    } else {
      const dist = toFinite(tel.distance?.[i]);
      if (dist != null && distDivisor > 0) {
        hint = wrap01(dist / distDivisor);
      }
    }

    const proj = projectPointOntoSplineXZ(frames, x3d, z3d, hint, 0.08, 75);
    const speed = clamp(toFinite(tel.speed?.[i]) ?? 0, 0, 400);
    const throttle = clamp(toFinite(tel.throttle?.[i]) ?? 0, 0, 100);
    const brake = brakePct[i] ?? 0;
    const gear = clamp(Math.round(toFinite(tel.gear?.[i]) ?? 0), 0, 8);
    const rpm = clamp(Math.round(toFinite(tel.rpm?.[i]) ?? 0), 0, 15000);
    const drs = drsFlags[i] ?? false;

    rows.push({
      timeSec: rawT,
      progress: proj.progress,
      x: x3d,
      y: frames[proj.frameIndex].pos[1], // The asphalt, not the noisy GPS height, which made the car bob
      z: z3d,
      speed,
      throttle,
      brake,
      gear,
      rpm,
      drs,
      lateralM: 0,
    });
    prevProgress = proj.progress;
  }
  return rows.sort((a, b) => a.timeSec - b.timeSec);
}

/** Rpm arrives a few times a second and out of step with the gear; the ratio between rpm and speed is fixed per gear. */
export function measureGearRatios(samples: Array<Pick<TelemetrySample3D, "gear" | "rpm" | "speed">>): number[] {
  return Array.from({ length: 9 }, (_, gear) => {
    const ratios = samples.filter((s) => gear > 0 && s.gear === gear && s.speed > 40 && s.rpm > 0).map((s) => s.rpm / s.speed);
    return ratios.length < 3 ? 0 : ratios.sort((a, b) => a - b)[ratios.length >> 1];
  });
}

/** The gear channel lags by up to a second under heavy braking (8th at 200 km/h); step it to where the revs make sense. */
export function alignGears(samples: TelemetrySample3D[], gearRatios: number[]): TelemetrySample3D[] {
  const revs = (gear: number, speed: number) => (gearRatios[gear] ?? 0) * speed;
  return samples.map((s) => {
    let { gear } = s;
    if (revs(gear, s.speed) === 0) return s;
    while (revs(gear, s.speed) < 7800 && revs(gear - 1, s.speed) > 0 && revs(gear - 1, s.speed) < 12200) gear--;
    while (revs(gear, s.speed) > 12800 && revs(gear + 1, s.speed) > 8500) gear++;
    return gear === s.gear ? s : { ...s, gear };
  });
}

/** Engine speed that changes in the same instant as the gear shown on screen. */
export function crankRpm(gearRatios: number[], s: Pick<TelemetrySample3D, "gear" | "rpm" | "speed">): number {
  return (gearRatios[s.gear] ?? 0) * s.speed || s.rpm;
}

const MOTION_STEP_SEC = 0.1;

/**
 * GPS positions and their timestamps drift apart by up to a second, so replaying them as they are makes the car
 * lurch. Drive the car by its own speed trace instead and let the positions correct only the slow error.
 * A lap starts and ends on the line by definition, which also makes the gap at the flag match the lap times.
 * Samples before time 0 are the run-up: the same drive, continued backwards from the line.
 */
export function smoothLapMotion(
  samples: TelemetrySample3D[],
  frames: SplineFrame3D[],
  totalLengthM: number,
  lapTimeSec: number,
  halfWidthM = TRACK_HALF_WIDTH_M,
): TelemetrySample3D[] {
  if (samples.length < 4 || frames.length < 4) return samples;

  const measured: number[] = [signedWrapDelta(0, samples[0].progress) * totalLengthM];
  const lateral = samples.map((s, i) => {
    if (i > 0) {
      measured.push(measured[i - 1] + signedWrapDelta(samples[i - 1].progress, s.progress) * totalLengthM);
    }
    const f = frameAt(frames, totalLengthM, s.progress);
    return (s.x - f.pos[0]) * f.right[0] + (s.z - f.pos[2]) * f.right[2];
  });

  const count = Math.max(4, Math.round(lapTimeSec / MOTION_STEP_SEC));
  const step = lapTimeSec / count;
  const lead = Math.max(0, Math.floor(Math.min(RUN_UP_SEC, -samples[0].timeSec) / step)), total = lead + count;
  const rows: TelemetrySample3D[] = [], gps: number[] = [], lat: number[] = [], driven: number[] = [0];
  for (let i = 0, k = 0; i <= total; i++) {
    const t = (i - lead) * step;
    while (k < samples.length - 2 && samples[k + 1].timeSec <= t) k++;
    const a = samples[k], b = samples[k + 1];
    const w = clamp((t - a.timeSec) / Math.max(1e-6, b.timeSec - a.timeSec), 0, 1);
    const near = w < 0.5 ? a : b;
    rows.push({
      ...near, timeSec: t, speed: lerp(a.speed, b.speed, w), throttle: lerp(a.throttle, b.throttle, w),
      brake: lerp(a.brake, b.brake, w), rpm: lerp(a.rpm, b.rpm, w),
    });
    gps.push(lerp(measured[k], measured[k + 1], w));
    lat.push(lerp(lateral[k], lateral[k + 1], w));
    if (i > 0) driven.push(driven[i - 1] + ((rows[i - 1].speed + rows[i].speed) / 7.2) * step);
  }

  const atLine = driven[lead], lapM = driven[total] - atLine, scale = lapM > 1 ? totalLengthM / lapM : 1;
  const along = driven.map((d) => (d - atLine) * scale);
  const drift = smoothLinearGaussian(gps.map((g, i) => g - along[i]), 90, 35);
  const smoothLat = smoothLinearGaussian(lat, 12, 4);
  const maxLat = halfWidthM - 1.2;
  let prev = Number.NEGATIVE_INFINITY;
  return rows.map((row, i) => {
    const fromLine = clamp(Math.min(Math.abs(i - lead), total - i) / 40, 0, 1);
    prev = i === lead ? 0 : i === total ? totalLengthM : Math.max(prev, along[i] + drift[i] * fromLine);
    if (i < lead) prev = Math.min(prev, 0);
    return placeOnTrack({ ...row, lateralM: clamp(smoothLat[i], -maxLat, maxLat) }, prev, frames, totalLengthM);
  });
}

function placeOnTrack(
  sample: TelemetrySample3D, distanceM: number, frames: SplineFrame3D[], totalLengthM: number,
): TelemetrySample3D {
  const progress = wrap01(distanceM / totalLengthM), f = frameAt(frames, totalLengthM, progress);
  return {
    ...sample, progress,
    x: f.pos[0] + f.right[0] * sample.lateralM, y: f.pos[1], z: f.pos[2] + f.right[2] * sample.lateralM,
  };
}

/** Nudges a lap by a few metres so it crosses the sector lines at its official times; live gaps are then right at S1 and S2. */
export function pinToSectors(
  lap: NightFlightDriverLap, reference: NightFlightDriverLap, frames: SplineFrame3D[], totalLengthM: number,
): TelemetrySample3D[] {
  if (lap.s1Sec == null || lap.s2Sec == null || reference.s1Sec == null || reference.s2Sec == null) return lap.samples;
  const at = [0, lap.s1Sec, lap.s1Sec + lap.s2Sec, lap.lapTimeSec];
  const refAt = [reference.s1Sec, reference.s1Sec + reference.s2Sec];
  const shift = [0, ...refAt.map((t, i) =>
    signedWrapDelta(lookupLapProgressAtTime(lap.samples, at[i + 1]), lookupLapProgressAtTime(reference.samples, t)) * totalLengthM), 0];
  // Sector times that disagree with the trace by this much are wrong, not noisy
  if (!(at[1] > 0 && at[1] < at[2] && at[2] < at[3]) || shift.some((d) => Math.abs(d) > 120)) return lap.samples;
  return lap.samples.map((s, i) => {
    if (i === 0 || i === lap.samples.length - 1) return s;
    const k = s.timeSec < at[1] ? 0 : s.timeSec < at[2] ? 1 : 2;
    const ease = (1 - Math.cos((Math.PI * (s.timeSec - at[k])) / (at[k + 1] - at[k]))) / 2;
    return placeOnTrack(s, clamp(s.progress * totalLengthM + lerp(shift[k], shift[k + 1], ease), 0, totalLengthM - 0.01), frames, totalLengthM);
  });
}

/** Lap time at which a driver reaches `progress`; the difference between two drivers is the live gap. */
export function lapTimeAtProgress(lap: NightFlightDriverLap, progress: number): number {
  const s = lap.samples, u = wrap01(progress);
  if (s.length < 2) return u * lap.lapTimeSec;
  let lo = 0, hi = s.length - 1; // The last sample is the finish line, stored as progress 0
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid].progress <= u) lo = mid; else hi = mid;
  }
  const end = hi === s.length - 1 ? 1 : s[hi].progress, span = end - s[lo].progress;
  return lerp(s[lo].timeSec, s[hi].timeSec, span > 1e-9 ? clamp((u - s[lo].progress) / span, 0, 1) : 0);
}

/** Seconds `rival` is behind `lead` at evenly spaced points around the lap; negative means the rival is ahead. */
export function battleDelta(lead: NightFlightDriverLap, rival: NightFlightDriverLap, points = 120): number[] {
  return Array.from({ length: points + 1 }, (_, i) =>
    i === points
      ? rival.lapTimeSec - lead.lapTimeSec
      : lapTimeAtProgress(rival, i / points) - lapTimeAtProgress(lead, i / points));
}

/** Length of the duel strip in metres. Gaps longer than this stop at its left end; the readout still shows the true metres. */
export const GAP_STRIP_M = 500;

/** Where the car behind sits on the duel strip, in percent from the left. The car ahead is always at the right end. */
export function gapStripBehindPct(gapM: number): number {
  const d = Number.isFinite(gapM) ? Math.abs(gapM) : 0;
  return 100 - Math.min(d / GAP_STRIP_M, 1) * 100;
}

// ============================================================================
// Sector Boundaries, Corners, Pit Lane & Straight Mode Zones
// ============================================================================

function fillCyclicNulls(arr: Array<number | null>, fallback: number): number[] {
  const n = arr.length;
  const validIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (arr[i] != null) validIndices.push(i);
  }
  if (validIndices.length === 0) return new Array<number>(n).fill(fallback);

  const out = new Array<number>(n);
  for (let k = 0; k < validIndices.length; k++) {
    const i0 = validIndices[k];
    const i1 = validIndices[(k + 1) % validIndices.length];
    const v0 = arr[i0] as number;
    const v1 = arr[i1] as number;
    const span = i1 > i0 ? i1 - i0 : n - i0 + i1;
    out[i0] = v0;
    for (let step = 1; step < span; step++) {
      const idx = (i0 + step) % n;
      out[idx] = lerp(v0, v1, step / span);
    }
  }
  return out;
}

function resolveSectorBoundaries(
  frames: SplineFrame3D[],
  cornersRaw: TiCornersRaw | null,
  primaryDriver: NightFlightDriverPayloadInput | null,
  primaryLap: NightFlightDriverLap | null,
  lapsBundle: SessionLapsBundleResponse | null,
  origin: BuiltCircuit3D["origin"],
  boundsRadius: number,
): [number, number] {
  // 1. Prefer explicit cornersRaw.SectorX / SectorY projected onto spline
  if (cornersRaw?.SectorX && cornersRaw?.SectorY) {
    const count = Math.min(cornersRaw.SectorX.length, cornersRaw.SectorY.length);
    const maxSnap = Math.max(80, boundsRadius * 0.14);
    const interiorCandidates: number[] = [];

    for (let i = 0; i < count; i++) {
      const sx = toFinite(cornersRaw.SectorX[i]);
      const sy = toFinite(cornersRaw.SectorY[i]);
      if (sx == null || sy == null) continue;
      const x3d = (sx - origin.cx) * origin.scale;
      const z3d = -(sy - origin.cy) * origin.scale;
      const proj = projectPointOntoSplineXZ(frames, x3d, z3d);
      if (proj.dist <= maxSnap && proj.progress > 0.06 && proj.progress < 0.94) {
        interiorCandidates.push(proj.progress);
      }
    }

    interiorCandidates.sort((a, b) => a - b);
    // Deduplicate near-identical sector markers
    const unique: number[] = [];
    for (const p of interiorCandidates) {
      if (unique.length === 0 || p - unique[unique.length - 1] > 0.08) {
        unique.push(p);
      }
    }

    if (unique.length >= 2) {
      const p1 = clamp(unique[0], 0.12, 0.72);
      const p2 = clamp(unique[1], p1 + 0.1, 0.92);
      return [p1, p2];
    }
  }

  // 2. Fallback: pole lap s1Sec & s2Sec (projected via pole telemetry time->progress if available)
  let s1 = primaryDriver?.s1Sec ?? null;
  let s2 = primaryDriver?.s2Sec ?? null;
  let lapSec = primaryDriver?.lapTimeSec ?? primaryLap?.lapTimeSec ?? null;

  // Check lapsBundle for pole driver's sector splits if missing on input
  if ((s1 == null || s2 == null) && lapsBundle?.laps) {
    const rawLaps = lapsBundle.laps;
    const len = rawLaps.time?.length ?? 0;
    let bestLap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < len; i++) {
      const t = toFinite(rawLaps.time[i]);
      const ls1 = toFinite(rawLaps.s1?.[i]);
      const ls2 = toFinite(rawLaps.s2?.[i]);
      if (t != null && t > 30 && ls1 != null && ls1 > 5 && ls2 != null && ls2 > 5 && t < bestLap) {
        bestLap = t;
        s1 = ls1;
        s2 = ls2;
        lapSec = t;
      }
    }
  }

  if (s1 != null && s2 != null && lapSec != null && lapSec > 10 && s1 + s2 < lapSec) {
    if (primaryLap && primaryLap.samples.length >= 16) {
      const p1 = lookupLapProgressAtTime(primaryLap.samples, s1);
      const p2 = lookupLapProgressAtTime(primaryLap.samples, s1 + s2);
      if (p1 > 0.12 && p2 > p1 + 0.1 && p2 < 0.93) {
        return [p1, p2];
      }
    }
    const f1 = clamp(s1 / lapSec, 0.15, 0.65);
    const f2 = clamp((s1 + s2) / lapSec, f1 + 0.15, 0.9);
    return [f1, f2];
  }

  // 3. Clean default split
  return [0.33, 0.67];
}

export function lookupLapProgressAtTime(samples: TelemetrySample3D[], timeSec: number): number {
  const n = samples.length;
  if (n === 0) return 0;
  if (timeSec <= samples[0].timeSec) return samples[0].progress;
  if (timeSec >= samples[n - 1].timeSec) return samples[n - 1].progress;

  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].timeSec <= timeSec) lo = mid;
    else hi = mid;
  }
  const s0 = samples[lo];
  const s1 = samples[hi];
  const span = Math.max(1e-6, s1.timeSec - s0.timeSec);
  const alpha = clamp((timeSec - s0.timeSec) / span, 0, 1);
  return wrap01(s0.progress + signedWrapDelta(s0.progress, s1.progress) * alpha);
}

function buildCircuitCorners(
  frames: SplineFrame3D[],
  totalLengthM: number,
  cornersRaw: TiCornersRaw | null,
  primaryLap: NightFlightDriverLap | null,
  origin: BuiltCircuit3D["origin"],
): CircuitCorner3D[] {
  if (!cornersRaw?.CornerNumber || cornersRaw.CornerNumber.length === 0) {
    return [];
  }

  const count = cornersRaw.CornerNumber.length;
  const candidates: Array<{
    number: number;
    letter: string;
    label: string;
    progress: number;
    frameIndex: number;
    angleHint: number | null;
  }> = [];

  for (let i = 0; i < count; i++) {
    const rawNum = toFinite(cornersRaw.CornerNumber[i]);
    if (rawNum == null) continue;
    const cornerNum = Math.round(rawNum);

    const rawLetter = cornersRaw.CornerLetter?.[i];
    const letter =
      rawLetter != null &&
      String(rawLetter).trim() !== "" &&
      String(rawLetter).trim().toLowerCase() !== "none"
        ? String(rawLetter).trim().toUpperCase()
        : "";

    const rawLabel = cornersRaw.CornerLabel?.[i];
    let label = `T${cornerNum}${letter}`;
    if (
      rawLabel != null &&
      String(rawLabel).trim() !== "" &&
      String(rawLabel).trim().toLowerCase() !== "none"
    ) {
      const cleaned = String(rawLabel).trim();
      label = cleaned.toUpperCase().startsWith("T") ? cleaned : `T${cleaned}`;
    }

    const rawDist = toFinite(cornersRaw.Distance?.[i]) ?? toFinite(cornersRaw.MVDistance?.[i]);
    const distHintProgress =
      rawDist != null && totalLengthM > 0 ? wrap01(rawDist / totalLengthM) : null;

    const rawX = toFinite(cornersRaw.X?.[i]);
    const rawY = toFinite(cornersRaw.Y?.[i]);

    let progress: number;
    let frameIndex: number;

    if (rawX != null && rawY != null) {
      const x3d = (rawX - origin.cx) * origin.scale;
      const z3d = -(rawY - origin.cy) * origin.scale;
      const proj = projectPointOntoSplineXZ(frames, x3d, z3d, distHintProgress, 0.14, 90);
      progress = proj.progress;
      frameIndex = proj.frameIndex;
    } else if (distHintProgress != null) {
      progress = distHintProgress;
      frameIndex = Math.floor(progress * frames.length) % frames.length;
    } else {
      continue;
    }

    candidates.push({
      number: cornerNum,
      letter,
      label,
      progress,
      frameIndex,
      angleHint: toFinite(cornersRaw.Angle?.[i]),
    });
  }

  // Sort by progress around the lap
  candidates.sort((a, b) => a.progress - b.progress || a.number - b.number);

  // Deduplicate overlapping corner numbers/labels
  const deduped: typeof candidates = [];
  const seenKeys = new Set<string>();
  for (const c of candidates) {
    const key = `${c.number}:${c.letter}`;
    if (seenKeys.has(key)) continue;
    const prev = deduped[deduped.length - 1];
    if (prev && prev.number === c.number && Math.abs(signedWrapDelta(prev.progress, c.progress)) < 0.014) {
      continue;
    }
    seenKeys.add(key);
    deduped.push(c);
  }

  const nFrames = frames.length;

  return deduped.map((c, idx) => {
    const frame = frames[c.frameIndex];

    // Classify corner direction from local spline signed curvature (+Left / -Right / Chicane)
    let maxPos = 0;
    let maxNeg = 0;
    let localSum = 0;
    const wideRadius = 5;
    const coreRadius = 3;

    for (let k = -wideRadius; k <= wideRadius; k++) {
      const fIdx = (((c.frameIndex + k) % nFrames) + nFrames) % nFrames;
      const curv = frames[fIdx].curvature;
      if (curv > maxPos) maxPos = curv;
      if (-curv > maxNeg) maxNeg = -curv;
      if (Math.abs(k) <= coreRadius) {
        localSum += curv;
      }
    }

    let direction: "Left" | "Right" | "Chicane";
    const strongOpposite =
      maxPos > 0.0046 &&
      maxNeg > 0.0046 &&
      Math.min(maxPos, maxNeg) / Math.max(maxPos, maxNeg) > 0.48;

    if (strongOpposite) {
      direction = "Chicane";
    } else if (Math.abs(localSum) > 0.001) {
      direction = localSum >= 0 ? "Left" : "Right";
    } else if (c.angleHint != null) {
      direction = c.angleHint >= 0 ? "Left" : "Right";
    } else {
      direction = maxPos >= maxNeg ? "Left" : "Right";
    }

    // The window round the apex: up to 60 m either side, never past halfway to the neighbouring corner
    const prevCorner = deduped[(idx - 1 + deduped.length) % deduped.length];
    const nextCorner = deduped[(idx + 1) % deduped.length];
    const distPrevM =
      deduped.length > 1
        ? Math.min(60, 0.5 * forwardWrapDelta(prevCorner.progress, c.progress) * totalLengthM)
        : 55;
    const distNextM =
      deduped.length > 1
        ? Math.min(60, 0.5 * forwardWrapDelta(c.progress, nextCorner.progress) * totalLengthM)
        : 55;
    const winBack = Math.max(18, distPrevM) / totalLengthM;
    const winFwd = Math.max(18, distNextM) / totalLengthM;

    // Apex speed from pole telemetry within that window
    let apexSpeedKph: number | null = null;
    if (primaryLap && primaryLap.samples.length >= 12) {
      let minSpd = Number.POSITIVE_INFINITY;
      for (const s of primaryLap.samples) {
        const delta = signedWrapDelta(c.progress, s.progress);
        if (delta >= -winBack && delta <= winFwd && s.speed < minSpd) {
          minSpd = s.speed;
        }
      }
      if (Number.isFinite(minSpd) && minSpd > 10) {
        apexSpeedKph = Math.round(minSpd);
      }
    }
    if (apexSpeedKph == null) {
      let minHint = Number.POSITIVE_INFINITY;
      for (let k = -3; k <= 3; k++) {
        const fIdx = (((c.frameIndex + k) % nFrames) + nFrames) % nFrames;
        if (frames[fIdx].speedHintKph < minHint) minHint = frames[fIdx].speedHintKph;
      }
      apexSpeedKph = Number.isFinite(minHint) ? Math.round(minHint) : null;
    }

    // Speed of the pole lap at a metre offset from the apex; the nearest sample must be within 15 m
    const speedNear = (offsetM: number): number | null => {
      if (!primaryLap || primaryLap.samples.length < 12) return null;
      let best: TelemetrySample3D | null = null;
      let bestErr = Number.POSITIVE_INFINITY;
      for (const s of primaryLap.samples) {
        const err = Math.abs(signedWrapDelta(c.progress, s.progress) - offsetM / totalLengthM);
        if (err < bestErr) { bestErr = err; best = s; }
      }
      return best && bestErr * totalLengthM <= 15 ? Math.round(best.speed) : null;
    };

    return {
      number: c.number,
      letter: c.letter,
      label: c.label,
      progress: c.progress,
      // shortcut: the exit is the far edge of the apex window (up to 60 m after the apex), not a measured exit, upgrade when the exit is read from the speed trace
      exitProgress: c.progress + winFwd, // Past 1 when the exit lies over the line, which then never shows within its own lap
      distanceM: Math.round(c.progress * totalLengthM),
      x: frame.pos[0],
      y: frame.pos[1],
      z: frame.pos[2],
      direction,
      apexSpeedKph,
      entrySpeedKph: speedNear(-25),
      exitSpeedKph: speedNear(25),
    };
  });
}

function layPitLane(path: Array<[s: number, lat: number]>, frames: SplineFrame3D[], totalLengthM: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let s = path[0][0], k = 1; s <= path[path.length - 1][0]; s += 6) {
    while (path[k][0] < s) k++;
    const [a, b] = [path[k - 1], path[k]], t = (s - a[0]) / (b[0] - a[0]), lat = lerp(a[1], b[1], t * t * (3 - 2 * t)), f = frameAt(frames, totalLengthM, wrap01(s / totalLengthM));
    out.push([f.pos[0] + f.right[0] * lat, f.pos[1], f.pos[2] + f.right[2] * lat]);
  }
  return out;
}

function buildPitLanePoints(
  frames: SplineFrame3D[],
  cornersRaw: TiCornersRaw | null,
  origin: BuiltCircuit3D["origin"],
  boundsRadius: number,
): Array<[number, number, number]> {
  if (!cornersRaw?.PitLaneX || !cornersRaw?.PitLaneY) return [];
  const count = Math.min(cornersRaw.PitLaneX.length, cornersRaw.PitLaneY.length);
  if (count < 3) return [];

  const maxValidRadius = boundsRadius * 2.5;
  const rawPts: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < count; i++) {
    const px = toFinite(cornersRaw.PitLaneX[i]);
    const py = toFinite(cornersRaw.PitLaneY[i]);
    if (px == null || py == null) continue;

    const x3d = (px - origin.cx) * origin.scale;
    const z3d = -(py - origin.cy) * origin.scale;
    if (Math.hypot(x3d, z3d) > maxValidRadius) continue;

    const prev = rawPts[rawPts.length - 1];
    if (prev && Math.hypot(x3d - prev.x, z3d - prev.z) < 2.0) continue;

    const nearest = findNearestFrameXZ(frames, x3d, z3d);
    const y3d = frames[nearest.index].pos[1];
    rawPts.push({ x: x3d, y: y3d, z: z3d });
  }

  if (rawPts.length < 3) return [];

  const smoothedY = smoothLinearGaussian(
    rawPts.map((p) => p.y),
    3,
    1.6,
  );

  return rawPts.map((p, i) => [p.x, smoothedY[i], p.z]);
}

function buildStraightZones(
  frames: SplineFrame3D[],
  totalLengthM: number,
  cornersRaw: TiCornersRaw | null,
  primaryLap: NightFlightDriverLap | null,
  origin: BuiltCircuit3D["origin"],
  boundsRadius: number,
): StraightZone3D[] {
  const zones: StraightZone3D[] = [];

  // 1. Primary: Official 2026 Straight Mode coordinates from cornersRaw
  if (
    cornersRaw?.StraightModeStartX &&
    cornersRaw?.StraightModeStartY &&
    cornersRaw?.StraightModeEndX &&
    cornersRaw?.StraightModeEndY
  ) {
    const count = Math.min(
      cornersRaw.StraightModeStartX.length,
      cornersRaw.StraightModeStartY.length,
      cornersRaw.StraightModeEndX.length,
      cornersRaw.StraightModeEndY.length,
    );
    const maxSnap = Math.max(90, boundsRadius * 0.14);

    for (let i = 0; i < count; i++) {
      const sx = toFinite(cornersRaw.StraightModeStartX[i]);
      const sy = toFinite(cornersRaw.StraightModeStartY[i]);
      const ex = toFinite(cornersRaw.StraightModeEndX[i]);
      const ey = toFinite(cornersRaw.StraightModeEndY[i]);
      if (sx == null || sy == null || ex == null || ey == null) continue;

      const startProj = projectPointOntoSplineXZ(
        frames,
        (sx - origin.cx) * origin.scale,
        -(sy - origin.cy) * origin.scale,
      );
      const endProj = projectPointOntoSplineXZ(
        frames,
        (ex - origin.cx) * origin.scale,
        -(ey - origin.cy) * origin.scale,
      );
      if (startProj.dist > maxSnap || endProj.dist > maxSnap) continue;

      const deltaU = forwardWrapDelta(startProj.progress, endProj.progress);
      const lengthM = deltaU * totalLengthM;
      if (lengthM >= 110 && lengthM <= totalLengthM * 0.48) {
        const zoneId = Math.round(
          toFinite(cornersRaw.StraightModeZoneNumber?.[i]) ?? zones.length + 1,
        );
        zones.push({
          id: zoneId,
          startProgress: startProj.progress,
          endProgress: endProj.progress,
          lengthM: Math.round(lengthM),
        });
      }
    }
  }

  if (zones.length > 0) {
    return zones.sort((a, b) => a.startProgress - b.startProgress);
  }

  // 2. Fallback: Contiguous DRS-active segments from pole telemetry
  if (primaryLap && primaryLap.samples.length >= 20) {
    const activeFlags = new Array<boolean>(frames.length).fill(false);
    for (const s of primaryLap.samples) {
      if (s.drs) {
        const idx = Math.floor(wrap01(s.progress) * frames.length) % frames.length;
        activeFlags[idx] = true;
      }
    }

    // Bridge tiny 1-2 frame dropouts inside a DRS straight
    const bridged = activeFlags.slice();
    for (let i = 0; i < frames.length; i++) {
      if (!bridged[i]) {
        const prev = activeFlags[(i - 1 + frames.length) % frames.length];
        const next = activeFlags[(i + 1) % frames.length];
        if (prev && next) bridged[i] = true;
      }
    }

    const drsRuns = extractCyclicTrueRuns(bridged);
    for (const run of drsRuns) {
      const startProgress = frames[run.startIdx].progress;
      const endProgress = frames[run.endIdx].progress;
      const lengthM = forwardWrapDelta(startProgress, endProgress) * totalLengthM;
      if (lengthM >= 150 && lengthM <= totalLengthM * 0.45) {
        zones.push({
          id: zones.length + 1,
          startProgress,
          endProgress,
          lengthM: Math.round(lengthM),
        });
      }
    }
  }

  if (zones.length > 0) {
    return zones.sort((a, b) => a.startProgress - b.startProgress);
  }

  // 3. Fallback: High-speed straights (> 280 km/h and > 320m)
  const highSpeedFlags = frames.map(
    (f) => f.speedHintKph >= 280 && Math.abs(f.curvature) < 0.0038,
  );
  const fastRuns = extractCyclicTrueRuns(highSpeedFlags);
  for (const run of fastRuns) {
    const startProgress = frames[run.startIdx].progress;
    const endProgress = frames[run.endIdx].progress;
    const lengthM = forwardWrapDelta(startProgress, endProgress) * totalLengthM;
    if (lengthM >= 320) {
      zones.push({
        id: zones.length + 1,
        startProgress,
        endProgress,
        lengthM: Math.round(lengthM),
      });
    }
  }

  return zones.sort((a, b) => a.startProgress - b.startProgress);
}

function extractCyclicTrueRuns(flags: boolean[]): Array<{ startIdx: number; endIdx: number }> {
  const n = flags.length;
  if (n === 0) return [];

  let firstFalse = -1;
  for (let i = 0; i < n; i++) {
    if (!flags[i]) {
      firstFalse = i;
      break;
    }
  }
  if (firstFalse === -1) {
    return [{ startIdx: 0, endIdx: n - 1 }];
  }

  const runs: Array<{ startIdx: number; endIdx: number }> = [];
  let inRun = false;
  let runStart = 0;

  for (let step = 1; step <= n; step++) {
    const idx = (firstFalse + step) % n;
    if (flags[idx] && !inRun) {
      inRun = true;
      runStart = idx;
    } else if (!flags[idx] && inRun) {
      inRun = false;
      const runEnd = (idx - 1 + n) % n;
      runs.push({ startIdx: runStart, endIdx: runEnd });
    }
  }
  return runs;
}

function computeLongestStraight(
  frames: SplineFrame3D[],
  totalLengthM: number,
  straightZones: StraightZone3D[],
  corners: CircuitCorner3D[],
): { lengthM: number; label: string } {
  // Detect physical low-curvature straight runs across the closed loop
  const lowCurvFlags = frames.map((f) => Math.abs(f.curvature) < 0.0028);
  const runs = extractCyclicTrueRuns(lowCurvFlags);

  let bestStart = 0;
  let bestEnd = 0.12;
  let bestLen = 0;

  for (const run of runs) {
    const sp = frames[run.startIdx].progress;
    const ep = frames[run.endIdx].progress;
    const len = forwardWrapDelta(sp, ep) * totalLengthM;
    if (len > bestLen) {
      bestLen = len;
      bestStart = sp;
      bestEnd = ep;
    }
  }

  // Also check explicit straight zones in case a slight kink split a famous flat-out straight
  for (const z of straightZones) {
    if (z.lengthM > bestLen) {
      bestLen = z.lengthM;
      bestStart = z.startProgress;
      bestEnd = z.endProgress;
    }
  }

  const lengthM = Math.round(bestLen);
  const crossesStartFinish = bestStart > bestEnd || bestStart < 0.03 || bestEnd > 0.97;

  if (crossesStartFinish) {
    return { lengthM, label: "Main Straight" };
  }

  if (corners.length >= 2) {
    // Find last corner before/near bestStart and first corner near/after bestEnd
    let startCorner = corners[corners.length - 1];
    for (let i = 0; i < corners.length; i++) {
      if (corners[i].progress <= bestStart + 0.035) {
        startCorner = corners[i];
      } else {
        break;
      }
    }

    let endCorner = corners[0];
    for (let i = 0; i < corners.length; i++) {
      if (corners[i].progress >= bestEnd - 0.035) {
        endCorner = corners[i];
        break;
      }
    }

    if (startCorner.label !== endCorner.label) {
      return { lengthM, label: `${startCorner.label} → ${endCorner.label}` };
    }
  }

  return { lengthM, label: "Main Straight" };
}

// ============================================================================
// Fast O(log N) Runtime Lookup Helpers
// ============================================================================

/**
 * Samples an interpolated `SplineFrame3D` at any normalized progress `0..1` in O(log N).
 */
export function sampleFrameAtProgress(circuit: BuiltCircuit3D, progress: number): SplineFrame3D {
  return frameAt(circuit.frames, circuit.totalLengthM, progress);
}

function frameAt(frames: SplineFrame3D[], totalLengthM: number, progress: number): SplineFrame3D {
  const n = frames.length;
  if (n === 0) {
    return {
      progress: 0,
      sMeters: 0,
      pos: [0, 0, 0],
      tangent: [1, 0, 0],
      right: [0, 0, 1],
      up: [0, 1, 0],
      sector: 1,
      curvature: 0,
      speedHintKph: 200,
      isStraightZone: false,
    };
  }
  if (n === 1) return frames[0];

  const u = wrap01(progress);

  // Binary search for largest index i0 with frames[i0].progress <= u
  let lo = 0;
  let hi = n - 1;
  if (u < frames[0].progress) {
    lo = n - 1;
  } else {
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (frames[mid].progress <= u) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
  }

  const i0 = lo;
  const i1 = (i0 + 1) % n;
  const f0 = frames[i0];
  const f1 = frames[i1];

  const segSpan = forwardWrapDelta(f0.progress, f1.progress);
  const alpha = segSpan > 1e-7 ? clamp(forwardWrapDelta(f0.progress, u) / segSpan, 0, 1) : 0;

  // Same Catmull-Rom curve the tarmac mesh is built from; straight chords would make the car twitch at every frame
  const before = frames[(i0 - 1 + n) % n].pos, after = frames[(i1 + 1) % n].pos;
  const [px, py, pz] = ([0, 1, 2] as const).map((a) => catmullRom(before[a], f0.pos[a], f1.pos[a], after[a], alpha));

  // Interpolate & re-orthonormalize basis vectors
  let tx = lerp(f0.tangent[0], f1.tangent[0], alpha);
  let ty = lerp(f0.tangent[1], f1.tangent[1], alpha);
  let tz = lerp(f0.tangent[2], f1.tangent[2], alpha);
  const tLen = Math.hypot(tx, ty, tz) || 1;
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  // right = normalize(cross(tangent, worldUp(0,1,0))) = normalize(-tz, 0, tx)
  let rx = -tz;
  let ry = 0;
  let rz = tx;
  const rLen = Math.hypot(rx, rz);
  if (rLen > 1e-6) {
    rx /= rLen;
    rz /= rLen;
  } else {
    rx = f0.right[0];
    ry = f0.right[1];
    rz = f0.right[2];
  }

  // Banked corners: roll right and up about the tangent
  const bank = lerp(f0.bank ?? 0, f1.bank ?? 0, alpha);
  if (bank) {
    // up first (right x tangent for the flat right), then both turn by the bank angle
    const fux = ry * tz - rz * ty, fuy = rz * tx - rx * tz, fuz = rx * ty - ry * tx, c = Math.cos(bank), s = Math.sin(bank);
    const nrx = rx * c + fux * s, nry = ry * c + fuy * s, nrz = rz * c + fuz * s;
    rx = nrx; ry = nry; rz = nrz;
  }

  // up = cross(right, tangent)
  let ux = ry * tz - rz * ty;
  let uy = rz * tx - rx * tz;
  let uz = rx * ty - ry * tx;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;

  const nearest = alpha < 0.5 ? f0 : f1;
  const s1Meters = i1 === 0 ? totalLengthM : f1.sMeters;

  return {
    progress: u,
    sMeters: lerp(f0.sMeters, s1Meters, alpha),
    pos: [px, py, pz],
    tangent: [tx, ty, tz],
    right: [rx, ry, rz],
    up: [ux, uy, uz],
    ...(bank ? { bank } : {}),
    sector: nearest.sector,
    curvature: lerp(f0.curvature, f1.curvature, alpha),
    speedHintKph: lerp(f0.speedHintKph, f1.speedHintKph, alpha),
    isStraightZone: nearest.isStraightZone,
  };
}

/**
 * Samples an interpolated driver telemetry state & 3D track orientation frame at `timeSec` in O(log N).
 */
export function sampleDriverAtTime(
  lap: NightFlightDriverLap,
  timeSec: number,
  circuit: BuiltCircuit3D,
): SampledDriverState3D {
  const samples = timeSec < 0 && lap.runUp.length > 1 ? lap.runUp : lap.samples;
  const n = samples.length;

  if (n === 0) {
    const f = sampleFrameAtProgress(circuit, 0);
    return {
      timeSec: 0,
      progress: f.progress,
      x: f.pos[0],
      y: f.pos[1],
      z: f.pos[2],
      speed: f.speedHintKph,
      throttle: 100,
      brake: 0,
      gear: 6,
      rpm: 11200,
      drs: false,
      lateralM: 0,
      tangent: f.tangent,
      right: f.right,
      up: f.up,
      sector: f.sector,
      curvature: f.curvature,
    };
  }

  const lapLen =
    lap.lapTimeSec > 0
      ? lap.lapTimeSec
      : Math.max(1e-3, samples[n - 1].timeSec);

  // Before the line time runs back into the run-up; past the flag it wraps for continuous playback
  const t = timeSec <= lapLen ? Math.max(samples[0].timeSec, timeSec) : timeSec % lapLen;

  if (n === 1 || t <= samples[0].timeSec) {
    const s = samples[0];
    const f = sampleFrameAtProgress(circuit, s.progress);
    return {
      ...s,
      timeSec: t,
      tangent: f.tangent,
      right: f.right,
      up: f.up,
      sector: f.sector,
      curvature: f.curvature,
    };
  }

  if (t >= samples[n - 1].timeSec) {
    const s = samples[n - 1];
    const f = sampleFrameAtProgress(circuit, s.progress);
    return {
      ...s,
      timeSec: t,
      tangent: f.tangent,
      right: f.right,
      up: f.up,
      sector: f.sector,
      curvature: f.curvature,
    };
  }

  // Binary search for bracketing samples [lo, hi]
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].timeSec <= t) lo = mid;
    else hi = mid;
  }

  const s0 = samples[lo];
  const s1 = samples[hi];
  const dt = Math.max(1e-6, s1.timeSec - s0.timeSec);
  const alpha = clamp((t - s0.timeSec) / dt, 0, 1);

  // Samples are evenly spaced in time, so a cubic through four of them keeps speed changes free of steps
  const ahead = signedWrapDelta(s0.progress, s1.progress);
  const before = lo > 0 ? -signedWrapDelta(samples[lo - 1].progress, s0.progress) : -ahead;
  const after = hi < n - 1 ? ahead + signedWrapDelta(s1.progress, samples[hi + 1].progress) : ahead * 2;
  const progress = wrap01(s0.progress + catmullRom(before, 0, ahead, after, alpha));
  const frame = sampleFrameAtProgress(circuit, progress);
  const lateralM = lerp(s0.lateralM, s1.lateralM, alpha);
  const nearestSample = alpha < 0.5 ? s0 : s1;

  return {
    timeSec: t,
    progress,
    x: frame.pos[0] + frame.right[0] * lateralM,
    y: frame.pos[1] + frame.right[1] * lateralM,
    z: frame.pos[2] + frame.right[2] * lateralM,
    lateralM,
    speed: lerp(s0.speed, s1.speed, alpha),
    throttle: lerp(s0.throttle, s1.throttle, alpha),
    brake: lerp(s0.brake, s1.brake, alpha),
    gear: nearestSample.gear,
    rpm: lerp(s0.rpm, s1.rpm, alpha),
    drs: nearestSample.drs,
    tangent: frame.tangent,
    right: frame.right,
    up: frame.up,
    sector: frame.sector,
    curvature: frame.curvature,
  };
}

/**
 * Finds the next upcoming corner ahead of `progress` along the closed circuit in O(log N).
 */
export function findNextCorner(
  circuit: BuiltCircuit3D,
  progress: number,
): NightFlightFrameSnapshot["nextCorner"] {
  const corners = circuit.corners;
  const n = corners.length;
  if (n === 0) return null;

  const u = wrap01(progress);

  // Binary search for first corner strictly ahead of u (+ tiny epsilon)
  let lo = 0;
  let hi = n;
  const targetU = u + 1e-4;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (corners[mid].progress <= targetU) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const next = lo < n ? corners[lo] : corners[0];
  const deltaU = forwardWrapDelta(u, next.progress);
  const distanceM = Math.round(deltaU * circuit.totalLengthM);

  return {
    number: next.number,
    label: next.label,
    direction: next.direction,
    distanceM,
  };
}
