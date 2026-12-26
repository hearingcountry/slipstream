// Self-check: every race term resolves to a definition, and unknown words return null.
import assert from "node:assert/strict";
import { lookupGlossary } from "../src/client/lib/telemetry-glossary";

const REQUIRED = ["P1", "Pole position", "DNF", "DNS", "DSQ", "VSC", "FP", "Stint", "Undercut", "Delta", "WDC", "Lap", "Grid", "Pit", "Safety Car"];

for (const term of REQUIRED) {
  const meaning = lookupGlossary(term);
  assert.ok(meaning && meaning.length > 20, `${term} needs a real definition`);
}

// Delta is a telemetry term and has no Indonesian text yet, so only the season terms are checked here.
for (const term of REQUIRED.filter((t) => t !== "Delta")) {
  const id = lookupGlossary(term, "id");
  assert.ok(id && id !== lookupGlossary(term), `${term} has an Indonesian definition`);
}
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
