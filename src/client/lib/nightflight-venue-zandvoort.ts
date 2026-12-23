import * as THREE from "three";
import { bankRise, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Circuit Zandvoort, Netherlands. Race at 15:00 local, so this is a daylight build only.
// What makes it Zandvoort: the lap sits in a valley of dunes between the North Sea (west, see waterDeg 270 in the
// scenery table) and a pine forest inland; the orange grandstands of the Dutch crowd; Tarzan (turn 1) with its
// Tarzan-In stand on the outside of the hairpin; Hugenholtz (turn 3) with a smaller stand; the main grandstand on
// the straight, opposite the pit lane.
// Sources (public, checked 2026): Wikipedia "Zandvoort Circuit" (4.259 km, 14 turns); F1 fan guide on formula1.com
// (dunes, orange crowd); Motorsport Magazine circuit archive (dunes as natural grandstands); Mercedes-AMG F1 article on
// corner names (Tarzanbocht = turn 1, Hugenholtzbocht = turn 3).
// Layout 2026: corners and straights are read from kit.circuit by number, so the scenery follows this season's
// telemetry. Nothing is in fixed world coordinates.
// ============================================================================

type Side = -1 | 1; // left, right

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  tarzan: number; // turn 1
  hugenholtz: number; // turn 3
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** NaN where the 2026 data lacks a corner or straight: that feature is then left out. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const out: Anchors = { straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN], tarzan: at(1), hugenholtz: at(3) };
  memo.set(circuit, out);
  return out;
}

/** Lowest track height of the lap: the sea lies below it, so dunes rise only above it. */
const lows = new WeakMap<BuiltCircuit3D, number>();
function lowest(circuit: BuiltCircuit3D): number {
  let v = lows.get(circuit);
  if (v === undefined) { v = Math.min(...circuit.frames.map((f) => f.pos[1])); lows.set(circuit, v); }
  return v;
}

/** Progress of the nearest track point, its height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  const f = frames[k];
  return { progress: k / frames.length, y: f.pos[1], bank: f.bank, right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}
/** 1 inside from..to (which may run over the line), easing in and out over `soft` of a lap. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Sand ridges: ridged noise stretched north-south, parallel to the coast. 0 flat sand, 1 on a crest. */
const dune = (x: number, z: number) => {
  const r = 1 - Math.abs(2 * fbm(x / 150 + 4, z / 420 - 9) - 1);
  return r * r * r;
};
/** Open ground by the track, as [from, to, metres]: the straight and the corners with stands. Forest beyond. */
function openAreas(A: Anchors): Array<[number, number, number]> {
  return [[A.straight[0], A.straight[1], 60], [A.tarzan - 0.012, A.tarzan + 0.012, 40], [A.hugenholtz - 0.01, A.hugenholtz + 0.01, 34]];
}

export const zandvoort: Venue = {
  // Dunes rise from the sand beside the lap, levelled at the road; the crests stand back from the track
  shape: (x, z, h, d, circuit) => {
    const { y: y0, bank, right } = trackside(circuit, x, z), y = y0 + bankRise(bank, right, circuit.trackHalfWidthM, 6); // follows the banked road
    const lift = dune(x, z) * 17 * smooth(40, 170, d) * smooth(lowest(circuit) - 4, lowest(circuit) + 3, h);
    return h + (y - 0.55 - h) * smooth(70, 20, d) + lift;
  },
  // Pine forest inland, sand and marram on the coast side and on the dune crests; open ground by the stands
  woods: (x, z, d, circuit) => {
    const { progress: p } = trackside(circuit, x, z), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    const { minX, maxX } = circuit.bounds, cx = (minX + maxX) / 2;
    let room = 13;
    for (const [from, to, metres] of openAreas(anchors(circuit))) if (during(p, from, to, 0.004) > 0.5) room = Math.max(room, metres);
    const inland = smooth(cx - 80, cx + 180, x + (fbm(x / 110 + 2, z / 110) - 0.5) * 140);
    const crest = smooth(3, 9, dune(x, z) * 17 * smooth(40, 170, d));
    const forest = smooth(room - 4, room + 6, d + rag * smooth(20, 60, room));
    return { wood: clamp01(forest * inland * (1 - crest)), conifer: 0.82 + 0.16 * fbm(x / 230 + 3, z / 230 + 60) };
  },
  build: buildZandvoort,
};

