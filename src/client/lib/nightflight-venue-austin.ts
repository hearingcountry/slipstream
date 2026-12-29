import * as THREE from "three";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeHoardingTex } from "./nightflight-barriers";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Circuit of the Americas (COTA), Austin, Texas. Daylight build (ours): no floodlights, no night light.
// Signature features (card 3), each built with a recipe. Sizes and colours are ours (stylised); corner numbers are read from
// kit.circuit (2026, round 18), metres are along the lap (5406 m).
// 1. Steep climb into Turn 1, a left-hander at its top (about 630 m): a bank rises beside it (shape, about 9 m at the apex)
//    and recipe A puts an open stand on its outside, right of the car, 18 m behind the barrier, 56 x 6.3 x 4.9 m.
//    Source: NASCAR turn-by-turn analysis (nascar.com/news-media/2022/03/23/circuit-of-the-americas-turn-by-turn-analysis/).
// 2. Covered main grandstand on the start straight, away from the pit lane, 14 m behind the barrier, 140 x 10.8 x 13.9 m.
//    Source for the grandstand: Architizer (Miro Rivera Architects), search snippet.
// 3. Esses, Turn 3 to Turn 6 (about 1130 to 1450 m): recipe G rows of broadleaf trees on both sides, 9 and 11 m behind the
//    barrier. Source: the same NASCAR page (the esses start at Turn 3) and the F1 circuit guide (formula1.com, Turns 3-6).
// 4. Back straight, Turn 11 to Turn 12 (about 2510 to 3694 m, 1184 m of road): a recipe G row of trees on the left.
//    Source: the F1 circuit guide and Racefans track data place the longest straight there (search snippets).
//    Turn 12, the slow left-hander at the end of the straight: an open stand on its outside, 16 m behind the barrier.
//    Source: the same COTA page, "The stands at Turn 12 provide great views of the overtakes into Turn 12".
// 5. Carousel, Turns 16 to 18 (about 4390 to 4660 m): recipe A open stand on the outside of Turn 16 (F1 guide: stands near
//    Turns 15/16), and the Observation Tower 40 m behind the barrier, 76 m tall, shaft #9c3a2e, deck #e4e6e5.
//    Source for the tower: Archello and COTA's site (251 ft is per Archello).
// Card 7: recipe E boards on posts every 250 m, alternating sides, so every 500 m of the lap has two (ours, not sourced).
// Landscape (ours, not sourced): scrub oak and juniper on the Hill Country slopes, limestone outcrops. Nothing is in world
// coordinates. Sources were taken from search snippets, not read in full. Stand shapes, the tower detailing and the shrub mix are
// stylised, not surveyed.
// ============================================================================

type Side = -1 | 1; // left, right

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrap = (p: number) => ((p % 1) + 1) % 1;

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  t1: number; // turn 1 apex
  t16: number; // carousel: turns 16 and 18
  t18: number;
  t3: number; // esses start
  t6: number; // esses end
  t11: number; // back straight: from turn 11 to turn 12
  t12: number;
  t15: number;
  valley: number; // mean track height: the floor the land settles to away from the road
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corners and straights. NaN when the data lacks one: that feature is then left out. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  // The main straight is the one holding the start line (the climb into turn 1); the longest zone is the back straight
  const zones = circuit.straightZones, holds = (z: typeof zones[number]) => (z.startProgress <= z.endProgress ? z.startProgress <= 0.02 : true) || z.endProgress > 0.97;
  const longest = zones.filter(holds).sort((a, b) => b.lengthM - a.lengthM)[0] ?? { startProgress: 0.965, endProgress: 0.03 };
  const valley = circuit.frames.reduce((s, q) => s + q.pos[1], 0) / Math.max(1, circuit.frames.length);
  const out: Anchors = { straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN], t1: at(1), t3: at(3), t6: at(6), t11: at(11), t12: at(12), t15: at(15), t16: at(16), t18: at(18), valley };
  memo.set(circuit, out);
  return out;
}

/** Progress of the nearest track point and its height. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return { progress: k / frames.length, y: frames[k].pos[1] };
}

/** 1 inside from..to (may run over the line), easing at both edges. NaN bounds give 0. */
function during(p: number, from: number, to: number, soft: number) {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
}

/** Scrub oak and cedar stand beyond a clearing; the straight and the stand corners stay open. */
function woodsAt(x: number, z: number, d: number, circuit: BuiltCircuit3D) {
  const { progress: p } = trackside(circuit, x, z), A = anchors(circuit);
  const open = during(p, A.straight[0], A.straight[1], 0.004) > 0.5 ? 56 : 18;
  const rag = (fbm(x / 26, z / 26) - 0.5) * 16;
  return { wood: clamp01(smooth(open - 4, open + 10, d + rag)), conifer: smooth(0.44, 0.58, fbm(x / 240 + 3, z / 240 + 60)) };
}

