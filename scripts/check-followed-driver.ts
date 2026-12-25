// Self-check: the followed driver's card picks the latest race and reports only the values the data has.
import assert from "node:assert/strict";
import { buildFollowedDriverCard } from "../src/client/modules/season/lib/followed-driver";
import type { DriverStandingRound, RaceSummary, SeasonMatrixDriver, SeasonOverviewResponse } from "../src/shared/types";

type Overview = Pick<SeasonOverviewResponse, "races" | "resultsMatrix" | "driverProgression">;

const race = (round: number, shortName: string, tiRaceData: RaceSummary["tiRaceData"]) =>
  ({ round, shortName, tiRaceData }) as RaceSummary;

const result = (positionNumber: number | null, positionText: string, points: number, gridPosition: number | null) => ({
  positionNumber,
  positionText,
  points,
  gridPosition,
  fastestLap: false,
  reasonRetired: null,
});

const driver = (
  driverId: string,
  driverCode: string,
  constructorId: string,
  rounds: SeasonMatrixDriver["rounds"],
): SeasonMatrixDriver => ({
  driverId,
  driverCode,
  driverName: driverCode,
  constructorId,
  teamColor: "#3671C6",
  totalPoints: 0,
  finalPosition: 1,
  rounds,
});

const standing = (driverId: string, round: number, position: number, points: number) =>
  ({ driverId, round, position, points }) as DriverStandingRound;

const full = { lapTiming: true, telemetry: true, teamRadio: true } as NonNullable<RaceSummary["tiRaceData"]>;

const overview: Overview = {
  races: [race(1, "Bahrain Grand Prix", full), race(2, "Saudi Arabian Grand Prix", null)],
  resultsMatrix: [
    driver("max", "VER", "red_bull", {
      1: result(1, "1", 25, 1),
      2: result(2, "2", 18, 3),
    }),
    driver("tsu", "TSU", "red_bull", {
      1: result(5, "5", 10, 4),
      2: result(null, "R", 0, 0),
    }),
    driver("ham", "HAM", "ferrari", {
      1: result(3, "3", 15, 2),
    }),
    driver("alo", "ALO", "aston", {
      4: result(9, "9", 1, 9),
    }),
  ],
  driverProgression: [
    standing("max", 1, 1, 25),
    standing("ham", 1, 2, 15),
    standing("tsu", 1, 3, 10),
    standing("ham", 2, 1, 45),
    standing("max", 2, 2, 43),
  ],
};

// Latest race is picked by round; the card carries the race values and the championship change.
const ver = buildFollowedDriverCard(overview, "max");
assert.ok(ver, "VER has a card");
assert.equal(ver.round, 2, "latest race is round 2");
assert.equal(ver.raceName, "Saudi Arabian Grand Prix");
assert.equal(ver.finishPosition, 2);
assert.equal(ver.finishText, "2");
assert.equal(ver.gridPosition, 3);
assert.equal(ver.pointsGained, 18, "points gained in the race");
assert.equal(ver.pointsTotal, 43, "running total after the race");
assert.deepEqual(ver.championship, { position: 2, placesGained: -1 }, "down one place versus round 1");
assert.deepEqual(ver.teammate, { code: "TSU", name: "TSU", finishPosition: null, finishText: "R", points: 0 }, "teammate retired");
assert.equal(ver.hasRadio, false, "no radio flag for round 2");
assert.equal(ver.hasLaps, false, "no lap flag for round 2");
assert.deepEqual(ver.missing, ["radio", "laps"], "only the missing items are named");

// Pit-lane start (grid 0) is not shown as a grid; a missing championship row is named as missing.
const tsu = buildFollowedDriverCard(overview, "tsu");
assert.ok(tsu);
assert.equal(tsu.round, 2);
assert.equal(tsu.finishPosition, null, "retired car has no classified position");
assert.equal(tsu.finishText, "R");
assert.equal(tsu.gridPosition, null, "grid 0 is a pit-lane start, not P0");
assert.equal(tsu.championship, null);
assert.equal(tsu.pointsTotal, null);
assert.equal(tsu.teammate?.code, "VER", "teammate is the other entry of the same team");
assert.deepEqual(tsu.missing, ["radio", "laps", "standing"]);

// Only one race: no previous round, so the places change is unknown rather than zero.
const ham = buildFollowedDriverCard(overview, "ham");
assert.ok(ham);
assert.equal(ham.round, 1);
assert.deepEqual(ham.championship, { position: 2, placesGained: null }, "no round 0 to compare with");
assert.equal(ham.teammate, null, "no teammate in the matrix");
assert.equal(ham.hasRadio, true);
assert.equal(ham.hasLaps, true);
assert.deepEqual(ham.missing, ["teammate"], "radio and laps present, only the teammate is missing");

// No result in the season: no card (the page then says so). Unknown ids are the same case.
assert.equal(buildFollowedDriverCard(overview, "alo"), null, "round 4 has no race row in this season");
assert.equal(buildFollowedDriverCard(overview, "nobody"), null, "unknown driver id");

console.log("check-followed-driver: ok");
