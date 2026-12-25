// Self-check: every race term resolves to a definition, and unknown words return null.
import assert from "node:assert/strict";
import { lookupGlossary } from "../src/client/lib/telemetry-glossary";

const REQUIRED = ["P1", "Pole position", "DNF", "DNS", "DSQ", "VSC", "FP", "Stint", "Undercut", "Delta", "WDC"];

for (const term of REQUIRED) {
  const meaning = lookupGlossary(term);
  assert.ok(meaning && meaning.length > 20, `${term} needs a real definition`);
}

assert.equal(lookupGlossary("stint"), lookupGlossary("Stint"), "lookup ignores case");
assert.equal(lookupGlossary("  DNF "), lookupGlossary("DNF"), "lookup trims spaces");
assert.equal(lookupGlossary("Bananas"), null, "unknown term returns null");
assert.equal(lookupGlossary(""), null, "empty term returns null");

console.log(`check-glossary: ${REQUIRED.length} required terms resolve, unknown terms return null`);
