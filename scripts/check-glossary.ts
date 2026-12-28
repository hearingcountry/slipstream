// Self-check: every race term resolves to a definition, and unknown words return null.
import assert from "node:assert/strict";
import { TELEMETRY_GLOSSARY, glossaryTermName, lookupGlossary } from "../src/client/lib/telemetry-glossary";

const REQUIRED = ["P1", "Pole position", "DNF", "DNS", "DSQ", "VSC", "FP", "Stint", "Undercut", "Delta", "WDC", "Lap", "Grid", "Pit", "Safety Car"];

for (const term of REQUIRED) {
  const meaning = lookupGlossary(term);
  assert.ok(meaning && meaning.length > 20, `${term} needs a real definition`);
}

for (const term of REQUIRED) {
  const id = lookupGlossary(term, "id");
  assert.ok(id && id !== lookupGlossary(term), `${term} has an Indonesian definition`);
}
// Every term in the lab's telemetry list has an Indonesian definition too.
for (const { term, meaning } of TELEMETRY_GLOSSARY) {
  const id = lookupGlossary(term, "id");
  assert.ok(id && id !== meaning && id.length > 20, `${term} has an Indonesian definition`);
}
assert.equal(glossaryTermName("Gear and RPM", "id"), "Gigi dan RPM");
assert.equal(glossaryTermName("Gear and RPM", "en"), "Gear and RPM");
assert.equal(glossaryTermName("Apex", "id"), "Apex");
assert.equal(lookupGlossary("stint"), lookupGlossary("Stint"), "lookup ignores case");
assert.equal(lookupGlossary("  DNF "), lookupGlossary("DNF"), "lookup trims spaces");
assert.equal(lookupGlossary("Bananas"), null, "unknown term returns null");
assert.equal(lookupGlossary(""), null, "empty term returns null");

// DEC-006: the loanwords the Season, Race and Story screens keep in English each have an Indonesian tap text.
for (const term of ["Lap", "Grid", "Pit", "VSC", "DNF", "Safety Car"]) {
  const id = lookupGlossary(term, "id");
  assert.ok(id && id.length > 40 && id !== lookupGlossary(term), `${term} has an Indonesian explanation`);
}

// Season claims: each season-dependent term names its season fact (sourced in the PR) in both languages.
// Sources: formula1.com qualifying history (knockout from 2006); formula1.com 2015 VSC; formula1.com weekend guide (sprint: one FP);
// formula1.com points article (WDC discards until 1991).
const SEASON_NOTES: Record<string, { en: string[]; id: string[] }> = {
  "Pole position": { en: ["2006", "Sprint"], id: ["2006", "Sprint"] },
  VSC: { en: ["2015"], id: ["2015"] },
  FP: { en: ["three", "FP1"], id: ["tiga", "FP1"] },
  WDC: { en: ["1950", "1991"], id: ["1950", "1991"] },
};
for (const [term, notes] of Object.entries(SEASON_NOTES)) {
  const en = lookupGlossary(term) ?? "";
  const id = lookupGlossary(term, "id") ?? "";
  for (const anchor of notes.en) assert.ok(en.includes(anchor), `${term} English season note mentions ${anchor}`);
  for (const anchor of notes.id) assert.ok(id.includes(anchor), `${term} Indonesian season note mentions ${anchor}`);
}

console.log(`check-glossary: ${REQUIRED.length} required terms resolve in English and Indonesian, unknown terms return null, ${Object.keys(SEASON_NOTES).length} season notes present`);
