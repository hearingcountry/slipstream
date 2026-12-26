// Self-check: Time Machine re-scoring (E02). Real results of 1950, 1988, 2014, 2019 and 2021 (scripts/fixtures/time-machine.json,
// a trim of the season overview), plus small made-up seasons for incomplete data. Missing data must be named, never zero-filled.
import assert from "node:assert/strict";
import fs from "node:fs";
import type { DriverStandingRound, SeasonMatrixDriver } from "../src/shared/types";
import { POINTS_SYSTEMS, eraSystem, officialAt, rescore, sprintMax, titleRace, type PointsSystem } from "../src/client/modules/season/lib/time-machine";

type Raw = Record<string, { races: { round: number; hasSprint: boolean }[]; resultsMatrix: { driverId: string; driverCode: string; rounds: Record<string, [number | null, string, number, number]> }[]; progression: DriverStandingRound[] }>;
const raw = JSON.parse(fs.readFileSync("scripts/fixtures/time-machine.json", "utf8")) as Raw;
const season = (year: number) => {
  const s = raw[year]!;
  const resultsMatrix = s.resultsMatrix.map((d) => ({
    driverId: d.driverId, driverCode: d.driverCode, driverName: d.driverCode, teamColor: "#fff", constructorId: "x", totalPoints: 0, finalPosition: 0,
    rounds: Object.fromEntries(Object.entries(d.rounds).map(([r, [positionNumber, positionText, points, fl]]) => [r, { positionNumber, positionText, points, gridPosition: null, fastestLap: fl === 1, reasonRetired: null }])),
  })) as SeasonMatrixDriver[];
  return { races: s.races, resultsMatrix, progression: s.progression };
};
const sys = (id: string) => POINTS_SYSTEMS.find((s) => s.id === id)!;
const pts = (r: ReturnType<typeof rescore>, code: string) => r.rows.find((x) => x.driverCode === code)?.points;

// Era lookup, including the two ranges of the modern table.
assert.equal(eraSystem(1950)?.id, "s1950");
assert.equal(eraSystem(1959)?.id, "s1959");
assert.equal(eraSystem(1988)?.id, "s1961");
assert.equal(eraSystem(2014)?.id, "s2010");
assert.equal(eraSystem(2021)?.id, "s2019");
assert.equal(eraSystem(2026)?.id, "s2010");
assert.equal(eraSystem(1949), undefined);

// 1988: Senna's published 90 drops his worst results; counting all 16 races gives Senna 94, Prost 105. Senna won 8, Prost 7.
{
  const o = season(1988), era = eraSystem(1988)!;
  const r = rescore(o, era, era, 16);
  assert.equal(pts(r, "SEN"), 94);
  assert.equal(pts(r, "PRO"), 105);
  assert.equal(r.rows[0]!.driverCode, "PRO", "all results counted, Prost leads");
  assert.equal(r.rows.find((x) => x.driverCode === "SEN")!.wins, 8);
  assert.equal(r.rows.find((x) => x.driverCode === "PRO")!.wins, 7);
  assert.deepEqual([r.noResults, r.unscaled, r.unscoredRounds, r.scaled], [[], [], [], []], "a complete season reports nothing missing");
  // Same season, 2010 table: only the finishing positions matter, so the order of positions never changes.
  const modern = rescore(o, sys("s2010"), era, 16);
  assert.equal(modern.rows.length, r.rows.length);
  assert.ok(pts(modern, "SEN")! > 94, "25-18-15 pays more than 9-6-4");
  // Only races up to the chosen round count.
  const early = rescore(o, era, era, 3);
  assert.ok(pts(early, "SEN")! <= 27, "three wins at most 27");
  assert.ok(early.rows.every((x) => x.points <= 27));
}

// 2014: the Abu Dhabi finale paid double. Read from the published winner's points (50 = 2 x 25), not guessed.
{
  const o = season(2014), era = eraSystem(2014)!;
  const r = rescore(o, era, era, 19);
  assert.deepEqual(r.scaled, [{ round: 19, scale: 2 }]);
  assert.equal(pts(r, "HAM"), 384);
  assert.equal(pts(r, "ROS"), 317);
  const old = rescore(o, sys("s1991"), era, 19);
  assert.deepEqual(old.scaled, [{ round: 19, scale: 2 }], "double points follow the race into another system");
}

// 2019: +1 for the fastest lap inside the top 10. Hamilton's published 413 needs it; without it he has fewer.
{
  const o = season(2019), era = eraSystem(2019)!;
  assert.equal(pts(rescore(o, era, era, 21), "HAM"), 413);
  const noBonus = rescore(o, sys("s2010"), era, 21);
  assert.ok(pts(noBonus, "HAM")! < 413);
  assert.equal(noBonus.fastestLapUnknown.length, 0, "no fastest-lap point in this system, nothing to be unsure about");
}

