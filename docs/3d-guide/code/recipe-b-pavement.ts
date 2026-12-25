// Recipe B: tiled pavement behind the barrier
// --- imports: at the top of the venue file ---
import { extrudeDualWallProfile, groundUniforms, surfaceMaterial } from "./nightflight-scene-builders";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const soil: THREE.Texture[] = [];
const paving = surfaceMaterial("imola-paving", groundUniforms(sc, soil), [], /* glsl */ `
  vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
  float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
  float near = 1.0 - smoothstep(15.0, 45.0, dist); // the joints fade out before they get smaller than a pixel
  col = vec3(0.42, 0.4, 0.36) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
  rough = 0.9;
`);
for (const t of soil) kit.keep(t);
const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: sides[0].wall, right: sides[1].wall },
  // [metres behind the barrier, height, texture coordinate], from the road outwards
  [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [4.6, 0.14, 0.9], [4.6, -2, 1]],
  { mask: (i, side) => side === 0 && fine.frames[i].progress > 0.36 && fine.frames[i].progress < 0.44 && !sides[side].gap[i] }), paving);
walk.receiveShadow = true;
arch.add(walk);
