import type { TelemetrySample3D } from "./nightflight-types";

/** The guess strip covers this many metres before the apex. A braking point farther out is off the scale and counts as no usable data. */
export const BRAKE_WINDOW_M = 300;
/** A guess this close to the real point (either side) counts as on target. */
export const BRAKE_CLOSE_M = 20;
/** Brake channel value from which a sample counts as braking (0..100; the source often gives only 0 or 100). */
const BRAKE_ON = 50;
/** The braking zone must shed at least this much speed, or the corner has no braking point worth guessing. */
const MIN_DROP_KPH = 20;
/** The samples around the onset may be this far apart. Wider and the onset could be anywhere in the gap. */
const MAX_GAP_M = 30;

export interface BrakingPoint {
  /** Metres before the apex, along the lap, where the brake first goes on. */
  distanceM: number;
  /** Lap time of that sample, for the replay. */
  timeSec: number;
  speedKph: number;
}

/**
 * Where one lap first brakes for the corner at `apexProgress`: the main braking zone (biggest speed loss) in the 300 m before the apex.
 * Null means the data cannot say, never zero: no brake channel on the lap (the loader fills a missing channel with 0), no braking zone
 * in the window, a zone that starts before the window, or samples too far apart at the onset.
 */
export function findBrakingPoint(samples: TelemetrySample3D[], apexProgress: number, totalLengthM: number): BrakingPoint | null {
  if (!samples.some((s) => s.brake >= BRAKE_ON)) return null;
  const before = (s: TelemetrySample3D) => (((apexProgress - s.progress) % 1) + 1) % 1 * totalLengthM;
  // Window plus one sample on each side of the zone, travelling toward the apex (farthest first)
  const run = samples
    .map((s) => ({ s, d: before(s) }))
    .filter((p) => p.d <= BRAKE_WINDOW_M)
    .sort((a, b) => b.d - a.d);

  let best: { onset: number; drop: number } | null = null;
  for (let i = 0; i < run.length; i++) {
    if (run[i].s.brake < BRAKE_ON || (i > 0 && run[i - 1].s.brake >= BRAKE_ON)) continue;
    let end = i;
    while (end + 1 < run.length && run[end + 1].s.brake >= BRAKE_ON) end++;
    const slowest = Math.min(...run.slice(i, end + 1).map((p) => p.s.speed));
    const drop = run[i].s.speed - slowest;
    if (drop >= MIN_DROP_KPH && (!best || drop > best.drop)) best = { onset: i, drop };
  }
  // No sample before the onset means the zone began outside the window
  if (!best || best.onset === 0) return null;
  const on = run[best.onset];
  if (run[best.onset - 1].d - on.d > MAX_GAP_M) return null;
  return { distanceM: on.d, timeSec: on.s.timeSec, speedKph: on.s.speed };
}

export type BrakeVerdict = "early" | "late" | "close";

/** Guess against the lap, both in metres before the apex. A guess farther from the apex than the real point braked early. */
export function scoreBrakeGuess(guessM: number, actualM: number): { diffM: number; verdict: BrakeVerdict } {
  const diffM = Math.abs(guessM - actualM);
  return { diffM, verdict: diffM <= BRAKE_CLOSE_M ? "close" : guessM > actualM ? "early" : "late" };
}
