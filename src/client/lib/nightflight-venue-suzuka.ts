import * as THREE from "three";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Suzuka International Racing Course, Mie, Japan. The race starts at 14:00, so this is a daylight build only.
// What makes it Suzuka: an 18-turn figure-eight in hilly forest, a bridge where the lap crosses itself, the Degner
// curves (turns 8-9), the Hairpin (turn 11), Spoon Curve (turns 13-14), the Casio Triangle chicane (turns 16-18),
// a long main straight with grandstands on one side and a pit building on the other.
// Layout 2026: the corners are read from kit.circuit by number, the way marina-bay reads its corners. Nothing is in
// fixed world coordinates, so each season's telemetry moves the scenery with the track.
// Turn numbers come from public sources (Wikipedia, formula1.com, F1Chronicle). Sources disagree on Spoon's numbers;
// the 2026 corner data decides. Wikipedia "Suzuka Circuit" (read 27 Dec 2026) confirms the figure-of-eight layout, the
// overpass that carries the lap over itself, Degner (turns 8-9), Dunlop (turn 7), 130R (turn 15 in its diagram), and
// the Casio triangle chicane as the last corner before the pit straight.
// Sourced features, each next to its named corner: the overpass (turns 1-18, figure-eight), Degner (8-9), Hairpin (11),
// Spoon (13-14), Dunlop (7), 130R (15), and the Casio triangle (16-18, the last corner before the pit straight). The
// stands on Dunlop, 130R and the Casio triangle are new in this pass; the source names the corner, not the stand.
// Additional references: global.honda.com (Degner), Motorsport Magazine (Hairpin),
// autosport.com/location/suzuka (Spoon and Casio), pref.mie.lg.jp (Motopia park).
// UNCONFIRMED, placed by eye: the Ferris wheel (the Wikipedia article mentions one only in a video game), the main
// grandstand and the pit building. Kept by the owner's decision, not source-checked.
// ============================================================================

type Side = -1 | 1; // left, right

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  degner: [number, number]; // turns 8-9
  hairpin: number; // turn 11
  spoon: [number, number]; // turns 13-14
  casio: [number, number]; // turns 16-18
  crossing: { hi: number; lo: number } | null; // where the lap runs over itself
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corners and straights. NaN when the data lacks one: that feature is then left out. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const zones = circuit.straightZones;
  // The start/finish straight: the zone that holds the line (or ends just before / starts just after it); else the longest
  const holds = (z: typeof zones[number]) => (z.startProgress <= z.endProgress ? z.startProgress <= 0.02 && z.endProgress >= 0 : true) || z.endProgress > 0.97;
  const longest = zones.filter(holds).sort((a, b) => b.lengthM - a.lengthM)[0] ?? zones.reduce<typeof zones[number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const out: Anchors = {
    straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN],
    degner: [at(8), at(9)], hairpin: at(11), spoon: [at(13), at(14)], casio: [at(16), at(18)],
    crossing: findCrossing(circuit),
  };
  memo.set(circuit, out);
  return out;
}

