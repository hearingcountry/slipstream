// Recipe H: piers and boats (needs water)
// --- imports: at the top of the venue file ---
import { buildMarina, type Pier } from "./nightflight-boats";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const wet = (x: number, z: number) => ground(x, z).h < kit.seaY - 1.5, piers: Pier[] = [];
for (let u = 0; u < 1 && piers.length < 4; u += 0.01) for (const side of [0, 1] as const) {
  const p = beside(u, side, 0);
  for (let off = 20; off < 160; off += 4) {
    const x = p.x + p.outX * off, z = p.z + p.outZ * off;
    if (!wet(x, z)) continue; // walk away from the road until there is water
    if (wet(x + p.outX * 70, z + p.outZ * 70) && piers.every((q) => Math.hypot(q.x - x, q.z - z) > 90))
      piers.push({ x: x - p.outX * 6, z: z - p.outZ * 6, dx: p.outX, dz: p.outZ, len: 70 });
    break;
  }
}
if (piers.length) nightJobs.push(buildMarina(kit, kit.seaY, piers, wet));
