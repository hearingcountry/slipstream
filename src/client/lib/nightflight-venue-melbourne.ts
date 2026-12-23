import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeCircuitMetrics } from "./nightflight-scene-builders";
import { createTowers, planBox, type Plan, type TowerLook } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";

// ============================================================================
// Albert Park, Melbourne. Laid out on a telemetry map (metres, x east, z north is -z) and moved onto each season's
// track by its corner numbers, the same way as Marina Bay. Open parkland with scattered trees, a Y-shaped lake inside
// the loop, and the CBD skyline across the land to the east and north of the track.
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

/** The lake: a Y with a north-east arm, a south arm and a south-west arm. Cut back from the track by distance. */
const LAKE: XZ[] = [
  [-160, 60], [-40, -40], [120, -130], [260, -260], [360, -230], [300, -120], [180, 0], [260, 120], [220, 260], [200, 340],
  [150, 300], [90, 480], [60, 620], [-30, 640], [-80, 520], [-200, 500], [-330, 560], [-360, 470], [-250, 380], [-300, 280], [-260, 180],
];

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

/** Signed distance to a polygon in metres, negative inside. */
function signedDist(poly: XZ[], x: number, z: number): number {
  let best = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2);
    if (az > z !== bz > z && x < ax + ((z - az) / dz) * dx) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

/** Lake surface, a little under the lowest point of the track so the track never sits in water. */
const waterY = (circuit: BuiltCircuit3D) => computeCircuitMetrics(circuit).minY - 1;

function shape(x: number, z: number, h: number, d: number, circuit: BuiltCircuit3D): number {
  const [mx, mz] = mapFrame(circuit).toMap(x, z), bed = waterY(circuit) - 2.5;
  const inLoop = smooth(-10, 4, -signedDist(CORNERS, mx, mz));
  const inLake = 1 - smooth(-4, 10, signedDist(LAKE, mx, mz));
  const shore = 1 - smooth(25, 55, d);
  return h + (bed - h) * inLoop * inLake * shore;
}

/** Open parkland: scattered broadleaf trees, a little denser further out where the backdrop starts. */
function woods(_x: number, _z: number, d: number) {
  return { wood: 0.14 + 0.3 * smooth(150, 400, d), conifer: 0.03 };
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, rand, claim, ground } = kit;
  const map = mapFrame(circuit), y = waterY(circuit);
  const towers = createTowers();

  // --- Lake surface: one flat triangulated sheet at waterY, following the Y outline ---
  const pts = LAKE.map(([x, z]) => new THREE.Vector2(...map.toWorld(x, z)));
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  const pos = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => { pos[i * 3] = p.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = p.y; });
  const lakeGeo = new THREE.BufferGeometry();
  lakeGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  lakeGeo.setIndex(tris.flat());
  lakeGeo.computeVertexNormals();
  const lake = new THREE.Mesh(lakeGeo, new THREE.MeshStandardMaterial({ color: 0x3d7479, roughness: 0.14, metalness: 0.1, side: THREE.DoubleSide }));
  lake.name = "AlbertParkLake";
  lake.receiveShadow = true;
  group.add(lake);

  // Keep trees and generic props out of the water.
  const [lx0, lx1] = [Math.min(...LAKE.map((p) => p[0])), Math.max(...LAKE.map((p) => p[0]))];
  const [lz0, lz1] = [Math.min(...LAKE.map((p) => p[1])), Math.max(...LAKE.map((p) => p[1]))];
  for (let mx = lx0; mx <= lx1; mx += 30) for (let mz = lz0; mz <= lz1; mz += 30)
    if (signedDist(LAKE, mx, mz) < -20) { const [wx, wz] = map.toWorld(mx, mz); claim(wx, wz, 0); }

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
