// Self-check: Circuit DNA summary. Run: pnpm check:circuit-dna
import assert from "node:assert/strict";
import type { CircuitEraPolePoint } from "../src/shared/types";
import { buildCircuitDna, median } from "../src/client/modules/atlas/lib/circuit-dna";

const race = (
  year: number,
  overrides: Partial<CircuitEraPolePoint> = {},
): CircuitEraPolePoint => ({
  year,
  round: 1,
  poleMillis: null,
  poleText: null,
  poleDriverCode: null,
  poleTeamColor: null,
  winnerDriverCode: null,
  winnerTeamColor: null,
  overtakesCount: null,
  pitStopCount: null,
  pitLaneAvgSec: null,
  ...overrides,
});

// median: odd, even, empty
assert.equal(median([30, 10, 20]), 20, "odd count takes the middle value");
assert.equal(median([10, 20, 30, 40]), 25, "even count averages the two middle values");
assert.equal(median([]), null, "no values, no median");

// pole: zero and null are not laps; median pole lap, seasons, sample
const poles = buildCircuitDna(
  [
    race(2019, { poleMillis: 80_500 }),
    race(2020, { poleMillis: null }),
    race(2021, { poleMillis: 79_000 }),
    race(2022, { poleMillis: 0 }),
  ],
  null,
);
assert.deepEqual(poles.rows, [
  { id: "pole", headline: 79.75, detail: null, firstSeason: 2019, lastSeason: 2021, sample: 2 },
]);

// an alternate-layout outlier (Sakhir 2020, 53.377 s) must not set the headline
const withOutlier = buildCircuitDna(
  [race(2019, { poleMillis: 90_000 }), race(2020, { poleMillis: 53_377 }), race(2021, { poleMillis: 91_000 }), race(2022, { poleMillis: 92_000 })],
  null,
);
assert.equal(withOutlier.rows[0].headline, 90.5, "median ignores a single outlier");

// overtakes: null is unknown (not zero), counts give median and most
const overtakes = buildCircuitDna(
  [
    race(2018, { overtakesCount: 10 }),
    race(2019, { overtakesCount: null }),
    race(2020, { overtakesCount: 40 }),
    race(2021, { overtakesCount: 20 }),
    race(2022, { overtakesCount: 30 }),
  ],
  null,
);
const passRow = overtakes.rows.find((r) => r.id === "overtakes");
assert.ok(passRow, "overtakes row exists when counts exist");
assert.equal(passRow.headline, 25, "median of 10, 20, 30, 40 (null excluded)");
assert.equal(passRow.detail, 40, "most overtakes in one race");
assert.equal(passRow.sample, 4, "four races have a count");
assert.equal(passRow.firstSeason, 2018);
assert.equal(passRow.lastSeason, 2022);

// pit lane: races without stops are left out; detail is total stops
const pit = buildCircuitDna(
  [
    race(2018, { pitStopCount: 20, pitLaneAvgSec: 22 }),
    race(2019, { pitStopCount: null, pitLaneAvgSec: null }),
    race(2020, { pitStopCount: 4, pitLaneAvgSec: 24 }),
  ],
  null,
);
const pitRow = pit.rows.find((r) => r.id === "pitLane");
assert.ok(pitRow, "pit row exists");
assert.equal(pitRow.headline, 23, "median of race averages 22 and 24");
assert.equal(pitRow.detail, 24, "total stops across the two races");
assert.equal(pitRow.sample, 2, "races with a pit lane time");

// elevation: venue altitude is one fixed record, with no season range
const high = buildCircuitDna([], 2285);
assert.deepEqual(high.rows, [
  { id: "elevation", headline: 2285, detail: null, firstSeason: null, lastSeason: null, sample: 1 },
]);
assert.equal(buildCircuitDna([], null).rows.length, 0, "no altitude, no elevation row");

// a payload from before these fields existed leaves the new rows out and does not throw
const legacy = buildCircuitDna(
  [{ ...race(2019, { poleMillis: 90_000 }), overtakesCount: undefined, pitStopCount: undefined } as unknown as CircuitEraPolePoint],
  null,
);
assert.deepEqual(legacy.rows.map((r) => r.id), ["pole"], "legacy payload keeps only pole");

// nothing recorded: no rows, and the missing categories are named
const empty = buildCircuitDna([], null);
assert.equal(empty.rows.length, 0);
assert.ok(empty.missing.includes("Braking"), "braking is listed as missing");
assert.ok(empty.missing.includes("Weather"), "weather is listed as missing");
