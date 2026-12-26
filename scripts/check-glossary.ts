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

console.log(`check-glossary: ${REQUIRED.length} required terms resolve in English and Indonesian, unknown terms return null`);
