// Self-check: share cards keep the spoiler rule, the 9:16 and 1:1 sizes, the source line and readable text.
import assert from "node:assert/strict";
import { MESSAGES, t, type Locale, type MessageKey } from "../src/client/lib/i18n";
import {
  biggestClimb,
  buildShareCard,
  SHARE_ATTRIBUTION,
  SHARE_FORMAT_SIZE,
  SHARE_FORMATS,
  type ShareCardInput,
  type ShareCopy,
} from "../src/client/lib/share-card";
import type { RaceResultRow } from "../src/shared/types";

const copyIn = (locale: Locale): ShareCopy => (key: MessageKey, vars?: Record<string, string | number>) => t(key, locale, vars);
const en = copyIn("en");

// Sizes: 9:16 is a phone story, 1:1 a square.
assert.equal(SHARE_FORMAT_SIZE.story.width * 16, SHARE_FORMAT_SIZE.story.height * 9, "story is 9:16");
assert.equal(SHARE_FORMAT_SIZE.square.width, SHARE_FORMAT_SIZE.square.height, "square is 1:1");

const inputs: ShareCardInput[] = [
  { kind: "result", title: "Monaco Grand Prix", subtitle: "Round 8 · 2026", winner: "Max Verstappen", pole: "Charles Leclerc", fastestLap: "Lando Norris", podium: ["Max Verstappen", "Lando Norris", "Oscar Piastri"] },
  { kind: "comeback", title: "Monaco Grand Prix", subtitle: "Round 8 · 2026", driver: "Lewis Hamilton", grid: 9, finish: 3 },
  { kind: "duel", title: "2026 season", subtitle: "Head to head", a: { name: "Max Verstappen", points: 212, wins: 5, position: 1 }, b: { name: "Lando Norris", points: 198, wins: 4, position: 2 } },
  { kind: "circuit", title: "Circuit de Monaco", subtitle: "Monte Carlo · Monaco", facts: [{ label: "Lap length", value: "3.337 km" }, { label: "Turns", value: "19" }] },
];

for (const format of SHARE_FORMATS) {
  for (const input of inputs) {
    for (const visible of [true, false]) {
      const layout = buildShareCard(input, format, visible, en);
      const size = SHARE_FORMAT_SIZE[format];
      assert.equal(layout.width, size.width, `${input.kind}/${format} width`);
      assert.equal(layout.height, size.height, `${input.kind}/${format} height`);
      assert.equal(layout.attribution, SHARE_ATTRIBUTION, "every card carries the source line");
      // Smallest text on the card, in PNG pixels: 32 px is about 10 px on a 360 px phone, the floor for the image.
      const m = layout.metrics;
      for (const size of [m.eyebrow, m.headline, m.line, m.rowLabel, m.rowValue, m.note, m.attribution]) {
        assert.ok(size >= 32, `${input.kind}/${format} text ${size}px is at least 32 px`);
      }
    }
  }
}
assert.ok(SHARE_ATTRIBUTION.includes("F1DB") && SHARE_ATTRIBUTION.includes("Slipstream"), "credit names the data and the app");

// Spoiler rule: with the result withheld, no winner, climb, points or wins are printed.
const hiddenJson = (input: ShareCardInput, format: "story" | "square") => JSON.stringify(buildShareCard(input, format, false, en));
for (const format of SHARE_FORMATS) {
  const result = buildShareCard(inputs[0], format, false, en);
  assert.equal(result.hidden, true);
  assert.deepEqual(result.rows, [], "no pole, lap or podium while hidden");
  assert.equal(result.note, en("share.hidden"));
  assert.equal(result.headline, "Monaco Grand Prix", "headline falls back to the event");
  for (const secret of ["Max Verstappen", "Charles Leclerc", "Lando Norris", "Oscar Piastri"]) {
    assert.ok(!hiddenJson(inputs[0], format).includes(secret), `result hidden: no "${secret}"`);
  }

  assert.ok(!hiddenJson(inputs[1], format).includes("Lewis Hamilton"), "comeback hidden: no driver");
  assert.ok(!hiddenJson(inputs[1], format).includes("P9"), "comeback hidden: no grid slot");
  assert.ok(!hiddenJson(inputs[2], format).match(/212|198|P1|P2/), "duel hidden: no points or positions");
  // A duel is still a pairing: the names are not a result.
  assert.equal(buildShareCard(inputs[2], format, false, en).headline, "Max Verstappen vs Lando Norris");
  // Circuits never hold a result, so they are never withheld.
  assert.equal(buildShareCard(inputs[3], format, false, en).hidden, false, "circuit is never withheld");
}

