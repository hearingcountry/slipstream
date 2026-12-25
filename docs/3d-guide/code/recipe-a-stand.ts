// Recipe A: open grandstand full of people
// --- imports: at the top of the venue file ---
import { buildStandCrowd, type StandRow } from "./nightflight-people";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
const stand = (u: number, side: 0 | 1, rows = 14) => {
  const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, p = beside(u, side, 3); // real step sizes
  const spot = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, deep + 1);
  if (!spot) return;
  const m = facing(spot.x, spot.y, spot.z, spot.inX, spot.inZ), top = (r: number) => 2 + r * RISE;
  instance(mergeGeometries(Array.from({ length: rows }, (_, r) => makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD))), concrete, [m], arch);
  const seats = Array.from({ length: rows }, (_, r): StandRow => {
    const at = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m); // the bench is 45 cm above the step
    return { from: at(-WIDE / 2 + 0.4), to: at(WIDE / 2 - 0.4), look: Math.atan2(spot.inX, spot.inZ) };
  });
  buildStandCrowd(kit, seats, arch);
  claim(spot.x - spot.inX * (deep / 2), spot.z - spot.inZ * (deep / 2), WIDE / 2 + 2);
};
for (const s of [900, 926, 952]) stand(s / len, 1);
