import * as THREE from "three";
import { cutaway, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Circuit Gilles-Villeneuve, Montreal. Notre-Dame island in the Saint Lawrence, inside Parc Jean-Drapeau.
// What makes it Montreal: a loop round the flat rowing lake built for 1976, concrete walls with no run-off, the
// slow hairpin (L'Epingle) on the far side, the last chicane with the Wall of Champions and its striped panel, the Biosphere dome on the island to the west, and downtown towers across the river.
// Daylight only (16:00 start): no night lamps are built.
// Layout 2026: corners and straights come from kit.circuit. The hairpin is the slowest apex, the Wall the last chicane
// before the line. Nothing is in fixed world coordinates.
// Sources: en.wikipedia.org/wiki/Circuit_Gilles_Villeneuve (read in part) and formula1.com/en/racing/2026/Canada.html.
// Features and where they stand: Pont de la Concorde, a bridge the road runs under before Turn 8 (Wikipedia); L'Epingle,
// the Turn 10 hairpin, with a grandstand on its outside (F1: grandstands 15, 21 and 24 surround the hairpin); the Olympic
// Basin, the 1976 rowing basin alongside the track from the hairpin (Wikipedia), drawn as the lake; the Wall of Champions at
// Turn 14 (both sources); the Biosphere, an Expo 67 remnant next to the circuit (Wikipedia; its exact spot is
// the first land on that bearing, not a checked position); the downtown skyline is not sourced, so it is a question.
// The 76 m diameter and 62 m height follow en.wikipedia.org/wiki/Montreal_Biosphere.
// ============================================================================

type Side = -1 | 1; // left, right
const wrap = (p: number) => ((p % 1) + 1) % 1;

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  hairpin: number; // slowest apex that is not a chicane
  chicane: number; // exit of the last chicane before the line
}
const memo = new WeakMap<BuiltCircuit3D, Anchors>();
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  let hairpin = NaN, slowest = Infinity, chicane = NaN, last = NaN;
  for (const c of circuit.corners) {
    if (Number.isNaN(last) || c.progress > last) last = c.progress;
    if (c.direction === "Chicane") {
      if (Number.isNaN(chicane) || c.progress > chicane) chicane = c.progress;
    } else if (c.apexSpeedKph != null && c.apexSpeedKph < slowest) {
      slowest = c.apexSpeedKph;
      hairpin = c.progress;
    }
  }
  // No chicane label in the data: the last corner before the line stands in for it
  const out: Anchors = { straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN], hairpin, chicane: Number.isNaN(chicane) ? last : chicane };
  memo.set(circuit, out);
  return out;
}

