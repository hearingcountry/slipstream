// Self-check: engine pitch must climb with both road speed and rpm. Run: npm run check:engine
import assert from "node:assert/strict";
import { enginePlaybackRate, type EngineKind } from "../src/client/lib/nightflight-audio";

for (const kind of ["v6", "v8", "v10"] satisfies EngineKind[]) {
  for (const rpm of [5000, 9000, 12000]) {
    for (let speed = 0; speed < 340; speed += 20) {
      assert.ok(enginePlaybackRate(kind, rpm, speed + 20) > enginePlaybackRate(kind, rpm, speed), `${kind}: faster must be higher`);
    }
  }
  assert.ok(enginePlaybackRate(kind, 11000, 200) > enginePlaybackRate(kind, 8000, 200), `${kind}: more revs must be higher`);
  assert.ok(enginePlaybackRate(kind, 12500, 340) / enginePlaybackRate(kind, 5000, 60) > 2, `${kind}: flat out must be over an octave above a crawl`);
}
console.log("engine pitch ok");
