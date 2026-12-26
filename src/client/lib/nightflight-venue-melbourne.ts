import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeCircuitMetrics } from "./nightflight-scene-builders";
import { createTowers, planBox, type Plan, type TowerLook } from "./nightflight-buildings";
import { fbm, smooth } from "./nightflight-noise";

// ============================================================================
// Albert Park, Melbourne. Laid out on a telemetry map (metres, x east, z north is -z) and moved onto each season's
// track by its corner numbers, the same way as Marina Bay. Open parkland with scattered trees, a Y-shaped lake inside
// the loop, and the CBD skyline across the land to the east and north of the track.
//
// Signature features (ours: placed from our telemetry map and the 2025 round 1 corner table, not from a survey):
//   1. Albert Park Lake inside the loop, its shore closest to the track near T4, T8 and T9 (about 85-90 m away).
//   2. Lakeside promenade with a rowing jetty and boathouse on the shore near T8-T9.
//   3. CBD skyline of 20 towers across the land east and north-east of the track, beyond T11.
// ============================================================================

type XZ = [x: number, z: number];

/**
 * Corners 1-14 from the 2022 round-3 telemetry (raw units / 10 = metres). Sources say the layout is unchanged for 2026
 * apart from Straight Mode zones; corner positions are not yet checked against 2026 telemetry.
 */
const CORNERS: XZ[] = [
  [-365.1, 119.4], [-355.5, 199.3], [-719.5, 710.2], [-587.9, 771.0], [-587.1, 967.7], [-228.1, 1186.2], [-129.6, 1139.8],
  [50.2, 1057.6], [283.9, 79.9], [397.4, 85.5], [748.9, -485.1], [502.0, -553.9], [358.7, -363.4], [230.0, -445.4],
];

interface MapFrame { toWorld: (x: number, z: number) => XZ; toMap: (x: number, z: number) => XZ; turn: number }
let cached: { circuit: BuiltCircuit3D; map: MapFrame } | null = null;
/** Least-squares shift and turn from the map to this season's corners (same method as Marina Bay). */
function mapFrame(circuit: BuiltCircuit3D): MapFrame {
  if (cached?.circuit === circuit) return cached.map;
  const pairs = CORNERS.flatMap((c, i) => { const w = circuit.corners.find((k) => k.number === i + 1 && !k.letter); return w ? [[...c, w.x, w.z]] : []; });
  const count = Math.max(1, pairs.length), [ax, az, bx, bz] = [0, 1, 2, 3].map((k) => pairs.reduce((s, p) => s + p[k], 0) / count);
  let cos = 0, sin = 0;
  for (const [a, b, c, d] of pairs) {
    cos += (a - ax) * (c - bx) + (b - az) * (d - bz);
    sin += (a - ax) * (d - bz) - (b - az) * (c - bx);
  }
  const turn = pairs.length > 2 ? Math.atan2(sin, cos) : 0, C = Math.cos(turn), S = Math.sin(turn);
  const map: MapFrame = {
    toWorld: (x, z) => [bx + (x - ax) * C - (z - az) * S, bz + (x - ax) * S + (z - az) * C],
    toMap: (x, z) => [ax + (x - bx) * C + (z - bz) * S, az - (x - bx) * S + (z - bz) * C],
    turn,
  };
  cached = { circuit, map };
  return map;
}

/**
 * The lake is not a traced outline: it is whatever part of the loop interior lies more than a setback away from the road,
 * with the setback wobbling between 60 and 170 m so there are lawns and peninsulas. That keeps the water inside the lap
 * whatever the season's geometry, and puts it right against the track where the real road runs along Lakeside Drive.
 */
interface Loop { xs: Float32Array; zs: Float32Array }
let loopCache: { circuit: BuiltCircuit3D; loop: Loop } | null = null;
function loopOf(circuit: BuiltCircuit3D): Loop {
  if (loopCache?.circuit === circuit) return loopCache.loop;
  const f = circuit.frames.filter((_, i) => i % 3 === 0), loop = { xs: Float32Array.from(f, (p) => p.pos[0]), zs: Float32Array.from(f, (p) => p.pos[2]) };
  loopCache = { circuit, loop };
  return loop;
}
function insideLoop({ xs, zs }: Loop, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++)
    if (zs[i] > z !== zs[j] > z && x < xs[i] + ((z - zs[i]) / (zs[j] - zs[i])) * (xs[j] - xs[i])) inside = !inside;
  return inside;
}
/** Metres into the lake (negative: on land or outside the loop). d is the distance to the track. */
function lakeDepth(circuit: BuiltCircuit3D, x: number, z: number, d: number): number {
  if (d < 40 || !insideLoop(loopOf(circuit), x, z)) return -999; // land, far from any water
  return d - (60 + 110 * smooth(0.28, 0.62, fbm(x / 330 + 4, z / 330 - 2)));
}

