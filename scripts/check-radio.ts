// Self-check: clip names map to a driver number and race date, and search matches split cleanly.
import assert from "node:assert/strict";
import { parseRadioClip } from "../src/shared/radio-clip";
import { splitMatches } from "../src/client/modules/radio/lib/highlight";

assert.deepEqual(parseRadioClip("LEWHAM01_44_20240526_151201.MP3"),
  { driverNumber: 44, raceDates: ["2024-05-26", "2024-05-27"] });
assert.deepEqual(parseRadioClip("VER_3_20261231_235959.mp3")?.raceDates, ["2026-12-31", "2027-01-01"], "year rolls over");
assert.equal(parseRadioClip("notes.txt"), null);

assert.deepEqual(splitMatches("Box, box now", "box"), ["", "Box", ", ", "box", " now"]);
assert.deepEqual(splitMatches("why? (really)", "? ("), ["why", "? (", "really)"], "regex characters are literal");
assert.deepEqual(splitMatches("plain", " "), ["plain"]);
console.log("check-radio: ok");
