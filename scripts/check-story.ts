// Self-check: the Race Story only states what the data proves.
import assert from "node:assert/strict";
import { buildRaceStory, replayLapHref } from "../src/client/lib/race-story";
import type { RaceResultRow } from "../src/shared/types";

const row = (p: Partial<RaceResultRow>): RaceResultRow =>
  ({ positionNumber: null, driverCode: "XXX", driverName: "Some Driver", laps: 3, gapMillis: null, gapText: null, gridPosition: null, fastestLap: false, fastestLapTime: null, ...p }) as RaceResultRow;
const results = [
  row({ positionNumber: 1, driverCode: "VER", driverName: "Max Verstappen", gridPosition: 1 }),
  row({ positionNumber: 2, driverCode: "PIA", driverName: "Oscar Piastri", gridPosition: 5, gapMillis: 1672, gapText: "+1.672", fastestLap: true, fastestLapTime: "1:27.335" }),
  row({ positionNumber: 3, driverCode: "HAM", driverName: "Lewis Hamilton", gridPosition: 9 }),
  row({ positionNumber: null, driverCode: "BOR", driverName: "Gabriel Bortoleto", gridPosition: 20 }),
];
const lead = (codes: number[]) => codes.map((lap) => ({ driverCode: "VER", lap, position: 1, timeSec: null }));
const base = { session: "Race", results, pitStops: [], laps: [], bands: [], hasRain: false, rainShare: 0 };
const text = (i: Parameters<typeof buildRaceStory>[0]) => buildRaceStory(i).map((l) => l.text);

assert.deepEqual(buildRaceStory({ ...base, session: "Qualifying" }), [], "no story outside Race/Sprint");
assert.deepEqual(buildRaceStory({ ...base, results: [] }), [], "no story without a winner");

// "ahead at the end of every lap" needs a P1 entry for every lap.
assert.equal(text({ ...base, laps: lead([1, 2, 3]) })[0], "Verstappen won the race from pole by 1.672s, ahead at the end of all 3 laps.");
assert.equal(text({ ...base, laps: lead([1, 3]) })[0], "Verstappen won the race from pole by 1.672s.", "one missing lap kills the claim");
assert.equal(text(base)[0], "Verstappen won the race from pole by 1.672s.", "no lap data, no claim");

// Grid gain and mover (needs +3); retirements are ignored.
const climb = text({ ...base, results: [results[0], results[1], row({ positionNumber: 3, driverCode: "HAM", driverName: "Lewis Hamilton", gridPosition: 9 }), results[3]] });
assert.ok(climb.includes("Biggest climb: Hamilton, P9 to P3 (+6)."));
assert.equal(text({ ...base, results: [results[0], row({ positionNumber: 2, gridPosition: 3 }), row({ positionNumber: 3, gridPosition: 4 })] }).some((t) => t.startsWith("Biggest")), false, "+1 and +2 are not a story");
assert.equal(text({ ...base, results: [row({ ...results[0], gridPosition: 4 }), results[1]] })[0], "Verstappen won the race by 1.672s, up 3 places from P4.");

// Neutralisations.
const sc = buildRaceStory({ ...base, bands: [{ startLap: 12, endLap: 15, status: "4" }, { startLap: 40, endLap: 40, status: "4" }, { startLap: 30, endLap: 31, status: "6" }] }).find((l) => l.key === "neutral");
assert.equal(sc?.text, "2 safety cars (5 laps: 12–15, 40), 1 VSC (2 laps: 30–31).");
assert.equal(sc?.lap, 12);
assert.ok(text({ ...base, bands: [{ startLap: 2, endLap: 2, status: "5" }] }).includes("1 red flag (1 lap: 2)."));

// Pit stops only for the Grand Prix, fastest lap number only when the time matches.
const pits = [{ driverSurname: "Albon", lap: 15, durationSec: 1.95 }, { driverSurname: "Hamilton", lap: 36, durationSec: 2.08 }];
assert.equal(buildRaceStory({ ...base, pitStops: pits }).find((l) => l.key === "pit")?.lap, 15);
assert.equal(buildRaceStory({ ...base, session: "Sprint", pitStops: pits }).some((l) => l.key === "pit"), false, "sprint has no DHL pit stops");
const fl = (laps: { driverCode: string; lap: number; position: number | null; timeSec: number | null }[]) => buildRaceStory({ ...base, laps }).find((l) => l.key === "fastest");
assert.equal(fl([{ driverCode: "PIA", lap: 41, position: 2, timeSec: 87.335 }])?.lap, 41);
assert.equal(fl([{ driverCode: "PIA", lap: 41, position: 2, timeSec: 88.1 }])?.lap, null);
assert.equal(fl([])?.text, "Fastest lap: Piastri, 1:27.335.");

// Weather and the replay helper.
assert.ok(text({ ...base, hasRain: true, rainShare: 0.381 }).includes("Wet race: rain in 38% of the weather readings."));
assert.equal(replayLapHref(7), "?tab=replay&lap=7");
console.log("race story checks passed");
