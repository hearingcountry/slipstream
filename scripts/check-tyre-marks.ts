// Self-check: tyre marks start only when sliding or braking hard at speed, and fade from full to nothing over their life.
import assert from "node:assert/strict";
import { tyreMarkAlpha, tyreMarkOn } from "../src/client/lib/nightflight-car";

// Gate: no marks when slow, when driving straight with light braking, or when braking is hard but the car is slow.
assert.equal(tyreMarkOn(0, 0, 250), false, "straight at speed");
assert.equal(tyreMarkOn(40, 1, 250), false, "light braking and cornering");
assert.equal(tyreMarkOn(100, 0, 40), false, "hard braking below 60 km/h");
assert.equal(tyreMarkOn(0, 2, 150), true, "slide at speed");
assert.equal(tyreMarkOn(80, 0, 200), true, "hard braking at speed");

// Opacity: full at the start, fading monotonically, gone at the end of its life.
assert.ok(Math.abs(tyreMarkAlpha(0, 6) - 0.6) < 1e-9, "full opacity when laid");
const curve = [0, 1.5, 3, 4.5, 5.9].map((age) => tyreMarkAlpha(age, 6));
assert.ok(curve.every((a, i) => i === 0 || a < curve[i - 1]), "fades out");
assert.equal(tyreMarkAlpha(6, 6), 0, "gone at its life");
assert.equal(tyreMarkAlpha(9, 6), 0, "stays gone");

console.log("tyre marks: ok");
