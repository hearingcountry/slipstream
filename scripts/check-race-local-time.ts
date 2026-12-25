// Self-check: the race start shows the device's time zone with UTC as reference, and never "Invalid Date".
import assert from "node:assert/strict";
import { formatRaceStart, raceStartInstant } from "../src/client/modules/race/lib/race-local-time";

// Fixed zones so the expected text does not depend on where this runs. Jakarta has no DST; New York is still EST at 02:00 UTC on 8 Mar 2026.
const JKT = "Asia/Jakarta";
const NYC = "America/New_York";

assert.equal(formatRaceStart("2026-03-08", "14:00:00", JKT), "Mar 8 · 21:00 GMT+7 · 14:00 UTC", "normal time");
assert.equal(formatRaceStart("2026-03-08", "14:00", JKT), "Mar 8 · 21:00 GMT+7 · 14:00 UTC", "HH:MM without seconds");
assert.equal(formatRaceStart("2026-03-08", "00:00:00", JKT), "Mar 8 · 07:00 GMT+7 · 00:00 UTC", "UTC midnight, same local day");

// Day change: the local date is shown when it differs from the UTC race date.
assert.equal(formatRaceStart("2026-03-08", "18:30:00", JKT), "Mar 8 · Mar 9, 01:30 GMT+7 · 18:30 UTC", "local day after UTC");
assert.equal(formatRaceStart("2026-03-08", "17:00:00", JKT), "Mar 8 · Mar 9, 00:00 GMT+7 · 17:00 UTC", "exact local midnight is the next day");
assert.equal(formatRaceStart("2026-03-08", "02:00:00", NYC), "Mar 8 · Mar 7, 21:00 GMT-5 · 02:00 UTC", "local day before UTC");

// Missing or malformed time: date only, no clock.
assert.equal(formatRaceStart("2026-03-08", null, JKT), "Mar 8", "missing time");
assert.equal(formatRaceStart("2026-03-08", "", JKT), "Mar 8", "empty time");
for (const bad of ["25:00", "14:61", "14:00 UTC", "2pm", "14", "14:00:61"]) {
  assert.equal(formatRaceStart("2026-03-08", bad, JKT), "Mar 8", `malformed time ${bad}`);
}
assert.equal(raceStartInstant("2026-03-08", "14:00:00.250Z")?.toISOString(), "2026-03-08T14:00:00.000Z", "fraction and Z accepted, fraction dropped (display is to the minute)");

// Invalid date: a dash, never "Invalid Date".
assert.equal(formatRaceStart("2026-02-30", "14:00", JKT), "—", "impossible date");
assert.equal(formatRaceStart("", null, JKT), "—", "empty date");

// Device zone (no override): whatever the zone, the UTC reference is always there.
assert.match(formatRaceStart("2026-03-08", "14:00:00"), /· 14:00 UTC$/, "device zone keeps UTC reference");

for (const out of [formatRaceStart("2026-03-08", "14:00", JKT), formatRaceStart("2026-03-08", null), formatRaceStart("x", "1:1")]) {
  assert.doesNotMatch(out, /Invalid|undefined|NaN/, "no Invalid Date or undefined");
}

console.log("check-race-local-time: all assertions passed");
