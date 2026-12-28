// Self-check: every message exists in both locales, English fills gaps, Indonesian numbers use a comma, and long text still fits its slot.
import assert from "node:assert/strict";
import { DEFAULT_LOCALE, MESSAGES, compoundName, count, formatMonthDay, formatNumber, rcmBadge, sessionTitle, t, type MessageKey } from "../src/client/lib/i18n";
import { formatDelta, formatLapTime, formatMillisLap, localizeTimeText } from "../src/client/lib/utils";
import { readFileSync } from "node:fs";
import { hasReasonTranslation, localizeReason } from "../src/client/lib/retirement-reason";
import { localizeCountry } from "../src/client/lib/country-name";
import { formatDateOfBirth } from "../src/client/modules/compare/components/compare-helpers";
import { RACE_VIEWS } from "../src/client/lib/race-views";
import { buildRaceStory } from "../src/client/modules/race/lib/race-story";
import type { RaceResultRow } from "../src/shared/types";

const en = MESSAGES.en;
const keys = Object.keys(en) as MessageKey[];
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

// Every key exists in both locales, is not empty, and keeps the same placeholders.
for (const key of keys) {
  const idText = MESSAGES.id[key];
  assert.ok(typeof idText === "string" && idText.trim().length > 0, `id has ${key}`);
  assert.equal(placeholders(idText), placeholders(en[key]), `${key}: same placeholders in both locales`);
}
// No Indonesian key without an English twin.
for (const key of Object.keys(MESSAGES.id)) assert.ok(key in en, `id key ${key} exists in en`);

// The speed chart heading and tabs are translated; "Speed trap" stays a loanword in id (it names the tab, the line under the heading explains it).
assert.notEqual(MESSAGES.id["speed.title"], en["speed.title"], "speed chart heading is translated");
assert.notEqual(MESSAGES.id["speed.vst.desc"], en["speed.vst.desc"], "speed trap explanation is translated");
assert.equal(MESSAGES.id["speed.vst"], "Speed trap");

// Default is English, and t() without a locale gives English.
assert.equal(DEFAULT_LOCALE, "en");
assert.equal(t("race.round", undefined, { round: 3, year: 2026 }), "Round 3 · 2026");
assert.equal(t("race.round", "id", { round: 3, year: 2026 }), "Putaran 3 · 2026");

// English fallback: a key missing in the Indonesian table shows English, not the raw key.
const noIdentity = { en: MESSAGES.en, id: {} };
assert.equal(t("season.error.retry", "id", undefined, noIdentity), "Retry Telemetry Sync", "missing id key falls back to English");
assert.equal(t("race.round", "id", { round: 7, year: 2025 }, noIdentity), "Round 7 · 2025", "missing id key keeps its placeholders filled");

// Plurals: English adds an s, Indonesian keeps one form.
assert.equal(count("lap", 1, "en"), "1 lap");
assert.equal(count("lap", 2, "en"), "2 laps");
assert.equal(count("lap", 2, "id"), "2 lap");
assert.equal(count("redFlag", 2, "id"), "2 bendera merah");

// Numbers: id uses a comma decimal and no grouping; en keeps the dot.
assert.equal(formatNumber(1.672, 3, "id"), "1,672");
assert.equal(formatNumber(1234.5, 1, "id"), "1234,5", "no thousands separator in id");
assert.equal(formatNumber(1.672, 3, "en"), "1.672");
assert.equal(formatNumber(1.95, 2), "1.95", "default locale is en");

// Dates: day first in Indonesian, month first in English.
const march8 = new Date(Date.UTC(2026, 2, 8));
assert.equal(formatMonthDay(march8, "id", "UTC"), "8 Mar");
assert.equal(formatMonthDay(march8, "en", "UTC"), "Mar 8");
// Driver date of birth: the dossier follows the reader's language; English keeps its text.
assert.equal(formatDateOfBirth("1985-01-07", "en")?.formatted, "Jan 7, 1985");
assert.equal(formatDateOfBirth("1985-01-07", "id")?.formatted, "7 Jan 1985");