function buildZandvoort(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, facing, instance, keep, rand, clear } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const A = anchors(circuit), L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** A spot `beyondWall` metres behind the barrier on `side`, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyondWall: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyondWall) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa6a39c, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), white = std(0xe6e4df, 0.6);
  const orange = std(0xe2701b, 0.6), fascia = std(0xf08a1c, 0.5), sand = std(0xffffff, 0.95);
  const shirts = ["#e8730c", "#f08a1c", "#d35f0b", "#f6b93b", "#ffffff", "#1c1d20", "#c8742c", "#2f4c7c"], skin = ["#f0c9a4", "#d9a67c", "#a8744c", "#6e4629"];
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

  /** A grandstand: rows step up and back from the barrier, orange seats, crowd on the rows. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at); // base sunk into the ground, so it does not float on the dune slope
    put(fascia, makeBox(len, 1.1, 0.3, 0, 0.55, 0.25), at);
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

  // --- Main grandstand on the straight, on the side away from the pit lane; it is the covered one ---
  // Progress every 150 m along the longest straight; empty when the 2026 data lacks it
  const pit = circuit.pitLanePoints, straight: number[] = [];
  if (Number.isFinite(A.straight[0] + A.straight[1])) {
    const count = Math.floor((((A.straight[1] - A.straight[0]) % 1) + 1) % 1 * L / 150);
    for (let i = 0; i <= count; i++) straight.push(wrap(A.straight[0] + (i * 150) / L));
  }
  let pitSide: Side = 1;
  if (pit.length > 2 && straight.length) {
    const mid = frame(straight[Math.floor(straight.length / 2)]);
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;
  for (const p of straight) stand(p, grandSide, 16, 120, 14, orange, true);

  // --- Tarzan-In (turn 1) and the stand at Hugenholtz (turn 3), on the outside of each corner ---
  const tarzanSide = outside(1);
  if (Number.isFinite(A.tarzan) && tarzanSide) stand(A.tarzan, tarzanSide, 20, 50, 7, orange, false);
  const hugSide = outside(3);
  if (Number.isFinite(A.hugenholtz) && hugSide) stand(A.hugenholtz, hugSide, 18, 36, 5, orange, false);

  // --- Marram and sand on the dunes: small clumps, a few hundred, kept off the road and the stands ---
  const { minX, maxX, minZ, maxZ } = circuit.bounds, tufts: THREE.Matrix4[] = [], tuftCol: THREE.Color[] = [];
  const tuftPalette = ["#7f8a4a", "#a39a6a", "#6d7a3f", "#b8ad84"].map((c) => new THREE.Color(c));
  for (let tries = 0; tries < 2600 && tufts.length < 650; tries++) {
    const x = minX - 80 + rand() * (maxX - minX + 160), z = minZ - 80 + rand() * (maxZ - minZ + 160);
    const s = dune(x, z), g = ground(x, z);
    if (g.d < 26 || g.d > 240 || s < 0.05 || !clear(x, z, 3, 8)) continue;
    tufts.push(facing(x, g.h, z, rand() - 0.5, rand() - 0.5, 1, 0.8 + rand() * 0.6, 1));
    tuftCol.push(tuftPalette[Math.floor(rand() * tuftPalette.length)]);
  }
  instance(new THREE.ConeGeometry(0.24, 0.9, 4).translate(0, 0.45, 0), sand, tufts, arch, tuftCol);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["stands", "masts", "bridges", "city"] };
}
