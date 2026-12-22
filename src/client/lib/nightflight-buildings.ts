import * as THREE from "three";
import { makeCanvasTex } from "./nightflight-scene-builders";
import type { Scenery } from "./nightflight-scenery";

export function facadeTextures(kind: Scenery["facade"], rand: () => number) {
  // One 4-bay x 4-floor tile; night windows live in a separate emissive map
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f1eee8"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const w = kind === "tower" ? 54 : 26, h = kind === "tower" ? 42 : 40;
      const x = (i % 4) * 64, y = Math.floor(i / 4) * 64, wx = x + (64 - w) / 2, wy = y + 12;
      if (night) {
        if (lit[i]) { ctx.fillStyle = i % 3 ? "#ffd9a0" : "#cfe2ff"; ctx.fillRect(wx, wy, w, h); }
        continue;
      }
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#7f98ab"); g.addColorStop(1, "#33424f");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h);
      if (kind === "riviera") {
        ctx.fillStyle = "#5d7566"; ctx.fillRect(wx - 9, wy, 8, h); ctx.fillRect(wx + w + 1, wy, 8, h);
        ctx.fillStyle = "rgba(60,56,52,.8)"; ctx.fillRect(wx - 10, wy + h - 12, w + 20, 2); ctx.fillRect(wx - 10, wy + h, w + 20, 3);
      } else { ctx.fillStyle = "rgba(40,44,50,.35)"; ctx.fillRect(x, y, 64, 3); }
    }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}
