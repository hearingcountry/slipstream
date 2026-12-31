import * as THREE from "three";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Autódromo Hermanos Rodríguez, Mexico City. The race starts at 14:00 local, so this is a daylight build only.
// What makes it Mexico City: the track runs through the Foro Sol, an old baseball stadium (1993) whose bleachers and
// concrete rim close around the stadium section; a long covered main grandstand on the straight with the pit garages
// across the lane; the flat, dusty basin of Magdalena Mixhuca park, with bare earth patches and open stands of trees;
// low concrete housing blocks with black water tanks on the roofs, and a distant city of towers beyond them.
// Layout 2026: the stadium section runs between corners 12 and 16 and the longest straight is read from kit.circuit
// by number and progress. Nothing is in fixed world coordinates.
// Real town: the OpenStreetMap town around Magdalena Mixhuca (Recipe L, `loadMap`, `public/3d/mexico-city.bin`),
// with stylised concrete housing blocks as fallback when the map is missing.
// Sources (search snippets, not read in full): formula1.com circuit guide for Mexico City; Wikipedia, Autódromo
// Hermanos Rodríguez and Foro Sol (1993); Atlas Obscura, Foro Sol; F1 Experiences, Foro Sol grandstands. The sources
// disagree on the stadium's turn numbers (12-16 in one, 13-15 in another), so the 2026 corner data decides. Tree
// species and dust at Mixhuca were not found; tree and earth choices are stylised, not surveyed. Grandstand
// capacities are not used.
// ============================================================================

type Side = -1 | 1; // left, right

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrap = (p: number) => ((p % 1) + 1) % 1;

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  stadium: [number, number]; // the Foro Sol section: corner 12 to corner 16
  valley: number; // mean track height: the floor the basin settles to away from the road
  lake: { x: number; z: number; rx: number; rz: number } | null; // the park lagoon in the infield
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corners and straights. NaN when the data lacks one: that feature is then left out. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const valley = circuit.frames.reduce((s, q) => s + q.pos[1], 0) / Math.max(1, circuit.frames.length);
  // The lagoon goes where the infield is widest: the grid point nearest the circuit's middle that is furthest from the track
  const mx = circuit.frames.reduce((a, q) => a + q.pos[0], 0) / Math.max(1, circuit.frames.length), mz = circuit.frames.reduce((a, q) => a + q.pos[2], 0) / Math.max(1, circuit.frames.length);
  let lake: Anchors["lake"] = null, bestScore = 0;
  for (let gx = -160; gx <= 160; gx += 20) for (let gz = -160; gz <= 160; gz += 20) {
    const x = mx + gx, z = mz + gz;
    let d2 = Infinity;
    for (let i = 0; i < circuit.frames.length; i += 3) d2 = Math.min(d2, (circuit.frames[i].pos[0] - x) ** 2 + (circuit.frames[i].pos[2] - z) ** 2);
    const d = Math.sqrt(d2), score = d - Math.hypot(gx, gz) * 0.15;
    if (d > 95 && score > bestScore) { bestScore = score; lake = { x, z, rx: Math.min(120, (d - 40) * 0.95), rz: Math.min(80, (d - 40) * 0.6) }; }
  }
  const out: Anchors = { straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN], stadium: [at(12), at(16)], valley, lake };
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

export const mexicoCity: Venue = {
  // The basin is flat near the road and rolls only far off, where the land rises towards the edge of the park
  shape: (x, z, _h, d, circuit) => {
    const { y } = trackside(circuit, x, z), A = anchors(circuit);
    const road = y - 0.55, base = A.valley + (road - A.valley) * smooth(90, 30, d);
    const rolling = smooth(200, 700, d) * (0.3 + fbm(x / 500 + 4, z / 500)) * 48;
    const far = smooth(900, 2200, d) * fbm(x / 1400 + 11, z / 1400) * 90;
    const L = A.lake, pond = L ? smooth(1, 0.72, Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz)) : 0;
    return base + rolling + far - pond * 3.4;
  },
  // Open dry ground by the track and the straight; tree stands beyond, thicker further out
  woods: (x, z, d, circuit) => {
    const { progress: p } = trackside(circuit, x, z), A = anchors(circuit);
    const open = during(p, A.straight[0], A.straight[1], 0.004) > 0.5 ? 70 : 45;
    const rag = (fbm(x / 40, z / 40) - 0.5) * 20;
    // Parkland, not forest: at most under half the ground carries trees (the first render was a closed forest)
    return { wood: 0.16 * clamp01(smooth(open - 6, open + 14, d + rag)), conifer: 0.5 * smooth(0.42, 0.6, fbm(x / 260 + 2, z / 260 + 30)) };
  },
  build: buildMexico,
};

