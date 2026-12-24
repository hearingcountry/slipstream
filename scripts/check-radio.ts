// Self-check: clip names map to a driver number and race weekend, and search and highlight agree on whole-word starts.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { parseRadioClip } from "../src/shared/radio-clip";
import { splitMatches } from "../src/client/modules/radio/lib/highlight";
import { phraseCondition } from "../src/worker/modules/radio/search";

assert.deepEqual(parseRadioClip("LEWHAM01_44_20240526_151201.MP3"),
  { driverNumber: 44, raceDates: ["2024-05-26", "2024-05-27", "2024-05-28", "2024-05-29"] });
assert.deepEqual(parseRadioClip("VER_3_20261231_235959.mp3")?.raceDates, ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"], "year rolls over");
assert.equal(parseRadioClip("notes.txt"), null);

assert.deepEqual(splitMatches("Box, box now", "box"), ["", "Box", ", ", "box", " now"]);
assert.deepEqual(splitMatches("why? (really)", "? ("), ["why", "? (", "really)"], "regex characters are literal");
assert.deepEqual(splitMatches("plain", " "), ["plain"]);
assert.deepEqual(splitMatches("Gearbox, boxing, Box", "box"), ["Gearbox, ", "box", "ing, ", "Box", ""], "only word starts");

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE radio_transcripts (transcript TEXT)");
const long = "we are looking at the left front tyre temperature now";
const texts = [
  "Box, box now", "The gearbox is gone", "Good boxing", "(box) please", "\"Box\"", "in-box", "Pérez is behind", "100% push", "1000 push",
  "a [b] c", "a_b", "axb", "Is it *?", "", `OK, ${long}.`,
];
for (const text of texts) db.prepare("INSERT INTO radio_transcripts VALUES (?)").run(text);
const search = (phrase: string) => {
  const { sql, binds } = phraseCondition(phrase);
  for (const pattern of binds.slice(1)) assert.ok(Buffer.byteLength(pattern) <= 50, `D1 pattern limit: ${pattern}`);
  return db.prepare(`SELECT transcript FROM radio_transcripts WHERE ${sql}`).all(...binds).map((row) => row.transcript);
};
assert.deepEqual(search("box"), ["Box, box now", "Good boxing", "(box) please", "\"Box\"", "in-box"]);
assert.deepEqual(search("rez"), [], "an accented letter is part of the word");
assert.deepEqual(search("100%"), ["100% push"], "% is literal");
assert.deepEqual(search("a_b"), ["a_b"], "_ is literal");
assert.deepEqual(search("a [b]"), ["a [b] c"], "GLOB brackets are literal");
assert.deepEqual(search(long), [`OK, ${long}.`], "longer than one D1 pattern");
for (const phrase of ["box", "rez", "100%", "a [b]", "*?", "?", "[b]", "' OR 1=1 --", "é".repeat(40), "*".repeat(40), long]) {
  assert.deepEqual(search(phrase), texts.filter((text) => splitMatches(text, phrase).length > 1), `API and highlight agree on ${phrase}`);
}
console.log("check-radio: ok");