/** The pair of points closest in plan view that sit at different heights and far apart along the lap: the overpass. */
function findCrossing(circuit: BuiltCircuit3D): { hi: number; lo: number } | null {
  const f = circuit.frames, m = f.length, step = 4;
  let best: { hi: number; lo: number } | null = null, bestD = 22 * 22;
  for (let i = 0; i < m; i += step) for (let j = 0; j < m; j += step) {
    const gap = Math.abs(i - j) / m;
    if (Math.min(gap, 1 - gap) < 0.08) continue;
    const dx = f[i].pos[0] - f[j].pos[0], dz = f[i].pos[2] - f[j].pos[2], dy = f[i].pos[1] - f[j].pos[1], d2 = dx * dx + dz * dz;
    if (Math.abs(dy) > 3 && d2 < bestD) { bestD = d2; best = dy > 0 ? { hi: i / m, lo: j / m } : { hi: j / m, lo: i / m }; }
  }
  return best;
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
/** Open ground by the track, as [from, to, metres]: the straight and the corners with grandstands. Forest beyond. */
function openAreas(A: Anchors): Array<[number, number, number]> {
  return [
    [A.straight[0], A.straight[1], 70], [A.hairpin - 0.012, A.hairpin + 0.012, 36], [A.spoon[0], A.spoon[1], 42],
    [A.degner[0], A.degner[1], 34], [A.casio[0], A.casio[1], 30],
  ];
}

export const suzuka: Venue = {
  load: () => loadMap("suzuka"), // made by: node scripts/circuit-3d.mjs map suzuka
  // Hills roll away from the track through the forest; the straight is levelled with the road
  shape: (x, z, h, d, circuit) => {
    const { progress: p, y } = trackside(circuit, x, z), A = anchors(circuit);
    const roll = fbm(x / 420 + 7, z / 420), flat = during(p, A.straight[0], A.straight[1], 0.01) * smooth(70, 30, d);
    return h + (y - 0.55 - h) * flat + smooth(60, 240, d) * (roll - 0.5) * 60;
  },
  // Cedar and cypress plantations with broadleaf between; the open ground is where the stands are
  woods: (x, z, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    let room = 13;
    for (const [from, to, metres] of openAreas(anchors(circuit))) if (during(p, from, to, 0.004) > 0.5) room = Math.max(room, metres);
    const spruce = smooth(0.46, 0.49, fbm(x / 230 + 3, z / 230 + 60) + (Math.abs(right) < 6 ? 0.05 : 0));
    return { wood: clamp01(smooth(room - 4, room + 6, d + rag * smooth(20, 60, room))), conifer: spruce };
  },
  build: buildSuzuka,
};

function clamp01(v: number) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function buildSuzuka(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length, hw = fine.trackHalfWidthM;
  const A = anchors(circuit), L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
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
  const concrete = std(0xa9a8a3, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), dark = std(0x23272c, 0.7), white = std(0xe4e6e5, 0.6);
  const blue = std(0x2b4f8a, 0.7), grey = std(0x7f858b, 0.8), glass = std(0x2f4553, 0.15, { metalness: 0.5 });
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

  /** A straight grandstand: rows step up and back from the barrier, a roof on posts, crowd on the rows. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise;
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

  // --- Main straight: grandstands on the side away from the pit lane, and a pit building along the pit side ---
  const straight = along(A.straight[0], A.straight[1], 150), pit = circuit.pitLanePoints;
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const mid = frame(wrap(A.straight[0] + ((A.straight[1] - A.straight[0] + 1) % 1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;
  for (const p of straight) stand(p, grandSide, 16, 120, 16, blue, true);

  // The pit building sits between the lane and the wall, one 14 m garage module after another
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const [mi, p] of along(A.straight[0], A.straight[1], 14).entries()) {
    if (mi % 7 === 6) continue; // a gap between garage blocks
    const f = frame(p);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 15 * s), z = f.pos[2] + f.right[2] * (lane + 15 * s);
    hall.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 9.5, 12, 0, 4.75, 0), white, hall, arch);
  instance(makeBox(13.6, 3.2, 0.3, 0, 6, 6.1), glass, hall, arch);
  instance(mergeGeometries([makeBox(15.5, 0.7, 13, 0, 10, 0.5), makeBox(14, 0.6, 0.4, 0, 9.6, 6.6)]), dark, hall, arch);

  // --- Ferris wheel of the circuit's amusement park: behind the main grandstand, its face turned to the straight ---
  if (Number.isFinite(A.straight[0] + A.straight[1])) {
    const span = (((A.straight[1] - A.straight[0]) % 1) + 1) % 1, w = spot(wrap(A.straight[0] + span * 0.62), grandSide, 90), R = 27, hub = 31;
    const at = facing(w.x, ground(w.x, w.z).h - 0.3, w.z, w.inX, w.inZ), tube = (len: number, rz: number, x: number, y: number, z: number, mat: THREE.Material) => put(mat, new THREE.BoxGeometry(1.1, len, 1.1).rotateZ(rz).translate(x, y, z), at);
    claim(w.x, w.z, R + 8);
    for (const z of [-1.6, 1.6]) {
      put(white, new THREE.TorusGeometry(R, 0.8, 6, 44).translate(0, hub, z), at);
      put(white, new THREE.TorusGeometry(R * 0.55, 0.45, 5, 30).translate(0, hub, z), at);
      for (let k = 0; k < 12; k++) put(white, new THREE.BoxGeometry(0.5, R * 2, 0.5).rotateZ((k / 12) * Math.PI).translate(0, hub, z), at);
      for (const sx of [-1, 1]) tube(hub * 1.04, sx * 0.3, sx * hub * 0.15, hub / 2, z * 1.4, steel);
    }
    put(steel, new THREE.CylinderGeometry(1.1, 1.1, 4.4, 10).rotateX(Math.PI / 2).translate(0, hub, 0), at);
    const cabins = [blue, std(0xc8742c), std(0xa8322f), std(0xe4e6e5)];
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      put(cabins[k % 4], new THREE.BoxGeometry(4.2, 3.6, 4.4).translate(Math.sin(a) * R, hub + Math.cos(a) * R - 2.4, 0), at);
    }
  }

  // --- Hairpin, Spoon and Degner: small stands on the outside of each corner ---
  const hair = outside(11);
  if (Number.isFinite(A.hairpin) && hair) stand(A.hairpin, hair, 18, 50, 8, grey, false);
  const spoonSide = outside(13);
  if (Number.isFinite(A.spoon[0]) && spoonSide) stand(wrap((A.spoon[0] + A.spoon[1]) / 2), spoonSide, 20, 60, 9, blue, true);
  const degnerSide = outside(8);
  if (Number.isFinite(A.degner[0]) && degnerSide) stand(wrap((A.degner[0] + A.degner[1]) / 2), degnerSide, 18, 46, 6, grey, false);

  // --- Dunlop (turn 7), 130R (turn 15) and the Casio triangle (turn 18): one stand on the outside of each named corner ---
  const progressOf = (num: number) => circuit.corners.find((k) => k.number === num && !k.letter)?.progress;
  const dunlopSide = outside(7), r130Side = outside(15), casioSide = outside(18);
  const dunlopP = progressOf(7), r130P = progressOf(15), casioP = progressOf(18);
  if (dunlopP !== undefined && dunlopSide) stand(wrap(dunlopP), dunlopSide, 18, 46, 6, grey, false);
  if (r130P !== undefined && r130Side) stand(wrap(r130P), r130Side, 20, 60, 8, blue, true);
  if (casioP !== undefined && casioSide) stand(wrap(casioP), casioSide, 18, 40, 5, grey, false);

  // --- The lap crosses itself: the upper lap runs on a deck, the lower one passes beneath it ---
  if (A.crossing) {
    const { hi } = A.crossing, decks: THREE.Matrix4[] = [], piers: THREE.Matrix4[] = [];
    const lowerNear = (x: number, z: number) => circuit.frames.some((q, i) => i % 2 === 0 && (q.pos[0] - x) ** 2 + (q.pos[2] - z) ** 2 < (hw + 2.5) ** 2);
    for (let k = -40; k <= 40; k += 6) {
      const f = frame(wrap(hi + k / L));
      decks.push(facing(f.pos[0], f.pos[1] - 0.6, f.pos[2], f.tangent[0], f.tangent[2]));
      claim(f.pos[0], f.pos[2], 6);
    }
    for (let k = -36; k <= 36; k += 12) {
      const f = frame(wrap(hi + k / L)), top = f.pos[1] - 1.05, base = ground(f.pos[0], f.pos[2]).h, height = top - base;
      if (height > 1 && !lowerNear(f.pos[0], f.pos[2])) piers.push(facing(f.pos[0], base + height / 2, f.pos[2], f.tangent[0], f.tangent[2], 1, height, 1));
    }
    instance(makeBox(2 * hw + 3, 0.9, 6.2), concrete, decks, arch);
    instance(makeBox(1.8, 1, 1.8), concrete, piers, arch);
  }

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // --- The real town, from OpenStreetMap: houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "suzuka" }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  return { skip: town ? ["pit", "stands", "masts", "bridges", "city"] : ["pit", "stands", "masts", "bridges"], update: town?.update, planHeli: !!town };
}
