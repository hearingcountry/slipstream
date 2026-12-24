// Self-check: the engine gets shriller with speed and revs, never clips or clicks, and revs change with the gear. Run: npm run check:3d
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EngineSynth, engineFiringHz, readTable, type EngineKind } from "../src/client/lib/nightflight-engine-synth";
import { VegasMotor, vegasMotorRows } from "../src/client/lib/nightflight-vegas-motor";
import { alignGears, crankRpm, measureGearRatios } from "../src/client/lib/nightflight-track";
import type { TelemetrySample3D } from "../src/client/lib/nightflight-types";

const RATE = 48000, BLOCK = 128;
assert.deepEqual(vegasMotorRows("Red Bull Racing"), [0, 56]);
assert.deepEqual(vegasMotorRows("Mercedes"), [8, 62]);
const bank = Uint8Array.from(readFileSync(new URL("../public/audio/vegas-replay/motors.bin", import.meta.url))).buffer;
const vegas = new VegasMotor(bank, RATE), vegasBlock = new Float32Array(BLOCK);
let vegasEnergy = 0, vegasPeak = 0, maxStep = 0, last = 0;
for (let i = 0; i < RATE * 3; i += BLOCK) {
  if (i % (BLOCK * 10) === 0) {
    const t = i / RATE;
    vegas.set({ rpm: 7900 + 4100 * (t % 1), throttle: 0.9, gear: 2 + Math.floor(t), brake: 0, speedKph: 185,
      playing: true, team: t < 1.6 ? "Red Bull Racing" : "Mercedes", onboard: t < 1.2 ? 0.3 : 1 });
  }
  vegas.render(vegasBlock);
  for (const sample of vegasBlock) {
    assert.ok(Number.isFinite(sample));
    vegasEnergy += sample * sample;
    vegasPeak = Math.max(vegasPeak, Math.abs(sample));
    maxStep = Math.max(maxStep, Math.abs(sample - last));
    last = sample;
  }
}
assert.ok(Math.sqrt(vegasEnergy / (RATE * 3)) > 0.06, "Vegas V6 must be audible");
assert.ok(vegasPeak < 0.8 && maxStep < 0.65, `Vegas V6 peak ${vegasPeak} and step ${maxStep} must stay bounded across loops and shifts`);
vegas.set({ rpm: 10000, throttle: 0.9, gear: 4, brake: 0, speedKph: 185, playing: false, team: "Mercedes", onboard: 1 });
for (let i = 0; i < RATE; i += BLOCK) vegas.render(vegasBlock);
assert.ok(vegasBlock.every((sample) => sample === 0), "Vegas V6 must fall silent on pause");
for (const kind of ["v6", "v8", "v10"] satisfies EngineKind[]) {
  for (let speed = 0; speed < 340; speed += 20) {
    assert.ok(engineFiringHz(kind, 9000, speed + 20) > engineFiringHz(kind, 9000, speed), `${kind}: faster must be higher`);
  }
  assert.ok(engineFiringHz(kind, 11000, 200) > engineFiringHz(kind, 8000, 200), `${kind}: more revs must be higher`);

  const synth = new EngineSynth(kind, RATE), block = new Float32Array(BLOCK);
  let peak = 0, energy = 0, count = 0;
  const run = (seconds: number, playing: boolean, visit: (t: number) => void) => {
    for (let i = 0, next = 0; i < seconds * RATE; i += BLOCK) {
      const t = i / RATE;
      // Late, uneven frames: this is what used to tear the sound
      if (t >= next && playing) { const gear = 1 + (Math.floor(t * 2) % 8); synth.set({ rpm: 8000 + ((t * 2) % 1) * 4500, gear, throttle: 1, brake: 0, speedKph: 40 * gear, playing }); next = t + 0.016 + 0.05 * Math.random(); }
      synth.render(block);
      visit(t);
    }
  };
  run(6, true, () => { for (const v of block) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); energy += v * v; count++; } });
  assert.ok(peak < 0.95, `${kind}: peak ${peak.toFixed(2)} leaves no headroom`);
  assert.ok(Math.sqrt(energy / count) > 0.1, `${kind}: too quiet`);
  run(1, false, () => {});
  assert.ok(block.every((v) => v === 0), `${kind}: must fall silent when the page stops talking to it`);
}