/** Skyline towers: a cluster east and north-east of the track, nearer ones low and far ones tall. [x, z, w, d, h, look, tint] */
const TOWERS: Array<[x: number, z: number, w: number, d: number, h: number, look: TowerLook, tint: string]> = [
  [880, -560, 34, 30, 74, "plain", "#d3cdbf"], [900, -640, 28, 26, 52, "stone", "#cfc9bb"], [930, -500, 40, 34, 96, "bands", "#c4c7c0"],
  [950, -420, 30, 28, 58, "stone", "#d8d2c3"], [930, -720, 26, 24, 118, "glass", "#a9b6bd"], [1000, -600, 30, 26, 166, "glass", "#b4c0c6"],
  [1010, -470, 26, 24, 142, "grid", "#9aa7ae"], [1040, -780, 34, 30, 96, "bands", "#c9cbc4"], [1060, -690, 28, 26, 214, "glass", "#a9b6bd"],
  [1080, -540, 24, 22, 248, "glass", "#b8c2c7"], [1110, -420, 40, 36, 132, "grid", "#b8c2c7"], [1130, -850, 30, 28, 72, "plain", "#dcd7c9"],
  [1160, -610, 26, 22, 184, "glass", "#a9b6bd"], [1170, -740, 34, 30, 124, "stone", "#cfc9bb"], [1200, -500, 30, 28, 92, "bands", "#c4c7c0"],
  [1210, -880, 26, 24, 56, "plain", "#d3cdbf"], [1240, -640, 24, 22, 286, "glass", "#b4c0c6"], [1250, -800, 30, 26, 150, "grid", "#9aa7ae"],
  [1280, -560, 22, 20, 210, "glass", "#a9b6bd"], [1300, -450, 32, 28, 70, "stone", "#d8d2c3"],
];

/** Lake surface, a little under the lowest point of the track so the track never sits in water. */
const waterY = (circuit: BuiltCircuit3D) => computeCircuitMetrics(circuit).minY - 1;

function shape(x: number, z: number, h: number, d: number, circuit: BuiltCircuit3D): number {
  // No stray ponds outside the lake: the land never dips to the waterline. Not beside the track, whose low end (T13-T14) it would bury.
  const y = waterY(circuit), dry = Math.max(h, y + 2.4 * smooth(20, 60, d));
  return dry + (y - 2.5 - dry) * smooth(0, 34, lakeDepth(circuit, x, z, d));
}

