// Self-check: the duel strip places the car behind from the metres already on screen, with the car ahead at the right end.
import assert from "node:assert/strict";
import { GAP_STRIP_M, gapStripBehindPct } from "../src/client/lib/nightflight-track";

assert.equal(gapStripBehindPct(0), 100, "level cars share the right end");
assert.equal(gapStripBehindPct(GAP_STRIP_M / 2), 50, "half the strip is half the strip length");
assert.equal(gapStripBehindPct(-GAP_STRIP_M / 2), 50, "the sign of the gap does not move the marker");
assert.equal(gapStripBehindPct(GAP_STRIP_M), 0, "a gap of the full strip reaches the left end");
assert.equal(gapStripBehindPct(3 * GAP_STRIP_M), 0, "longer gaps stop at the left end");
assert.equal(gapStripBehindPct(Number.NaN), 100, "a missing gap draws no separation");

let last = 101;
for (let m = 0; m <= 1000; m += 5) {
  const pct = gapStripBehindPct(m);
  assert.ok(pct <= last && pct >= 0 && pct <= 100, `monotone and inside the strip at ${m} m`);
  last = pct;
}
console.log("check-gap-strip: ok");