const ratios = measureGearRatios([[7, 280], [7, 290], [7, 300], [8, 300], [8, 310], [8, 320]].map(([gear, speed]) => ({ gear, speed, rpm: speed * (gear === 7 ? 38.7 : 34.4) })));
assert.ok(Math.abs(crankRpm(ratios, { gear: 8, speed: 300, rpm: 0 }) - 10320) < 1, "an upshift drops the revs at once");
assert.equal(crankRpm(ratios, { gear: 3, speed: 150, rpm: 9000 }), 9000, "an unknown gear falls back to telemetry");
const lagging = alignGears([{ gear: 8, speed: 205, rpm: 0 } as TelemetrySample3D], ratios)[0];
assert.equal(lagging.gear, 7, "8th cannot still be engaged when its revs have fallen away");
// Fixed random source from here on, so the spectrum below is exact
const realRandom = Math.random;
Math.random = () => 0.5;
const CYL: Record<EngineKind, number> = { v6: 6, v8: 8, v10: 10 };

// Share of energy off the crank-harmonic grid (folded partials show up here)
function offGridDb(kind: EngineKind, rpm: number, gear: number, speedKph: number): number {
  const N = 1 << 16, total = 2 * RATE, s = new EngineSynth(kind, RATE), block = new Float32Array(BLOCK), x = new Float64Array(total);
  for (let i = 0; i < total; i += BLOCK) { s.set({ rpm, gear, throttle: 1, brake: 0, speedKph, playing: true }); s.render(block); x.set(block, i); }
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[total - N + i] * (0.35875 - 0.48829 * Math.cos((2 * Math.PI * i) / (N - 1)) + 0.14128 * Math.cos((4 * Math.PI * i) / (N - 1)) - 0.01168 * Math.cos((6 * Math.PI * i) / (N - 1)));
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let len = 2; len <= N; len <<= 1) for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
    const wr = Math.cos((-2 * Math.PI * k) / len), wi = Math.sin((-2 * Math.PI * k) / len), a = i + k, b = a + len / 2;
    const vr = re[b] * wr - im[b] * wi, vi = re[b] * wi + im[b] * wr;
    re[b] = re[a] - vr; im[b] = im[a] - vi; re[a] += vr; im[a] += vi;
  }
  const df = RATE / N, cycle = engineFiringHz(kind, rpm, speedKph) / CYL[kind];
  let all = 0, off = 0;
  for (let k = 1; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k], f = k * df;
    all += p;
    if (f < 24000 && Math.abs(f - Math.round(f / cycle) * cycle) > 6 * df) off += p;
  }
  return 10 * Math.log10(off / all);
}

for (const kind of ["v6", "v8", "v10"] satisfies EngineKind[]) {
  const { power, coast } = new EngineSynth(kind, RATE) as unknown as { power: Float32Array[]; coast: Float32Array[] };
  for (const tables of [power, coast]) {
    const peak = Math.max(...tables.map((t) => Math.max(...t.map(Math.abs))));
    assert.ok(peak <= 1.72, `${kind}: table peak ${peak.toFixed(2)} drives the saturator harder than the V6 reference`);
    // Each mip edge: the table set just below and just above it must read the same at equal phase
    for (let edge = 1; edge < 10; edge++) for (let k = 0; k < 256; k++) {
      const ph = k / 256, step = Math.abs(readTable(tables, edge * (1 - 1e-7), ph) - readTable(tables, edge * (1 + 1e-7), ph));
      assert.ok(step < 1e-3 * peak, `${kind}: mip edge ${edge} steps by ${(step / peak).toExponential(1)} of the table peak`);
    }
  }
}
for (const kind of ["v8", "v10"] satisfies EngineKind[]) {
  for (const [rpm, gear, speed] of [[12000, 8, 320], [13000, 8, 320], [13000, 6, 200]] as const) {
    const off = offGridDb(kind, rpm, gear, speed);
    assert.ok(off < -50, `${kind}: ${off.toFixed(1)} dB of energy off the harmonic grid at ${rpm} rpm (aliasing)`);
  }
}
Math.random = realRandom;

console.log("engine sound ok");