// 2021: sprints are not re-scored (race results only): 395.5 published minus 7 sprint points. Spa paid half points
// and its fastest lap is not in the data, so a system with a fastest-lap point must say so.
{
  const o = season(2021), era = eraSystem(2021)!;
  const r = rescore(o, era, era, 22);
  assert.equal(pts(r, "VER"), 388.5);
  assert.equal(pts(r, "HAM"), 385.5);
  assert.deepEqual(r.scaled, [{ round: 12, scale: 0.5 }]);
  assert.deepEqual(r.fastestLapUnknown, [12]);
  const plain = rescore(o, sys("s2010"), era, 22);
  assert.deepEqual(plain.fastestLapUnknown, [], "unknown only matters when the system pays for it");
  // Through round 11 nothing from Spa (round 12) is in.
  assert.deepEqual(rescore(o, era, era, 11).scaled, []);
  assert.equal(sprintMax(2021), 3);
  assert.equal(sprintMax(2022), 8);
  assert.equal(sprintMax(2019), 0);
}

// 1950: shared cars give two drivers the same finish. Their points are not split by us: those cells are left out and named.
{
  const o = season(1950), era = eraSystem(1950)!;
  const r = rescore(o, era, era, 7);
  assert.ok(r.unscoredRounds.length > 0, "shared cars are reported");
  const affected = r.rows.filter((x) => x.unscored.length > 0);
  assert.ok(affected.length >= 2, "both drivers of a shared car are flagged");
  const asc = r.rows.find((x) => x.driverCode === "ASC");
  assert.ok(asc?.unscored.includes(7), "Ascari shared the P2 car in round 7");
  assert.ok(r.rows.every((x) => Number.isFinite(x.points) && x.points >= 0));
}

// Incomplete data in made-up seasons.
const cell = (positionNumber: number | null, positionText: string, points = 0, fastestLap = false) =>
  ({ positionNumber, positionText, points, gridPosition: null, fastestLap, reasonRetired: null });
const driver = (id: string, rounds: SeasonMatrixDriver["rounds"]) =>
  ({ driverId: id, driverCode: id.toUpperCase(), driverName: id, teamColor: "#fff", constructorId: "x", totalPoints: 0, finalPosition: 0, rounds }) as SeasonMatrixDriver;
const modern: PointsSystem = sys("s2010");
{
  // Round 2 has no results at all; round 3 is a race that has not run. Neither becomes a row of zeros.
  const o = {
    races: [{ round: 1 }, { round: 2 }, { round: 3 }],
    resultsMatrix: [driver("a", { 1: cell(1, "1", 25) }), driver("b", { 1: cell(2, "2", 18) })],
  };
  const r = rescore(o, modern, modern, 3);
  assert.deepEqual(r.noResults, [2, 3]);
  assert.equal(pts(r, "A"), 25);
  assert.equal(pts(r, "B"), 18);
  // The same data under another table.
  assert.equal(pts(rescore(o, sys("s1991"), modern, 3), "A"), 10);
  // Round limit below the gaps: nothing missing.
  assert.deepEqual(rescore(o, modern, modern, 1).noResults, []);
  // No data at all: no rows, one missing round.
  const none = rescore({ races: [{ round: 1 }], resultsMatrix: [] }, modern, modern, 1);
  assert.deepEqual([none.rows.length, none.noResults], [0, [1]]);
}
{
  // A finish with neither a position nor a reason is unknown, not zero: the cell is left out and named.
  const o = {
    races: [{ round: 1 }],
    resultsMatrix: [driver("a", { 1: cell(1, "1", 25) }), driver("b", { 1: cell(null, "", 0) }), driver("c", { 1: cell(null, "DNF", 0) })],
  };
  const r = rescore(o, modern, modern, 1);
  assert.deepEqual(r.rows.find((x) => x.driverCode === "B")!.unscored, [1]);
  assert.deepEqual(r.rows.find((x) => x.driverCode === "C")!.unscored, [], "a known DNF is a real zero");
  assert.deepEqual(r.unscoredRounds, [1]);
}
{
  // No clean winner (the win is shared): the scale cannot be read, so the round is not scored at all.
  const o = {
    races: [{ round: 1 }, { round: 2 }],
    resultsMatrix: [driver("a", { 1: cell(1, "1", 4), 2: cell(1, "1", 25) }), driver("b", { 1: cell(1, "1", 4), 2: cell(2, "2", 18) })],
  };
  const r = rescore(o, modern, modern, 2);
  assert.deepEqual(r.unscaled, [1]);
  assert.equal(pts(r, "A"), 25, "only round 2 counts");
  // Without a known era system nothing can be scaled.
  assert.deepEqual(rescore(o, modern, undefined, 2).unscaled, [1, 2]);
  // A winner score that fits no share of the era table is not guessed.
  const odd = { races: [{ round: 1 }], resultsMatrix: [driver("a", { 1: cell(1, "1", 17) })] };
  assert.deepEqual(rescore(odd, modern, modern, 1).unscaled, [1]);
}
{
  // Fastest lap: two holders, or none, means the point is withheld and the round is named.
  const fl = sys("s2019");
  const two = { races: [{ round: 1 }], resultsMatrix: [driver("a", { 1: cell(1, "1", 26, true) }), driver("b", { 1: cell(11, "11", 0, true) })] };
  const r = rescore(two, fl, fl, 1);
  assert.deepEqual(r.fastestLapUnknown, [1]);
  assert.equal(pts(r, "A"), 25);
  // Single holder outside the top 10 does not get it.
  const out = { races: [{ round: 1 }], resultsMatrix: [driver("a", { 1: cell(1, "1", 25) }), driver("b", { 1: cell(11, "11", 0, true) })] };
  const o2 = rescore(out, fl, fl, 1);
  assert.equal(pts(o2, "B"), 0);
  assert.deepEqual(o2.fastestLapUnknown, []);
  // 1950s: fastest lap point has no position limit.
  const old = sys("s1950");
  const o3 = rescore({ races: [{ round: 1 }], resultsMatrix: [driver("a", { 1: cell(1, "1", 8) }), driver("b", { 1: cell(9, "9", 1, true) })] }, old, old, 1);
  assert.equal(pts(o3, "B"), 1);
}
{
  // Ties: points, then wins, then code. Positions run 1..n.
  const o = {
    races: [{ round: 1 }, { round: 2 }],
    resultsMatrix: [
      driver("a", { 1: cell(1, "1", 25), 2: cell(5, "5", 10) }),
      driver("b", { 1: cell(2, "2", 18), 2: cell(1, "1", 25) }),
      driver("c", { 1: cell(3, "3", 15), 2: cell(2, "2", 18) }),
    ],
  };
  const r = rescore(o, modern, modern, 2);
  assert.deepEqual(r.rows.map((x) => [x.driverCode, x.points, x.position]), [["B", 43, 1], ["A", 35, 2], ["C", 33, 3]]);
}

