// Recipe E: our own boards
// --- imports: at the top of the venue file ---
import { makeHoardingTex } from "./nightflight-barriers";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const boardMat = new THREE.MeshStandardMaterial({ map: kit.keep(makeHoardingTex()), roughness: 0.6 });
/** The texture holds eight boards; `count` is how many of them show. */
const boardPlane = (w: number, h: number, count: number) => {
  const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
  return g;
};
const signs: THREE.Matrix4[] = [];
for (const s of [1300, 1320, 1340]) {
  const p = beside(s / len, 0, 4);
  if (clear(p.x, p.z, 2, 6)) signs.push(facing(p.x, ground(p.x, p.z).h, p.z, -p.outX, -p.outZ));
}
instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);
