import { findBrakingPoint, type BrakingPoint } from "./nightflight-brake";
import type { BuiltCircuit3D, CircuitCorner3D, SplineFrame3D, TelemetrySample3D } from "./nightflight-types";

/** Circuits that have a guided tour. Monaco first; the tour picks its corners from the data, not from a list. */
const TOUR_CIRCUIT_IDS: ReadonlySet<string> = new Set(["monaco"]);
/** How far before the apex the camera waits, in metres along the lap. */
const APPROACH_M = 80;
/** Camera height above the road at the approach. */
const CAMERA_HEIGHT_M = 14;
/** Seconds the camera takes to fly from one stop to the next. */
const FLIGHT_SEC = 4;

export type TourReason = "first" | "slowest" | "braking";

export interface TourStop {
  key: string;
  label: string;
  /** Apex position as a fraction of the lap, for the brake challenge. */
  progress: number;
  direction: CircuitCorner3D["direction"];
  apexSpeedKph: number | null;
  entrySpeedKph: number | null;
  exitSpeedKph: number | null;
  /** Why the corner is on the tour; the page turns it into words. */
  reason: TourReason;
  /** Where the lap on screen first brakes for this corner; null when the lap has no braking zone or no samples. */
  brakingPoint: BrakingPoint | null;
  camera: [number, number, number];
  target: [number, number, number];
  flightSec: number;
}

/** The road frame at `sM` metres along the lap. The lap is closed, so the distance wraps around. */
function frameAt(frames: SplineFrame3D[], totalLengthM: number, sM: number): SplineFrame3D {
  const s = ((sM % totalLengthM) + totalLengthM) % totalLengthM;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid].sMeters <= s) lo = mid;
    else hi = mid - 1;
  }
  return frames[lo];
}

function stopFor(corner: CircuitCorner3D, reason: TourReason, circuit: BuiltCircuit3D, samples: TelemetrySample3D[] | null): TourStop {
  const total = circuit.totalLengthM;
  const sApex = corner.progress * total;
  const approach = frameAt(circuit.frames, total, sApex - APPROACH_M);
  const camera: [number, number, number] = [
    approach.pos[0] + approach.up[0] * CAMERA_HEIGHT_M,
    approach.pos[1] + approach.up[1] * CAMERA_HEIGHT_M,
    approach.pos[2] + approach.up[2] * CAMERA_HEIGHT_M,
  ];
  return {
    key: `${corner.number}${corner.letter}`,
    label: corner.label,
    progress: corner.progress,
    direction: corner.direction,
    apexSpeedKph: corner.apexSpeedKph,
    entrySpeedKph: corner.entrySpeedKph,
    exitSpeedKph: corner.exitSpeedKph,
    reason,
    brakingPoint: samples ? findBrakingPoint(samples, corner.progress, total) : null,
    camera,
    target: [corner.x, corner.y, corner.z],
    flightSec: FLIGHT_SEC,
  };
}

/**
 * Three corners in driving order: the first corner after the line, the slowest apex and the biggest drop from entry to apex.
 * The braking pick uses the entry-to-apex drop, not the apex alone: a fast apex on a straight has no braking and is not a corner worth a stop.
 * Empty for circuits without a tour. Fewer than three when the data does not give three different corners.
 * `samples` is the lap on screen; with it each stop gets its braking point, without it none does.
 */
export function buildCircuitTour(circuit: BuiltCircuit3D, circuitId: string, samples: TelemetrySample3D[] | null = null): TourStop[] {
  if (!TOUR_CIRCUIT_IDS.has(circuitId) || circuit.corners.length === 0) return [];
  const picks: Array<{ corner: CircuitCorner3D; reason: TourReason }> = [];
  const taken = new Set<CircuitCorner3D>();
  const pick = (corner: CircuitCorner3D | undefined, reason: TourReason) => {
    if (!corner || taken.has(corner)) return;
    taken.add(corner);
    picks.push({ corner, reason });
  };

  const byProgress = [...circuit.corners].sort((a, b) => a.progress - b.progress);
  pick(byProgress[0], "first");

  const timed = circuit.corners.filter((c) => c.apexSpeedKph != null && !taken.has(c));
  const slowest = timed.reduce<CircuitCorner3D | undefined>((best, c) => (!best || c.apexSpeedKph! < best.apexSpeedKph! ? c : best), undefined);
  pick(slowest, "slowest");

  const drop = (c: CircuitCorner3D) => c.entrySpeedKph! - c.apexSpeedKph!;
  const braking = circuit.corners
    .filter((c) => c.entrySpeedKph != null && c.apexSpeedKph != null && drop(c) > 0 && !taken.has(c))
    .reduce<CircuitCorner3D | undefined>((best, c) => (!best || drop(c) > drop(best) ? c : best), undefined);
  pick(braking, "braking");

  return picks
    .sort((a, b) => a.corner.progress - b.corner.progress)
    .map(({ corner, reason }) => stopFor(corner, reason, circuit, samples));
}
