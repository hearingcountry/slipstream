// Recipe D: height limit, so buildings never hide the car from the helicopter
// --- imports: at the top of the venue file ---
import { HELI_CAM } from "./nightflight-types";
// --- outside: after the closing brace of build() ---
/** Highest top (world y) for anything within r of (x, z) that keeps the car and the next 15 m of road visible from the helicopter. */
function heliSight(circuit: BuiltCircuit3D): (x: number, z: number, r: number) => number {
  const { frames, totalLengthM: len } = circuit, line: Array<[x: number, y: number, z: number]> = [];
  const off = new THREE.Vector3(), goal = new THREE.Vector3();
  const aim = (u: number, out: THREE.Vector3) => {
    const f = sampleFrame(frames, u);
    out.set(HELI_CAM.right * f.right[0] - HELI_CAM.back * f.tangent[0], HELI_CAM.up, HELI_CAM.right * f.right[2] - HELI_CAM.back * f.tangent[2]);
    return f;
  };
  aim(0.9, off);
  for (let u = 0.9; u < 2; u += 3 / len) {
    const f = aim(u, goal), speed = Math.max(12, f.speedHintKph / 3.6);
    off.lerp(goal, 1 - Math.exp((-HELI_CAM.follow * 3) / speed)); // the camera trails its goal a little, as on screen
    for (const ahead of [0, 15]) {
      const p = sampleFrame(frames, u + ahead / len).pos, [x, y, z] = [f.pos[0] + off.x - p[0], f.pos[1] + off.y - p[1], f.pos[2] + off.z - p[2]];
      for (let t = 0.1; t <= 1.1; t += 0.05) line.push([p[0] + x * t, p[1] + y * t - 2, p[2] + z * t]);
    }
  }
  return (x, z, r) => line.reduce((low, [px, py, pz]) => ((px - x) ** 2 + (pz - z) ** 2 < r * r ? Math.min(low, py) : low), Infinity);
}
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const sight = heliSight(circuit);
for (let s = 0.56 * len; s < 0.6 * len; s += 24) {
  const p = beside(s / len, 1, 16), y = ground(p.x, p.z).h, high = Math.min(26, sight(p.x, p.z, 15) - y - 6); // 6 m for what stands on the roof
  if (high < 6 || !clear(p.x, p.z, 11, 17)) continue;
  towers.tower(p.x, y, p.z, 20, 14, high, Math.atan2(-p.outX, -p.outZ), rand);
  claim(p.x, p.z, 11);
}
