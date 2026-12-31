// Self-check: the Monaco tour picks three corners in driving order, each camera waits about 80 m before its apex, and a stop carries the braking point of the lap.
import assert from "node:assert/strict";
import { buildCircuitTour } from "../src/client/lib/nightflight-tour";
import type { BuiltCircuit3D, CircuitCorner3D, SplineFrame3D, TelemetrySample3D } from "../src/client/lib/nightflight-types";

// A closed circle of radius 100 m with one frame per metre, so the lap length is 2πr.
const RADIUS = 100;
const TOTAL = 2 * Math.PI * RADIUS;
const frames: SplineFrame3D[] = Array.from({ length: Math.round(TOTAL) }, (_, i) => {
  const a = (i / TOTAL) * 2 * Math.PI;
  return {
    progress: i / TOTAL,
    sMeters: i,
    pos: [RADIUS * Math.cos(a), 0, RADIUS * Math.sin(a)],
    tangent: [-Math.sin(a), 0, Math.cos(a)],
    right: [0, 0, 0],
    up: [0, 1, 0],
    sector: 1,
    curvature: 0,
    speedHintKph: 200,
    isStraightZone: false,
  } as SplineFrame3D;
});

const corner = (number: number, progress: number, apexSpeedKph: number | null, entrySpeedKph: number | null = null): CircuitCorner3D => {
  const a = progress * 2 * Math.PI;
  return {
    number, letter: "", label: `T${number}`, progress, distanceM: progress * TOTAL,
    x: RADIUS * Math.cos(a), y: 0, z: RADIUS * Math.sin(a),
    direction: "Left", apexSpeedKph, entrySpeedKph, exitSpeedKph: null,
  };
};
const circuitWith = (corners: CircuitCorner3D[]) => ({ frames, totalLengthM: TOTAL, corners }) as unknown as BuiltCircuit3D;
const angle = (x: number, z: number) => Math.atan2(z, x);
const wrap = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

// Tours work on any circuit with corner data, not only Monaco.
// T9 is a fast apex with almost no braking (drop 2 km/h): it must not be picked for braking.
const five = circuitWith([corner(3, 0.5, 210, 230), corner(1, 0.02, 120), corner(6, 0.8, 58, 100), corner(9, 0.3, 300, 302), corner(11, 0.65, null)]);
assert.equal(buildCircuitTour(five, "spa").length, 3, "tour works for any circuit with corners");

// First corner after the line (T1), then the biggest braking drop (T3), then the slowest apex (T6), in driving order.
const tour = buildCircuitTour(five, "monaco");
assert.deepEqual(tour.map((s) => s.label), ["T1", "T3", "T6"], "three corners in driving order");
assert.deepEqual(tour.map((s) => s.reason), ["first", "braking", "slowest"], "reason for each pick");

// Each camera sits 80 m of lap behind its apex, 14 m up: about 79 m away in straight line.
const APPROACH_RAD = 80 / RADIUS;
for (const stop of tour) {
  const [cx, cy, cz] = stop.camera;
  const [tx, ty, tz] = stop.target;
  const away = Math.hypot(cx - tx, cy - ty, cz - tz);
  assert.ok(away > 76 && away < 82, `${stop.label} camera ${away.toFixed(1)} m from apex`);
  const apexAngle = angle(tx, tz);
  const camAngle = angle(cx, cz);
  const behind = wrap(apexAngle - camAngle);
  assert.ok(Math.abs(behind - APPROACH_RAD) < 0.02, `${stop.label} camera waits behind the apex`);
}

// The first corner sits just after the line, so its approach wraps around the lap end and stays on the road.
const first = tour[0];
assert.ok(first.camera.every(Number.isFinite), "wrapped approach is finite");
assert.ok(Math.abs(Math.hypot(first.camera[0], first.camera[2]) - RADIUS) < 1e-6, "wrapped camera stays on the road circle");

// Fewer than three corners: one corner with no timing still gives a stop; no corner gives none.
assert.equal(buildCircuitTour(circuitWith([corner(1, 0.1, null)]), "monaco").length, 1, "one corner, one stop");
assert.equal(buildCircuitTour(circuitWith([]), "monaco").length, 0, "no corners, no tour");
assert.equal(buildCircuitTour(circuitWith([corner(2, 0.4, 90), corner(4, 0.7, 90)]), "monaco").length, 2, "equal speeds still give distinct corners");

// Braking point: a lap that brakes from 120 m to 60 m before the apex at progress 0.5 (200 km/h down to 140 km/h).
// The stop at that apex carries the onset, 120 m before it; the stop on the straight carries none; no lap means none.
const lapBrakingAt = (apexProgress: number): TelemetrySample3D[] => frames.map((f) => {
  const d = ((((apexProgress - f.progress) % 1) + 1) % 1) * TOTAL;
  const braking = d >= 60 && d <= 120;
  return { timeSec: f.sMeters / 50, progress: f.progress, x: 0, y: 0, z: 0, speed: braking ? 140 + (d - 60) : d < 60 ? 140 : 200, throttle: 0, brake: braking ? 100 : 0, gear: 5, rpm: 10000, drs: false, lateralM: 0 };
});
const braked = buildCircuitTour(circuitWith([corner(1, 0.02, 120), corner(3, 0.5, 210, 230)]), "monaco", lapBrakingAt(0.5));
const brakingStop = braked.find((s) => s.label === "T3")!;
assert.ok(brakingStop.brakingPoint && Math.abs(brakingStop.brakingPoint.distanceM - 120) < 2, `braking stop carries its point: ${brakingStop.brakingPoint?.distanceM}`);
assert.equal(braked.find((s) => s.label === "T1")!.brakingPoint, null, "a stop on the straight has no braking point");
assert.equal(buildCircuitTour(circuitWith([corner(3, 0.5, 210, 230)]), "monaco", []).at(0)?.brakingPoint, null, "an empty lap gives no braking point");

console.log(`tour checks passed: ${tour.map((s) => `${s.label} (${s.reason})`).join(", ")}`);
