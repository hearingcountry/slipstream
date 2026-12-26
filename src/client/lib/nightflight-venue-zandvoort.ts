import * as THREE from "three";
import { bankRise, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Circuit Zandvoort, Netherlands. No RACE_LIGHT entry, so the scenery is a daylight build.
// Signature features, with the corner each is near. Metres are lap distance from the 2026 telemetry in
// scripts/fixtures/track-lines.json (ours). The stand design, its colour and its size are ours.
//   1. Roofed grandstand, 14 rows, on the main straight from 3,815 m (after turn 14) past the line, on the side away
//      from the pit lane, 16 m behind the barrier. Built with `stand` (the method of Recipe A).
//   2. Stand on the outside of turn 1 (Tarzan, a right-hander, so on the left), at 350 m, 50 m long, 7 rows,
//      20 m behind the barrier. Turn name: Wikipedia "Circuit Zandvoort" (turn 1 = Tarzan).
//   3. Stand on the outside of turn 3 (Hugenholtz, a left-hander, so on the right), at 818 m, 36 m long, 5 rows,
//      18 m behind the barrier. Turn name: Wikipedia (turn 3 = Hugenholtz).
// Also ours, not a signature feature: boards on posts on the outside of turn 12, at 3150 to 3190 m (Recipe E). They
// fill the one 500 m step of the lap (3000 to 3500 m) that had no stand, tree or building behind the barrier.
// Setting: the track lies in the dunes north of Zandvoort (Wikipedia). The dune shape and the pine forest inland are ours;
// Wikipedia does not mention the forest. The North Sea lies west (waterDeg 270 in the scenery table).
// Sources checked 2026-12-26: Wikipedia "Circuit Zandvoort" (4.259 km, 14 turns, turn names, dunes).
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
  return r * r * r * r * r; // narrow crests between wide flat hollows
};
/** Dune height beside the lap in metres: the sea side (west, low x) gets a taller, closer wall of crests, the horizon you see from the track. */
const duneLift = (x: number, z: number, d: number, circuit: BuiltCircuit3D) => {
  const { minX, maxX } = circuit.bounds, sea = smooth((minX + maxX) / 2 + 40, minX - 200, x);
  return dune(x, z) * (16 + 14 * sea) * smooth(40 - 14 * sea, 170, d);
};
/** Open ground by the track, as [from, to, metres]: the straight and the corners with stands. Forest beyond. */
function openAreas(A: Anchors): Array<[number, number, number]> {
  return [[A.straight[0], A.straight[1], 60], [A.tarzan - 0.012, A.tarzan + 0.012, 40], [A.hugenholtz - 0.01, A.hugenholtz + 0.01, 34]];
}

export const zandvoort: Venue = {
  // Dunes rise from the sand beside the lap, levelled at the road; the crests stand back from the track
  shape: (x, z, h, d, circuit) => {
    const { y: y0, bank, right } = trackside(circuit, x, z), y = y0 + bankRise(bank, right, circuit.trackHalfWidthM, 6); // follows the banked road
    const lift = duneLift(x, z, d, circuit) * smooth(lowest(circuit) - 4, lowest(circuit) + 3, h);
    return h + (y - 0.55 - h) * smooth(70, 20, d) + lift;
  },
  // Pine forest inland, sand and marram on the coast side and on the dune crests; open ground by the stands
  woods: (x, z, d, circuit) => {
    const { progress: p } = trackside(circuit, x, z), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    const { minX, maxX } = circuit.bounds, cx = (minX + maxX) / 2;
    let room = 13;
    for (const [from, to, metres] of openAreas(anchors(circuit))) if (during(p, from, to, 0.004) > 0.5) room = Math.max(room, metres);
    const inland = smooth(cx - 80, cx + 180, x + (fbm(x / 110 + 2, z / 110) - 0.5) * 140);
    const crest = smooth(3, 9, duneLift(x, z, d, circuit));
    const forest = smooth(room - 4, room + 6, d + rag * smooth(20, 60, room));
    return { wood: clamp01(forest * inland * (1 - crest)), conifer: 0.82 + 0.16 * fbm(x / 230 + 3, z / 230 + 60) };
  },
  build: buildZandvoort,
};