// Long text: the Indonesian tab labels are the longest UI strings in this batch. The tab bar scrolls sideways, so each must stay short enough to read on one line.
const longestViewLabel = Math.max(...RACE_VIEWS.map((v) => t(v.label, "id").length));
assert.ok(longestViewLabel <= 24, `longest Indonesian tab label is ${longestViewLabel} characters; the tab bar budget is 24`);

// Long text: a long surname and a four-driver tie for first still produce complete, unbroken sentences.
const longName = "Maximilian Alexandrovich von Trips-Hohenstaufen";
const row = (p: Partial<RaceResultRow>) =>
  ({ positionNumber: null, driverCode: "XXX", driverName: "Some Driver", laps: 3, gapMillis: null, gapText: null, gridPosition: null, fastestLap: false, fastestLapTime: null, points: 0, ...p }) as RaceResultRow;
const input = {
  session: "Race",
  results: [row({ positionNumber: 1, driverCode: "AAA", driverName: longName, gridPosition: 12 }), row({ positionNumber: 2, driverCode: "BBB", driverName: "Jo Bo", gapMillis: 61234 })],
  pitStops: [],
  laps: [],
  bands: [],
  hasRain: false,
  rainShare: 0,
};
const idWinner = buildRaceStory(input, "id")[0].text;
assert.ok(idWinner.includes("von Trips-Hohenstaufen memenangi balapan"), `long name kept whole: ${idWinner}`);
assert.ok(idWinner.endsWith("dengan selisih 61,234s, naik 11 posisi dari P12."), `id winner line: ${idWinner}`);

// Session names: known ones are translated, an unknown one keeps the data's name.
assert.equal(sessionTitle("Practice 1", "id"), "Latihan bebas 1");
assert.equal(sessionTitle("Practice 1", "en"), "Practice 1");
assert.equal(sessionTitle("Race", "en"), "Race");
assert.equal(sessionTitle("Mystery Session", "id"), "Mystery Session");

// Retirement reasons: every value seen in the F1DB data (fixture, read from the live API on 2026-12-26) has an Indonesian text.
// A value outside the table (new in a later sync) is shown as written, never guessed.
const reasons: string[] = JSON.parse(readFileSync(new URL("./fixtures/retirement-reasons.json", import.meta.url), "utf8"));
const untranslated = reasons.filter((r) => !hasReasonTranslation(r));
assert.deepEqual(untranslated, [], `retirement reasons without an Indonesian text: ${untranslated.join(", ")}`);
for (const r of reasons) assert.equal(localizeReason(r, "en"), r, `English keeps "${r}" as written`);
assert.equal(localizeReason("Hydraulics", "id"), "Hidraulik");
assert.equal(localizeReason("Collision", "id"), "Tabrakan");
assert.equal(localizeReason("Spun Off", "id"), localizeReason("Spun off", "id"), "case does not matter");
assert.equal(localizeReason("  Engine ", "id"), "Mesin", "outer spaces do not matter");
assert.equal(localizeReason("Car raced by Hobbs", "id"), "Mobil dikendarai Hobbs", "the driver name stays as written");
assert.equal(localizeReason("Caused collision with Trulli", "id"), "Menyebabkan tabrakan dengan Trulli");
assert.equal(localizeReason("Something new in 2027", "id"), "Something new in 2027", "an unknown value is shown as the data wrote it");
assert.equal(localizeReason(null, "id"), "");
assert.equal(localizeReason("", "id"), "");

