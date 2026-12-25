import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeTrackside, densifyCircuit, makeBox, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, planBox } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";
import { buildPeople, type Person } from "./nightflight-people";

// ============================================================================
// Imola.
// Signature features: (three to five things that make people recognise the place at once)
// Sources: (name and link of the maps, photos and articles you used)
// ============================================================================

type XZ = [x: number, z: number];

/** Corners on our own map in metres, x to the east and z to the south. Written by scripts/circuit-3d.mjs. */
const MAP_CORNERS: Record<number, XZ> = { 1: [190, -371], 5: [-730, 173], 7: [-904, 474], 9: [-281, 446], 11: [-277, 77], 14: [266, -8], 17: [903, -391] };
/** A spot on that map for the example tower. */
const LANDMARK: XZ = [-560, 380];

/** Best turn and shift from the map to the corners of the lap that is open, because every season has its own offset. */
function fitMap(circuit: BuiltCircuit3D): (x: number, z: number) => XZ {
  const pairs = circuit.corners.filter((c) => MAP_CORNERS[c.number] && !c.letter).map((c) => [...MAP_CORNERS[c.number], c.x, c.z]);
  const [ax, az, bx, bz] = [0, 1, 2, 3].map((k) => pairs.reduce((sum, p) => sum + p[k], 0) / Math.max(1, pairs.length));
  let cos = 0, sin = 0;
  for (const [a, b, c, d] of pairs) {
    cos += (a - ax) * (c - bx) + (b - az) * (d - bz);
    sin += (a - ax) * (d - bz) - (b - az) * (c - bx);
  }
  const turn = Math.atan2(sin, cos), C = Math.cos(turn), S = Math.sin(turn);
  return (x, z) => [bx + (x - ax) * C - (z - az) * S, bz + (x - ax) * S + (z - az) * C];
}

export const imola: Venue = {
  // From 120 m off the track the ground climbs slowly to 40 m, so the track lies in a valley
  shape: (_x, _z, h, d) => h + 40 * smooth(120, 900, d),
  build,
};

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, arch, rand, ground, clear, claim, settle, facing, instance } = kit, len = circuit.totalLengthM;
  /** What has to change at night; k = 0 day, 0.55 dusk, 1 night. */
  const nightJobs: Array<(k: number) => void> = [];

  // --- Helpers ---
  // The barriers use frames three times as dense; whatever stands beside the road has to follow the same frames
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, sc.street), n = fine.frames.length;
  /** A point `off` metres behind the barrier, with the direction away from the road. Side 0 = left, 1 = right. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(fine.frames, u), s = side ? 1 : -1, l = (sides[side].wall[Math.floor(f.progress * n) % n] + off) * s;
    return { x: f.pos[0] + f.right[0] * l, y: f.pos[1], z: f.pos[2] + f.right[2] * l, outX: f.right[0] * s, outZ: f.right[2] * s };
  };
  const corner = (number: number) => circuit.corners.find((c) => c.number === number && !c.letter)?.progress;

  // --- Signature building: three storeys facing Turn 7 ---
  const towers = createTowers(), W = 30, D = 12, u7 = corner(7);
  if (u7 !== undefined) {
    const p = beside(u7, 1, 14);
    // settle moves the plot back until it is clear of the barriers; null means there is no room
    const spot = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, W / 2, D);
    if (spot) {
      const x = spot.x + p.outX * (D / 2), z = spot.z + p.outZ * (D / 2), y = ground(x, z).h, rot = Math.atan2(-p.outX, -p.outZ);
      towers.volume(planBox(x, z, W, D, rot), y - 4, y + 11, "stone", { tint: "#e6d2ae", lit: 0.6, base: y });
      towers.volume(planBox(x, z, W + 1.6, D + 1.6, rot), y + 11, y + 11.8, "plain", { tint: "#cfc3ab" });
      claim(x, z, W / 2 + 4);
    }
  }

  // --- Lamp posts every 60 m, left and right in turn ---
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: 0.5, metalness: 0.5 });
  const lampOff = new THREE.Color("#d9d6cc"), lampOn = new THREE.Color("#fff3da").multiplyScalar(3), lampMat = new THREE.MeshBasicMaterial({ color: lampOff, fog: false });
  const posts: THREE.Matrix4[] = [];
  for (let s = 30, k = 0; s < len; s += 60, k++) {
    const p = beside(s / len, k % 2 ? 1 : 0, 3);
    if (clear(p.x, p.z, 1.6, 6)) posts.push(facing(p.x, ground(p.x, p.z).h, p.z, -p.outX, -p.outZ));
  }
  instance(mergeGeometries([makeBox(0.2, 10, 0.2, 0, 4, 0), makeBox(0.14, 0.14, 2, 0, 9, 1)]), steel, posts, arch);
  instance(makeBox(0.5, 0.16, 0.9, 0, 8.9, 1.8), lampMat, posts, arch);
  nightJobs.push((k) => lampMat.color.copy(lampOff).lerp(lampOn, k));

  // --- Tower at a point on the map: it keeps its place when another season is shifted ---
  const to = fitMap(circuit), [tx, tz] = to(...LANDMARK);
  if (clear(tx, tz, 12, 20)) {
    const y = ground(tx, tz).h;
    towers.volume(planBox(tx, tz, 9, 9), y - 4, y + 26, "stone", { tint: "#d9b98c", lit: 0.3, base: y });
    towers.volume(planBox(tx, tz, 10, 10), y + 26, y + 31, "plain", { tint: "#a4553a", top: planBox(tx, tz, 0.4, 0.4) });
    claim(tx, tz, 10);
  }

  /** What the engine gets back; recipes may add to it. */
  const result: ReturnType<Venue["build"]> = {
    skip: ["masts"], // our own posts replace the general ones
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      for (const job of nightJobs) job(night);
    },
  };

  // RECIPES GO HERE

  towers.flush(arch);
  nightJobs.push(towers.setNight);

  // --- Spectators behind the barrier, in groups of two to five ---
  const crowd: Person[] = [];
  for (let s = 0; s < len; s += 12 + rand() * 30) for (let k = 2 + Math.floor(rand() * 4); k > 0; k--) {
    const p = beside((s + rand() * 3) / len, 0, 1.6 + rand());
    if (clear(p.x, p.z, 1, 4)) crowd.push({ x: p.x, y: ground(p.x, p.z).h, z: p.z, look: Math.atan2(-p.outX, -p.outZ), kind: "fan" });
  }
  buildPeople(kit, crowd, arch);

  return result;
}
