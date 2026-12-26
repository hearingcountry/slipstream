// Self-check: the championship chart data shaping (rounds, carried snapshots, playback index, table rows, dropped scores).
import assert from "node:assert/strict";
import {
  carriedSnapshots,
  clampPlaybackIdx,
  droppedScoreFlags,
  nextPlaybackIdx,
  pointsAxisMax,
  pointsByEntrantRound,
  progressionRounds,
  readTooltipRows,
  roundDelta,
  standingsTableSource,
  teammateLineStyles,
  toXY,
  withGapToLeader,
} from "../src/client/modules/season/lib/championship-progression";

const row = (round: number, driverId: string, position: number, points: number, wins = 0, constructorId = "x") => ({
  round, driverId, position, points, wins, constructorId,
});

// Rounds: unique and ascending; the calendar stands in when there are no rows.
assert.deepEqual(progressionRounds([{ round: 3 }, { round: 1 }, { round: 3 }], [{ round: 9 }]), [1, 3]);
assert.deepEqual(progressionRounds([], [{ round: 2 }, { round: 1 }]), [1, 2]);
assert.deepEqual(progressionRounds([], []), []);

// Carried snapshots: B has no row in round 2, so keeps round 1; C joins in round 3.
const prog = [row(1, "A", 1, 25), row(1, "B", 2, 18), row(2, "A", 1, 50), row(3, "A", 1, 75), row(3, "B", 2, 36), row(3, "C", 3, 15)];
const snaps = carriedSnapshots(prog, [1, 2, 3], (r) => r.driverId);
assert.deepEqual([...snaps.get(1)!.keys()], ["A", "B"]);
assert.equal(snaps.get(2)!.get("B")!.round, 1, "B is carried from round 1");
assert.equal(snaps.get(2)!.get("A")!.points, 50);
assert.deepEqual([...snaps.get(3)!.keys()], ["A", "B", "C"]);
assert.equal(snaps.get(2)!.has("C"), false, "a later entrant is absent before its first row");
assert.notEqual(snaps.get(1), snaps.get(2), "each round gets its own map");

// Playback index: null rests at the end; out-of-range clamps; stepping into the last round returns to rest.
assert.equal(clampPlaybackIdx(null, 5), 5);
assert.equal(clampPlaybackIdx(-3, 5), 0);
assert.equal(clampPlaybackIdx(9, 5), 5);
assert.equal(clampPlaybackIdx(2, 5), 2);
assert.equal(clampPlaybackIdx(null, 0), 0);
assert.equal(nextPlaybackIdx(0, 5), 1);
assert.equal(nextPlaybackIdx(3, 5), 4);
assert.equal(nextPlaybackIdx(4, 5), null);
assert.equal(nextPlaybackIdx(null, 5), null);

// Teammate line styles follow the grid order within each team.
const styles = teammateLineStyles([
  { driverId: "a1", constructorId: "A" },
  { driverId: "b1", constructorId: "B" },
  { driverId: "a2", constructorId: "A" },
  { driverId: "a3", constructorId: "A" },
  { driverId: "a4", constructorId: "A" },
]);
assert.deepEqual([...styles], [["a1", "solid"], ["b1", "solid"], ["a2", "dashed"], ["a3", "dotted"], ["a4", "dotted"]]);

// Table rows: final order at rest; mid-season ranks the snapshot (carried rows, so by points then wins).
const sortedFinal = [row(3, "A", 1, 75), row(3, "B", 2, 36), row(3, "C", 3, 15)];
assert.equal(standingsTableSource(sortedFinal, snaps, 2, false), sortedFinal, "not mid-season: the final list itself");
assert.equal(standingsTableSource(sortedFinal, snaps, null, true), sortedFinal, "no active round: the final list");
assert.equal(standingsTableSource(sortedFinal, new Map(), 2, true), sortedFinal, "no snapshot: the final list");
const mid = standingsTableSource(sortedFinal, snaps, 2, true);
assert.deepEqual(mid.map((r) => [r.driverId, r.position, r.points]), [["A", 1, 50], ["B", 2, 18]]);
// All rows set in the round: the API positions stay, even when points would sort differently (countback).
const exact = new Map([[5, new Map([["P", row(5, "P", 2, 100, 3)], ["Q", row(5, "Q", 1, 100, 2)]])]]);
assert.deepEqual(standingsTableSource([], exact, 5, true).map((r) => r.driverId), ["Q", "P"], "official positions win");
// Carried rows tie on points: wins break it, then position.
const tie = new Map([[2, new Map([["P", row(1, "P", 2, 10, 0)], ["Q", row(2, "Q", 1, 10, 1)], ["R", row(1, "R", 3, 10, 1)]])]]);
assert.deepEqual(standingsTableSource([], tie, 2, true).map((r) => [r.driverId, r.position]), [["Q", 1], ["R", 2], ["P", 3]]);

