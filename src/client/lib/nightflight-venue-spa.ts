import { clamp } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue } from "./nightflight-scenery";

/** Where a point lies along the lap: progress of the nearest track frame and metres to its right (negative = left). */
export function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  const f = frames[k];
  return { progress: k / frames.length, right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}

// Open ground beside the lap as [from, to, side, metres]: car parks, paddock, spectator banks. The rest is forest.
// The lap runs clockwise, so the right is the inside of the loop. Left = -1.
const OPEN: Array<[number, number, -1 | 1, number]> = [
  [0.96, 1.055, 1, 130], [0.95, 1.05, -1, 85], [0.045, 0.08, -1, 45], [0.05, 0.148, 1, 135], [0.08, 0.145, -1, 120],
  [0.14, 0.2, -1, 62], [0.15, 0.198, 1, 58], [0.2, 0.33, -1, 26], [0.2, 0.33, 1, 21],
  [0.33, 0.352, -1, 70], [0.352, 0.45, -1, 190], [0.36, 0.42, 1, 34], [0.42, 0.485, 1, 44], [0.45, 0.53, -1, 38],
  [0.53, 0.6, 1, 78], [0.545, 0.585, -1, 95], [0.6, 0.64, 1, 30], [0.63, 0.68, -1, 46], [0.655, 0.7, 1, 40],
  [0.69, 0.775, -1, 52], [0.71, 0.79, 1, 165], [0.79, 0.93, -1, 24], [0.8, 0.93, 1, 27], [0.925, 0.965, -1, 60], [0.93, 0.965, 1, 60],
];

export const spa: Venue = {
  // The track climbs out of a narrow valley: forest hills rise outside the lap, the stream lies inside it
  shape: (x, z, h, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), roll = fbm(x / 420 + 7, z / 420);
    if (right > 0) return h + smooth(60, 240, d) * (roll - 0.55) * 34;
    const bank = smooth(0.075, 0.1, p) * smooth(0.215, 0.185, p);
    return h + smooth(34, 620, d) * (26 + 78 * roll) + bank * smooth(20, 74, d) * 13;
  },
  woods: (x, z, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    let room = 13;
    for (const [from, to, side, metres] of OPEN) {
      if (Math.sign(right) !== side) continue;
      const q = p < from ? p + 1 : p;
      if (q >= from && q <= to) room = Math.max(room, metres);
    }
    const felled = smooth(0.665, 0.69, fbm(x / 240 + 31, z / 240 + 12)) * smooth(60, 130, d);
    const spruce = smooth(0.46, 0.49, fbm(x / 230 + 3, z / 230 + 60) + (p > 0.17 && p < 0.33 && d < 200 ? 0.07 : 0));
    return { wood: clamp(smooth(room - 4, room + 6, d + rag * smooth(20, 60, room)) - felled, 0, 1), conifer: spruce };
  },
  build: () => ({}),
};
