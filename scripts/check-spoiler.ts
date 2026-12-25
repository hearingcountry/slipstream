// Self-check: spoiler-free hides a race result until that same round is revealed.
import assert from "node:assert/strict";
import { isResultVisible } from "../src/client/lib/spoiler-free";

assert.equal(isResultVisible({ spoilerFree: false, revealedRound: null, round: 5 }), true, "spoiler-free off shows results");
assert.equal(isResultVisible({ spoilerFree: true, revealedRound: null, round: 5 }), false, "spoiler-free on hides results");
assert.equal(isResultVisible({ spoilerFree: true, revealedRound: 5, round: 5 }), true, "revealed round shows");
assert.equal(isResultVisible({ spoilerFree: true, revealedRound: 4, round: 5 }), false, "a reveal covers one race only");

console.log("check-spoiler: all assertions passed");
