import * as THREE from "three";
import { computeTrackside, cutaway, densifyCircuit, extrudeDualWallProfile, groundUniforms, makeBox, makeCanvasTex, mergeGeometries, sampleFrame, surfaceMaterial } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { fbm, smooth } from "./nightflight-noise";
import { createTowers, planBox } from "./nightflight-buildings";
import { buildPeople, type Person } from "./nightflight-people";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Madring, IFEMA-Valdebebas, north-east Madrid. Race starts at 15:00 local, so this is a daylight build only (our choice).
// The 2026 data has no corner list for this lap, so nothing here is placed by turn number. Each place is found from the
// telemetry geometry (turning, straight zones, pit-lane extent, heights) and only claimed where a source agrees.
// Signature features:
//  1. La Monumental, turn 12: a right-hand 270-degree loop, 547 to 550 m long, banked 13.5 degrees (24 %), with a blind
//     crest on the exit and about 45,000 spectators. Sources: Motorsport Magazine (turn 12, right-hand, 270 degrees,
//     547 m, 13.5 degrees), formula1.com circuit guide (24 %, 550 m, 45,000), Wikipedia. The telemetry agrees: one
//     right-hand turn of 241 degrees over about 570 m (2.4 to 3.0 km). BUILT (look and size ours): a ring of roofless
//     steel stands on the outside, and on the inside a lawn with white pavilions, hospitality blocks and people. The
//     banking itself is the road's, we do not touch it. That a fan zone sits inside is NOT confirmed, so it is ours.
//  2. The start-finish straight, 589 m, 15 m wide, with the pit lane and the first covered paddock in Formula 1 inside
//     the IFEMA site. Sources: the-race.com (589 m, 15 m wide), Wikipedia (covered paddock, IFEMA campus), formula1.com
//     (hybrid of public roads and purpose-built sections around IFEMA). The pit lane's extent is the telemetry's (about 520 m
//     of the lap's start). BUILT (look ours): a pale pit and paddock hall with a glass band and a covered roof in 14 m
//     modules, and on the other side covered steel stands with a tiled concourse in front.
//  3. The long straight after the right-hander of turn 3, with Straight Mode (turns 3 to 4). Sources: formula1.com circuit
//     guide (longest straight, Straight Mode zone between turns 3 and 4). The telemetry zone is 611 m (the-race.com says
//     the start straight is 589 m and the second longest, which agrees). BUILT (ours): our own boards on posts on both
//     sides, rows of stone pines, and a stand at the braking end.
//  4. An elevated motorway over the lap: Wikipedia says two tunnel sections run under an elevated motorway. We do not know
//     where, so ONE motorway deck on piers is ours, placed over the long straight. BUILT with recipe F (clear 6.5 m deck).
//  5. The Madrid skyline: the four-tower business area. Heights from Wikipedia (Torre de Cristal 249 m, Torre Cepsa 248 m,
//     Torre PwC 236 m, Torre Espacio 230 m). Their place here is ours, not to scale of distance. BUILT far to the south.
// Also ours, not sourced: a stand at the lap's high point (29 m in the telemetry), pale exhibition-hall blocks behind the
// barrier, boards and pine clumps round the lap for cover every 500 m.
// Sources: https://www.motorsportmagazine.com/archive/article/september-2026/62/madrings-la-monumental-gives-madrids-new-f1-circuit-a-distinctive-challenge/
//          https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-madring.NF7Mh3iag3w9GUPlihwJA
//          https://www.the-race.com/formula-1/madrid-f1-circuit-layout-revealed/
//          https://en.wikipedia.org/wiki/Madring
//          https://en.wikipedia.org/wiki/Cuatro_Torres_Business_Area
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel
const flip = (s: Side): Side => (s < 0 ? 1 : -1);

interface Info {
  start: [number, number] | null; // start-finish straight: the pit lane's extent, as progress
  long: [number, number] | null; // the longest straight zone
  bend: { from: number; to: number; side: Side } | null; // La Monumental: `side` is the outside
  top: number; // progress of the lap's highest point
  pitX: number; pitZ: number; pitSide: Side; hasPit: boolean;
}

