import * as THREE from "three";
import { computeTrackside, densifyCircuit, extrudeDualWallProfile, groundUniforms, makeBox, makeCanvasTex, mergeGeometries, sampleFrame, surfaceMaterial } from "./nightflight-scene-builders";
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
// Sepang International Circuit, Selangor, Malaysia. The race starts at 15:00, so this is a daylight build only.
// The 2026 telemetry has no corner list for this venue, so turns are found from the road itself (the tightest bends,
// in lap order) and the two long straights from its straight stretches. Nothing sits in fixed world coordinates.
// Signature features:
//  1. The double-fronted main grandstand between the two long straights. BUILT: one 220 m stand facing the pit straight
//     under a white palm-leaf-style canopy with a tower, a second stand of the same size back to back with it facing the
//     back straight, and a tiled concourse in front of both (recipe B). Sources: racingcircuits.info
//     (double-fronted main grandstand of 30,000 seats, two long straights flank it, canopies shaped like palm leaves),
//     Wikipedia (the back straight is separated from the pit straight by a single very tight hairpin). The canopy's exact
//     curve and the tower are ours.
//  2. The back straight and the turn 15 hairpin. BUILT: palm avenues on both sides of the back straight (recipe G), a
//     stand of people on the outside of the hairpin (recipe A) and boards (recipe E). Sources: Wikipedia (back straight
//     0.927 km, ends at a very tight hairpin; turn 15 a left-handed second-gear hairpin), Autosport "A lap of Sepang"
//     (down the back straight to turn 15). The 2026 telemetry zone is shorter than 0.927 km; we claim only the stretch the road shows.
//  3. Turns 1 and 2: a very long slow first corner into a tight, downhill second. BUILT: stands of people on the outside of
//     both (recipe A). Sources: Wikipedia (turn 1 very long and slow, turn 2 a tight hairpin that goes downhill), Autosport
//     (turn 2 entered blind where the circuit drops). The stands are ours.
//  4. The oil palm plantation the circuit was built on. BUILT: oil palms planted in straight rows between patches of
//     secondary forest. Source: racingcircuits.info (built on a plantation). The planting grid and the forest are ours.
//  5. Wide track: 16 m minimum, up to 20 m in places (racingcircuits.info; Wikipedia says the straights are 16-22 m).
//     Nothing to build; the road is fixed and the open ground beside the straights keeps it looking wide.
// Also ours, not sourced: boards every 250 m, small service buildings and stands at the other bends, flat ground.
// Sources: https://en.wikipedia.org/wiki/Sepang_International_Circuit
//          https://www.racingcircuits.info/asia/malaysia/sepang.html
//          https://www.autosport.com/f1/news/a-lap-of-sepang-5022368/5022368/
// Not verified: no source gave the grandstand's roof curve or the heights, and "tulip" and "lotus" shapes turned up in none.
// ============================================================================

type Side = -1 | 1; // left, right

const memo = new WeakMap<BuiltCircuit3D, [number, number]>();
/** Start and end progress of the longest straight. NaN when the data lacks one. */
function mainStraight(circuit: BuiltCircuit3D): [number, number] {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const arc: [number, number] = longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN];
  memo.set(circuit, arc);
  return arc;
}

const wrap = (p: number) => ((p % 1) + 1) % 1;
/** Progress p lies on the arc from..to, which may run over the line. */
const onArc = (p: number, from: number, to: number) => ((p - from + 1) % 1) <= ((to - from + 1) % 1);

/** The nearest point of the lap: its progress, its height and the metres from it to (x, z). */
function nearest(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return { progress: k / frames.length, y: frames[k].pos[1], d: Math.sqrt(best) };
}

/** Oil palm estate (true) or secondary forest (false), in large patches. */
const estate = (x: number, z: number) => fbm(x / 560 + 3, z / 560 + 9) > 0.5;

/** Share of the ground that is wooded, 0 open to 1 closed. The ground stays open wider beside the main straight. */
function wooded(x: number, z: number, d: number, circuit: BuiltCircuit3D): number {
  if (d > 140) return 1;
  const [from, to] = mainStraight(circuit);
  const room = onArc(nearest(circuit, x, z).progress, from, to) ? 110 : 45;
  return smooth(room - 8, room + 12, d + (fbm(x / 40 + 2, z / 40) - 0.5) * 18);
}