function buildMexico(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, arch, group, claim, clear, ground, facing, instance, keep, rand, cx, cz, radius, settle } = kit;
  const n = circuit.frames.length, A = anchors(circuit), pit = circuit.pitLanePoints;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrapP = wrap;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * circuit.totalLengthM / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrapP(from + (i * step) / circuit.totalLengthM));
    return out;
  };
  /** A spot `beyond` metres behind the barrier on `side`, on the ground, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrapP(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };

  // The grandstand goes on the side away from the pit lane
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(A.straight[0])) {
    const mid = frame(wrapP((A.straight[0] + A.straight[1]) / 2));
    const pcx = pit.reduce((s, q) => s + q[0], 0) / pit.length, pcz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (pcx - mid.pos[0]) * mid.right[0] + (pcz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xbdb7aa, 0.95), wall = std(0xd6cfc0, 0.9), steel = std(0x59616a, 0.5, { metalness: 0.5 });
  const seatBlue = std(0x3b6e9c, 0.7), seatRed = std(0xb4473a, 0.7), fabric = std(0xf2f1ec, 0.9, { side: THREE.DoubleSide });
  const white = std(0xe4e6e5, 0.6), dark = std(0x2a2e33, 0.7), earth = std(0xffffff, 1);
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#e07a1f", "#56694a"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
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

  /** A stand: rows step up and back from the barrier, crowd on the rows, optional roof on posts and a concrete rim behind
   *  the top row (`rim` metres tall, with fins). Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean, rim = 0, reach = 60) => {
    const going = 0.9, rise = 0.55, depth = rows * going, top = 1.4 + rows * rise, s = settle(spot(p, side, beyond), len / 2, depth + 4, reach);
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
    if (rim) {
      const h = top + rim, back = -depth - 1.8;
      put(wall, makeBox(len, h, 1.2, 0, h / 2, back), at);
      for (let x = -len / 2 + 1.2; x <= len / 2; x += 2.5) put(wall, makeBox(0.5, h - 1, 0.8, x, (h - 1) / 2 + 0.5, back - 1.2), at); // fins on the outside
    }
    if (roof) {
      const high = top + 6.5;
      put(fabric, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // --- Foro Sol: the track runs through the old baseball stadium, so bleachers and a concrete rim close both sides
  // of corners 12 to 16 in short bays. Every bay is the same stand, shifted along the section.
  if (Number.isFinite(A.stadium[0]) && Number.isFinite(A.stadium[1])) {
    const bays = along(A.stadium[0], A.stadium[1], 10);
    bays.forEach((p, i) => {
      for (const side of [-1, 1] as const) stand(p, side, 6, 10, 16, seatBlue, i % 4 === 0, 14, 3); // where another piece of track leaves no room, the bowl stays open
    });
  }

  // --- Main straight: long covered grandstand on the side away from the pit lane
  if (Number.isFinite(A.straight[0])) stand(wrapP((A.straight[0] + A.straight[1]) / 2), grandSide, 14, 130, 14, seatRed, true);

  // --- Pit garages across the lane: one 14 m module after another, flat roofs and roller doors on the lane side
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const p of along(A.straight[0], A.straight[1], 14)) {
    const f = frame(p);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 15 * s), z = f.pos[2] + f.right[2] * (lane + 15 * s);
    hall.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 7, 11, 0, 3.5, 0), white, hall, arch);
  instance(makeBox(14.6, 0.5, 11.6, 0, 7.25, 0), dark, hall, arch);
  instance(makeBox(9, 3.4, 0.3, 0, 1.7, 5.7), dark, hall, arch);

  // --- Gap fill (card 7): one stand in each 500 m window with nothing behind the barrier, 1.5 to 3.5 km. Ours.
  for (const [p, len] of [[0.4134, 90], [0.5315, 80], [0.6496, 90], [0.7675, 90]] as const) stand(p, grandSide, 14, len, 10, seatBlue, false);

  // --- Peralta: the banked last corner leads onto the straight under a big curved grandstand on its outside
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };
  for (const [num, len, rows] of [[17, 110, 18], [16, 60, 14], [1, 70, 14]] as const) {
    const side = outside(num), c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (side && c) stand(c.progress, side, 14, len, rows, seatRed, true, num === 17 ? 8 : 0);
  }
  // Floodlight towers of the stadium: lattice masts behind the rim with lamp banks facing the track
  if (Number.isFinite(A.stadium[0])) for (const p of along(A.stadium[0], A.stadium[1], 70)) for (const side of [-1, 1] as const) {
    const s = spot(p, side, 34), at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    if (!clear(s.x, s.z, 6)) continue; // where the track curls back, 34 m behind the wall lands in the verge
    put(steel, makeBox(1.4, 46, 1.4, 0, 23, 0), at);
    put(white, makeBox(9, 5, 1, 0, 46, 0), at);
    put(dark, makeBox(8.2, 4.2, 0.3, 0, 46, 0.6), at);
    claim(s.x, s.z, 6);
  }

  // --- Tree line behind the barrier all round the lap (the first renders had bare earth from the track to the horizon).
  // Every 18 m round the lap, both sides, 8 m beyond the wall; a spot that touches the claimed road or pit is skipped.
  const trees: TreeSpot[] = [];
  for (const p of along(0.005, 0.995, 18)) for (const side of [-1, 1] as const) {
    const s = spot(p, side, 8);
    if (!clear(s.x, s.z, 4)) continue;
    trees.push({ kind: "broadleaf", x: s.x, y: s.y - 0.15, z: s.z, height: 9 + rand() * 3, open: true });
    claim(s.x, s.z, 4);
  }
  group.add(buildForest(trees, rand, keep));

  // --- Lagoon in the infield: still water in the basin the shape cut, with a pale rim
  if (A.lake) {
    const { x, z, rx, rz } = A.lake, y = A.valley - 1;
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(rx * 1.02, 1, rz * 1.02).translate(x, y, z), std(0x4e7f78, 0.12, { metalness: 0.1 }));
    lake.receiveShadow = true;
    arch.add(lake);
    claim(x, z, Math.max(rx, rz) + 8);
  }

  // --- Recipe L: real town from OpenStreetMap; falls back to stylised housing blocks when the map is missing
  const town = buildMapTown(kit, { id: "mexico-city" });
  if (town) buildPeople(kit, town.people, arch);
  else {
    const blockGeo = makeBox(1, 1, 1, 0, 0.5, 0), tankGeo = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
    const blockCols = ["#c9b9a0", "#d8cbb4", "#b56d4f", "#e2d6bd", "#a9a39a", "#c7a27f", "#e7e0cf"].map((c) => new THREE.Color(c));
    const tankCols = ["#2b3440", "#3f6f9a", "#1f2a30"].map((c) => new THREE.Color(c));
    const blocks: THREE.Matrix4[] = [], blockC: THREE.Color[] = [], tanks: THREE.Matrix4[] = [], tankC: THREE.Color[] = [];
    for (let i = 0; i < 6000 && blocks.length < 800; i++) {
      const a = rand() * Math.PI * 2, dist = radius * (1.05 + rand() * 0.6);
      const x = cx + Math.cos(a) * dist, z = cz + Math.sin(a) * dist, g = ground(x, z);
      if (g.d < 70 || !clear(x, z, 16)) continue;
      const w = 10 + rand() * 10, d = 9 + rand() * 9, h = 9 + rand() * 9, yaw = rand() * Math.PI * 2;
      blocks.push(facing(x, g.h, z, Math.cos(yaw), Math.sin(yaw), w, h, d)); blockC.push(blockCols[Math.floor(rand() * blockCols.length)]);
      claim(x, z, Math.max(w, d) / 2 + 4);
      if (rand() < 0.6) { tanks.push(facing(x, g.h + h, z, 1, 0, 1.3, 1.6 + rand() * 0.6, 1.3)); tankC.push(tankCols[Math.floor(rand() * tankCols.length)]); }
    }
    if (blocks.length) instance(blockGeo, std(0xffffff, 0.92), blocks, arch, blockC);
    if (tanks.length) instance(tankGeo, std(0xffffff, 0.6), tanks, arch, tankC);

    const towers: THREE.Matrix4[] = [], towerC: THREE.Color[] = [], farDir = rand() * Math.PI * 2;
    const towerCols = ["#8d96a0", "#a3abb3", "#7f8a95"].map((c) => new THREE.Color(c));
    for (let i = 0; i < 60; i++) {
      const a = farDir + (rand() - 0.5) * 0.9, dist = radius * (2.4 + rand() * 0.6);
      const x = cx + Math.cos(a) * dist, z = cz + Math.sin(a) * dist, g = ground(x, z);
      towers.push(facing(x, g.h, z, 1, 0, 18 + rand() * 14, 40 + rand() * 90, 18 + rand() * 14)); towerC.push(towerCols[Math.floor(rand() * towerCols.length)]);
    }
    instance(blockGeo, std(0xffffff, 0.9), towers, arch, towerC);
  }

  // --- Dust: bare earth patches on the open basin, a few centimetres proud of the grass, so no face meets the ground
  const plates: THREE.Matrix4[] = [], plateC: THREE.Color[] = [];
  const dustCols = ["#a68a5f", "#b59a6c", "#8f7b56"].map((c) => new THREE.Color(c));
  for (let i = 0; i < 4000 && plates.length < 40; i++) {
    const x = cx + (rand() * 2 - 1) * radius * 1.2, z = cz + (rand() * 2 - 1) * radius * 1.2, g = ground(x, z);
    if (g.d < 130 || g.d > 520 || !clear(x, z, 10)) continue;
    const a = rand() * Math.PI * 2;
    plates.push(facing(x, g.h + 0.03, z, Math.cos(a), Math.sin(a), 18 + rand() * 40, 0.1, 10 + rand() * 24));
    plateC.push(dustCols[Math.floor(rand() * dustCols.length)]);
  }
  if (plates.length) instance(makeBox(1, 1, 1), earth, plates, arch, plateC); // centred, so the plate sits on the ground

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // Daylight race: no floodlights and no sponsor bridges. The generic city and pit are replaced by the town/blocks and garages above.
  return { skip: ["pit", "stands", "masts", "bridges", "city"], update: town?.update, planHeli: !!town };
}

mexicoCity.load = () => loadMap("mexico-city"); // made by: node scripts/circuit-3d.mjs map mexico-city