interface Lake { poly: Array<[number, number]>; level: number; flat: number }
const lakeMemo = new WeakMap<BuiltCircuit3D, Lake>();
/** The loop's centreline in plan view, the water level 0.9 m under the lowest track point, and the lowest track height. */
function lakeOf(circuit: BuiltCircuit3D): Lake {
  const hit = lakeMemo.get(circuit);
  if (hit) return hit;
  const f = circuit.frames, poly: Array<[number, number]> = [];
  let low = Infinity;
  for (let i = 0; i < f.length; i++) {
    low = Math.min(low, f[i].pos[1]);
    if (i % 3 === 0) poly.push([f[i].pos[0], f[i].pos[2]]);
  }
  const out: Lake = { poly, level: low - 0.9, flat: low - 0.6 };
  lakeMemo.set(circuit, out);
  return out;
}
/** Even-odd rule: is (x, z) inside the closed loop? */
function inside(poly: Array<[number, number]>, x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

export const montreal: Venue = {
  // The lake inside the loop is dug down to a basin with its shore just outside the track; the mainland hills are cut
  // back to the flat island, but the river drop beside the land stays
  shape: (x, z, h, d, circuit) => {
    const { poly, level, flat } = lakeOf(circuit), hw = circuit.trackHalfWidthM;
    if (inside(poly, x, z)) {
      const floor = level - 1.6 - (fbm(x / 60, z / 60) - 0.5) * 1.5;
      return h + (floor - h) * smooth(hw + 4, hw + 26, d);
    }
    return h + (Math.min(h, flat) - h) * smooth(260, 900, d);
  },
  // Leafy strips from about 14 m out from the centreline; the lake inside the loop stays clear. The lake shore inside the loop stays open grass: the engine keeps trees back from the waterDeg shore line
  woods: (x, z, d, circuit) => {
    if (inside(lakeOf(circuit).poly, x, z)) return { wood: 0, conifer: 0 };
    return { wood: smooth(14, 50, d + (fbm(x / 140 + 5, z / 140) - 0.5) * 30), conifer: 0.3 }; // leafy right behind the barrier (F1: "leafy setting")
  },
  build: buildMontreal,
};

function buildMontreal(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, cx, cz, arch, group, ground, claim, taken, facing, instance, keep, rand, settle } = kit;
  const A = anchors(circuit), f = circuit.frames, n = f.length, L = circuit.totalLengthM, pit = circuit.pitLanePoints;
  const { poly, level } = lakeOf(circuit);
  const frame = (p: number) => sampleFrame(f, wrap(p));
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyond` metres past the barrier on `side` (negative: in front of it), and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const fr = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(fr.right[0], fr.right[2]);
    const rx = fr.right[0] / len, rz = fr.right[2] / len;
    return { x: fr.pos[0] + rx * off, y: fr.pos[1], z: fr.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };
  /** The side of the track away from the middle of the loop: the outside of a corner. */
  const outward = (p: number): Side => {
    const a = spot(p, -1, 0), b = spot(p, 1, 0);
    return (a.x - cx) ** 2 + (a.z - cz) ** 2 > (b.x - cx) ** 2 + (b.z - cz) ** 2 ? -1 : 1;
  };

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xaaa9a4, 0.95), steel = std(0x5a6168, 0.5, { metalness: 0.5 }), white = std(0xe6e7e4, 0.6), dark = std(0x2a2e33, 0.7), navy = std(0x1f3a6e, 0.7);
  const seats = std(0x2f5b8c, 0.7), glass = std(0x3b4d5a, 0.2, { metalness: 0.4 });
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#e07a1f", "#56694a", "#9ea3aa"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 40 - 14 + 8);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

  // Every piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  /** A grandstand: rows step up and back from the barrier, crowd on the rows, an optional roof on posts. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, roof: boolean) => {
    const going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise, s = settle(spot(p, side, beyond), len / 2, depth + 2);
    if (!s) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at); // base sunk into the ground
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seats, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // --- Main straight: grandstands on the side away from the pit lane; the pit building on the pit side ---
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(A.straight[0] + A.straight[1])) {
    const mid = frame(wrap(A.straight[0] + ((((A.straight[1] - A.straight[0]) % 1) + 1) % 1) / 2));
    const px = pit.reduce((s, q) => s + q[0], 0) / pit.length, pz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (px - mid.pos[0]) * mid.right[0] + (pz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  for (const p of along(A.straight[0], A.straight[1], 140).slice(1, -1)) stand(p, (-pitSide) as Side, 16, 120, 14, true);

  // Garage modules every 14 m along the pit lane, on the far side of the lane from the track
  const garages: THREE.Matrix4[] = [];
  let run = 0, next = 0;
  for (let i = 1; i < pit.length; i++) {
    const a = pit[i - 1], b = pit[i], seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (; seg > 0.01 && run + seg >= next; next += 14) {
      const t = (next - run) / seg, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
      let k = 0;
      for (let q = 1; q < n; q++) if ((f[q].pos[0] - x) ** 2 + (f[q].pos[2] - z) ** 2 < (f[k].pos[0] - x) ** 2 + (f[k].pos[2] - z) ** 2) k = q;
      const fr = f[k], lane = (x - fr.pos[0]) * fr.right[0] + (z - fr.pos[2]) * fr.right[2], s = lane < 0 ? -1 : 1;
      if (Math.abs(lane) < 8 || Math.abs(lane) > 40) continue;
      const bx = x + fr.right[0] * 12 * s, bz = z + fr.right[2] * 12 * s;
      garages.push(facing(bx, fr.pos[1], bz, -fr.right[0] * s, -fr.right[2] * s));
      claim(bx, bz, 9);
    }
    run += seg;
  }
  instance(makeBox(12, 6.5, 9, 0, 3.25, 0), white, garages, arch);
  instance(makeBox(12.8, 0.6, 9.6, 0, 6.8, 0), dark, garages, arch);
  instance(makeBox(10, 3.2, 0.2, 0, 1.6, 4.52), steel, garages, arch);

  // --- Pont de la Concorde: the road runs under a bridge just before Turn 8 (Wikipedia: Turn 8 is "after the bridge underpass") ---
  {
    const bu = 0.425, fr = frame(bu), i = Math.round(bu * n) % n, lw = sides[0].wall[i] + 1.6, rw = sides[1].wall[i] + 1.6;
    const yaw = Math.atan2(fr.tangent[0], fr.tangent[2]), deckY = fr.pos[1] + 7.7;
    const deckMat = cutaway(std(0xcfd2d5, 0.75)); // see-through when the helicopter flies over it
    for (const s of [-lw, rw]) {
      const x = fr.pos[0] + fr.right[0] * s, z = fr.pos[2] + fr.right[2] * s, base = ground(x, z).h - 0.5, top = deckY - 1.2;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, top - base, 2.4), concrete);
      pillar.position.set(x, (base + top) / 2, z); pillar.rotation.y = yaw; arch.add(pillar);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(lw + rw + 1.6, 2.4, 2.4), deckMat);
    deck.position.set(fr.pos[0] + fr.right[0] * (rw - lw) / 2, deckY, fr.pos[2] + fr.right[2] * (rw - lw) / 2);
    deck.rotation.y = yaw; arch.add(deck);
  }

  // --- Hairpin: a small stand on the outside of L'Epingle ---
  if (Number.isFinite(A.hairpin)) stand(A.hairpin, outward(A.hairpin), 18, 50, 8, false);

  // --- Turn 2: a small stand on its outside, so the start area behind the barrier is not empty ---
  const turn2 = circuit.corners.find((c) => c.direction !== "Chicane" && Math.abs(c.progress - 0.074) < 0.01);
  if (turn2) stand(turn2.progress, outward(turn2.progress), 16, 70, 10, false);

  // --- Trees: one broken row on the outside of the loop, 8 m behind the barrier, from Turn 3 to Turn 12 ---
  const grove: TreeSpot[] = [];
  for (const p of along(0.1, 0.6, 12)) {
    const s = spot(p, outward(p), 8);
    if (taken(s.x, s.z)) continue;
    grove.push({ kind: rand() < 0.7 ? "broadleaf" : "conifer", x: s.x, y: ground(s.x, s.z).h - 0.15, z: s.z, height: 9 + rand() * 3, open: false });
    claim(s.x, s.z, 4);
  }
  group.add(buildForest(grove, rand, keep));

  // --- Wall of Champions: a concrete wall 1.2 m behind the barrier at the exit of the last chicane, with a stripe panel ---
  if (Number.isFinite(A.chicane)) {
    const s = spot(A.chicane, outward(A.chicane), 2.4), at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    put(concrete, makeBox(30, 1.2, 0.8, 0, 0.6, 0), at);
    put(navy, makeBox(30, 0.3, 0.9, 0, 1.25, 0), at);
    put(white, makeBox(30, 0.08, 0.9, 0, 0.9, 0), at);
  }

  // --- The skyline across the river: downtown lies to the west-south-west, about 3 km off ---
  const bearing = (deg: number): [number, number] => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
  const [dx, dz] = bearing(262), [px, pz] = [-dz, dx], skyX = cx + dx * 3000, skyZ = cz + dz * 3000;
  const glassTowers: THREE.Matrix4[] = [], concreteTowers: THREE.Matrix4[] = [];
  for (let i = 0; i < 70; i++) {
    const t = rand() * 2 - 1, depth = (rand() - 0.5) * 420;
    const x = skyX + px * t * 1000 + dx * depth, z = skyZ + pz * t * 1000 + dz * depth;
    const h = 40 + (1 - Math.abs(t)) * 150 * rand() ** 0.7 + rand() * 30;
    (rand() < 0.6 ? glassTowers : concreteTowers).push(facing(x, ground(x, z).h, z, 1, 0, 18 + rand() * 16, h, 16 + rand() * 12));
  }
  instance(makeBox(1, 1, 1, 0, 0.5, 0), glass, glassTowers, arch);
  instance(makeBox(1, 1, 1, 0, 0.5, 0), concrete, concreteTowers, arch);

  // --- The Biosphere on the island to the west: first land past the loop on that bearing ---
  const [wx, wz] = bearing(255);
  for (let r = 300; r < 3000; r += 20) {
    const x = cx + wx * r, z = cz + wz * r, g = ground(x, z);
    if (inside(poly, x, z) || g.h < level + 2 || g.d < 60) continue; // the shell is 38 m in radius
    // A geodesic three-quarter sphere, 76 m across and 62 m high: a pale glass shell with a white steel lattice, and a solid
    // pavilion inside. The bottom of the sphere is cut 2.9 m under the ground (theta 0.75 pi), so the cut edge is hidden.
    const dome = new THREE.Group(), cy = g.h + 24;
    dome.name = "Biosphere";
    const shell = new THREE.Mesh(new THREE.SphereGeometry(38, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.75), new THREE.MeshStandardMaterial({ color: 0xcfdde4, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }));
    const lattice = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(38.2, 3), 1), new THREE.LineBasicMaterial({ color: 0xf4f6f7 }));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 26, 20), std(0xe7e8e4, 0.8));
    core.position.y = -6;
    dome.add(shell, lattice, core);
    dome.position.set(x, cy, z);
    arch.add(dome);
    claim(x, z, 40);
    break;
  }

  // The lake: a water sheet at the level of the basin, inside the loop
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const water = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, level, 0), std(0x2b5f6b, 0.1, { metalness: 0.2 }));
  group.add(water);
  // Nothing grows or stands on the water
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 40) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 40) if (inside(poly, x, z)) claim(x, z, 28);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["pit", "stands", "masts", "bridges", "city"] };
}
