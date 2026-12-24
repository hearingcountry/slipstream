// Self-check: team totals, lineage and season positions built from F1DB rows.
import assert from "node:assert/strict";
import { buildConstructorHistory, type F1dbSeasonConstructor } from "./lib/constructor-history.ts";
import type { F1dbConstructor } from "./lib/f1db.ts";

const team = (id: string): F1dbConstructor => ({
  id, name: id, fullName: id, countryId: null,
  totalChampionshipWins: 2, totalRaceWins: 35, totalPodiums: 103, totalPolePositions: 51, totalRaceStarts: 400,
});
const season = (year: number, constructorId: string, positionNumber: number | null): F1dbSeasonConstructor =>
  ({ year, constructorId, positionNumber, totalPoints: 10, totalRaceWins: 1 });

const names = new Map([["renault", "Renault"], ["lotus-f1", "Lotus"], ["alpine", "Alpine"]]);
const seasons = [
  season(2021, "alpine", 5), season(1977, "renault", null), season(2016, "renault", 9),
  season(2005, "renault", 1), season(2012, "lotus-f1", 4), season(2005, "ferrari", 3),
];
const chain = [
  { positionDisplayOrder: 3, constructorId: "renault", yearFrom: 2016, yearTo: 2020 },
  { positionDisplayOrder: 1, constructorId: "renault", yearFrom: 2002, yearTo: 2011 },
  { positionDisplayOrder: 2, constructorId: "lotus-f1", yearFrom: 2012, yearTo: 2015 },
  { positionDisplayOrder: 4, constructorId: "alpine", yearFrom: 2021, yearTo: null },
].map((entry) => ({ parentConstructorId: "alpine", ...entry }));

const alpine = buildConstructorHistory(team("alpine"), seasons, chain, names);
assert.deepEqual(alpine.lineage.map((e) => e.name), ["Renault", "Lotus", "Renault", "Alpine"], "lineage keeps F1DB order");
assert.deepEqual(alpine.seasons.map((s) => [s.year, s.name]),
  [[2005, "Renault"], [2012, "Lotus"], [2016, "Renault"], [2021, "Alpine"]],
  "only seasons inside a lineage range count: Renault's 1977 works team was a different one");
assert.equal(alpine.firstYear, 2021, "first year is under the current name");
assert.equal(alpine.totals.championships, 2);

const ferrari = buildConstructorHistory(team("ferrari"), seasons, chain, names);
assert.deepEqual(ferrari.lineage, [], "a team that never changed name has no lineage");
assert.deepEqual(ferrari.seasons.map((s) => s.position), [3]);
assert.equal(buildConstructorHistory(team("new"), seasons, chain, names).firstYear, null);
console.log("check-constructor-history: ok");
