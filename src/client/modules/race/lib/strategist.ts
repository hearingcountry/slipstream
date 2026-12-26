import {
  DRY_COMPOUNDS,
  simulatePitStrategy,
  type CircuitPaceModel,
  type DryCompound,
  type PitSimulationResult,
  type StrategyStint,
  type TrackCondition,
} from "@/modules/race/lib/pit-strategy-sim";
import type { ParsedLap } from "@/modules/race/components/race-utils";

// E03 "Be the Strategist": pick pit or stay out at a real neutralisation, then compare with what the team did.

export type StrategistChoice = "pit" | "stay";

export interface StrategistMoment {
  condition: Exclude<TrackCondition, "GREEN">;
  /** First and last lap of the neutralised window, clipped to the driver's race. */
  startLap: number;
  endLap: number;
  /** What the team really did: pitted inside the window or stayed out. */
  actual: StrategistChoice;
  /** Lap the driver really pitted in (null when the team stayed out). */
  actualPitLap: number | null;
  /** Lap the "pit" choice stops on. Equals actualPitLap when the team pitted. */
  decisionLap: number;
  /** Tyre the driver is on when the window opens, and its age. */
  compound: DryCompound;
  tyreAge: number;
}

const stintAt = (stints: StrategyStint[], lap: number): number =>
  stints.findIndex((s) => lap >= s.startLap && lap <= s.endLap);

/**
 * Real SC, VSC and red-flag windows the driver was still racing in, each with the team's real call.
 * A window is skipped when "pit" has no valid lap in it (for example the driver was already on the last stint's final lap).
 */
export function findStrategistMoments(
  lapConditions: CircuitPaceModel["lapConditions"],
  stints: StrategyStint[],
  maxLap: number,
): StrategistMoment[] {
  const out: StrategistMoment[] = [];
  const cond = (lap: number): TrackCondition => lapConditions[lap] ?? "GREEN";
  for (let lap = 2; lap < maxLap; lap++) {
    const c = cond(lap);
    if (c === "GREEN") continue;
    let end = lap;
    while (end + 1 < maxLap && cond(end + 1) === c) end++;
    const start = lap;
    lap = end;
    const pitStintIdx = stints.findIndex((s, i) => i < stints.length - 1 && s.endLap >= start && s.endLap <= end);
    const idx = stintAt(stints, start);
    if (idx < 0) continue;
    let decisionLap: number | null = null;
    if (pitStintIdx >= 0) decisionLap = stints[pitStintIdx].endLap;
    else for (let p = start; p <= end; p++) if (p > stints[idx].startLap && p < stints[idx].endLap) { decisionLap = p; break; }
    if (decisionLap == null) continue;
    const s = stints[idx];
    out.push({
      condition: c,
      startLap: start,
      endLap: end,
      actual: pitStintIdx >= 0 ? "pit" : "stay",
      actualPitLap: pitStintIdx >= 0 ? stints[pitStintIdx].endLap : null,
      decisionLap,
      compound: s.compound,
      tyreAge: (s.startAge ?? 1) + (start - s.startLap),
    });
  }
  return out;
}

/** Stints after the user's choice. Choosing what the team did returns the real stints. */
export function stintsForChoice(
  moment: StrategistMoment,
  choice: StrategistChoice,
  stints: StrategyStint[],
  nextCompound: DryCompound,
): StrategyStint[] {
  if (choice === moment.actual) return stints;
  if (choice === "pit") {
    const i = stintAt(stints, moment.decisionLap);
    const s = stints[i];
    return [
      ...stints.slice(0, i),
      { ...s, endLap: moment.decisionLap },
      { compound: nextCompound, startLap: moment.decisionLap + 1, endLap: s.endLap, startAge: 1 },
      ...stints.slice(i + 1),
    ];
  }
  // Stay out: drop the real stop and run the stint on through the next one.
  const i = stints.findIndex((s) => s.endLap === moment.actualPitLap);
  const [a, b] = [stints[i], stints[i + 1]];
  return [...stints.slice(0, i), { ...a, endLap: b.endLap }, ...stints.slice(i + 2)];
}

/** Simulate the choice. For a new stop the tyre is the faster of the other two dry compounds (the two-compound rule wins ties). */
export function simulateChoice(
  model: CircuitPaceModel,
  laps: ParsedLap[],
  driverCode: string,
  stints: StrategyStint[],
  moment: StrategistMoment,
  choice: StrategistChoice,
): { result: PitSimulationResult; stints: StrategyStint[]; nextCompound: DryCompound | null } {
  const run = (next: DryCompound) => {
    const s = stintsForChoice(moment, choice, stints, next);
    return { stints: s, result: simulatePitStrategy(model, laps, { driverCode, stints: s, applyTrafficPenalty: true }) };
  };
  if (choice !== "pit" || moment.actual === "pit") {
    const r = run(moment.compound);
    return { ...r, nextCompound: choice === "pit" ? (stints.find((s) => s.startLap === moment.decisionLap + 1)?.compound ?? null) : null };
  }
  const tries = DRY_COMPOUNDS.filter((c) => c !== moment.compound).map((c) => ({ c, ...run(c) }));
  tries.sort((x, y) => Number(y.result.fiaTwoCompoundValid) - Number(x.result.fiaTwoCompoundValid) || x.result.totalDeltaSec - y.result.totalDeltaSec);
  return { stints: tries[0].stints, result: tries[0].result, nextCompound: tries[0].c };
}
