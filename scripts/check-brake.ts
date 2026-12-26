// Self-check: the braking point comes from the lap's own brake samples, missing data gives null (never 0), and a guess is scored by metres.
import assert from "node:assert/strict";
import { BRAKE_CLOSE_M, BRAKE_WINDOW_M, findBrakingPoint, scoreBrakeGuess } from "../src/client/lib/nightflight-brake";
import type { TelemetrySample3D } from "../src/client/lib/nightflight-types";

const LAP_M = 4000;
const APEX = 0.5; // apex at 2000 m
// A car at 60 m/s (216 km/h) sampled every 0.25 s (15 m), braking from 120 m before the apex and slowing to 80 km/h at the apex.
const lap = (brakeFrom: number | null, step = 15, speedOf = (d: number) => (d > 120 ? 216 : 80 + (d / 120) * 136)): TelemetrySample3D[] => {
  const out: TelemetrySample3D[] = [];
  for (let m = 1500; m <= 2300; m += step) {
    const d = 2000 - m; // metres before the apex; negative after it
    out.push({
      timeSec: m / 60, progress: m / LAP_M, x: 0, y: 0, z: 0, speed: speedOf(d), throttle: 0,
      brake: brakeFrom != null && d <= brakeFrom && d >= 0 ? 100 : 0, gear: 3, rpm: 8000, drs: false, lateralM: 0,
    });
  }
  return out;
};

// Brake on at 120 m before the apex: found at the first sample that has it (1890 m, so 110 m before; samples are 15 m apart).
const hit = findBrakingPoint(lap(120), APEX, LAP_M);
assert.ok(hit, "braking point found");
assert.ok(Math.abs(hit.distanceM - 120) <= 15, `onset within one sample spacing of 120 m, got ${hit.distanceM}`);
assert.ok(hit.speedKph > 80 && hit.speedKph <= 216, "speed at onset is from the sample");
assert.ok(Math.abs(hit.timeSec - (2000 - hit.distanceM) / 60) < 1e-9, "time is the onset sample's time");

// Missing data is null, not 0: a lap with no brake channel (the loader fills zeros), no real slowing, braking before the window, wide gaps.
assert.equal(findBrakingPoint(lap(null), APEX, LAP_M), null, "no brake on the lap");
assert.equal(findBrakingPoint(lap(120, 15, () => 200), APEX, LAP_M), null, "brake flag without a speed drop");
assert.equal(findBrakingPoint(lap(400), APEX, LAP_M), null, "braking began before the 300 m window");
assert.equal(findBrakingPoint(lap(120, 50), APEX, LAP_M), null, "samples 50 m apart cannot place the onset");
assert.equal(findBrakingPoint([], APEX, LAP_M), null, "no samples");

// A corner just after the line: the approach wraps around the end of the lap and the onset is found on the far side of progress 0.
const wrap: TelemetrySample3D[] = [];
for (let m = 3700; m <= 4000 + 200; m += 15) {
  const d = 4100 - m; // apex at 100 m after the line
  wrap.push({
    timeSec: m / 60, progress: (m % LAP_M) / LAP_M, x: 0, y: 0, z: 0, speed: d > 90 ? 216 : 80 + (d / 90) * 136, throttle: 0,
    brake: d <= 90 && d >= 0 ? 100 : 0, gear: 3, rpm: 8000, drs: false, lateralM: 0,
  });
}
const across = findBrakingPoint(wrap, 100 / LAP_M, LAP_M);
assert.ok(across && Math.abs(across.distanceM - 90) <= 15, "onset found across the line");

// Two zones before one apex: the one that sheds the most speed wins.
const two = lap(120).map((s) => (s.progress * LAP_M >= 1750 && s.progress * LAP_M <= 1770 ? { ...s, brake: 100, speed: 210 } : s));
assert.ok(Math.abs(findBrakingPoint(two, APEX, LAP_M)!.distanceM - 120) <= 15, "main zone, not the small tap");

// Scoring: early is farther from the apex than the lap, late is nearer, the close band is symmetric.
assert.deepEqual(scoreBrakeGuess(150, 100), { diffM: 50, verdict: "early" });
assert.deepEqual(scoreBrakeGuess(60, 100), { diffM: 40, verdict: "late" });
assert.equal(scoreBrakeGuess(100 + BRAKE_CLOSE_M, 100).verdict, "close");
assert.equal(scoreBrakeGuess(100 - BRAKE_CLOSE_M, 100).verdict, "close");
assert.equal(scoreBrakeGuess(100 + BRAKE_CLOSE_M + 1, 100).verdict, "early");
assert.equal(BRAKE_WINDOW_M, 300);

console.log(`brake checks passed: onset ${hit.distanceM.toFixed(0)} m before the apex at ${hit.speedKph.toFixed(0)} km/h`);