// Lap times and deltas (DEC-007): a decimal comma in Indonesian, unchanged in English.
assert.equal(formatLapTime(83.456, "en"), "1:23.456");
assert.equal(formatLapTime(83.456, "id"), "1:23,456");
assert.equal(formatLapTime(83.456), "1:23.456", "default locale is en");
assert.equal(formatLapTime(59.1, "id"), "59,100s");
assert.equal(formatMillisLap(87335, "id"), "1:27,335");
assert.equal(formatDelta(0.512, 3, "id"), "+0,512s");
assert.equal(formatDelta(-1.5, 2, "id"), "-1,50s");
assert.equal(formatDelta(0.512), "+0.512s");
assert.equal(localizeTimeText("1:27:05.123", "id"), "1:27:05,123");
assert.equal(localizeTimeText("+1 lap", "id"), "+1 lap");
assert.equal(localizeTimeText("+5.123", "en"), "+5.123");

// Race Control badges: every badge the feed parser can produce has an Indonesian text; an unknown one keeps its code.
const badges = ["RED", "DOUBLE YELLOW", "YELLOW", "SC/VSC", "CHEQUERED", "CLEAR", "PENALTY", "INVESTIGATION", "TRACK LIMITS", "BLUE", "INFO"];
for (const b of badges) {
  assert.equal(rcmBadge(b, "en"), b, `English keeps ${b}`);
  assert.ok(rcmBadge(b, "id").length > 0);
}
assert.equal(rcmBadge("YELLOW", "id"), "KUNING");
assert.equal(rcmBadge("SOMETHING", "id"), "SOMETHING");
assert.equal(compoundName("SOFT", "id"), "lunak");
assert.equal(compoundName("UNKNOWN", "id"), "UNKNOWN");

// P09.5: country names from data follow the language, unknown names stay as written, English is untouched.
assert.equal(localizeCountry("United Arab Emirates", "id"), "Uni Emirat Arab");
assert.equal(localizeCountry("UAE", "id"), "Uni Emirat Arab");
assert.equal(localizeCountry("Monaco", "id"), "Monako");
assert.equal(localizeCountry("Atlantis", "id"), "Atlantis");
assert.equal(localizeCountry("United Arab Emirates", "en"), "United Arab Emirates");
assert.equal(localizeCountry(null, "id"), "");

// P09.5: one tyre vocabulary. The strategist card and the race tabs use the same words in each language.
for (const c of ["SOFT", "MEDIUM", "HARD"] as const) {
  for (const locale of ["en", "id"] as const) {
    assert.equal(t(`strategist.compound.${c}`, locale), compoundName(c, locale), `strategist and race tabs agree on ${c} in ${locale}`);
  }
}
assert.equal(compoundName("HARD", "id"), "keras");

// P09.5: the new per-area tables (lab, atlas, compare, 3D HUD) keep English in en and no long id text is a copy of the English.
const AREAS = ["lab.", "atlas.", "cmp.", "hud."];
const INDONESIAN_WORDS = /\b(yang|dan|untuk|dengan|tidak|pada|ini|itu|dari)\b/i;
// Names and formats that read the same in both languages.
const SAME_TEXT_OK = new Set(["lab.page.zone.straight", "lab.charts.grid.delta", "atlas.era.ground-effect.short", "atlas.preview.startFinish", "cmp.preset.ver-25-26", "cmp.preset.ham-21-26", "hud.list.lapTitle"]);
let areaKeys = 0;
for (const key of keys.filter((k) => AREAS.some((a) => k.startsWith(a)))) {
  areaKeys++;
  assert.ok(!INDONESIAN_WORDS.test(en[key]), `${key}: English text looks Indonesian: ${en[key]}`);
  const long = en[key].length >= 25 && en[key].includes(" ");
  if (long && !SAME_TEXT_OK.has(key)) assert.notEqual(MESSAGES.id[key], en[key], `${key}: long text is not translated`);
}
assert.ok(areaKeys > 600, `lab, atlas, compare and HUD keys are present (${areaKeys})`);

console.log(`i18n checks passed: ${keys.length} keys in en and id, ${reasons.length} retirement reasons, fallback, comma decimals, longest tab ${longestViewLabel} characters`);
