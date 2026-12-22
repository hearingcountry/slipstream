import * as THREE from "three";
import { makeCanvasTex } from "./nightflight-scene-builders";
import type { Scenery } from "./nightflight-scenery";

export function facadeTextures(kind: Scenery["facade"], rand: () => number) {
  if (kind === "riviera") return rivieraTextures(rand);
  // One 4-bay x 4-floor tile; night windows live in a separate emissive map
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f1eee8"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const w = 54, h = 42;
      const x = (i % 4) * 64, y = Math.floor(i / 4) * 64, wx = x + (64 - w) / 2, wy = y + 12;
      if (night) {
        if (lit[i]) { ctx.fillStyle = i % 3 ? "#ffd9a0" : "#cfe2ff"; ctx.fillRect(wx, wy, w, h); }
        continue;
      }
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#7f98ab"); g.addColorStop(1, "#33424f");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h);
      ctx.fillStyle = "rgba(40,44,50,.35)"; ctx.fillRect(x, y, 64, 3);
    }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/** French windows with shutters, awnings and iron balconies: 4 x 4 bays of 3.5 m. Pass a constant 1 as `rand` to light every window. */
function rivieraTextures(rand: () => number) {
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(1024, 1024, (ctx) => {
    ctx.scale(2, 2);
    ctx.fillStyle = night ? "#000" : "#f3efe8"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const col = i % 4, row = Math.floor(i / 4), x = col * 128, y = row * 128, wx = x + 40, wy = y + 30, w = 48, h = 86;
      if (night) {
        // Curtains and lamps keep a lit window from being one flat rectangle
        if (lit[i]) {
          const g = ctx.createLinearGradient(0, wy, 0, wy + h); g.addColorStop(0, "#ffe2b0"); g.addColorStop(1, "#a87f4e");
          ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
          ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(wx, wy, 9 + (i % 3) * 4, h); ctx.fillRect(wx + w - 8, wy, 8, h);
          ctx.fillStyle = "#000"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h); ctx.fillRect(wx, wy + 24, w, 2);
          ctx.fillRect(wx - 30, wy + h - 30, w + 60, 2); for (let k = 0; k < 14; k++) ctx.fillRect(wx - 30 + k * 8.2, wy + h - 30, 1.4, 30);
        }
        continue;
      }
      // Stone surround and a soft shadow from the balcony above
      ctx.fillStyle = "rgba(90,78,66,.16)"; ctx.fillRect(x, y, 128, 15);
      ctx.fillStyle = "#fffdf8"; ctx.fillRect(wx - 6, wy - 8, w + 12, h + 8);
      ctx.fillStyle = "rgba(80,70,60,.35)"; ctx.fillRect(wx - 6, wy - 2, w + 12, 2);
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#1f2a33"); g.addColorStop(0.5, "#4c5f6c"); g.addColorStop(1, "#2c3740");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(233,226,212,.55)"; ctx.fillRect(wx, wy, 6 + (i * 7) % 13, h);
      ctx.fillStyle = "#f4f1ea"; ctx.fillRect(wx + w / 2 - 2, wy, 4, h); ctx.fillRect(wx, wy + 24, w, 3);
      // Louvred shutters, some closed
      const paint = ["#6f8b7c", "#8f9f9a", "#a89c86", "#6f8b7c"][col], half = (i * 5) % 16 === 5;
      for (const sx of half ? [wx, wx + w / 2] : [wx - 27, wx + w + 3]) {
        ctx.fillStyle = paint; ctx.fillRect(sx, wy, 24, h);
        ctx.fillStyle = "rgba(20,26,24,.28)"; for (let k = 3; k < h; k += 5) ctx.fillRect(sx + 3, wy + k, 18, 1.6);
        ctx.fillStyle = "rgba(20,26,24,.3)"; ctx.fillRect(sx + 23, wy, 1.5, h);
      }
      if ((i * 7) % 16 < 5) {
        const stripe = i % 2 ? "#d9702f" : "#c9a14e";
        for (let k = 0; k < 9; k++) { ctx.fillStyle = k % 2 ? "#f6efdf" : stripe; ctx.fillRect(wx - 12 + k * 8, wy - 6, 8, 26 + (k % 2)); }
        ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(wx - 12, wy + 20, 72, 5);
      }
      // Iron balcony with its slab
      ctx.fillStyle = "rgba(35,36,38,.9)"; ctx.fillRect(wx - 32, wy + h - 31, w + 64, 2.4);
      for (let k = 0; k <= 22; k++) ctx.fillRect(wx - 32 + k * 5.02, wy + h - 30, 1.2, 30);
      ctx.fillStyle = "#e7e0d3"; ctx.fillRect(wx - 34, wy + h, w + 68, 5);
      ctx.fillStyle = "rgba(60,52,44,.4)"; ctx.fillRect(wx - 34, wy + h + 5, w + 68, 4);
    }
    if (!night) for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(110,92,72,${0.02 + (i % 5) * 0.008})`; ctx.fillRect((i * 97) % 512, (i * 53) % 512, 2 + (i % 4), 30 + (i * 13) % 90); }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}
