// Self-check: the engine gets shriller with speed and revs, never clips or clicks, and revs change with the gear. Run: npm run check:3d
import assert from "node:assert/strict";
import { EngineSynth, engineFiringHz, type EngineKind } from "../src/client/lib/nightflight-engine-synth";
import { alignGears, crankRpm, measureGearRatios } from "../src/client/lib/nightflight-track";
import type { TelemetrySample3D } from "../src/client/lib/nightflight-types";

const RATE = 48000, BLOCK = 128;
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
console.log("engine sound ok");