assert.deepEqual(withGapToLeader(mid).map((r) => r.gapToLeader), [0, 32]);
assert.deepEqual(withGapToLeader([]), []);
assert.equal(withGapToLeader([{ points: 10 }, { points: 12 }])[1]!.gapToLeader, 0, "never negative");

// Movement: B was P2 in both rounds and gained nothing in round 2; C is new in round 3.
const move2 = roundDelta(snaps, [1, 2, 3], 1);
assert.equal(move2.prevRound, 1);
assert.deepEqual(move2.delta.get("A"), { places: 0, pointsGained: 25 });
assert.deepEqual(move2.delta.get("B"), { places: 0, pointsGained: 0 });
const move3 = roundDelta(snaps, [1, 2, 3], 2);
assert.deepEqual(move3.delta.get("C"), { places: null, pointsGained: 15 }, "new entrant");
assert.deepEqual(roundDelta(snaps, [1, 2, 3], 0), { prevRound: null, delta: new Map() }, "round 1 has no movement");
assert.deepEqual(roundDelta(snaps, [], 0), { prevRound: null, delta: new Map() });

// Points per entrant and round.
const ppr = pointsByEntrantRound([{ id: "A", round: 1, points: 25 }, { id: "A", round: 2, points: 50 }, { id: "B", round: 1, points: 18 }]);
assert.equal(ppr.get("A")!.get(2), 50);
assert.equal(ppr.get("B")!.get(2), undefined);

// Dropped scores: only checked for seasons without lap data (old rules).
const cell = (points: number) => ({ positionNumber: 1, positionText: "1", points, gridPosition: 1, fastestLap: false, reasonRetired: null });
const matrix = [
  { driverId: "d1", constructorId: "t1", rounds: { 1: cell(9), 2: cell(9) } },
  { driverId: "d2", constructorId: "t1", rounds: { 1: cell(6) } },
];
const dFinal = [{ driverId: "d1", points: 14 }, { driverId: "d2", points: 6 }];
const cFinal = [{ constructorId: "t1", points: 24 }];
assert.deepEqual(droppedScoreFlags(false, matrix, dFinal, cFinal), { drivers: true, teams: false }, "d1 scored 18, counted 14");
assert.deepEqual(droppedScoreFlags(true, matrix, dFinal, cFinal), { drivers: false, teams: false }, "modern seasons skip the check");
assert.deepEqual(droppedScoreFlags(false, matrix, [{ driverId: "d1", points: 18 }], [{ constructorId: "t1", points: 18 }]), { drivers: false, teams: true }, "team total 24 vs 18; within 0.01 is no drop");
assert.deepEqual(droppedScoreFlags(false, matrix, [{ driverId: "d1", points: 17.995 }], []), { drivers: false, teams: false });

// Chart helpers.
assert.equal(pointsAxisMax([]), 10);
assert.equal(pointsAxisMax([{ points: 31 }]), 40, "old seasons round to tens");
assert.equal(pointsAxisMax([{ points: 100 }]), 100);
assert.equal(pointsAxisMax([{ points: 101 }]), 200, "modern seasons round to hundreds");
assert.equal(pointsAxisMax([{ points: 437 }]), 500);
assert.deepEqual(toXY([1, null, 3]), [[0, 1], [1, null], [2, 3]]);
assert.deepEqual(readTooltipRows({ seriesName: "VER", value: [2, 80] }), [{ seriesName: "VER", value: 80 }]);
assert.deepEqual(readTooltipRows([{ seriesName: "NOR", value: [0, null] }, { seriesName: "PIA" }]), [
  { seriesName: "NOR", value: undefined },
  { seriesName: "PIA", value: undefined },
]);

console.log("check-championship-progression: ok");