// The houses, streets and trees round the circuit are from OpenStreetMap (public/3d/austin.bin, made by circuit-3d.mjs map austin).
export const austin: Venue = {
  load: () => loadMap("austin"), // made by: node scripts/circuit-3d.mjs map austin
  // The road keeps its own height by the verge and the land falls back to a valley floor; then the Hill Country rolls
  // up, and the bank beside the Turn 1 climb rises a little above the rest
  shape: (x, z, _h, d, circuit) => {
    const { progress: p, y } = trackside(circuit, x, z), A = anchors(circuit);
    const road = y - 0.55, base = A.valley + (road - A.valley) * smooth(90, 30, d);
    const hills = smooth(170, 520, d) * (0.35 + fbm(x / 360 + 5, z / 360)) * 58 + smooth(360, 1500, d) * fbm(x / 1000 + 9, z / 1000) * 70;
    const bank = during(p, A.t1 - 0.012, A.t1 + 0.008, 0.006) * smooth(14, 40, d) * smooth(140, 70, d) * 9;
    return base + hills + bank;
  },
  woods: woodsAt,
  build: buildAustin,
};

function buildAustin(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, arch, claim, clear, ground, facing, instance, keep, rand, cx, cz, radius } = kit;
  const n = circuit.frames.length, A = anchors(circuit), pit = circuit.pitLanePoints;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** A spot `beyond` metres behind the barrier on `side`, on the ground, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  // The grandstands go on the side away from the pit lane
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(A.straight[0])) {
    const mid = frame(wrap(A.straight[0] + ((A.straight[1] - A.straight[0] + 1) % 1) / 2));
    const pcx = pit.reduce((s, q) => s + q[0], 0) / pit.length, pcz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (pcx - mid.pos[0]) * mid.right[0] + (pcz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xb4b1a8, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), seat = std(0x4f6d86, 0.7);
  const fabric = std(0xf2f1ec, 0.9, { side: THREE.DoubleSide }), red = std(0x9c3a2e, 0.55, { metalness: 0.3 }), glass = std(0x2f4553, 0.15, { metalness: 0.5 });
  const white = std(0xe4e6e5, 0.6);
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#56694a"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 34);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

  // Every piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    parts.set(mat, [...(parts.get(mat) ?? []), geo]);
  };

  /** A stand: rows step up and back from the barrier, crowd on the rows, optionally a fabric roof on posts. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, roof: boolean) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at); // base sunk into the ground
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seat, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(fabric, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // Covered three-level main grandstand on the straight, and an open stand on the outside of Turn 1 facing the climb
  if (Number.isFinite(A.straight[0])) stand(wrap(A.straight[0] + ((A.straight[1] - A.straight[0] + 1) % 1) / 2), grandSide, 14, 140, 12, true);
  const turn1 = outside(1);
  if (Number.isFinite(A.t1) && turn1) stand(A.t1, turn1, 18, 56, 7, false);

  // Observation tower by the carousel, on whichever side of the track is further from the road
  if (Number.isFinite(A.t16) && Number.isFinite(A.t18)) {
    const mid = wrap(A.t16 + ((A.t18 - A.t16 + 1) % 1) / 2);
    let site = spot(mid, -1, 40), clearest = -1;
    for (const side of [-1, 1] as const) {
      const s = spot(mid, side, 40), dist = ground(s.x, s.z).d;
      if (dist > clearest) { clearest = dist; site = s; }
    }
    const at = facing(site.x, site.y, site.z, 1, 0);
    claim(site.x, site.z, 7);
    put(concrete, makeBox(10, 1.2, 10, 0, 0.6, 0), at); // plinth
    put(red, new THREE.CylinderGeometry(1.0, 2.2, 66, 8).translate(0, 33, 0), at); // shaft, narrower at the top
    put(white, makeBox(8, 5, 8, 0, 66, 0), at); // observation deck
    put(glass, makeBox(8.4, 2.4, 8.4, 0, 66.4, 0), at); // glass band, wider than the deck so no faces coincide
    put(white, makeBox(9.5, 0.6, 9.5, 0, 69, 0), at); // roof cap
    put(steel, makeBox(0.3, 7, 0.3, 0, 73, 0), at); // spire to about 76 m
  }

  // Turn 15/16 stadium-section stands: an open stand on the outside of Turn 16, facing the carousel (stylised, ours)
  const turn16 = outside(16);
  if (Number.isFinite(A.t16) && turn16) stand(wrap(A.t16), turn16, 24, 36, 8, false);

  // Turn 12 (header, feature 4): an open stand on its outside. Turn 11 block left out: its placement is unverified (guide rule 7)
  const turn12 = outside(12);
  if (Number.isFinite(A.t12) && turn12) stand(A.t12, turn12, 16, 40, 6, false);

  // Recipe E: our own boards on the whole lap, every 250 m, so that no 500 m stretch stands bare. The side with room wins.
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const signs: THREE.Matrix4[] = [];
  for (let m = 120, k = 0; m < circuit.totalLengthM; m += 250, k++) {
    for (const side of (k % 2 ? [1, -1] : [-1, 1]) as Side[]) {
      const s = spot(m / circuit.totalLengthM, side, 8);
      if (!clear(s.x, s.z, 5, 9)) continue;
      signs.push(facing(s.x, s.y, s.z, s.inX, s.inZ)); claim(s.x, s.z, 8);
      break;
    }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);

  // Recipe G: rows of chosen live oaks on the esses (turns 3 to 6) and along the back straight (turn 11 to turn 12)
  const rows: TreeSpot[] = [];
  const row = (from: number, to: number, side: Side, beyond: number, step: number) => {
    if (!Number.isFinite(from + to)) return;
    const len = ((to - from + 1) % 1) * circuit.totalLengthM;
    for (let m = 0; m < len; m += step) {
      const s = spot(wrap(from + m / circuit.totalLengthM), side, beyond);
      if (!clear(s.x, s.z, 4, 12)) continue;
      rows.push({ kind: "broadleaf", x: s.x, y: s.y - 0.15, z: s.z, height: 8 + rand() * 3, open: true });
      claim(s.x, s.z, 4);
    }
  };
  row(A.t3 - 0.006, A.t6 + 0.004, 1, 9, 14);
  row(A.t3 - 0.006, A.t6 + 0.004, -1, 11, 18);
  row(A.t11 + 0.01, A.t12 - 0.012, -1, 12, 22);
  if (rows.length) kit.group.add(buildForest(rows, rand, keep));

  // --- The real town, from OpenStreetMap: houses, streets and trees fill the land the recipes above have left free ---
  // Placed before the scrub below, so the scrub keeps off the houses
  const town = buildMapTown(kit, { id: "austin" }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  // Scrub oak, Ashe juniper and limestone outcrops, scattered over the open ground that the grandstands and the road leave free
  const oakGeo = new THREE.SphereGeometry(1, 9, 6), junGeo = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const oaks: THREE.Matrix4[] = [], oakCols: THREE.Color[] = [], junipers: THREE.Matrix4[] = [], junCols: THREE.Color[] = [], rocks: THREE.Matrix4[] = [], rockCols: THREE.Color[] = [];
  const pick = (list: string[]) => new THREE.Color(list[Math.floor(rand() * list.length)]);
  const oakHues = ["#5e6a3a", "#4f5b31", "#6e6d43", "#7a7048"], junHues = ["#3c5444", "#2f4a3d", "#4a5e4c"], rockHues = ["#c2b9a4", "#a9a08a", "#d4cbb3"];
  for (let i = 0; i < 16000 && oaks.length + junipers.length < 5200; i++) {
    const x = cx + (rand() * 2 - 1) * radius * 1.15, z = cz + (rand() * 2 - 1) * radius * 1.15;
    const g = ground(x, z), d = g.d;
    if (d < 14 || !clear(x, z, 3)) continue;
    const a = rand() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    if (d > 40 && rand() < 0.02) { const s = 1.5 + rand() * 2.5; rocks.push(facing(x, g.h + s * 0.75, z, dx, dz, s, s * 0.7, s)); rockCols.push(pick(rockHues)); continue; }
    const { wood, conifer } = woodsAt(x, z, d, circuit);
    if (rand() > wood) continue;
    if (rand() < conifer) { const s = 1.5 + rand() * 1.0; junipers.push(facing(x, g.h, z, dx, dz, s, 5 + rand() * 4, s)); junCols.push(pick(junHues)); }
    else { const s = 2.2 + rand() * 1.6, h = 2 + rand() * 1.6; oaks.push(facing(x, g.h + h * 0.85, z, dx, dz, s, h, s)); oakCols.push(pick(oakHues)); }
  }
  if (oaks.length) instance(oakGeo, std(0xffffff, 0.9), oaks, arch, oakCols);
  if (junipers.length) instance(junGeo, std(0xffffff, 0.9), junipers, arch, junCols);
  if (rocks.length) instance(rockGeo, std(0xffffff, 0.95), rocks, arch, rockCols);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // Daylight race: no floodlights, no sponsor bridges, and the generic trees are replaced by the scrub above
  return { skip: ["stands", "masts", "bridges", "trees"], update: town?.update, planHeli: !!town };
}
