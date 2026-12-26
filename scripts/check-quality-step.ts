// Self-check: slow frames step the 3D quality down one preset, calm frames step it back up, and a step-up that fails is not retried.
import assert from "node:assert/strict";
import { afterStep, newQualityBudget, photoFile, pushFrameGap, type QualityBudget } from "../src/client/lib/nightflight-quality";

/** Feeds frames of gapMs for durationMs and returns the first step (or null) and how many frames it took. */
function run(b: QualityBudget, gapMs: number, durationMs: number) {
  let t = 0, frames = 0;
  while (t < durationMs) {
    frames++;
    t += gapMs;
    const step = pushFrameGap(b, gapMs);
    if (step) return { step, frames, elapsed: t };
  }
  return { step: null, frames, elapsed: t };
}

// Steady 60 fps never steps down. A calm window reports "up"; the page ignores it when nothing is capped.
{
  const b = newQualityBudget();
  assert.notEqual(run(b, 16.7, 60000).step, "down");
}

// 3 fps (333 ms frames, what the low-end test machine reached) steps down after the settle time and one window.
{
  const b = newQualityBudget();
  const r = run(b, 333, 20000);
  assert.equal(r.step, "down");
  // Settle is 3 frames (1 s here), the window 3000 ms: the first step lands after about 4.3 s, not before
  assert.ok(r.elapsed >= 4000 && r.elapsed <= 5000, `step after ${r.elapsed} ms`);
}

// A machine at 0.4 fps (2.5 s frames, the software-GPU test box) still steps down, with no lower frame-time limit.
{
  const r = run(newQualityBudget(), 2500, 60000);
  assert.equal(r.step, "down");
}

// A gap longer than 10 s (sleeping machine, stalled tab) is not frame cost, even when it repeats.
{
  const b = newQualityBudget();
  b.settleFrames = 0;
  for (let i = 0; i < 50; i++) assert.equal(pushFrameGap(b, 20000), null);
  assert.equal(b.slowN, 0);
}

// A step-down starts a fresh measurement, and a step-up needs 20 s of calm frames.
{
  const b = newQualityBudget();
  b.settleFrames = 0;
  assert.equal(run(b, 40, 10000).step, "down");
  const after = afterStep(b, "down");
  assert.equal(after.slowN, 0);
  assert.equal(run(after, 16, 19000).step, null, "no step-up before 20 s");
  const again = newQualityBudget();
  again.settleFrames = 0;
  assert.equal(run(again, 16, 21000).step, "up");
}

// A step-up that gets slow again in its first window is blocked for the rest of the page.
{
  let b = newQualityBudget();
  b.settleFrames = 0;
  b = afterStep(b, "up"); // the page applied a step-up: probing starts
  assert.equal(b.probing, true);
  assert.equal(run(b, 40, 10000).step, "down");
  b = afterStep(b, "down");
  assert.equal(b.noRecover, true);
  assert.equal(run(b, 16, 60000).step, null, "a failed step-up is never retried");
}

// A step-up that holds for one window clears the probe, so a later slowdown does not block recovery.
{
  let b = afterStep(newQualityBudget(), "up");
  b.settleFrames = 0;
  assert.equal(run(b, 16, 3000).step, null);
  assert.equal(b.probing, false);
  assert.equal(run(b, 40, 4000).step, "down");
  assert.equal(afterStep(b, "down").noRecover, false);
}

// S07.1: each preset names its own copy of an aerial photo; Tinggi keeps the original file
assert.equal(photoFile("monaco-town.webp", "hemat"), "monaco-town-low.webp");
assert.equal(photoFile("monaco-town.webp", "seimbang"), "monaco-town-mid.webp");
assert.equal(photoFile("monaco-town.webp", "tinggi"), "monaco-town.webp");

console.log("check-quality-step: all assertions passed");
