// Self-check: tyre smoke appears only under hard braking or a slide at speed, fades in and out over its life, and grows.
import assert from "node:assert/strict";
import { smokeAlpha, smokeSize, smokeStrength } from "../src/client/lib/nightflight-car";

// Gate: light braking, slow speed and normal cornering make no smoke.
assert.equal(smokeStrength(30, 1, 200), 0, "light braking");
assert.equal(smokeStrength(100, 0, 30), 0, "hard braking below 50 km/h");
assert.equal(smokeStrength(0, 1, 200), 0, "normal cornering");
assert.ok(smokeStrength(80, 0, 200) > 0.5, "hard braking at speed");
assert.ok(smokeStrength(0, 4, 150) > 0.5, "slide at speed");
assert.ok(smokeStrength(100, 6, 250) <= 1, "strength stays within 0..1");

// Opacity: none at spawn or death, fades in quickly, peaks below 0.42 and scales with strength.
assert.equal(smokeAlpha(0, 1.5, 1), 0, "no opacity at spawn");
assert.equal(smokeAlpha(1.5, 1.5, 1), 0, "no opacity at death");
assert.equal(smokeAlpha(0.5, 1.5, 0), 0, "no opacity without strength");
const curve = [0.06, 0.2, 0.5, 0.9, 1.2].map((age) => smokeAlpha(age, 1.5, 1));
assert.ok(curve[1] > curve[0] && curve[2] > curve[1] * 0.5, "fades in");
assert.ok(curve[3] < curve[2] && curve[4] < curve[3], "fades out");
assert.ok(Math.max(...curve) <= 0.42 + 1e-9, "peak opacity capped");
assert.ok(smokeAlpha(0.5, 1.5, 1) > smokeAlpha(0.5, 1.5, 0.5), "stronger braking, more opaque");

// Size: starts near 0.9 m and grows to 3.3 m over its life.
assert.ok(Math.abs(smokeSize(0, 1.5) - 0.9) < 1e-9, "starts at 0.9 m");
assert.ok(Math.abs(smokeSize(1.5, 1.5) - 3.3) < 1e-9, "ends at 3.3 m");
assert.ok(smokeSize(0.8, 1.5) > smokeSize(0.4, 1.5), "grows over life");

console.log("car smoke: ok");