const memo = new WeakMap<BuiltCircuit3D, Info>();
function info(circuit: BuiltCircuit3D): Info {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const { frames, pitLanePoints: pit } = circuit, m = Math.max(1, pit.length), n = frames.length;
  const pitX = pit.reduce((s, q) => s + q[0], 0) / m, pitZ = pit.reduce((s, q) => s + q[2], 0) / m;
  const nearest = (x: number, z: number) => {
    let k = 0, best = Infinity;
    for (let i = 0; i < n; i++) { const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2; if (d < best) { best = d; k = i; } }
    return k;
  };
  const near = frames[nearest(pitX, pitZ)];
  const lane = (pitX - near.pos[0]) * near.right[0] + (pitZ - near.pos[2]) * near.right[2];
  const zones = circuit.straightZones;
  const longest = zones.reduce<(typeof zones)[number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  let top = 0;
  for (let i = 1; i < n; i++) if (frames[i].pos[1] > frames[top].pos[1]) top = i;
  const out: Info = {
    start: pit.length > 2 ? [frames[nearest(pit[0][0], pit[0][2])].progress, frames[nearest(pit[pit.length - 1][0], pit[pit.length - 1][2])].progress] : null,
    long: longest ? [longest.startProgress, longest.endProgress] : null,
    bend: sharpBend(circuit), top: frames[top].progress, pitX, pitZ, pitSide: lane >= 0 ? 1 : -1, hasPit: pit.length > 2,
  };
  memo.set(circuit, out);
  return out;
}

/** The tightest sustained turn: the most heading change inside 650 m, trimmed to where it really turns. Right-handers sum positive. */
function sharpBend(circuit: BuiltCircuit3D): Info["bend"] {
  const f = circuit.frames, n = f.length, P = new Float64Array(2 * n + 1);
  for (let i = 0; i < 2 * n; i++) {
    const a = f[i % n].tangent, b = f[(i + 1) % n].tangent;
    P[i + 1] = P[i] + Math.atan2(a[0] * b[2] - a[2] * b[0], a[0] * b[0] + a[2] * b[2]);
  }
  const W = Math.max(4, Math.floor((n * 650) / circuit.totalLengthM));
  let bi = 0, bj = 0, bs = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j <= i + W; j++) {
    const s = P[j] - P[i];
    if (Math.abs(s) > Math.abs(bs)) { bs = s; bi = i; bj = j; }
  }
  if (Math.abs(bs) < 3.5) return null; // under about 200 degrees: no La Monumental in this data
  const sign = Math.sign(bs), turning = (i: number) => (P[i + 1] - P[i]) * sign;
  while (bj - bi > 4 && turning(bi) < 0.03) bi++;
  while (bj - bi > 4 && turning(bj - 1) < 0.03) bj--;
  return { from: (bi / n) % 1, to: (bj / n) % 1, side: bs > 0 ? -1 : 1 };
}

