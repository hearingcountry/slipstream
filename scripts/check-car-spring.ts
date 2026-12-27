// Self-check: the brake dive is a damped spring. A step overshoots and rings back, release bounces below neutral, and it stays finite at the largest frame step.
import assert from "node:assert/strict";
import { stepSpring, type Spring } from "../src/client/lib/nightflight-car";

const W = 8.5, Z = 0.25;
const run = (dt: number, seconds: number, targets: (t: number) => number): { peak: number; trough: number; sign: number; last: number; finite: boolean } => {
  const s: Spring = { x: 0, v: 0 };
  let peak = -Infinity, trough = Infinity, sign = 0, prev = 0, finite = true;
  for (let t = 0; t < seconds; t += dt) {
    const target = targets(t);
    stepSpring(s, target, W, Z, dt);
    if (!Number.isFinite(s.x) || !Number.isFinite(s.v)) finite = false;
    peak = Math.max(peak, s.x); trough = Math.min(trough, s.x);
    const d = s.x - target;
    if (prev !== 0 && Math.sign(d) !== prev && Math.abs(d) > 1e-6) sign++;
    if (Math.abs(d) > 1e-6) prev = Math.sign(d);
  }
  return { peak, trough, sign, last: s.x, finite };
};

// Step to 1 at 60 fps: overshoot about 44 %, rings at least twice before it settles.
const step = run(1 / 60, 6, () => 1);
assert.ok(step.finite, "finite at 60 fps");
assert.ok(step.peak > 1.25 && step.peak < 1.6, `overshoot near 44 %, got ${step.peak.toFixed(3)}`);
assert.ok(step.sign >= 2, `rings back across target at least twice, got ${step.sign} crossings`);
assert.ok(Math.abs(step.last - 1) < 0.01, `settles on target, got ${step.last.toFixed(4)}`);

// Release from 1 to 0 (brake let go): the body bounces below neutral.
const release = run(1 / 60, 6, (t) => (t < 4 ? 1 : 0));
assert.ok(release.trough < -0.15, `bounces below neutral after release, got ${release.trough.toFixed(3)}`);

// The largest frame step the update clamps to (0.05 s) stays stable and settles too.
const big = run(0.05, 20, () => 1);
assert.ok(big.finite && Math.abs(big.peak) < 3, `stable at 0.05 s, peak ${big.peak.toFixed(3)}`);
assert.ok(Math.abs(big.last - 1) < 0.01, "settles at 0.05 s");

console.log("car spring: ok");
