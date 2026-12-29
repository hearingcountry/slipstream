import * as THREE from "three";
import { extrudeDualWallProfile, groundUniforms, surfaceMaterial, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { createTowers, planBox } from "./nightflight-buildings";
import { buildPeople, buildStandCrowd, type StandRow } from "./nightflight-people";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { fbm, smooth } from "./nightflight-noise";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Autódromo José Carlos Pace (Interlagos), São Paulo, Brasil. Daylight build only (our choice).
// Signature features (corner numbers as in the 2026 telemetry; the layout runs anti-clockwise):
//  1. Arquibancadas, turn 15: named for the huge fan stands. BUILT: three open concrete stands with people on the outside
//     of the corner (recipe A), beside the Tribunas stands. Source: Mercedes-AMG F1 "How the Interlagos corners got their names".
//  2. The uphill Tribunas main straight, turn 15 to turn 1: the lap starts and finishes on a straight that climbs the hill.
//     BUILT: poured-concrete stands in 120 m lengths on one side, a tiled concourse in front of them (recipe B) and a long
//     low pit hall on the pit-lane side. The climb is the telemetry's own height. Sources: Wikipedia (Tribunas straight, uphill;
//     pit lane runs along it) and formula1.com circuit guide ("straight back up the hill"). The pit hall's look is ours.
//  3. S do Senna, turns 1-2: alternating turns taken downhill. The road drops from its high point at turn 1 (telemetry).
//     BUILT (ours): a steel stand with people on the outside of turn 1. Source for the corner: Wikipedia, Mercedes-AMG F1.
//  4. Descida do Lago, turns 4-5: two downhill left-handers to one of the lowest points, near a lake behind the circuit.
//     BUILT: a lake at the lap's lowest point (turn 5), a ring of trees round it (recipe G) and a lake house (recipe J, ours).
//     Source: Mercedes-AMG F1 (names), Wikipedia (Descida do Lago).
//  5. Reta Oposta, turns 3-4: the straight opposite the pits. BUILT (ours): palms on both sides (recipe G) and boards (recipe E).
//     Wikipedia calls it the longest straight; the 2026 telemetry zone here is 529 m against 864 m on the pit straight, so we claim nothing about length.
// Also ours, not sourced: stands inside turns 4 and 7 and outside turn 12, low buildings at turns 10 and 13, boards round the lap,
// houses on the rim of the valley, and the bowl of forested hills (the circuit sits at 765 m, formula1.com, in hilly ground, Wikipedia).
// Layout 2026: the corners are read from kit.circuit by number, and the valley floor by its lowest height. Nothing is in
// fixed world coordinates, so each season's telemetry moves the scenery with the track. Sources disagree on the descent's
// numbers (4-5 or 5-6); the 2026 corner data decides.
// Sources: https://en.wikipedia.org/wiki/Aut%C3%B3dromo_Jos%C3%A9_Carlos_Pace
//          https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-autodromo-jose-carlos-pace.409YTahcP9tBxfYEkjAeoD
//          https://www.mercedesamgf1.com/news/how-the-interlagos-corners-got-their-names
// ============================================================================

type Side = -1 | 1; // left, right

interface Lake { x: number; z: number; r: number; level: number }
interface Anchors {
  senna: [number, number]; // turns 1-2, the high ground
  straight: [number, number]; // longest straight, start and end progress
  lake: Lake; // beside the lowest point of the lap, on the side with more clear ground
  lakeSide: Side; // which side of the road the lake lies on
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corners and straights, and the lap's lowest point. NaN when the data lacks one. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const f = circuit.frames, m = f.length;
  let low = 0;
  for (let i = 1; i < m; i++) if (f[i].pos[1] < f[low].pos[1]) low = i;
  // The lake lies 110 m off the low point, on whichever side keeps the most room from the track
  let lake: Lake = { x: f[low].pos[0], z: f[low].pos[2], r: 58, level: f[low].pos[1] - 3.5 }, lakeSide: Side = 1, bestGap = -Infinity;
  for (const s of [-1, 1] as Side[]) {
    const len = Math.hypot(f[low].right[0], f[low].right[2]);
    const x = f[low].pos[0] + (f[low].right[0] / len) * s * 110, z = f[low].pos[2] + (f[low].right[2] / len) * s * 110;
    let gap = Infinity;
    for (let i = 0; i < m; i += 3) gap = Math.min(gap, Math.hypot(f[i].pos[0] - x, f[i].pos[2] - z));
    if (gap > bestGap) { bestGap = gap; lakeSide = s; lake = { x, z, r: 58, level: f[low].pos[1] - 3.5 }; }
  }
  const out: Anchors = {
    senna: [at(1), at(2)],
    straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN],
    lake, lakeSide,
  };
  memo.set(circuit, out);
  return out;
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
  return { progress: k / frames.length, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}
/** 1 inside from..to (which may run over the line), easing in and out over `soft` of a lap. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Open ground by the track, as [from, to, metres]: the main straight, the S do Senna and the descent. Forest beyond. */
function openAreas(A: Anchors): Array<[number, number, number]> {
  return [[A.straight[0], A.straight[1], 60], [A.senna[0], A.senna[1], 42]];
}

export const interlagos: Venue = {
  load: async () => {
    const map = await loadMap("interlagos"); // made by: node scripts/circuit-3d.mjs map interlagos
    // shortcut: city.js shares this outline with triangulateShape, which drops a closing point in place and crashes the town on a self-closing ring, so the ring is opened here; upgrade: when city.js copies its points, delete this block.
    if (map.blocks) map.blocks = map.blocks.map(([lo, hi, n, o]): [number, number, number, number[]] => [lo, hi, n, o.length > 6 && o[0] === o[o.length - 2] && o[1] === o[o.length - 1] ? o.slice(0, -2) : o]);
  },
  // The lake bed is pulled down inside the lake's rim; the rim of the valley lifts into hills, kept off the track
  shape: (x, z, h, d, circuit) => {
    const { lake } = anchors(circuit);
    const dl = Math.hypot(x - lake.x, z - lake.z);
    const bowl = smooth(lake.r + 12, lake.r - 6, dl);
    const rim = smooth(160, 500, dl) * smooth(60, 200, d) * (fbm(x / 360 + 5, z / 360) - 0.35) * 60;
    // The amphitheatre: the whole circuit sits in a basin and the ground climbs 80-130 m all round it, from 0.4 to 1.3 radii out
    const { bounds } = circuit, dc = Math.hypot(x - (bounds.minX + bounds.maxX) / 2, z - (bounds.minZ + bounds.maxZ) / 2), R = Math.max(250, bounds.radius || 400);
    const wall = smooth(R * 0.4, R * 1.3, dc) * smooth(45, 170, d) * (80 + 50 * fbm(x / 520 + 11, z / 520 - 4));
    return h + (lake.level - 2.5 - h) * bowl + rim + wall;
  },
  // Broadleaf forest on the slopes, open ground by the track and parkland round the lake; tarmac on the straight
  woods: (x, z, d, circuit) => {
    const A = anchors(circuit), { progress: p } = trackside(circuit, x, z);
    const rag = (fbm(x / 30, z / 30) - 0.5) * 20, dl = Math.hypot(x - A.lake.x, z - A.lake.z);
    let room = 22;
    for (const [from, to, metres] of openAreas(A)) if (during(p, from, to, 0.004) > 0.5) room = Math.max(room, metres);
    const park = smooth(A.lake.r + 70, A.lake.r + 30, dl);
    const tarmac = during(p, A.straight[0], A.straight[1], 0.006) * smooth(60, 34, d);
    return { wood: clamp01(smooth(room - 4, room + 6, d + rag) * (1 - park)), conifer: 0, paved: tarmac * 0.85 };
  },
  build: buildInterlagos,
};

function buildInterlagos(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, ground, clear, claim, settle, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const A = anchors(circuit), L = circuit.totalLengthM, lake = A.lake;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyondWall` metres behind the barrier on `side`, on the ground there, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyondWall: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyondWall) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  // Water: a flat lake at its level, the bed already pulled down in shape()
  group.add(new THREE.Mesh(
    new THREE.CircleGeometry(lake.r, 48).rotateX(-Math.PI / 2).translate(lake.x, lake.level, lake.z),
    new THREE.MeshStandardMaterial({ color: 0x2c5e6b, roughness: 0.1, metalness: 0.15, transparent: true, opacity: 0.9 }),
  ));

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa39e93, 0.95), stain = std(0x7d786e, 0.97), steel = std(0x4f565c, 0.5, { metalness: 0.5 }), white = std(0xe8e7e1, 0.6);
  const seatNew = std(0x2f6f8f, 0.7), paint = std(0x5f7e62, 0.85), dark = std(0x2a2d30, 0.7), glass = std(0x2f4a52, 0.15, { metalness: 0.4 });
  const shirts = ["#f2c230", "#2f7a4a", "#ffffff", "#2b4f8a", "#d9482b", "#1c1d20", "#e7e0c9"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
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

  /**
   * A grandstand, rows stepping up and back from the barrier. `old` is poured concrete in bays, painted treads and
   * no seats; the other is steel with seat blocks. Local +z faces the track.
   */
  const grandstand = (p: number, side: Side, beyond: number, len: number, rows: number, old: boolean, roof: boolean) => {
    const going = 0.85, rise = old ? 0.42 : 0.5, depth = rows * going, s = settle(spot(p, side, beyond), len / 2, depth + 2);
    if (!s) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    const roofY = 1.1 + rows * rise + 5.5, bays = old ? Math.round(len / 6) : 1, bw = len / bays - 0.4;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(stain, makeBox(len, 8, depth + 1, 0, -4, -depth / 2), at); // base sunk into the ground
    for (let r = 0; r < rows; r++) {
      const y = 1.1 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      for (let k = 0; k < bays; k++) {
        const x = -len / 2 + (k + 0.5) * (len / bays);
        put(old ? concrete : steel, makeBox(bw, y, going, x, y / 2, z - going / 2), at);
        put(old ? paint : seatNew, makeBox(bw - 0.3, 0.25, going * 0.8, x, y + 0.12, z - going / 2), at);
      }
      put(crowd, row, at);
    }
    if (roof) {
      put(old ? stain : white, makeBox(len + 2, 0.7, depth + 5, 0, roofY, -depth / 2 + 1.5), at);
      for (let k = 0; k < bays; k += old ? 2 : bays) {
        const x = old ? -len / 2 + (k + 0.5) * (len / bays) : 0;
        put(old ? concrete : steel, makeBox(0.6, roofY, 0.6, x, roofY / 2, 0.4), at);
        put(old ? concrete : steel, makeBox(0.6, roofY, 0.6, x, roofY / 2, -depth - 0.5), at);
      }
      if (!old) for (const x of [-len / 2, len / 2]) put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, -depth / 2), at);
    }
  };

  // --- Recipe helpers (side 0 = left, 1 = right, as in the guide) ---
  const beside = (u: number, side: 0 | 1, off: number) => { const q = spot(u, side ? 1 : -1, off); return { x: q.x, y: q.y, z: q.z, outX: -q.inX, outZ: -q.inZ }; };
  const corner = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress;
  const sideOf = (num: number): 0 | 1 | null => { const o = outside(num); return o === null ? null : o < 0 ? 0 : 1; };
  /** True when a stretch of road other than the one near progress `p` lies within `r` m (the infield runs close to the pit straight). */
  const nearOtherRoad = (x: number, z: number, p: number, r: number) => fine.frames.some((f) => Math.abs(((f.progress - p + 1.5) % 1) - 0.5) > 0.04 && (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2 < r * r);

  // --- Pit side and grandstand side of the main straight. The pit building sits on one side, the stands on the other ---
  const straight = along(A.straight[0], A.straight[1], 150), pit = circuit.pitLanePoints, u15 = corner(15);
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const mid = frame(wrap(A.straight[0] + ((A.straight[1] - A.straight[0] + 1) % 1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;
  // Turn 15 gets its own stands below, with people in them
  for (const p of straight) if (u15 === undefined || Math.abs(wrap(p - u15 + 0.5) - 0.5) > 0.03) grandstand(p, grandSide, 16, 120, 14, true, true);

  // Pit building: one long low hall with a deep overhang and a glazed band facing the track, in 30 m lengths
  if (pit.length > 2) for (const p of along(A.straight[0], A.straight[1], 30)) {
    const s = spot(p, pitSide, 20), at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    if (!pit.some((q) => (q[0] - s.x) ** 2 + (q[2] - s.z) ** 2 < 26 ** 2)) continue; // the straight is far longer than the lane
    if (nearOtherRoad(s.x, s.z, p, 42)) continue; // the infield (turns 7-9) runs 33 m from the hall: it would lie across that road
    claim(s.x, s.z, 14);
    put(white, makeBox(30, 8.5, 13, 0, 4.25, 0), at);
    put(dark, makeBox(30, 0.7, 15.5, 0, 8.9, 0.8), at);
    put(glass, makeBox(29, 2.2, 0.2, 0, 4.6, 6.6), at);
  }

  // The new steel stand by the S do Senna, on the outside of turn 1
  const senna = outside(1);
  if (Number.isFinite(A.senna[0]) && senna) grandstand(wrap((A.senna[0] + A.senna[1]) / 2), senna, 14, 60, 8, false, true);

  // --- Recipe B: tiled concourse between the barrier and the stands of the main straight ---
  const soil: THREE.Texture[] = [];
  const paving = surfaceMaterial("interlagos-paving", groundUniforms(kit.sc, soil), [], /* glsl */ `
    vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
    float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
    float near = 1.0 - smoothstep(15.0, 45.0, dist);
    col = vec3(0.52, 0.5, 0.46) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
    rough = 0.9;
  `);
  for (const t of soil) keep(t);
  const gi = grandSide < 0 ? 0 : 1;
  const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: sides[0].wall, right: sides[1].wall },
    [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [12, 0.14, 0.9], [12, -2, 1]],
    { mask: (i, side) => side === gi && during(fine.frames[i].progress, A.straight[0], A.straight[1], 0.002) > 0.5 && !sides[side].gap[i] }), paving);
  walk.receiveShadow = true;
  arch.add(walk);

  // --- Recipe A: open concrete stands with people. All their rows go into one crowd, drawn once ---
  const seatRows: StandRow[] = [];
  const stand = (u: number, side: 0 | 1, rows = 14, back = 3) => {
    const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, p = beside(u, side, back);
    const at = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, deep + 1);
    if (!at) return false;
    const m = facing(at.x, at.y, at.z, at.inX, at.inZ), top = (r: number) => 2 + r * RISE;
    for (let r = 0; r < rows; r++) put(concrete, makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD), m);
    for (let r = 0; r < rows; r++) {
      const pt = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m);
      seatRows.push({ from: pt(-WIDE / 2 + 0.4), to: pt(WIDE / 2 - 0.4), look: Math.atan2(at.inX, at.inZ) });
    }
    claim(at.x - at.inX * (deep / 2), at.z - at.inZ * (deep / 2), WIDE / 2 + 2);
    return true;
  };
  // Arquibancadas (turn 15): three stands side by side on the outside of the corner
  const s15 = sideOf(15);
  if (u15 !== undefined && s15 !== null) for (const k of [-1, 0, 1]) stand(wrap(u15 + (k * 26) / L), s15);
  // Ours: stands on the inside of the Descida do Lago (turn 4, lake side) and of the Ferradura (turn 7), and outside the Junção (turn 12)
  for (const [num, sd] of [[4, 0], [7, 1], [12, sideOf(12)]] as Array<[number, 0 | 1 | null]>) { const u = corner(num); if (u !== undefined && sd !== null) stand(u, sd); }
  buildStandCrowd(kit, seatRows, arch);

  // --- Recipe E: our own boards on posts along the Reta Oposta, the Descida do Lago, the infield and the Subida dos Boxes ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const signs: THREE.Matrix4[] = [];
  for (const [m, side] of [[760, 1], [900, 0], [1060, 1], [1200, 0], [1700, 0], [1850, 1], [2400, 0], [2560, 1], [2800, 0], [3100, 1], [3450, 0], [3560, 1]] as Array<[number, 0 | 1]>) {
    const p = beside(m / L, side, 4);
    if (clear(p.x, p.z, 2, 6)) { signs.push(facing(p.x, p.y, p.z, -p.outX, -p.outZ)); claim(p.x, p.z, 4); }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);

  // --- Recipe G: palms along the Reta Oposta, and a ring of broadleaf trees round the lake ---
  const avenue: TreeSpot[] = [];
  for (let m = 700; m < 1330; m += 14) for (const side of [0, 1] as const) {
    const p = beside(m / L, side, 7 + side * 2);
    if (!clear(p.x, p.z, 4, 12)) continue;
    avenue.push({ kind: "palm", x: p.x, y: ground(p.x, p.z).h - 0.15, z: p.z, height: 11 + rand() * 3, open: true });
  }
  for (let a = 0; a < Math.PI * 2; a += 0.28) {
    const x = lake.x + Math.cos(a) * (lake.r + 4), z = lake.z + Math.sin(a) * (lake.r + 4);
    if (clear(x, z, 4, 12)) avenue.push({ kind: "broadleaf", x, y: ground(x, z).h - 0.15, z, height: 9 + rand() * 4, open: true });
  }
  for (const t of avenue) claim(t.x, t.z, 4);
  group.add(buildForest(avenue, rand, keep));

  // --- Recipe J: ours, plain low buildings behind the barrier: by the lake (turn 5), the Bico de Pato (turn 10) and the Café (turn 13) ---
  const towers = createTowers();
  for (const [num, side, back, wide, deep, high, wall, roof] of [
    [5, A.lakeSide < 0 ? 0 : 1, 14, 22, 10, 6, "#e2dcd0", "#a4553a"],
    [10, 1, 12, 26, 11, 7, "#c9b79a", "#7d4b35"],
    [13, 1, 12, 24, 11, 8, "#d7d2c4", "#7d4b35"],
  ] as Array<[number, 0 | 1, number, number, number, number, string, string]>) {
    const u = corner(num), p = u === undefined ? null : beside(u, side, back);
    const at = p && settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, wide / 2, deep);
    if (!p || !at) continue;
    const x = at.x + p.outX * (deep / 2), z = at.z + p.outZ * (deep / 2), y = ground(x, z).h, rot = Math.atan2(-p.outX, -p.outZ);
    towers.volume(planBox(x, z, wide, deep, rot), y - 4, y + high, "stone", { tint: wall, lit: 0.4, base: y });
    towers.volume(planBox(x, z, wide + 1, deep + 1, rot), y + high, y + high + 3, "plain", { tint: roof, top: planBox(x, z, wide - 4, 0.4, rot) });
    claim(x, z, wide / 2 + 4);
  }

  // Housing on the rim of the valley: low blocks in brick and render, kept clear of the track and the wood's claims
  const houseColours = ["#9a5a3c", "#c9b79a", "#e2dcd0", "#7d4b35", "#b9a58a", "#d7d2c4"];
  const houses: THREE.Matrix4[] = [], houseCols: THREE.Color[] = [];
  for (let i = 0; i < 140; i++) {
    const a = rand() * Math.PI * 2, dl = lake.r + 80 + rand() * 170;
    const x = lake.x + Math.cos(a) * dl, z = lake.z + Math.sin(a) * dl;
    if (!clear(x, z, 9)) continue;
    houses.push(facing(x, ground(x, z).h, z, -Math.cos(a), -Math.sin(a), 1, 4 + rand() * 9, 1));
    houseCols.push(new THREE.Color(houseColours[Math.floor(rand() * houseColours.length)]));
  }
  if (houses.length) instance(makeBox(9, 1, 7, 0, 0.5, 0), std(0xffffff, 0.9), houses, arch, houseCols);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  towers.flush(arch);

  // --- The real town, from OpenStreetMap: houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "interlagos" }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  return { skip: ["pit", "stands", "city"], update: town?.update, planHeli: !!town };
}
