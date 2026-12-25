// Recipe F: bridge over the road
// --- imports: at the top of the venue file ---
import { cutaway } from "./nightflight-scene-builders";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
{
  const u = 0.66, f = sampleFrame(fine.frames, u), i = Math.floor(u * n), left = -(sides[0].wall[i] + 1.6), right = sides[1].wall[i] + 1.6;
  const m = facing(f.pos[0], f.pos[1], f.pos[2], -f.tangent[0], -f.tangent[2]); // +x = right of the road, +z faces the oncoming cars
  // The deck is 6.5 m above the road. cutaway makes it see-through when the helicopter is over it
  instance(mergeGeometries([
    makeBox(0.8, 11, 2.4, left, 1.5, 0), makeBox(0.8, 11, 2.4, right, 1.5, 0),
    makeBox(right - left + 0.8, 2.4, 2.4, (left + right) / 2, 7.7, 0),
  ]), cutaway(new THREE.MeshStandardMaterial({ color: 0xcfd2d5, roughness: 0.75 })), [m], arch);
}