/** Progress of the nearest track point, its height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  let f = circuit.frames[0], best = Infinity;
  for (const g of circuit.frames) {
    const d = (g.pos[0] - x) ** 2 + (g.pos[2] - z) ** 2;
    if (d < best) { best = d; f = g; }
  }
  return { progress: f.progress, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}
/** 1 inside from..to (which may run over the line), easing in and out over `soft` of a lap. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};

export const madring: Venue = {
  load: () => loadMap("madring"), // made by: node scripts/circuit-3d.mjs map madring
  // Dry flat plateau: level with the road out to a few hundred metres, then a slight roll
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), base = y - 0.6, roll = fbm(x / 480 + 4, z / 480) - 0.5;
    return base + (h - base) * 0.4 * smooth(140, 420, d) + smooth(180, 420, d) * roll * 7;
  },
  // Sparse umbrella pines and scrub on the dry ground; paved paddock and car parks on the IFEMA side of the pit lane
  woods: (x, z, d, circuit) => {
    const { right } = trackside(circuit, x, z), I = info(circuit);
    const pitD = Math.hypot(x - I.pitX, z - I.pitZ), paved = pitD < 130 && right * I.pitSide > 0 ? 1 : 0;
    const scrub = smooth(0.5, 0.62, fbm(x / 200 + 2, z / 200 + 9));
    return { wood: smooth(170, 340, d) * scrub * (1 - paved), conifer: 0.7, paved };
  },
  build: buildMadring,
};

function buildMadring(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, claim, clear, settle, facing, instance, keep, rand, ground } = kit;
  const I = info(circuit), fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyond` metres behind the barrier on `side`, on the ground there, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };
  /** True when a stretch of road other than the one near progress `p` lies within `r` m. */
  const nearOtherRoad = (x: number, z: number, p: number, r: number) => fine.frames.some((f) => Math.abs(((f.progress - p + 1.5) % 1) - 0.5) > 0.04 && (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2 < r * r);
  const beside = (u: number, side: 0 | 1, off: number) => { const q = spot(u, side ? 1 : -1, off); return { x: q.x, y: q.y, z: q.z, outX: -q.inX, outZ: -q.inZ }; };
  /** Metres where something of ours stands, to check the cover every 500 m. */
  const placed: number[] = [];

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xb5b1a6, 0.95), steel = std(0x5d6670, 0.5, { metalness: 0.5 }), white = std(0xeceeed, 0.6);
  const seatBlue = std(0x2d5a8c, 0.7), seatGrey = std(0x8d9296, 0.8), hall = std(0xd9d0bd, 0.7), glass = std(0x33505e, 0.15, { metalness: 0.4 });
  const dark = std(0x2a2d31, 0.7), red = std(0xb8382f, 0.7), deck = std(0xb9bcbd, 0.8);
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

  // Pieces merge into one mesh per material, each placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  /** Steel grandstand: stepped rows of seats on a concrete base sunk into the ground, crowd on the rows, optional roof. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise, s = settle(spot(p, side, beyond), len / 2, depth + 3);
    if (!s || nearOtherRoad(s.x, s.z, p, len / 2 + 14)) return false;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 8, depth + 1, 0, -4, -depth / 2), at);
    for (let r = 0; r < rows; r++) {
      const y = 1.0 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(steel, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seats, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
    placed.push(wrap(p) * L);
    return true;
  };

  const towers = createTowers();
  const people: Person[] = [];

  // --- 2. Start-finish straight: covered stands on the side away from the pit lane, a tiled concourse in front of them ---
  const grandSide: Side = I.pitSide > 0 ? -1 : 1;
  if (I.start) for (const p of along(I.start[0] + 0.012, I.start[1] - 0.004, 140)) stand(p, grandSide, 18, 120, 14, seatBlue, true);

  // Pit and covered paddock: pale halls with a glass band and one roof slab, a 14 m module after another along the pit side
  const halls: THREE.Matrix4[] = [];
  if (I.hasPit && I.start) for (const p of along(I.start[0], I.start[1], 14)) {
    const f = frame(p);
    let q = circuit.pitLanePoints[0];
    for (const c of circuit.pitLanePoints) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 15 * s), z = f.pos[2] + f.right[2] * (lane + 15 * s);
    if (nearOtherRoad(x, z, p, 22)) continue;
    halls.push(facing(x, ground(x, z).h, z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
    placed.push(wrap(p) * L);
  }
  instance(makeBox(14, 9.5, 12, 0, 4.75, 0), hall, halls, arch);
  instance(makeBox(13.6, 3.2, 0.3, 0, 6, 6.1), glass, halls, arch);
  instance(mergeGeometries([makeBox(15.5, 0.7, 13, 0, 10, 0.5), makeBox(14, 0.6, 0.4, 0, 9.6, 6.6)]), dark, halls, arch);

  // Recipe B: tiled concourse between the barrier and the stands
  if (I.start) {
    const soil: THREE.Texture[] = [];
    const paving = surfaceMaterial("madring-paving", groundUniforms(kit.sc, soil), [], /* glsl */ `
      vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
      float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
      float near = 1.0 - smoothstep(15.0, 45.0, dist);
      col = vec3(0.48, 0.47, 0.45) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
      rough = 0.9;
    `);
    for (const t of soil) keep(t);
    const gi = grandSide < 0 ? 0 : 1;
    const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: sides[0].wall, right: sides[1].wall },
      [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [12, 0.14, 0.9], [12, -2, 1]],
      { mask: (i, side) => side === gi && during(fine.frames[i].progress, I.start![0] + 0.006, I.start![1], 0.002) > 0.5 && !sides[side].gap[i] }), paving);
    walk.receiveShadow = true;
    arch.add(walk);
  }

  // --- 1. La Monumental: a ring of stands on the outside of the 270-degree right-hander, a lawn with pavilions and hospitality inside ---
  const B = I.bend;
  if (B) {
    for (const p of along(B.from, B.to, 30)) stand(p, B.side, 16, 30, 11, seatGrey, false);
    const inside = flip(B.side);
    for (const p of along(B.from + 0.006, B.to - 0.006, 26)) {
      const h = spot(p, inside, 8);
      if (!clear(h.x, h.z, 8) || nearOtherRoad(h.x, h.z, p, 26)) continue;
      const bx = h.x - h.inX * 9, bz = h.z - h.inZ * 9, rot = Math.atan2(h.inX, h.inZ);
      towers.volume(planBox(bx, bz, 12, 18, rot), h.y - 3, h.y + 5.5, "plain", { tint: "#d9d0bd" });
      towers.volume(planBox(bx, bz, 12.6, 18.6, rot), h.y + 5.5, h.y + 6, "plain", { tint: "#2a2d31" });
      claim(h.x, h.z, 14);
      placed.push(wrap(p) * L);
      // The lawn between the hospitality blocks and the middle of the bend: a white pavilion with people round it
      const m = spot(p, inside, 44);
      if (clear(m.x, m.z, 12) && !nearOtherRoad(m.x, m.z, p, 24)) {
        const pv = facing(m.x, m.y, m.z, m.inX, m.inZ);
        put(white, makeBox(18, 0.5, 12, 0, 4.2, 0), pv);
        for (const sx2 of [-8.5, 8.5]) for (const sz of [-5.5, 5.5]) put(steel, makeBox(0.3, 4.2, 0.3, sx2, 2.1, sz), pv);
        put(red, makeBox(18, 0.5, 1.8, 0, 3.4, 6.6), pv);
        claim(m.x, m.z, 12);
        for (let k = 0; k < 9; k++) people.push({ x: m.x + (rand() - 0.5) * 22 - m.inX * 8, y: m.y, z: m.z + (rand() - 0.5) * 22 - m.inZ * 8, look: Math.atan2(m.inX, m.inZ) + (rand() - 0.5), kind: "fan" });
      }
    }
  }

  // --- 3. The long straight: our boards on posts and pine rows on both sides, and a stand at the braking end ---
  if (I.long) {
    const b = I.long[1];
    stand(wrap(b - 0.012), 1, 16, 60, 10, seatBlue, true);
  }

  // --- 4. Motorway over the lap (recipe F): one deck on piers across the long straight, clear 6.5 m above the road ---
  if (I.long) {
    const u = wrap(I.long[0] + (((I.long[1] - I.long[0] + 1) % 1) * 0.5)), f = sampleFrame(fine.frames, u), i = Math.floor(u * n) % n;
    const left = -(sides[0].wall[i] + 1.6), right = sides[1].wall[i] + 1.6;
    const m = facing(f.pos[0], f.pos[1], f.pos[2], -f.tangent[0], -f.tangent[2]); // +x = right of the road, +z faces the oncoming cars
    const reach = 24;
    for (const e of [right + 4, left - 4]) claim(f.pos[0] + f.right[0] * e, f.pos[2] + f.right[2] * e, 6);
    instance(mergeGeometries([
      makeBox(1.4, 11, 9, left, 1.5, 0), makeBox(1.4, 11, 9, right, 1.5, 0),
      makeBox(right - left + reach, 2.4, 22, (left + right) / 2, 7.7, 0),
      makeBox(right - left + reach, 0.9, 0.5, (left + right) / 2, 9.35, 10.8), makeBox(right - left + reach, 0.9, 0.5, (left + right) / 2, 9.35, -10.8),
    ]), cutaway(deck), [m], arch);
    placed.push(u * L);
  }

  // --- Also ours: a stand at the lap's high point ---
  stand(I.top, -1, 14, 60, 10, seatGrey, false);

  // --- Pale exhibition-hall blocks behind the barrier, every 450 m where there is room, and pine clumps for cover round the lap ---
  const trees: TreeSpot[] = [];
  for (let m = 200; m < L; m += 450) {
    const p = wrap(m / L), side: Side = Math.round(m / 450) % 2 ? 1 : -1, s = spot(p, side, 16), q = settle(s, 20, 22);
    if (!q || !clear(q.x, q.z, 24) || nearOtherRoad(q.x, q.z, p, 40)) continue;
    const x = q.x - q.inX * 11, z = q.z - q.inZ * 11, y = ground(x, z).h, rot = Math.atan2(q.inX, q.inZ);
    towers.volume(planBox(x, z, 40, 22, rot), y - 4, y + 12, "plain", { tint: "#d9d0bd" });
    towers.volume(planBox(x, z, 40.6, 22.6, rot), y + 6, y + 9, "glass", { tint: "#33505e", lit: 0.2 });
    towers.volume(planBox(x, z, 41, 23, rot), y + 12, y + 13.2, "plain", { tint: "#8d9296" });
    claim(x, z, 24);
    placed.push(m);
  }
  for (let m = 60; m < L; m += 75) {
    const side: Side = Math.round(m / 75) % 2 ? 1 : -1;
    for (let k = 0; k < 2; k++) {
      const s = spot(wrap((m + k * 11) / L), side, 9 + rand() * 6);
      if (!clear(s.x, s.z, 5, 10)) continue;
      trees.push({ kind: "conifer", x: s.x, y: s.y - 0.15, z: s.z, height: 8 + rand() * 4, open: true });
      claim(s.x, s.z, 4);
      if (k === 0) placed.push(m);
    }
  }
  group.add(buildForest(trees, rand, keep));

  // Boards on posts (recipe E): placed after the stands and halls so they keep clear of them
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const signs: THREE.Matrix4[] = [];
  for (let m = 110; m < L; m += 160) {
    const side: 0 | 1 = Math.round(m / 160) % 2 ? 1 : 0, p = beside(wrap(m / L), side, 4);
    if (clear(p.x, p.z, 2, 6)) { signs.push(facing(p.x, p.y, p.z, -p.outX, -p.outZ)); claim(p.x, p.z, 4); placed.push(m); }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);

  // --- 5. Madrid skyline on the far horizon: the four-tower business area and the leaning twin pair, off the lap's centre and radius ---
  // Placed out along the start straight's extension (ours), where the start-line cameras look
  const f0 = frame(0), len0 = Math.hypot(f0.right[0], f0.right[2]), rx = f0.right[0] / len0, rz = f0.right[2] / len0;
  const ax = f0.pos[0] + f0.tangent[0] * 1500 + rx * 150, az = f0.pos[2] + f0.tangent[2] * 1500 + rz * 150;
  [[249, "#6f93a8", 0], [248, "#4c6577", 1], [236, "#a9bcc6", 2], [230, "#5d7f8f", 3]].forEach(([h, tint, k]) => {
    const x = ax + rx * (k as number) * 125 + f0.tangent[0] * ((k as number) % 2) * 60, z = az + rz * (k as number) * 125 + f0.tangent[2] * ((k as number) % 2) * 60, y = ground(x, z).h, w = 46 - (k as number) * 2;
    towers.volume(planBox(x, z, w, w + 6, 0.2), y - 3, y + 14, "grid", { tint: "#cfcac0" });
    towers.volume(planBox(x, z, w, w + 6, 0.2), y + 12, y + (h as number), "glass", { tint: tint as string, crown: 1, top: planBox(x, z, w * 0.82, w * 0.86, 0.2), lit: 0.4 });
  });
  const tx = ax - rx * 330, tz = az - rz * 330, ty = ground(tx, tz).h;
  for (const d of [-1, 1]) towers.volume(planBox(tx + d * 24, tz, 30, 30), ty - 3, ty + 118, "glass", { tint: "#7d8f9a", crown: 1, top: planBox(tx + d * 24 - d * 14, tz, 30, 30) });
  // --- The real town, from OpenStreetMap (recipe L): houses and streets, placed last so they keep off everything claimed above ---
  // No house within 6 m of the road or its barriers (as Sepang and Jeddah). Daylight race, so no night lights
  const town = buildMapTown(kit, { id: "madring", townStyle: "modern", taken: (x, z) => kit.taken(x, z) || !clear(x, z, 6) }); // null when the map is missing
  buildPeople(kit, [...people, ...(town?.people ?? [])], arch);
  towers.flush(arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // The generic city stays off: the town above is the real one (IFEMA-Valdebebas is open plateau and exhibition halls, not a downtown grid)
  return { skip: ["pit", "stands", "masts", "bridges", "city"], update: town?.update };
}