function buildZandvoort(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, facing, instance, keep, rand, clear, settle } = kit;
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
    const going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise, s = settle(spot(p, side, beyond), len / 2, depth + 2);
    if (!s) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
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

  // --- Marram grass tufts on the dunes (a few thousand, one draw call), and low dark scrub in the hollows; kept off the road and the stands ---
  const { minX, maxX, minZ, maxZ } = circuit.bounds, tufts: THREE.Matrix4[] = [], tuftCol: THREE.Color[] = [], scrub: THREE.Matrix4[] = [], scrubCol: THREE.Color[] = [];
  const tuftPalette = ["#8a9450", "#b2a875", "#74823f", "#c4b98e"].map((c) => new THREE.Color(c)), scrubPalette = ["#4a5a2c", "#5b6633", "#3f4d27"].map((c) => new THREE.Color(c));
  for (let tries = 0; tries < 14000 && (tufts.length < 2200 || scrub.length < 380); tries++) {
    const x = minX - 120 + rand() * (maxX - minX + 240), z = minZ - 120 + rand() * (maxZ - minZ + 240);
    const s = dune(x, z), g = ground(x, z);
    if (g.d < 24 || g.d > 300 || !clear(x, z, 3, 8)) continue;
    if (s > 0.03 && tufts.length < 2200) {
      tufts.push(facing(x, g.h - 0.05, z, rand() - 0.5, rand() - 0.5, 1, 0.8 + rand() * 0.9, 1));
      tuftCol.push(tuftPalette[Math.floor(rand() * tuftPalette.length)]);
    } else if (s < 0.2 && scrub.length < 380 && g.d > 36) {
      const k = 0.8 + rand() * 1.4;
      scrub.push(facing(x, g.h + 0.15, z, rand() - 0.5, rand() - 0.5, k * 1.5, k * 0.8, k * 1.5));
      scrubCol.push(scrubPalette[Math.floor(rand() * scrubPalette.length)]);
    }
  }
  const blade = (a: number, lean: number, h: number) => new THREE.ConeGeometry(0.07, h, 3).translate(0, h / 2, 0).rotateZ(lean).rotateY(a);
  instance(mergeGeometries([0, 1, 2, 3, 4, 5, 6].map((i) => blade(i * 0.9, 0.12 + 0.26 * ((i * 5) % 7) / 6, 0.6 + 0.12 * ((i * 3) % 5)))), sand, tufts, arch, tuftCol);
  instance(new THREE.IcosahedronGeometry(1, 0).translate(0, 0.5, 0), sand, scrub, arch, scrubCol);

  // --- Recipe E (boards on posts), outside turn 12: 3150 to 3190 m, 4 m behind the barrier. Names are ours (makeHoardingTex) ---
  const boardSide = outside(12), boardMat = std(0xffffff, 0.6, { map: keep(makeHoardingTex()) }), boards: THREE.Matrix4[] = [];
  if (boardSide) for (const s of [3150, 3170, 3190]) {
    const p = spot(s / L, boardSide, 4);
    if (clear(p.x, p.z, 2, 6)) boards.push(facing(p.x, ground(p.x, p.z).h, p.z, p.inX, p.inZ));
  }
  const board = new THREE.PlaneGeometry(14.6, 1.2).translate(0, 2.6, 0), boardUv = board.attributes.uv;
  for (let i = 0; i < boardUv.count; i++) boardUv.setX(i, boardUv.getX(i) * (3 / 8)); // three of the eight boards in the texture
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, boards, arch);
  instance(board, boardMat, boards, arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["stands", "masts", "bridges", "city"] };
}
