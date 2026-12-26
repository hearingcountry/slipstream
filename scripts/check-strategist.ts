// Self-check: Be the Strategist finds the real SC window, keeps the team's real call as "actual", and rebuilds stints for the other choice.
import assert from "node:assert/strict";
import { fitCircuitPaceModel, type DryCompound, type StrategyStint } from "../src/client/modules/race/lib/pit-strategy-sim";
import { findStrategistMoments, simulateChoice, stintsForChoice } from "../src/client/modules/race/lib/strategist";
import type { ParsedLap } from "../src/client/modules/race/components/race-utils";

// --- Pure window logic on hand-made stints (SC on laps 10-13 of 40) ---
const cond = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, i + 1 >= 10 && i + 1 <= 13 ? "SC" : "GREEN"])) as Record<number, "SC" | "GREEN">;
const pitted: StrategyStint[] = [
  { compound: "MEDIUM", startLap: 1, endLap: 11, startAge: 1 },
  { compound: "HARD", startLap: 12, endLap: 40, startAge: 1 },
];
const stayed: StrategyStint[] = [
  { compound: "MEDIUM", startLap: 1, endLap: 25, startAge: 1 },
  { compound: "HARD", startLap: 26, endLap: 40, startAge: 1 },
];

const [mp] = findStrategistMoments(cond, pitted, 40);
assert.deepEqual([mp.condition, mp.startLap, mp.endLap, mp.actual, mp.actualPitLap, mp.decisionLap], ["SC", 10, 13, "pit", 11, 11]);
assert.equal(mp.tyreAge, 10, "MEDIUM is 10 laps old when the SC window opens");
assert.equal(stintsForChoice(mp, "pit", pitted, "SOFT"), pitted, "choosing what the team did returns the real stints");
const noStop = stintsForChoice(mp, "stay", pitted, "SOFT");
assert.deepEqual(noStop, [{ compound: "MEDIUM", startLap: 1, endLap: 40, startAge: 1 }], "staying out drops the real stop");

const [ms] = findStrategistMoments(cond, stayed, 40);
assert.deepEqual([ms.actual, ms.actualPitLap, ms.decisionLap], ["stay", null, 10]);
const extra = stintsForChoice(ms, "pit", stayed, "SOFT");
assert.deepEqual(extra.map((s) => [s.compound, s.startLap, s.endLap]), [["MEDIUM", 1, 10], ["SOFT", 11, 25], ["HARD", 26, 40]], "pitting adds a stop on the decision lap");
assert.equal(stintsForChoice(ms, "stay", stayed, "SOFT"), stayed);

// Missing or green-only data gives no moments, never an invented one.
assert.deepEqual(findStrategistMoments({}, stayed, 40), []);
assert.deepEqual(findStrategistMoments(cond, [], 40), []);
// A retired driver whose race ended before the window has no moment.
assert.deepEqual(findStrategistMoments(cond, [{ compound: "MEDIUM", startLap: 1, endLap: 8, startAge: 1 }], 8), []);

// --- Full simulation on synthetic laps: A pits under the SC, B stays out until lap 25, C is traffic ---
const plan: Record<string, Array<[DryCompound, number]>> = {
  AAA: [["MEDIUM", 11], ["HARD", 40]],
  BBB: [["MEDIUM", 25], ["HARD", 40]],
  CCC: [["MEDIUM", 20], ["HARD", 40]],
};
const laps: ParsedLap[] = [];
let drvIdx = 0;
for (const [code, stints] of Object.entries(plan)) {
  let t = drvIdx * 2;
  let lap = 1;
  for (const [compound, endLap] of stints) {
    for (let age = 1; lap <= endLap; lap++, age++) {
      const sc = lap >= 10 && lap <= 13;
      const pitIn = lap === endLap && endLap < 40;
      const pitOut = lap === endLap + 1;
      const timeSec = sc ? 130 : 90 + 0.05 * age + drvIdx * 0.3 + (pitIn ? 8 : 0);
      t += timeSec;
      laps.push({
        driverCode: code, driverNumber: String(drvIdx + 1), teamName: code, teamColor: "#fff", lap, timeSec, stint: stints.findIndex(([c]) => c === compound) + 1,
        compound, tyreLife: age, fresh: age === 1, position: drvIdx + 1, status: sc ? "4" : "1", isPersonalBest: false, sessionTimeSec: t, lapStartTimeSec: t - timeSec,
        lapStartDate: null, pitOutSec: null, pitInSec: null, isPitIn: pitIn, isPitOut: pitOut, isDeleted: false, deletedReason: null, qualiSegment: null,
        s1: null, s2: null, s3: null, ms1: [], ms2: [], ms3: [], miniSectors: [], vi1: null, vi2: null, vfl: null, vst: null,
      });
    }
  }
  drvIdx++;
}
const model = fitCircuitPaceModel(laps, null, null, 40, "Race");
assert.equal(model.lapConditions[11], "SC");
assert.equal(model.lapConditions[20], "GREEN");

const actualA = [
  { compound: "MEDIUM", startLap: 1, endLap: 11, startAge: 1 },
  { compound: "HARD", startLap: 12, endLap: 40, startAge: 1 },
] as StrategyStint[];
const momA = findStrategistMoments(model.lapConditions, actualA, 40)[0];
const same = simulateChoice(model, laps, "AAA", actualA, momA, "pit");
assert.equal(same.result.isIdentityMatch, true, "the team's own call simulates to no change");
assert.equal(same.result.totalDeltaSec, 0);
const stay = simulateChoice(model, laps, "AAA", actualA, momA, "stay");
assert.equal(stay.stints.length, 1);
assert.equal(stay.result.fiaTwoCompoundValid, false, "one dry compound breaks the two-compound rule");
assert.ok(Number.isFinite(stay.result.totalDeltaSec));

const actualB = [
  { compound: "MEDIUM", startLap: 1, endLap: 25, startAge: 1 },
  { compound: "HARD", startLap: 26, endLap: 40, startAge: 1 },
] as StrategyStint[];
const momB = findStrategistMoments(model.lapConditions, actualB, 40)[0];
assert.equal(momB.actual, "stay");
const pit = simulateChoice(model, laps, "BBB", actualB, momB, "pit");
assert.equal(pit.stints.length, 3);
assert.notEqual(pit.nextCompound, "MEDIUM", "the new tyre differs from the one coming off");
assert.ok(Number.isFinite(pit.result.totalDeltaSec) && pit.result.isIdentityMatch === false);

console.log("check-strategist: ok");