export const sepang: Venue = {
  load: () => loadMap("sepang"), // made by: node scripts/circuit-3d.mjs map sepang
  // A flat plain: the land stays at track height near the circuit and rolls only a few metres further out
  shape: (x, z, h, d, circuit) => {
    if (d < 120) return h;
    const flat = nearest(circuit, x, z).y - 0.6 + (fbm(x / 300 + 4, z / 300) - 0.5) * 3.5;
    return h + (flat - h) * smooth(120, 520, d);
  },
  woods: (x, z, d, circuit) => ({ wood: wooded(x, z, d, circuit), conifer: 0 }),
  build: buildSepang,
};

/** The twin canopy: two white petal-shaped wings dipping to the tower in the middle and sweeping up at both ends, higher at the back. Local +z faces the track. */
function twinCanopy(len: number, depth: number, roofY: number): THREE.BufferGeometry {
  const cols = 28, rows = 8, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const u = (j / cols) * 2 - 1, v = i / rows, x = (u * (len + 4)) / 2, z = 4 - v * (depth + 14);
    pos.push(x, roofY + 11 * Math.abs(u) ** 1.7 + 5 * v * v + 1.8 * Math.sin(v * Math.PI), z);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildSepang(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, group, ground, clear, claim, settle, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const [A0, A1] = mainStraight(circuit), L = circuit.totalLengthM, pit = circuit.pitLanePoints;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A point `beyond` metres behind the barrier on `side`, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };

  // Bends and straights read from the road itself: the angle the road turns over 42 m, and which side it turns toward
  const fr = fine.frames, bend: number[] = [], toward: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = fr[(i - 7 + n) % n].tangent, b = fr[(i + 7) % n].tangent, r = fr[i].right;
    bend.push(Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[2] * b[2]) / (Math.hypot(a[0], a[2]) * Math.hypot(b[0], b[2]) || 1)))));
    toward.push(b[0] * r[0] + b[2] * r[2]);
  }
  /** The sharpest point of each bend, in lap order. `side` is the side the road turns toward (the inside); the outside is `-side`. */
  const turns: Array<{ p: number; side: Side; ang: number }> = [];
  for (let i = 0; i < n; i++) {
    let top = bend[i] > 0.4;
    for (let j = 1; top && j <= 12; j++) if (bend[(i - j + n) % n] >= bend[i] || bend[(i + j) % n] > bend[i]) top = false;
    if (top) turns.push({ p: fr[i].progress, side: toward[i] > 0 ? 1 : -1, ang: bend[i] });
  }
  /** Straight stretches of 300 m or more: start and end progress. */
  const runs: Array<[number, number]> = [];
  for (let i = 0, start = -1; i <= n; i++) {
    const flat = i < n && bend[i] < 0.045;
    if (flat && start < 0) start = i;
    if (!flat && start >= 0) { if ((i - start) * 3 >= 300) runs.push([fr[start].progress, fr[i - 1].progress]); start = -1; }
  }
  const turnAfter = (p: number, skip = 0) => { const sorted = turns.slice().sort((a, b) => wrap(a.p - p) - wrap(b.p - p)); return sorted[skip]; };
  /** The long straight that is not the main one: the other run, or the other telemetry zone. */
  const back = (() => {
    const far = runs.filter((r) => !onArc(wrap((A0 + A1) / 2), r[0], r[1])).sort((a, b) => wrap(b[1] - b[0]) - wrap(a[1] - a[0]))[0];
    return far ?? [NaN, NaN] as [number, number];
  })();
  /** A spot as recipes A, E, G and J use it: side 0 = left, 1 = right, on the ground, with the way out from the road. */
  const beside = (u: number, side: 0 | 1, off: number) => { const q = spot(u, side ? 1 : -1, off), y = ground(q.x, q.z).h; return { x: q.x, y, z: q.z, outX: -q.inX, outZ: -q.inZ }; };

  // Which side of the straight the pit lane is on; the grandstand goes on the other
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const mid = frame(wrap((A0 + A1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grand: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const sail = std(0xf1f2f0, 0.55, { side: THREE.DoubleSide, emissive: 0x4a4a46 }), concrete = std(0xb3b1a9, 0.95), white = std(0xe7e9e8, 0.6), dark = std(0x2b3036, 0.7), seat = std(0x2f5f86, 0.7);
  const steel = std(0x5d646c, 0.5, { metalness: 0.5 }), glass = std(0x2d4a58, 0.15, { metalness: 0.5 });
  const shirts = ["#b8322c", "#e8e6e1", "#e0a22a", "#2d5a8a", "#1f2a33", "#f2f2f2", "#3d8b4f"], skin = ["#e9c09a", "#c48d60", "#8d5b36"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 26 + 8);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

  // Every grandstand piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  /** A grandstand section: stepped tiers rising away from the barrier, a canopy on posts, and optionally the tower.
   *  Local +z faces the track. Skipped when its middle would stand on the track or on something already built. */
  const stand = (p: number, side: Side, len: number, withTower: boolean) => {
    const rows = 16, going = 1, rise = 0.55, depth = rows * going, roofY = 1.4 + rows * rise + 6.5;
    const s = spot(p, side, 16);
    if (!clear(s.x, s.z, 6)) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 8; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at);
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seat, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (len > 150) put(sail, twinCanopy(len, depth, roofY), at);
    else put(white, makeBox(len + 4, 0.5, depth + 8, 0, roofY, -depth / 2 + 1, 0.1), at);
    for (const x of len > 150 ? [-len / 2, -len / 4, 0, len / 4, len / 2] : [-len / 2, len / 2]) {
      put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, 0.6), at);
      put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, -depth - 0.5), at);
    }
    if (withTower) {
      const tx = len / 2 - 8, top = roofY + 14;
      put(white, makeBox(14, top, 12, tx, top / 2, -depth - 6), at);
      put(glass, makeBox(14.2, 4, 12.2, tx, top - 2.4, -depth - 6), at);
      put(dark, makeBox(15.5, 0.6, 13.5, tx, top + 0.3, -depth - 6), at);
    }
  };

  // --- Main straight: three grandstand sections on the open side, the tower in the middle one ---
  // One long stand under the twin canopy, with the tower in its middle; falls back to three sections where the long one will not fit
  const sections = along(A0, A1, 130), mid = Math.floor(sections.length / 2), twin = along(A0, A1, 20);
  const centre = twin[Math.floor(twin.length / 2)];
  const roomy = Number.isFinite(A0) && clear(spot(centre, grand, 16).x, spot(centre, grand, 16).z, 6) && clear(spot(wrap(centre + 100 / L), grand, 16).x, spot(wrap(centre + 100 / L), grand, 16).z, 6) && clear(spot(wrap(centre - 100 / L), grand, 16).x, spot(wrap(centre - 100 / L), grand, 16).z, 6);
  if (roomy) stand(centre, grand, 220, true);
  else sections.slice(Math.max(0, mid - 1), mid + 2).forEach((p, i, list) => stand(p, grand, 120, i === Math.floor(list.length / 2)));

  // Double front: the real main grandstand looks both ways, so a second stand faces the back straight from the other side
  if (roomy && Number.isFinite(back[0])) {
    const from = spot(centre, grand, 34);
    let pb = back[0], best = Infinity;
    for (const p of along(back[0], back[1], 6)) { const f = frame(p), d = (f.pos[0] - from.x) ** 2 + (f.pos[2] - from.z) ** 2; if (d < best) { best = d; pb = p; } }
    const fb = frame(pb), face: Side = (from.x - fb.pos[0]) * fb.right[0] + (from.z - fb.pos[2]) * fb.right[2] > 0 ? 1 : -1;
    if (Math.sqrt(best) < 260) stand(pb, face, 220, false);
  }

  // --- Two-storey pit building: 14 m garage modules along the pit side, lower garages and offices above ---
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const p of along(A0, A1, 14)) {
    const f = frame(p);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45 || s !== pitSide) continue;
    const x = f.pos[0] + f.right[0] * (lane + 14 * s), z = f.pos[2] + f.right[2] * (lane + 14 * s);
    hall.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 4.8, 10, 0, 2.4, 0), white, hall, arch);
  instance(makeBox(13.6, 3.3, 0.2, 0, 1.9, 5.05), dark, hall, arch);
  instance(makeBox(14, 4, 8, 0, 6.8, -1), white, hall, arch);
  instance(makeBox(13.6, 2.2, 0.2, 0, 6.6, 3.05), glass, hall, arch);
  instance(makeBox(15.4, 0.5, 11, 0, 9.3, 0.4), dark, hall, arch);

  const T1 = Number.isFinite(A1) ? turnAfter(A1, 0) : undefined, T2 = Number.isFinite(A1) ? turnAfter(A1, 1) : undefined;
  const last = Number.isFinite(A0) ? turns.slice().sort((a, b) => wrap(A0 - a.p) - wrap(A0 - b.p))[0] : undefined; // the bend just before the main straight: turn 15
  const sideIdx = (side: Side): 0 | 1 => (side < 0 ? 0 : 1);

  // --- Recipe B: tiled concourse between the barrier and the stands, on both fronts of the main grandstand ---
  const soil: THREE.Texture[] = [];
  const paving = surfaceMaterial("sepang-paving", groundUniforms(kit.sc, soil), [], /* glsl */ `
    vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
    float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
    float near = 1.0 - smoothstep(15.0, 45.0, dist);
    col = vec3(0.56, 0.54, 0.5) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
    rough = 0.9;
  `);
  for (const t of soil) keep(t);
  const frontSide = (p: number): number => {
    // the stand side of the road at progress p: the main stand side on the main straight, the side facing it on the back straight
    if (onArc(p, A0, A1)) return sideIdx(grand);
    if (Number.isFinite(back[0]) && onArc(p, back[0], back[1])) {
      const f = frame(p), c = spot(centre, grand, 34);
      return (c.x - f.pos[0]) * f.right[0] + (c.z - f.pos[2]) * f.right[2] > 0 ? 1 : 0;
    }
    return -1;
  };
  const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: sides[0].wall, right: sides[1].wall },
    [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [12, 0.14, 0.9], [12, -2, 1]],
    { mask: (i, side) => roomy && frontSide(fine.frames[i].progress) === side && !sides[side].gap[i] }), paving);
  walk.receiveShadow = true;
  arch.add(walk);

  // --- Recipe A: open stands with people on the outside of the bends: turns 1, 2 and 15 and the other tight ones ---
  const seatRows: StandRow[] = [];
  const concourse = std(0xa9a9a6, 0.92);
  const people = (u: number, side: 0 | 1, rows = 14, back = 6) => {
    const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, p = beside(u, side, back);
    const at = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, deep + 1);
    if (!at || !clear(at.x, at.z, 4)) return false;
    const m = facing(at.x, at.y, at.z, at.inX, at.inZ), top = (r: number) => 2 + r * RISE;
    for (let r = 0; r < rows; r++) put(concourse, makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD), m);
    for (let r = 0; r < rows; r++) {
      const pt = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m);
      seatRows.push({ from: pt(-WIDE / 2 + 0.4), to: pt(WIDE / 2 - 0.4), look: Math.atan2(at.inX, at.inZ) });
    }
    claim(at.x - at.inX * (deep / 2), at.z - at.inZ * (deep / 2), WIDE / 2 + 2);
    return true;
  };
  const standTurns = turns.filter((t) => t.ang > 0.75 || t === T1 || t === T2 || t === last);
  for (const t of standTurns) for (const k of t === T1 || t === last ? [-1, 0, 1] : [0]) people(wrap(t.p + (k * 28) / L), sideIdx(-t.side as Side));
  buildStandCrowd(kit, seatRows, arch);

  // --- Recipe E: our own boards on posts, one every 250 m, alternating sides ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const signs: THREE.Matrix4[] = [];
  for (let m = 60, k = 0; m < L; m += 250, k++) {
    const p = beside(m / L, (k % 2) as 0 | 1, 4);
    if (clear(p.x, p.z, 2, 6)) { signs.push(facing(p.x, p.y, p.z, -p.outX, -p.outZ)); claim(p.x, p.z, 4); }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);

  // --- Recipe G: palm avenues on both sides of the back straight and the main straight behind the stands, and round the tight bends ---
  const avenue: TreeSpot[] = [];
  const palm = (u: number, side: 0 | 1, off: number) => {
    const p = beside(u, side, off);
    if (!clear(p.x, p.z, 4, 12)) return;
    avenue.push({ kind: "palm", x: p.x, y: p.y - 0.15, z: p.z, height: 11 + rand() * 3, open: true });
    claim(p.x, p.z, 4);
  };
  if (Number.isFinite(back[0])) for (const u of along(back[0], back[1], 14)) for (const side of [0, 1] as const) palm(u, side, 7 + side * 2);
  for (const u of along(A0, A1, 16)) for (const side of [-1, 1] as const) palm(u, sideIdx(side), side === grand ? 52 : 40);
  for (const t of turns) if (t.ang > 0.75) for (let d = -40; d <= 40; d += 10) palm(wrap(t.p + d / L), sideIdx(-t.side as Side), 9);
  group.add(buildForest(avenue, rand, keep));

  // --- Recipe J: ours, small service buildings behind the barrier on the outside of the other bends ---
  const towers = createTowers();
  const walls = ["#ece8de", "#d9d4c6", "#e4e0d2"], roofs = ["#6e7378", "#8a4f3a"];
  turns.forEach((t, k) => {
    if (standTurns.includes(t)) return;
    const wide = 16 + (k % 3) * 3, deep = 9, high = 5 + (k % 2) * 2, p = beside(t.p, sideIdx(-t.side as Side), 12);
    const at = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, wide / 2, deep);
    if (!at || !clear(at.x, at.z, 4)) return;
    const x = at.x + p.outX * (deep / 2), z = at.z + p.outZ * (deep / 2), y = ground(x, z).h, rot = Math.atan2(-p.outX, -p.outZ);
    towers.volume(planBox(x, z, wide, deep, rot), y - 4, y + high, "stone", { tint: walls[k % 3], lit: 0.4, base: y });
    towers.volume(planBox(x, z, wide + 1, deep + 1, rot), y + high, y + high + 2, "plain", { tint: roofs[k % 2], top: planBox(x, z, wide - 4, 0.4, rot) });
    claim(x, z, wide / 2 + 4);
  });
  towers.flush(arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // --- The real town, from OpenStreetMap: houses and streets. Before the plantation, so the palms keep off its footprints ---
  // Houses keep 6 m off the barrier, so none stands in the open verge the clearance check samples (the map's houses reach it here)
  const town = buildMapTown(kit, { id: "sepang", taken: (x, z) => kit.taken(x, z) || !clear(x, z, 6) }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  // --- Plantation and forest, placed last so they keep clear of everything built above ---
  const { minX, maxX, minZ, maxZ } = circuit.bounds;
  const scatter = (step: number, pick: (x: number, z: number, d: number) => boolean, place: (x: number, z: number) => void) => {
    for (let x = minX - 300; x < maxX + 300; x += step) for (let z = minZ - 300; z < maxZ + 300; z += step) {
      const px = x + (rand() - 0.5) * step * 0.5, pz = z + (rand() - 0.5) * step * 0.5, { d } = nearest(circuit, px, pz);
      if (d > 40 && pick(px, pz, d) && clear(px, pz, 6)) place(px, pz);
    }
  };

  // Oil palm estate: a grey-brown ringed trunk and a crown of nine drooping fronds
  const palmTrunk: THREE.Matrix4[] = [], palmTop: THREE.Matrix4[] = [], palmTint: THREE.Color[] = [];
  const palmTints = ["#3f6b2a", "#4d7a31", "#56803a", "#355e25", "#6a8a3c"].map((c) => new THREE.Color(c));
  // Each frond bends over a broad shoulder and tapers to a point. Four triangles
  // keep both the arch and the centre rib visible across thousands of palms.
  const frond = (k: number) => {
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, -0.95, -0.35, 2, 0, 0.1, 2, 0.95, -0.35, 2, 0, -2.5, 4.6,
    ], 3));
    leaf.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]);
    leaf.computeVertexNormals();
    return leaf.rotateY((k * Math.PI * 2) / 9);
  };
  const palmCrown = mergeGeometries(Array.from({ length: 9 }, (_, k) => frond(k)));
  // Planted in straight rows 9 m apart and 11 m along each row, all on one slant, with a little jitter; thinned a little
  const rowTurn = 0.42, rc = Math.cos(rowTurn), rs = Math.sin(rowTurn), midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2, reach = circuit.bounds.radius + 300;
  for (let v = -reach; v < reach; v += 9) for (let u = -reach; u < reach; u += 11) {
    const x = midX + u * rc - v * rs + (rand() - 0.5) * 1.2, z = midZ + u * rs + v * rc + (rand() - 0.5) * 1.2;
    if (x < minX - 300 || x > maxX + 300 || z < minZ - 300 || z > maxZ + 300) continue;
    const { d } = nearest(circuit, x, z);
    if (d <= 40 || !estate(x, z) || wooded(x, z, d, circuit) <= 0.6 || rand() < 0.1 || !clear(x, z, 6)) continue;
    const h = 8 + rand() * 5, y = ground(x, z).h, a = rand() * Math.PI * 2, k = 0.9 + rand() * 0.3;
    palmTrunk.push(facing(x, y - 0.3, z, Math.cos(a), Math.sin(a), 1, h + 0.3, 1));
    palmTop.push(facing(x, y + h, z, Math.cos(a), Math.sin(a), k, k, k));
    palmTint.push(palmTints[Math.floor(rand() * palmTints.length)]);
  }
  // Both ends of each trunk are buried in the ground or the crown.
  instance(new THREE.CylinderGeometry(0.2, 0.3, 1, 4, 1, true).translate(0, 0.5, 0), std(0x7a6a52, 0.9), palmTrunk, group);
  instance(palmCrown, std(0xffffff, 0.8, { side: THREE.DoubleSide }), palmTop, group, palmTint);

  // Secondary forest between the estates: broadleaf crowns on straight trunks, thinned so the ground shows through
  const treeTrunk: THREE.Matrix4[] = [], treeTop: THREE.Matrix4[] = [], treeTint: THREE.Color[] = [];
  const forestTints = ["#24431f", "#2f5526", "#3d6330", "#1f3a1c", "#4b6b2f"].map((c) => new THREE.Color(c));
  scatter(9, (x, z, d) => !estate(x, z) && wooded(x, z, d, circuit) > 0.6 && rand() > 0.4, (x, z) => {
    const h = 6 + rand() * 5, y = ground(x, z).h, a = rand() * Math.PI * 2, r = 2.6 + rand() * 1.8;
    treeTrunk.push(facing(x, y - 0.3, z, Math.cos(a), Math.sin(a), 0.8, h + 0.3, 0.8));
    treeTop.push(facing(x, y + h * 0.8, z, Math.cos(a), Math.sin(a), r, r * 0.85, r));
    treeTint.push(forestTints[Math.floor(rand() * forestTints.length)]);
  });
  instance(new THREE.CylinderGeometry(0.22, 0.32, 1, 4, 1, true).translate(0, 0.5, 0), std(0x4a3b2a, 0.9), treeTrunk, group);
  // The unit sphere's positions are radial normals. Keep the soft lighting of
  // the subdivided crowns even though the base icosahedron has flat normals.
  const crown = new THREE.IcosahedronGeometry(1, 0);
  crown.setAttribute("normal", crown.getAttribute("position").clone());
  instance(crown, std(0xffffff, 0.95), treeTop, group, treeTint);

  // Trees are placed here, so the generic ones stay off
  return { skip: ["pit", "stands", "masts", "bridges", "city", "trees"], update: town?.update, planHeli: !!town };
}