// Published standings as of a round: carried forward, and absent when there are none.
{
  const row = (round: number, driverId: string, position: number, points: number) =>
    ({ round, driverId, position, points, wins: 0, driverCode: driverId, driverName: driverId, constructorId: "x", teamName: "x", teamColor: "#fff" }) as DriverStandingRound;
  const prog = [row(1, "a", 1, 25), row(1, "b", 2, 18), row(3, "b", 1, 43), row(3, "a", 2, 35)];
  assert.equal(officialAt(prog, 0), null, "nothing before round 1");
  const at2 = officialAt(prog, 2)!;
  assert.equal(at2.round, 1, "round 2 has no standings: the latest earlier round is shown and says so");
  assert.deepEqual(at2.rows.map((r) => r.driverId), ["a", "b"]);
  const at3 = officialAt(prog, 3)!;
  assert.equal(at3.round, 3);
  assert.deepEqual(at3.rows.map((r) => r.driverId), ["b", "a"]);
  assert.equal(officialAt([], 5), null);
}

// Title race, real standings. 2021 before Abu Dhabi: Verstappen and Hamilton level on 369.5, one round left.
{
  const o = season(2021), era = eraSystem(2021)!;
  const at21 = officialAt(o.progression, 21)!;
  assert.deepEqual(at21.rows.slice(0, 2).map((r) => r.points), [369.5, 369.5]);
  const race = titleRace(at21.rows.map((r) => ({ id: r.driverId, points: r.points })), era, o.races, 21, sprintMax(2021))!;
  assert.equal(race.remainingRounds, 1);
  assert.equal(race.maxPointsLeft, 26, "25 + the fastest-lap point");
  assert.equal(race.decided, false);
  assert.equal(race.contenders.length, 2, "Bottas on 218 is out");
  const done = officialAt(o.progression, 22)!;
  const after = titleRace(done.rows.map((r) => ({ id: r.driverId, points: r.points })), era, o.races, 22, sprintMax(2021))!;
  assert.equal(after.remainingRounds, 0);
  assert.equal(after.decided, true);
  assert.equal(after.maxPointsLeft, 0);
  // 2014 before the double-points finale: Rosberg is 17 behind with 25 + 1... (this table has no fastest-lap point), still alive.
  const o14 = season(2014);
  const at18 = officialAt(o14.progression, 18)!;
  const r14 = titleRace(at18.rows.map((r) => ({ id: r.driverId, points: r.points })), eraSystem(2014)!, o14.races, 18, 0)!;
  assert.deepEqual(at18.rows.slice(0, 2).map((r) => r.points), [334, 317]);
  assert.equal(r14.decided, false);
  assert.equal(titleRace([], modern, [], 0, 0), null);
  // Sprint weekends add what a sprint can pay.
  const sprintRace = titleRace([{ id: "a", points: 100 }, { id: "b", points: 80 }], modern, [{ round: 5, hasSprint: true }], 4, 8)!;
  assert.equal(sprintRace.maxPointsLeft, 33);
  assert.deepEqual(sprintRace.contenders, ["a", "b"]);
  const gone = titleRace([{ id: "a", points: 100 }, { id: "b", points: 66 }], modern, [{ round: 5, hasSprint: true }], 4, 8)!;
  assert.deepEqual([gone.contenders, gone.decided], [["a"], true]);
}

console.log("check-time-machine: ok");
