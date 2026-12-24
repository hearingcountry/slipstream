// Self-check: the 3D car must follow its speed trace, not GPS timing noise, and battle gaps must match the lap times.
import assert from "node:assert/strict";
import { battleDelta, sampleDriverAtTime, smoothLapMotion } from "../src/client/lib/nightflight-track";
import type { BuiltCircuit3D, NightFlightDriverLap, SplineFrame3D, TelemetrySample3D } from "../src/client/lib/nightflight-types";

const LEN = 5000, N = 420, R = LEN / (2 * Math.PI);
const frames: SplineFrame3D[] = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * 2 * Math.PI, sin = Math.sin(a), cos = Math.cos(a);
  return {
    progress: i / N, sMeters: (i / N) * LEN, pos: [R * cos, 0, R * sin], tangent: [-sin, 0, cos], right: [-cos, 0, -sin],
    up: [0, 1, 0], sector: 1, curvature: 0, speedHintKph: 200, isStraightZone: false,
  };
});
const circuit = { frames, totalLengthM: LEN } as BuiltCircuit3D;

/** A lap whose speed swings 125..275 km/h while the GPS clock wanders by up to half a second. */
function lap(lapTimeSec: number): NightFlightDriverLap {
  const mean = LEN / lapTimeSec, w = (2 * Math.PI * 4) / lapTimeSec, swing = mean * 0.375;
  const dist = (t: number) => mean * t + (swing / w) * (1 - Math.cos(w * t));
  const raw: TelemetrySample3D[] = Array.from({ length: 500 }, (_, i) => {
    const t = (i / 499) * lapTimeSec, late = t + 0.5 * Math.sin(i * 2.4);
    const d = (dist(late) + LEN) % LEN, a = (d / LEN) * 2 * Math.PI;
    return {
      timeSec: t, progress: d / LEN, x: R * Math.cos(a), y: 0, z: R * Math.sin(a), speed: (mean + swing * Math.sin(w * t)) * 3.6,
      throttle: 50, brake: 0, gear: 5, rpm: 10000, drs: false, lateralM: 0,
    };
  });
  return { lapTimeSec, samples: smoothLapMotion(raw, frames, LEN, lapTimeSec), runUp: [] } as NightFlightDriverLap;
}

const a = lap(90), b = lap(90.4), dt = 1 / 60;
let prev = sampleDriverAtTime(a, 0, circuit);
for (let t = dt; t < 90; t += dt) {
  const s = sampleDriverAtTime(a, t, circuit);
  const shownKph = (Math.hypot(s.x - prev.x, s.z - prev.z) / dt) * 3.6;
  assert.ok(Math.abs(shownKph - s.speed) < 25, `${t.toFixed(2)} s: car moves at ${shownKph.toFixed(0)}, telemetry says ${s.speed.toFixed(0)}`);
  prev = s;
}
const delta = battleDelta(a, b);
assert.ok(Math.abs(delta[0]) < 0.02, "both laps start on the line");
assert.ok(Math.abs(delta[delta.length - 1] - 0.4) < 1e-9, "the gap at the flag is the lap time difference");
assert.ok(delta.every((d) => d > -0.1 && d < 0.6), "the gap stays plausible all lap");
console.log("lap motion ok");