// Visible: the result, climb and duel numbers appear in the layout.
const shown = buildShareCard(inputs[0], "story", true, en);
assert.equal(shown.headline, "Max Verstappen");
assert.deepEqual(shown.rows.map((r) => r.label), ["Pole", "Fastest lap", "Podium"]);
assert.equal(shown.rows[2].value, "Max Verstappen · Lando Norris · Oscar Piastri");
assert.equal(shown.note, null);
const climb = buildShareCard(inputs[1], "square", true, en);
assert.equal(climb.headline, "Lewis Hamilton");
assert.equal(climb.lines[0], "Up 6 places");
assert.deepEqual(climb.rows.map((r) => r.value), ["P9", "P3"]);
assert.deepEqual(buildShareCard(inputs[1], "square", true, en).lines, ["Up 6 places", "Monaco Grand Prix"]);
assert.equal(buildShareCard({ kind: "comeback", title: "X", subtitle: "", driver: "A B", grid: 5, finish: 4 }, "square", true, en).lines[0], "Up 1 place", "singular for one place");
const duel = buildShareCard(inputs[2], "story", true, en);
assert.deepEqual(duel.rows.map((r) => r.value), ["212 – 198", "5 – 4", "P1 – P2"]);
assert.equal(buildShareCard({ kind: "duel", title: "t", subtitle: "s", a: { name: "A", points: 1, wins: 0, position: null }, b: { name: "B", points: 0, wins: 0, position: 2 } }, "story", true, en).rows.length, 2, "no position row without both positions");
assert.equal(buildShareCard(inputs[3], "story", true, en).headline, "Circuit de Monaco");
assert.deepEqual(buildShareCard(inputs[3], "story", true, en).rows.map((r) => r.label), ["Lap length", "Turns"]);
// No winner in the data: the event is the headline, not a blank.
assert.equal(buildShareCard({ kind: "result", title: "Event", subtitle: "s", winner: null, pole: null, fastestLap: null, podium: [] }, "story", true, en).headline, "Event");

// Biggest climb: the same bar and tie rule as the Race Story.
const row = (p: Partial<RaceResultRow>): RaceResultRow => ({ positionNumber: null, driverName: "Driver", gridPosition: null, ...p }) as RaceResultRow;
assert.equal(biggestClimb([row({ positionNumber: 1, gridPosition: 2 })]), null, "+1 is not a climb");
assert.equal(biggestClimb([row({ positionNumber: 9, driverName: "Out", gridPosition: 10 }), row({ positionNumber: null, driverName: "Ret", gridPosition: 20 })]), null, "a retirement is never a climb");
assert.equal(biggestClimb([row({ positionNumber: 3, driverName: "No Grid", gridPosition: null })]), null, "no grid, no climb");
assert.deepEqual(biggestClimb([row({ positionNumber: 1, driverName: "Ace", gridPosition: 10 }), row({ positionNumber: 4, driverName: "Bo", gridPosition: 8 })]), { driver: "Ace", grid: 10, finish: 1 }, "winner who climbed most");
assert.deepEqual(biggestClimb([row({ positionNumber: 5, driverName: "Late", gridPosition: 8 }), row({ positionNumber: 2, driverName: "Early", gridPosition: 5 })]), { driver: "Early", grid: 5, finish: 2 }, "tie at +3: better finish");

// Both locales: every string used on a card is translated, the withheld note is Indonesian in id.
const id = copyIn("id");
assert.equal(id("share.hidden"), MESSAGES.id["share.hidden"]);
assert.equal(buildShareCard(inputs[1], "square", true, id).lines[0], "Naik 6 posisi");
for (const locale of ["en", "id"] as const) {
  const copy = copyIn(locale);
  for (const format of SHARE_FORMATS) {
    for (const input of inputs) {
      for (const visible of [true, false]) {
        const layout = buildShareCard(input, format, visible, copy);
        const texts = [layout.eyebrow, layout.headline, ...layout.lines, ...layout.rows.flatMap((r) => [r.label]), layout.note ?? ""];
        for (const text of texts) {
          assert.ok(!/^share\.|^race\./.test(text), `${locale} ${input.kind}: "${text}" is translated, not a key`);
        }
      }
    }
  }
}

console.log("share cards: ok");
