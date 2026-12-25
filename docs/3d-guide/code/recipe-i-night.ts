// Recipe I: simple night light (only for dusk or midnight circuits)
// --- imports: at the top of the venue file ---
import { makeCanvasTex } from "./nightflight-scene-builders";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const spotTex = kit.keep(makeCanvasTex(128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(0.7, "#222"); g.addColorStop(1, "#000");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
}));
const poolMat = new THREE.MeshBasicMaterial({ map: spotTex, color: "#000000", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const pools: THREE.Matrix4[] = [];
for (let s = 0; s < len; s += 20) {
  // The sheet banks and climbs with the road, 12 cm above the asphalt
  const f = sampleFrame(fine.frames, s / len), along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right);
  pools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate()).setPosition(f.pos[0], f.pos[1] + 0.12, f.pos[2]));
}
instance(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), poolMat, pools, arch);
const fill = new THREE.HemisphereLight(0xfff1dc, 0x8a7a62, 0); // soft fill without shadows
kit.group.add(fill);
nightJobs.push((k) => { poolMat.color.set("#ffe2b8").multiplyScalar(0.16 * k); fill.intensity = 0.9 * k; });