/** Open parkland: scattered broadleaf trees, a little denser further out where the backdrop starts. */
function woods(x: number, z: number, d: number, circuit: BuiltCircuit3D) {
  const lake = lakeDepth(circuit, x, z, d);
  if (lake > -14) return { wood: 0, conifer: 0 }; // water and a strip of shore stay clear; the path runs there
  const park = insideLoop(loopOf(circuit), x, z); // lawns inside the loop, trees along the water and outside
  const edge = 1 - smooth(14, 90, -lake);
  return { wood: (park ? 0.12 : 0.2 + 0.35 * smooth(150, 400, d)) + 0.65 * edge * (park ? 1 : 0), conifer: 0.03 };
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, rand, claim, ground, radius } = kit;
  const map = mapFrame(circuit), y = waterY(circuit);
  const towers = createTowers();

  // --- Lake: one big flat sheet at waterY; the terrain is carved below it, so only the carved part shows ---
  const R = radius + 80, sheet = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3d7479, roughness: 0.14, metalness: 0.1 }));
  sheet.position.set(kit.cx, y, kit.cz);
  sheet.name = "AlbertParkLake";
  sheet.receiveShadow = true;
  group.add(sheet);

  // --- Shore: sample the carved terrain, claim the water for the tree pass, trace the dry contour 1.5 m above the water ---
  const STEP = 14, N = Math.ceil((R * 2) / STEP) + 1, x0 = kit.cx - R, z0 = kit.cz - R;
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const g = ground(x0 + i * STEP, z0 + j * STEP);
    H[j * N + i] = g.d > 400 ? 9 : g.h - y;
    if (H[j * N + i] < 2.6 && g.d > 34) claim(x0 + i * STEP, z0 + j * STEP, 11);
  }
  const pv: number[] = [], pi: number[] = [], shoreSeg: Array<[number, number, number, number]> = [];
  const LEVEL = 1.5, cross = (a: number, b: number) => (LEVEL - a) / (b - a);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const v = [H[j * N + i], H[j * N + i + 1], H[(j + 1) * N + i + 1], H[(j + 1) * N + i]], px = x0 + i * STEP, pz = z0 + j * STEP;
    const hit: Array<[number, number]> = [];
    // Edges: top, right, bottom, left
    if (v[0] < LEVEL !== v[1] < LEVEL) hit.push([px + cross(v[0], v[1]) * STEP, pz]);
    if (v[1] < LEVEL !== v[2] < LEVEL) hit.push([px + STEP, pz + cross(v[1], v[2]) * STEP]);
    if (v[3] < LEVEL !== v[2] < LEVEL) hit.push([px + cross(v[3], v[2]) * STEP, pz + STEP]);
    if (v[0] < LEVEL !== v[3] < LEVEL) hit.push([px, pz + cross(v[0], v[3]) * STEP]);
    if (hit.length !== 2) continue;
    const [[ax, az], [bx, bz]] = hit, len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) continue;
    const ga = ground(ax, az), gb = ground(bx, bz);
    if (ga.d < 42 || gb.d < 42) continue; // the path stops short of the road
    const nx = (-(bz - az) / len) * 1.6, nz = ((bx - ax) / len) * 1.6, ux = ((bx - ax) / len) * 0.9, uz = ((bz - az) / len) * 0.9, k = pv.length / 3;
    pv.push(ax - ux - nx, ga.h + 0.2, az - uz - nz, ax - ux + nx, ga.h + 0.2, az - uz + nz, bx + ux - nx, gb.h + 0.2, bz + uz - nz, bx + ux + nx, gb.h + 0.2, bz + uz + nz);
    pi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k, k + 2, k + 1, k + 1, k + 2, k + 3);
    shoreSeg.push([ax, az, bx - ax, bz - az]);
  }
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute("position", new THREE.Float32BufferAttribute(pv, 3));
  pathGeo.setIndex(pi);
  pathGeo.computeVertexNormals();
  const path = new THREE.Mesh(pathGeo, new THREE.MeshStandardMaterial({ color: 0xb4a58a, roughness: 0.96 }));
  path.name = "LakesidePromenade";
  path.receiveShadow = true;
  group.add(path);

  // --- Rowing club: jetty and boathouse where the shore is furthest from the road, facing the water ---
  let pick = shoreSeg[0];
  for (const sg of shoreSeg) if (ground(sg[0], sg[1]).d > ground(pick[0], pick[1]).d) pick = sg;
  if (pick) {
    const [sx, sz, tx, tz] = pick, tl = Math.hypot(tx, tz) || 1, e = 6;
    // Direction towards the water: downhill
    let wx = ground(sx - e, sz).h - ground(sx + e, sz).h, wz = ground(sx, sz - e).h - ground(sx, sz + e).h;
    const wl = Math.hypot(wx, wz) || 1;
    wx /= wl; wz /= wl; // unit vector pointing into the lake
    const yaw = Math.atan2(wx, wz), wood = new THREE.MeshStandardMaterial({ color: 0x6e5a42, roughness: 0.9 });
    const rowing = new THREE.Group();
    rowing.name = "RowingClub";
    const jx = sx + (tx / tl) * 0, jz = sz + (tz / tl) * 0;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 36), wood);
    deck.position.set(jx + wx * 14, y + 0.6, jz + wz * 14);
    deck.rotation.y = yaw;
    deck.castShadow = deck.receiveShadow = true;
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.15, 3.2, 6), wood, 14);
    for (let i = 0; i < 14; i++) {
      const along = -2 + (i >> 1) * 5.2, side = i & 1 ? 1.2 : -1.2;
      posts.setMatrixAt(i, new THREE.Matrix4().makeTranslation(jx + wx * along - wz * side, y - 0.2, jz + wz * along + wx * side));
    }
    const hull = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.25, 8), new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.5 }), 6);
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 2.4 : -2.4, along = 9 + (i >> 1) * 9;
      hull.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(jx + wx * along - wz * side, y + 0.2, jz + wz * along + wx * side),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1)));
    }
    const hx = jx - wx * 12, hz = jz - wz * 12, hy = ground(hx, hz).h;
    const house = new THREE.Mesh(new THREE.BoxGeometry(18, 4.2, 9), new THREE.MeshStandardMaterial({ color: 0xe6e1d3, roughness: 0.9 }));
    house.position.set(hx, hy + 2.1 - 0.4, hz);
    house.rotation.y = yaw + Math.PI / 2;
    const roofMesh = new THREE.Mesh(new THREE.CylinderGeometry(0, 1, 1, 4), new THREE.MeshStandardMaterial({ color: 0x6b3a33, roughness: 0.85 }));
    roofMesh.scale.set(14, 3, 10.5);
    roofMesh.position.set(hx, hy + 4.2 - 0.4 + 1.5, hz);
    roofMesh.rotation.y = yaw + Math.PI / 2 + Math.PI / 4;
    house.castShadow = house.receiveShadow = roofMesh.castShadow = true;
    rowing.add(deck, posts, hull, house, roofMesh);
    claim(hx, hz, 16);
    group.add(rowing);
  }

  // --- Skyline: towers on their own ground, claimed so generic props stay clear ---
  for (const [mx, mz, w, d, h, look, tint] of TOWERS) {
    const [wx, wz] = map.toWorld(mx, mz);
    const base = ground(wx, wz).h - 0.5;
    const plan: Plan = planBox(wx, wz, w, d, -map.turn);
    towers.volume(plan, base, base + h, look, { tint, seed: Math.round(rand() * 1000) });
    claim(wx, wz, Math.max(w, d) / 2 + 4);
  }
  towers.flush(arch);

  return { skip: ["city"] };
}

export const melbourne: Venue = { shape, woods, build };
