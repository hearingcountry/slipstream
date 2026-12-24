import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import {
  GLSL_NOISE, computeCircuitMetrics, computeTrackside, cutaway, densifyCircuit, extrudeDualWallProfile, groundUniforms, makeBox, makeCanvasTex,
  mergeGeometries, surfaceMaterial,
} from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { createTowers, planBox, planRound, type Plan, type TowerLook } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";
import { buildForest } from "./nightflight-vegetation";

// ============================================================================
// Marina Bay, Singapore. Everything below is laid out on the 2026 telemetry map (metres, x east, z south) and moved
// onto each season's track by its corner numbers. Positions follow the real city; the shapes are our own.
// ============================================================================

type XZ = [x: number, z: number];

/** Corners 1-15 as they lie on the 2026 map; later corners differ between the old and the new last sector. */
const CORNERS: XZ[] = [
  [647, -383], [586, -412], [528, -448], [502, -312], [535, -74], [111, -86], [-215, -254], [-358, -96], [-498, -206],
  [-719, 152], [-621, 266], [-593, 339], [-478, 448], [-312, -50], [-139, 86],
];

interface MapFrame { toWorld: (x: number, z: number) => XZ; toMap: (x: number, z: number) => XZ; turn: number }
let cached: { circuit: BuiltCircuit3D; map: MapFrame } | null = null;
/** Least-squares shift and turn from the map to this season's corners. */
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

/** The river, the bay and the channel to the east as one outline. */
const WATER: XZ[] = [
  [700, -1500], [700, -640], [700, -540], [722, -400], [742, -250], [764, -100], [784, 95], [778, 165], [745, 218], [695, 253], [600, 250],
  [400, 240], [255, 236], [-60, 234], [-88, 212], [-190, 206], [-225, 222], [-262, 202], [-340, 197], [-430, 190], [-484, 196], [-502, 240],
  [-528, 250], [-570, 332], [-640, 425], [-700, 452], [-742, 448], [-792, 370], [-850, 300], [-930, 190], [-985, 130], [-1085, 78], [-1200, 50], [-2200, -160],
  [-2200, -110], [-1200, 96], [-1085, 112], [-985, 172], [-962, 240], [-960, 330], [-930, 430], [-870, 522], [-740, 548], [-680, 525], [-610, 475], [-580, 425],
  [-535, 385], [-500, 372], [-442, 418], [-385, 402], [-380, 445], [-402, 482], [-458, 630], [-500, 640], [-502, 722], [-466, 724], [-470, 905], [-545, 915],
  [-572, 958], [-520, 988], [-490, 945], [-398, 945], [-376, 1018], [-392, 1080], [-260, 1163], [-190, 1072], [-140, 1000], [-120, 935], [-50, 865], [2, 788],
  [12, 738], [42, 690], [86, 655], [94, 610], [76, 560], [74, 500], [98, 458], [150, 436], [205, 441], [340, 495], [420, 513], [540, 562], [730, 612], [800, 638],
  [900, 695], [1010, 755], [1150, 860], [1500, 1150], [2600, 1700], [2600, 900], [1700, 520], [1300, 300], [1110, 82], [1040, -62], [985, -240], [940, -402], [905, -600], [900, -1500],
];
/** Metres to the waterline, negative on the water. */
function shoreDistance(x: number, z: number): number {
  let best = Infinity, inside = false;
  for (let i = 0, j = WATER.length - 1; i < WATER.length; j = i++) {
    const [ax, az] = WATER[j], [bx, bz] = WATER[i], dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2);
    if (az > z !== bz > z && x < ax + ((z - az) / dz) * dx) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

const STREET = 1.2; // street level above the lowest point of the track
const BACK_M = 24, APRON_M = "6.0", LAWN_M = 18; // behind the barrier: reach of the ground mask, width of the asphalt strip, far edge of the tree-lined lawn
const RIG_M = 10; // height of the floodlights
const SPILL = "1.3"; // floodlight on the ground right behind the barrier

function shape(x: number, z: number, h: number, d: number, circuit: BuiltCircuit3D): number {
  const { minY } = computeCircuitMetrics(circuit), [mx, mz] = mapFrame(circuit).toMap(x, z);
  const land = h + (minY + STREET - h) * smooth(18, 60, d);
  return minY - 9 + (land - minY + 9) * smooth(1, 8, shoreDistance(mx, mz));
}

// Lawns and streets, painted into the ground map
const LAWNS: XZ[][] = [
  [[-528, -160], [-440, -112], [-470, 30], [-600, 172], [-694, 108]], // the Padang
  [[-430, -90], [-392, -75], [-425, 170], [-475, 185], [-560, 240], [-540, 170], [-462, 40]], // waterfront park
  [[-420, -240], [-365, -295], [-318, -255], [-330, -190], [-375, -170]], // memorial park
  [[-690, -240], [-610, -260], [-560, -210], [-620, -120], [-670, -110]], // cathedral green
  [[520, 590], [1000, 780], [1100, 900], [1000, 1120], [650, 1200], [430, 1160], [540, 760]], // gardens
  [[390, -45], [500, -45], [545, 0], [540, 95], [430, 90], [380, 90]], [[545, -330], [628, -345], [634, -240], [590, -110], [575, -200]],
  [[320, 228], [735, 236], [760, 90], [738, -80], [722, -250], [735, -80], [750, 90], [718, 230]], [[180, 140], [335, 140], [345, 222], [260, 222]],
  [[905, -500], [1100, -650], [1500, 0], [1300, 280], [1115, 60], [990, -260]],
  [[-1150, -560], [-1010, -640], [-960, -520], [-1040, -380], [-1160, -420]],
];
const STREETS: Array<[width: number, ...path: XZ[]]> = [
  [18, [-1140, 330], [-1000, 185], [-900, 0], [-790, -170], [-560, -560], [-250, -1100]], [16, [-1140, -10], [-1010, -210], [-890, -430], [-650, -830], [-500, -1200]],
  [16, [-1200, -240], [-900, -420], [-700, -300], [-560, -225], [-430, -250]], [16, [-960, -760], [-660, -560], [-395, -330]], [18, [-430, -330], [-300, -520], [40, -1100]],
  [20, [-350, -300], [-230, -470], [-60, -700], [300, -1250]], [18, [500, -440], [330, -400], [250, -640], [90, -760], [-300, -1100]], [16, [330, -400], [335, -60]],
  [16, [-190, -260], [-110, -380], [90, -385], [330, -395]], [16, [335, 120], [335, 235]], [18, [338, 530], [410, 690], [380, 850], [180, 1080], [0, 1260], [-200, 1420]],
  [18, [-480, 450], [-535, 620], [-560, 760], [-640, 980], [-820, 1300], [-1000, 1700]], [14, [-540, 460], [-720, 590], [-870, 600], [-1080, 440]],
  [14, [-740, 600], [-745, 760], [-860, 1020], [-960, 1300]], [14, [-930, 560], [-950, 800], [-1080, 1100], [-1200, 1300]], [16, [-1200, 720], [-960, 780], [-740, 760], [-560, 750]],
  [16, [-1250, 960], [-860, 1020], [-640, 980]], [18, [-640, 980], [-560, 1080], [-300, 1240], [-60, 1160], [130, 1230]], [14, [-700, 260], [-760, 330], [-700, 420]],
  [22, [1000, -760], [1200, -400], [1500, 100]],
];
/** x, z, width, depth, height, degrees, kind, tint. */
const TOWERS: Array<[number, number, number, number, number, number, number?, string?]> = [
  // Financial district
  [-800, 584, 40, 40, 278, 45, 2, "#a9b6bd"], [-770, 560, 34, 34, 160, 45, 2, "#a9b6bd"], [-792, 650, 38, 34, 280, 20, 1, "#cfd3d4"], [-835, 690, 30, 30, 210, 20, 1, "#cfd3d4"],
  [-806, 816, 42, 42, 276, 0, 0, "#8a8f98"], [-900, 742, 40, 42, 280, 10, 1, "#d9dcd8"], [-684, 656, 42, 42, 190, 45, 1, "#d8d4c8"], [-692, 718, 46, 30, 152, 0, 0, "#7fa3b8"],
  [-615, 540, 32, 32, 200, 40, 3, "#d5cfc0"], [-646, 566, 30, 30, 132, 40, 1, "#d8d2c4"], [-586, 618, 38, 36, 92, 15, 3, "#d6d2c8"], [-600, 664, 32, 38, 60, 15, 3, "#cfc9bd"],
  [-600, 842, 50, 42, 245, 8, 0, "#6d93ab"], [-548, 800, 36, 34, 122, 5, 0, "#8fb0bb"], [-660, 784, 60, 34, 84, 0, 3], [-783, 957, 36, 40, 110, 20, 1], [-716, 930, 34, 34, 130, 20, 3],
  [-660, 1010, 44, 40, 245, 30, 0, "#7597a8"], [-710, 1085, 40, 40, 195, 30, 4, "#86a08f"], [-585, 1035, 40, 40, 210, 20, 5, "#c9d2d6"], [-560, 1290, 48, 44, 229, 30, 4, "#7fa3b8"], [-620, 1340, 44, 44, 220, 30, 0, "#7fa3b8"],
  [-452, 1150, 48, 46, 192, 30, 0, "#6f8fa8"], [-400, 1225, 50, 46, 245, 30, 0, "#5f7b94"], [-330, 1285, 50, 46, 239, 30, 2, "#5f7b94"], [-240, 1330, 40, 40, 225, 30, 3], [-160, 1390, 42, 42, 225, 30, 3],
  [-930, 812, 44, 48, 172, 10, 3], [-909, 880, 40, 46, 146, 10, 2], [-1016, 913, 48, 46, 220, 15, 0], [-985, 617, 46, 40, 198, 25, 3, "#cbbfa8"], [-1107, 604, 36, 34, 177, 20, 2], [-1150, 560, 46, 46, 118, 20, 5],
  [-803, 1026, 48, 44, 159, 15, 3, "#bfa47e"], [-929, 1046, 42, 38, 96, 15, 1], [-998, 1119, 28, 28, 104, 15, 5], [-860, 1200, 44, 40, 180, 20, 4], [-740, 1220, 44, 40, 150, 25, 1], [-940, 1290, 60, 40, 110, 20, 3],
  // Marina Centre
  [264, -214, 46, 46, 205, 0, 0, "#8d9ba5"], [262, -302, 48, 40, 158, 0, 1, "#cdc6b8"], [90, -306, 84, 26, 112, 0, 3, "#d9cfbd"], [78, -183, 42, 42, 135, 45, 1, "#e0d6c4"],
  [232, 24, 74, 20, 112, 0, 3, "#d8ccb6"], [22, 22, 72, 20, 80, 35, 3, "#d2c0a4"], [-42, -62, 74, 20, 80, 35, 3, "#d9cdb8"],
  [50, -524, 44, 40, 181, 20, 1, "#d6cdbb"], [122, -552, 44, 40, 181, 0, 1, "#d6cdbb"], [188, -506, 44, 40, 181, -20, 1, "#d6cdbb"], [206, -438, 44, 40, 181, 10, 1, "#d6cdbb"], [-6, -440, 40, 36, 76, 20, 1, "#d6cdbb"],
  // Beach Road and the civic district
  [-200, -505, 56, 26, 218, 58, 4, "#7fa0ab"], [-226, -428, 50, 24, 190, 58, 4, "#7fa0ab"], [-515, -300, 44, 44, 226, 0, 5, "#dcd7ca"], [-440, -372, 60, 26, 100, 58, 3, "#dcd7ca"], [-480, -420, 60, 26, 100, 58, 3, "#dcd7ca"],
  [-581, -600, 50, 24, 96, 30, 3], [-616, -650, 44, 24, 82, 30, 1], [-918, -156, 40, 30, 84, 30, 1], [-895, -225, 44, 24, 70, 30, 3], [-790, -215, 40, 28, 92, 30, 3], [-403, -780, 80, 50, 92, 30, 0], [-672, -647, 40, 40, 67, 30, 1],
  [-300, -580, 50, 40, 40, 58, 3], [-60, -640, 40, 36, 190, 30, 2], [30, -690, 46, 40, 160, 30, 0], [-130, -720, 36, 36, 120, 30, 3],
];
/** Malls, halls and other low blocks: outline, height, look, tint, share of lit windows. */
const LOW_BLOCKS: Array<[XZ[], number, TowerLook, string, number]> = [
  [[[-186, -118], [-60, -58], [18, -28], [126, 26], [126, 82], [40, 84], [-86, 62], [-196, -18]], 19, "bands", "#d6cfc2", 0.5],
  [[[-262, -98], [-218, -212], [-182, -204], [-150, -170], [-200, -52]], 38, "glass", "#8fa9b5", 0.5],
  [[[-90, -330], [-20, -400], [58, -330], [-10, -232], [-60, -210]], 40, "grid", "#cfc6b6", 0.3],
  [[[-20, -470], [20, -560], [200, -570], [250, -480], [220, -410], [180, -470], [60, -480]], 20, "grid", "#d3cab9", 0.6],
  [[[150, -360], [320, -350], [318, -130], [160, -130]], 17, "bands", "#cbbfae", 0.6],
  [[[-600, -420], [-470, -450], [-405, -370], [-470, -270], [-570, -290]], 30, "bands", "#d9d3c6", 0.5],
  [[[-450, 545], [-425, 465], [-400, 470], [-440, 620], [-470, 610]], 9, "glass", "#a8bdc4", 0.9],
  [[[-770, 330], [-730, 300], [-690, 380], [-715, 425], [-760, 410]], 14, "stone", "#eee9dc", 0.5],
  [[[-840, -60], [-740, -40], [-790, 90], [-880, 70]], 32, "grid", "#cfc8b8", 0.3],
  [[[430, 40], [470, -20], [515, -10], [480, 78]], 14, "bands", "#d8d3c8", 0.5],
];
/** Infill blocks: outline, street angle, lot pitch, height range. */
const DISTRICTS: Array<[XZ[], number, number, number, number]> = [
  [[[-1250, 640], [-960, 560], [-760, 560], [-600, 760], [-700, 1350], [-1250, 1500]], 15, 62, 22, 130], [[[-1100, 180], [-990, 250], [-985, 560], [-1250, 600], [-1250, 150]], 15, 44, 9, 16],
  [[[-1250, -900], [-560, -1200], [-300, -760], [-560, -540], [-900, -60], [-1000, 60], [-1250, 0]], 58, 58, 12, 48], [[[-560, -540], [-300, -900], [150, -1200], [520, -1000], [420, -640], [-60, -590], [-250, -420], [-400, -330]], 58, 60, 14, 90],
  [[[-560, 1080], [-200, 1200], [150, 1130], [300, 1300], [100, 1700], [-700, 1700]], 30, 74, 40, 190], [[[950, -640], [1500, -900], [1900, 200], [1500, 200]], 25, 80, 20, 60],
  [[[-1250, -1500], [650, -1500], [650, -1000], [-1250, -900]], 40, 84, 14, 70], [[[-1900, -800], [-1250, -800], [-1250, 1500], [-1900, 1500]], 20, 84, 14, 80],
];
/** Avenue trees: kind, spacing, size, path. */
const AVENUES: Array<["palm" | "broadleaf", number, number, XZ[]]> = [
  ["palm", 11, 1.15, [[-420, 182], [-345, 189]]], ["palm", 10, 1.2, [[-180, 196], [-92, 202], [-64, 222]]], ["palm", 11, 1.2, [[262, 226], [400, 230], [598, 240], [690, 243]]],
  ["palm", 11, 1.2, [[735, 210], [768, 160], [773, 95], [754, -100], [732, -250], [712, -400]]], ["broadleaf", 14, 1.6, [[-445, -100], [-488, 28], [-606, 184]]], ["broadleaf", 15, 1.7, [[-428, -60], [-450, 60], [-500, 176]]],
  ["palm", 10, 1.2, [[190, 450], [330, 503], [420, 524], [540, 574]]], ["palm", 11, 1.2, [[24, 760], [58, 700], [104, 655]]], ["palm", 11, 1.2, [[-42, 880], [-112, 950], [-132, 1006]]], ["broadleaf", 15, 1.5, [[395, -100], [395, -300]]],
  ["broadleaf", 14, 1.5, [[-10, 88], [120, 97], [320, 100]]], ["broadleaf", 14, 1.5, [[130, -58], [300, -45], [490, -38]]], ["broadleaf", 13, 1.5, [[-70, -88], [60, -62]]], ["broadleaf", 13, 1.4, [[-560, -205], [-650, -110], [-690, -30]]],
  ["broadleaf", 13, 1.5, [[600, -320], [612, -200], [600, -60], [560, 20]]], ["broadleaf", 14, 1.4, [[-440, -240], [-380, -310], [-310, -260], [-320, -180]]],
];

/** LED band colours for the tall towers. */
const LED = ["#ff3d9a", "#27c9ff", "#7cff7a", "#ffb02e", "#9a7bff", "#ff5a3c"];

const inPlan = (plan: XZ[], x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = plan.length - 1; i < plan.length; j = i++) {
    const [ax, az] = plan[j], [bx, bz] = plan[i];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
  }
  return inside;
};
const rad = (deg: number) => (deg * Math.PI) / 180;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Surface through rows of points; used for every curved shell. */
function loft(rows: THREE.Vector3[][], closed = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], m = rows[0].length, cols = closed ? m + 1 : m;
  rows.forEach((row, i) => { for (let j = 0; j < cols; j++) { const p = row[j % m]; pos.push(p.x, p.y, p.z); uv.push(j / (cols - 1), i / (rows.length - 1)); } });
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
/** Straight bar between two points. */
function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, r2 = r, sides = 6): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length();
  return new THREE.CylinderGeometry(r2, r, len, sides, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const standard = (color: number, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
/** Night walls keep only 30% of their colour, so beige and grey walls go muddy brown. Pale neutrals get cool tones instead. */
const NIGHT_TONES = ["#5f8fae", "#6fae98", "#8a94cc", "#5fb0bf", "#94bcc8", "#7088b8"];
const nightTone = (hex: string | undefined, key: number): string => {
  const hsl = { h: 0, s: 0, l: 0 };
  if (hex) new THREE.Color(hex).getHSL(hsl);
  return !hex || (hsl.s < 0.2 && hsl.l > 0.6) ? NIGHT_TONES[Math.abs(Math.round(key)) % NIGHT_TONES.length] : hex;
};

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, group, arch, seaY, rand, keep, instance, facing } = kit;
  const map = mapFrame(circuit), street = seaY + 3 + STREET;
  const V = (x: number, y: number, z: number) => { const [a, b] = map.toWorld(x, z); return v3(a, y, b); };
  const plan = (p: XZ[]): Plan => p.map(([x, z]) => map.toWorld(x, z));
  const boxAt = (x: number, z: number, w: number, d: number, deg = 0) => planBox(...map.toWorld(x, z), w, d, rad(deg) - map.turn);
  const dirWorld = ([x, z]: XZ): XZ => { const a = map.toWorld(0, 0), b = map.toWorld(x, z); return [b[0] - a[0], b[1] - a[1]]; };
  const uNight = { value: 0 }, onNight: Array<(night: number) => void> = [], towers = createTowers();
  const fine = densifyCircuit(circuit, 3), fineSides = computeTrackside(fine, true), frames = fine.frames, n = frames.length;
  const trackDistance = (x: number, z: number) => { let best = Infinity; for (const f of circuit.frames) best = Math.min(best, (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2); return Math.sqrt(best); };
  const nearest = (x: number, z: number) => { let best = 0, bd = Infinity; frames.forEach((f, i) => { const d = (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2; if (d < bd) { bd = d; best = i; } }); return best; };
  const shoreAt = (x: number, z: number) => shoreDistance(...map.toMap(x, z));
  const claimPlan = (p: Plan, margin = 6) => {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    for (let x = Math.min(...xs) - margin; x <= Math.max(...xs) + margin; x += 8) for (let z = Math.min(...zs) - margin; z <= Math.max(...zs) + margin; z += 8)
      if (inPlan(p, x, z) || p.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < margin * margin)) kit.claim(x, z, 0);
  };
  const block = (p: Plan, y0: number, y1: number, look: TowerLook, o = {}) => { towers.volume(p, y0, y1, look, o); claimPlan(p); };
  const lights: Array<{ p: THREE.Vector3; color: string; size: number }> = []; // mirrored in the water

  // --- Shared materials; small parts are collected and merged per material ---
  /** Away from the track the night is dark: these surfaces lose most of the key light. */
  const std = (...args: Parameters<typeof standard>) => {
    const m = standard(...args), day = m.color.clone();
    onNight.push((k) => m.color.copy(day).multiplyScalar(k === 1 ? 0.34 : 1));
    return m;
  };
  const white = std(0xe6e6e2, 0.55), steel = std(0x9aa1a6, 0.45, 0.6), concrete = std(0xaaa8a2, 0.9), dark = std(0x2a2e33, 0.7), whiteTwo = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide });
  /** White stone under its own floodlights. */
  const column = std(0xe6e6e2, 0.7, 0, { emissive: 0xffe6c4, emissiveIntensity: 0 });
  onNight.push((k) => { column.emissiveIntensity = k * 0.22; });
  /** Plain by day, a light source at night. */
  const lamp = (day: string, night: string, gain: number) => {
    const m = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide }), off = new THREE.Color(day), on = new THREE.Color(night).multiplyScalar(gain);
    onNight.push((k) => m.color.copy(k ? on : off));
    return m;
  };
  const flood = lamp("#d8dcde", "#f4f8ff", 6), warm = lamp("#c9c4b8", "#ffc27a", 2.2), violet = lamp("#c8cbd0", "#6a5cff", 3), cool = lamp("#d5d8da", "#bfe0ff", 2);
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow = true) => {
    if (parts.length === 0) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = mesh.receiveShadow = shadow;
    arch.add(mesh);
  };
  const whites: THREE.BufferGeometry[] = [], steels: THREE.BufferGeometry[] = [], concretes: THREE.BufferGeometry[] = [], warms: THREE.BufferGeometry[] = [], cools: THREE.BufferGeometry[] = [];

  let groundPaint: CanvasRenderingContext2D | null = null, paintLap: (lawnAt: (frame: number, side: number) => boolean) => void = () => {};
  /** Street lamps: post, warm head, and the pool of light it throws on the ground. */
  const posts: THREE.BufferGeometry[] = [], pools: THREE.Matrix4[] = [];
  const lampPost = (x: number, y: number, z: number, high = 4.2) => {
    posts.push(new THREE.CylinderGeometry(0.06, 0.09, high, 5, 1, true).translate(x, y + high / 2, z));
    warms.push(new THREE.SphereGeometry(0.28, 6, 4).translate(x, y + high + 0.1, z));
    pools.push(new THREE.Matrix4().makeScale(high * 1.7, 1, high * 1.7).setPosition(x, y + 0.05, z));
  };
  const floorMat = buildGround();
  buildQuay(floorMat);
  buildPits();
  buildRiverDecks();
  buildFloodlights();
  buildColonial();
  buildBridges();
  buildWheel();
  buildHotel();
  buildLotus();
  buildDomes();
  buildFloat();
  buildGardens();
  buildCity();
  buildGreenery();
  buildPools();
  add(whites, white); add(steels, steel); add(concretes, concrete); add(warms, warm, false); add(cools, cool, false);
  towers.flush(arch);
  buildReflections();

  // One mesh with painted lawns, streets and paving takes the place of the generic terrain
  function buildGround() {
    const M = { x: -1300, z: -1100, size: 2600 }, px = 2048, texs: THREE.Texture[] = [];
    const mask = keep(makeCanvasTex(px, px, (ctx) => {
      const k = px / M.size;
      groundPaint = ctx;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, px, px);
      ctx.setTransform(k, 0, 0, k, -M.x * k, -M.z * k); ctx.lineJoin = ctx.lineCap = "round";
      const path = (p: XZ[]) => { ctx.beginPath(); p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); };
      for (const p of LAWNS) { path(p); ctx.closePath(); ctx.fillStyle = "#f00"; ctx.fill(); }
      // Half green is the pavement along a street, full green its asphalt; blue comes last, from paintLap
      for (const [w, ...p] of STREETS) { path(p); ctx.strokeStyle = "#006000"; ctx.lineWidth = w + 9; ctx.stroke(); ctx.strokeStyle = "#0f0"; ctx.lineWidth = w; ctx.stroke(); }
    }));
    if (mask) mask.colorSpace = THREE.NoColorSpace;
    const [ox, oz] = map.toMap(0, 0), toMask = new THREE.Vector4(Math.cos(map.turn) / M.size, Math.sin(map.turn) / M.size, (ox - M.x) / M.size, (oz - M.z) / M.size);
    const mat = surfaceMaterial("marina-floor", { ...groundUniforms(sc, texs), tMask: { value: mask }, uNight, uMask: { value: toMask } }, [], /* glsl */ `
      vec2 mp = vec2(dot(vWPos.xz, uMask.xy) + uMask.z, dot(vWPos.xz, vec2(-uMask.y, uMask.x)) + uMask.w);
      // B-spline sampling: plain bilinear shows the mask's 1.3 m pixels as saw teeth along every edge
      vec2 mt = vec2(mp.x, 1.0 - mp.y) * 2048.0 - 0.5, mi = floor(mt), f1 = mt - mi, f2 = f1 * f1, f3 = f2 * f1;
      vec2 w0 = (1.0 - f1) * (1.0 - f1) * (1.0 - f1) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, gA = w0 + w1, gB = 1.0 - gA;
      vec2 pA = (mi - 0.5 + w1 / gA) / 2048.0, pB = (mi + 1.5 + w3 / gB) / 2048.0;
      vec3 mk = gA.y * (gA.x * texture2D(tMask, pA).rgb + gB.x * texture2D(tMask, vec2(pB.x, pA.y)).rgb) + gB.y * (gA.x * texture2D(tMask, vec2(pA.x, pB.y)).rgb + gB.x * texture2D(tMask, pB).rgb);
      if (mp.x < 0.0 || mp.x > 1.0 || mp.y < 0.0 || mp.y > 1.0) mk = vec3(0.0);
      float asph = texture2D(tAsphalt, vWPos.xz / 2.7).r, gr = texture2D(tGravel, vWPos.xz / 3.0).r, big = fbm2(vWPos.xz * 0.03);
      // Behind the barriers: a strip of asphalt, a granite edge, then paving or lawn, all of it parallel to the track
      float back = mk.b * ${BACK_M}.0, fw = clamp(fwidth(back), 0.04, 1.5), strip = 1.0 - smoothstep(${APRON_M} - fw, ${APRON_M} + fw, back), open = smoothstep(${APRON_M} + 0.5 - fw, ${APRON_M} + 0.5 + fw, back);
      float grass = smoothstep(0.42, 0.58, mk.r) * open, road = max(smoothstep(0.55, 0.8, mk.g) * open, strip), kerb = max(smoothstep(0.12, 0.26, mk.g) * open, 1.0 - strip - open);
      // Granite paving with joints
      vec2 pv = vWPos.xz / 1.2, pj = abs(fract(pv) - 0.5), pw = fwidth(pv);
      float nearBy = 1.0 - smoothstep(0.1, 0.5, max(pw.x, pw.y)), joint = (1.0 - smoothstep(0.02, 0.05, 0.5 - max(pj.x, pj.y))) * nearBy;
      col = mix(vec3(0.2, 0.2, 0.196), vec3(0.235, 0.233, 0.226), big) * (0.8 + 0.35 * asph) * (1.0 + 0.12 * (hash21(floor(pv)) - 0.5) * nearBy) * (1.0 - 0.18 * joint);
      col = mix(col, vec3(0.33, 0.33, 0.315) * (0.8 + 0.3 * asph), kerb);
      col = mix(col, vec3(0.1, 0.102, 0.108) * (0.65 + 0.7 * asph) * (0.85 + 0.3 * big), road);
      float mow = smoothstep(-0.2, 0.2, sin((vWPos.x * 0.5 - vWPos.z * 0.86) * 0.5));
      col = mix(col, mix(vec3(0.085, 0.16, 0.035), vec3(0.15, 0.225, 0.055), 0.6 * big + 0.25 * mow) * (0.5 + 0.95 * gr), grass);
      bump = asph * 0.006 * (1.0 - smoothstep(10.0, 50.0, dist));
      rough = mix(0.9, 0.98, grass);
      // A calm neutral night; the floodlights spill over the barrier and fade within a few metres. Warm pools lie under the lamp posts only
      floorGlow = col * uNight * (vec3(0.85, 0.9, 1.0) * 0.2 * (1.0 - grass * 0.7) * (0.6 + 1.2 * road * open) + vec3(1.0, 0.97, 0.92) * ${SPILL} * exp(-back / 5.0));
      // Suburbs to the horizon: scattered lights near by, a dim glow further out
      vec2 sc = vWPos.xz / 26.0, sf = fract(sc) - 0.5; float town = smoothstep(0.35, 0.65, fbm2(vWPos.xz * 0.0016)), sw = max(fwidth(sc.x), fwidth(sc.y));
      floorGlow += vec3(0.8, 0.86, 1.0) * uNight * town * mix(step(0.6, hash21(floor(sc))) * exp(-dot(sf, sf) * 90.0) * 1.6, 0.05, smoothstep(0.1, 0.5, sw)) * smoothstep(1100.0, 1500.0, length(vWPos.xz));
      col *= mix(1.0, 0.2, smoothstep(0.5, 1.0, uNight));
    `, ["uNight"]);
    const compile = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, renderer) => {
      compile.call(mat, sh, renderer);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tMask; uniform vec4 uMask; vec3 floorGlow = vec3(0.0);")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += floorGlow;");
    };
    texs.forEach(keep);

    /** Metres behind the nearest barrier in the blue channel. A distance blends smoothly between mask pixels, a painted band shows them as waves. */
    paintLap = (lawnAt) => {
      const ctx = groundPaint;
      if (!mask || !ctx) return;
      const img = ctx.getImageData(0, 0, px, px), k = px / M.size, field = new Float32Array(px * px).fill(BACK_M), owner = new Int32Array(px * px).fill(-1), at = frames.map((f) => map.toMap(f.pos[0], f.pos[2]));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, [ax, az] = at[i], tx = at[j][0] - ax, tz = at[j][1] - az, len2 = tx * tx + tz * tz, reach = Math.max(fineSides[0].edge[i], fineSides[1].edge[i]) + BACK_M;
        const [u0, u1, v0, v1] = [ax - reach - M.x, ax + reach - M.x, az - reach - M.z, az + reach - M.z].map((v) => Math.min(px, Math.max(0, Math.round(v * k))));
        for (let v = v0; v < v1; v++) for (let u = u0; u < u1; u++) {
          const dx = (u + 0.5) / k + M.x - ax, dz = (v + 0.5) / k + M.z - az, t = Math.min(1, Math.max(0, (dx * tx + dz * tz) / len2)), side = dz * tx - dx * tz > 0 ? 1 : 0, edge = fineSides[side].edge;
          const d = Math.hypot(dx - tx * t, dz - tz * t) - edge[i] - (edge[j] - edge[i]) * t, p = v * px + u;
          if (d < field[p]) { field[p] = d; owner[p] = i * 2 + side; }
        }
      }
      for (let p = 0; p < px * px; p++) {
        img.data[p * 4 + 2] = (Math.max(0, field[p]) / BACK_M) * 255;
        if (owner[p] >= 0 && field[p] < LAWN_M && img.data[p * 4 + 1] < 40 && lawnAt(owner[p] >> 1, owner[p] & 1)) img.data[p * 4] = 255;
      }
      ctx.putImageData(img, 0, 0);
      mask.needsUpdate = true;
    };

    const { bounds } = circuit;
    const axis = (lo: number, hi: number) => {
      const out: number[] = [];
      for (let v = lo - 60; v <= hi + 60; v += 9) out.push(v);
      for (let v = out[out.length - 1], step = 12; v < 9000; step = Math.min(step * 1.16, 1500)) { v += step; out.push(v); }
      for (let v = out[0], step = 12; v > -9000; step = Math.min(step * 1.16, 1500)) { v -= step; out.unshift(v); }
      return out;
    };
    const xs = axis(bounds.minX, bounds.maxX), zs = axis(bounds.minZ, bounds.maxZ), nx = xs.length, pos = new Float32Array(nx * zs.length * 3), shore = new Float32Array(nx * zs.length), idx: number[] = [];
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const v = j * nx + i, s = shore[v] = shoreAt(x, z);
      pos.set([x, trackDistance(x, z) < 80 ? kit.ground(x, z).h : seaY - 6 + (street - seaY + 6) * smooth(1, 8, s), z], v * 3);
    }));
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const v = j * nx + i;
      if (Math.max(shore[v], shore[v + 1], shore[v + nx], shore[v + nx + 1]) > -4) idx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const floor = new THREE.Mesh(geo, mat), terrain = group.children.find((o) => o instanceof THREE.Mesh && o.geometry.getAttribute("aFar"));
    floor.receiveShadow = true;
    if (terrain) terrain.visible = false;
    group.add(floor);

    // Keep props off the water, the streets and the playing field
    for (let x = bounds.minX - 250; x < bounds.maxX + 250; x += 9) for (let z = bounds.minZ - 250; z < bounds.maxZ + 250; z += 9) if (shoreAt(x, z) < 7) kit.claim(x, z, 0);
    for (const [w, ...p] of STREETS) for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t <= len; t += 8) kit.claim(...map.toWorld(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len), w / 2 + 3);
    }
    claimPlan(plan(LAWNS[0]), 2);
    return mat;
  }

  // Paved promenade along the whole waterline, with a wall down to the water and lamp posts
  function buildQuay(paving: THREE.Material) {
    const m = WATER.length, y = street + 0.12, foot: THREE.Vector3[] = [], lip: THREE.Vector3[] = [], top: THREE.Vector3[] = [], inner: THREE.Vector3[] = [], back: THREE.Vector3[] = [];
    const orient = Math.sign(WATER.reduce((s, p, i) => { const q = WATER[(i + 1) % m]; return s + p[0] * q[1] - q[0] * p[1]; }, 0));
    for (let i = 0; i <= m; i++) {
      const p = WATER[i % m], a = WATER[(i + m - 1) % m], b = WATER[(i + 1) % m];
      const e1 = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize(), e2 = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
      const nrm = new THREE.Vector2(e1.y + e2.y, -(e1.x + e2.x)).normalize().multiplyScalar(orient), k = 1 / Math.max(0.55, (nrm.x * e1.y - nrm.y * e1.x) * orient);
      const at = (w: number, h: number) => V(p[0] + nrm.x * w * k, h, p[1] + nrm.y * w * k);
      foot.push(at(0, seaY - 3)); lip.push(at(0, y + 0.35)); top.push(at(0.7, y + 0.35)); inner.push(at(0.7, y)); back.push(at(17, y - 0.02));
      const len = Math.hypot(b[0] - p[0], b[1] - p[1]);
      for (let t = 9; i < m && t < len; t += 18) {
        const x = p[0] + e2.x * t, z = p[1] + e2.y * t, [wx, wz] = map.toWorld(x + e2.y * orient * 2.2, z - e2.x * orient * 2.2);
        if (Math.abs(x) > 1000 || z < -700 || z > 1250 || trackDistance(wx, wz) < 14) continue;
        lampPost(wx, y, wz);
        lights.push({ p: v3(wx, y + 4.2, wz), color: "#ffc68a", size: 1.1 });
      }
    }
    // Where the lap follows the shore the walk ends behind the barrier instead of running on across the road
    const pastBarrier = (p: THREE.Vector3) => {
      const i = nearest(p.x, p.z), f = frames[i], dx = p.x - f.pos[0], dz = p.z - f.pos[2];
      return Math.hypot(dx, dz) - fineSides[dx * f.right[0] + dz * f.right[2] > 0 ? 1 : 0].edge[i];
    };
    const inner2: THREE.Vector3[] = [], back2: THREE.Vector3[] = [];
    for (let i = 0; i < m; i++) {
      const parts = Math.max(1, Math.round(inner[i].distanceTo(inner[i + 1]) / 4));
      for (let k = i ? 1 : 0; k <= parts; k++) {
        const a = inner[i].clone().lerp(inner[i + 1], k / parts), b = back[i].clone().lerp(back[i + 1], k / parts), full = a.distanceTo(b);
        if (trackDistance(a.x, a.z) < 50) { let w = 0; while (w < full && pastBarrier(a.clone().lerp(b, w / full)) > 0.6) w += 0.5; b.lerpVectors(a, b, Math.min(1, w / full)); }
        inner2.push(a); back2.push(b);
      }
    }
    const strip = (a: THREE.Vector3[], b: THREE.Vector3[]) => loft(orient > 0 ? [b, a] : [a, b]);
    const wall = new THREE.Mesh(mergeGeometries([strip(foot, lip), strip(lip, top), strip(top, inner)]), std(0x9b978d, 0.9, 0, { side: THREE.DoubleSide })), walk = new THREE.Mesh(strip(inner2, back2), paving);
    wall.receiveShadow = walk.receiveShadow = true;
    group.add(wall, walk);
  }

  /** Posts in one mesh, and their light as one multiplying layer over the ground. */
  function buildPools() {
    add(posts, dark, false);
    const soft = keep(makeCanvasTex(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, `rgb(${Array(3).fill(Math.round(255 * (1 - (k / 8) ** 2) ** 2)).join()})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    }));
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: soft, color: new THREE.Color(3.4, 2.4, 1.3), fog: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    }), pools.length);
    pools.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.renderOrder = 1;
    onNight.push((k) => { mesh.visible = k === 1; });
    arch.add(mesh);
  }

  // Parapets, deck and piers where the lap crosses the river
  function buildRiverDecks() {
    const over = frames.map((f) => shoreAt(f.pos[0], f.pos[2]));
    const shell = extrudeDualWallProfile(fine, { left: fineSides[0].edge, right: fineSides[1].edge }, [[0, 0, 0], [2.4, 0, 0.3], [2.4, 1, 0.5], [2.8, 1, 0.6], [2.8, -1.7, 0.9], [-9, -1.7, 1]], { uvScaleM: 4, mask: (i) => over[i] < 14 }).toNonIndexed();
    shell.computeVertexNormals();
    const deck = new THREE.Mesh(shell, std(0xb9b4a8, 0.85, 0, { side: THREE.DoubleSide }));
    deck.castShadow = deck.receiveShadow = true;
    arch.add(deck);
    for (let i = 0; i < n; i += 6) {
      const f = frames[i];
      if (over[i] < -8) concretes.push(makeBox(17, 9, 2.4).applyMatrix4(facing(f.pos[0], f.pos[1] - 6, f.pos[2], f.tangent[0], f.tangent[2])));
    }
  }

  // Pit building: garages, two glazed floors with terraces and a canopy, one 12 m piece after another along the pit lane
  function buildPits() {
    const pit = circuit.pitLanePoints, run = [0], modules: THREE.Matrix4[] = [];
    pit.forEach((p, i) => { if (i) run.push(run[i - 1] + Math.hypot(p[0] - pit[i - 1][0], p[2] - pit[i - 1][2])); });
    const length = run[run.length - 1], point = (s: number) => { const i = Math.max(1, run.findIndex((r) => r >= s)), t = (s - run[i - 1]) / Math.max(0.01, run[i] - run[i - 1]); return v3(...pit[i - 1]).lerp(v3(...pit[i]), t); };
    for (let s = length * 0.28; s < length * 0.76 && modules.length < 24; s += 12) {
      const a = point(s - 6), b = point(s + 6), mid = a.clone().lerp(b, 0.5), dir = b.sub(a), f = frames[nearest(mid.x, mid.z)], away = v3(-dir.z, 0, dir.x).normalize();
      if ((mid.x - f.pos[0]) * away.x + (mid.z - f.pos[2]) * away.z < 0) away.negate();
      mid.addScaledVector(away, 15.5);
      if (kit.clear(mid.x, mid.z, 6, 11)) modules.push(facing(mid.x, mid.y, mid.z, -away.x, -away.z, dir.length() / 12 + 0.01));
    }
    if (!modules.length) return;
    for (const m of modules) kit.claim(m.elements[12], m.elements[14], 14);
    // Four garages and, above them, 48 m of lounge with guests at the glass; our own colours, no team's
    const inside = keep(makeCanvasTex(2048, 512, (ctx) => {
      const box = (c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
      const guest = (x: number, y: number, k: number, c: string) => { box(c, x - 7 * k, y - 62 * k, 14 * k, 62 * k); ctx.beginPath(); ctx.arc(x, y - 70 * k, 7 * k, 0, 7); ctx.fill(); };
      box("#5a4a38", 0, 0, 2048, 256); box("#ffe3b4", 0, 26, 2048, 10); box("#c9a26c", 0, 60, 2048, 120); box("#8a6a48", 0, 180, 2048, 76);
      for (let x = 30; x < 2048; x += 75 + rand() * 60) box(rand() > 0.5 ? "#fff0cf" : "#6e5138", x, 74, 22 + rand() * 40, 62);
      for (let x = 12; x < 2048; x += 10 + rand() * 46) guest(x, 256, 1.5 + rand() * 0.35, ["#1c1f26", "#3a3f4a", "#56493d", "#7d8288", "#2a3550"][Math.floor(rand() * 5)]);
      for (let x = 0; x < 2048; x += 85) box("#23282d", x, 0, 5, 256);
      ["#1f63c4", "#12a08f", "#d8752a", "#8d97a3"].forEach((c, i) => {
        const x = i * 512;
        box("#dfe5ea", x, 256, 512, 256); box("#ffffff", x, 274, 512, 12); box(c, x, 300, 512, 34); box("#aeb8c0", x, 470, 512, 42);
        for (let k = 0; k < 5; k++) { box("#39424c", x + 30 + k * 96, 392, 78, 82); box(k % 2 ? c : "#c4ccd2", x + 30 + k * 96, 384, 78, 10); box("#0e1620", x + 40 + k * 96, 344, 54, 32); box("#6fb8e8", x + 44 + k * 96, 348, 46, 24); }
        for (let k = 0; k < 5; k++) guest(x + 40 + rand() * 430, 500, 1.5, k % 2 ? c : "#22262c");
        box("#2b3138", x, 256, 10, 256); box("#2b3138", x + 502, 256, 10, 256);
      });
    }, true));
    const pane = (y: number, h: number, z: number, u: number, v: number) => { const g = new THREE.PlaneGeometry(12, h).translate(0, y + h / 2, z), a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u + a.getX(i) * 0.25, v + a.getY(i) * 0.5); return g; };
    const shell = [
      makeBox(12, 14, 0.4, 0, 7, -6), makeBox(12, 3, 13, 0, -1.55, 0), makeBox(0.5, 4.4, 7, 6, 2.2, 3), makeBox(12, 1.1, 0.4, 0, 4.95, 6.6),
      makeBox(0.3, 8.6, 0.3, -6, 9.7, 5.4), makeBox(0.3, 8.6, 0.3, 0, 9.7, 5.4), makeBox(12, 0.35, 15.5, 0, 14.6, 1.2, -0.05), makeBox(12, 0.1, 0.1, 0, 7, 8.1), makeBox(12, 0.1, 0.1, 0, 11.2, 7.1),
    ];
    const slabs = [makeBox(12, 0.5, 14.4, 0, 5.75, 1.1), makeBox(12, 0.5, 13.4, 0, 9.95, 0.6), makeBox(12, 0.7, 0.3, 0, 14.95, 8.9)], signs: THREE.BufferGeometry[] = [], panes: THREE.BufferGeometry[] = [];
    modules.forEach((m, i) => {
      panes.push(...[pane(0, 4.4, 2, i * 0.25, 0), pane(6, 3.7, 4.6, i * 0.25, 0.5), pane(10.2, 4.2, 3.6, i * 0.25 + 0.4, 0.5)].map((g) => g.applyMatrix4(m)));
      const sign = new THREE.PlaneGeometry(11.6, 0.9).translate(0, 4.95, 6.82), a = sign.attributes.uv;
      for (let k = 0; k < a.count; k++) a.setX(k, a.getX(k) * 0.25 + i * 0.25);
      signs.push(sign.applyMatrix4(m));
    });
    const lit = new THREE.MeshBasicMaterial({ map: inside });
    onNight.push((k) => { lit.color.setScalar(k ? 0.85 : 0.45); });
    add(panes, lit, false); add(signs, standard(0xffffff, 0.6, 0, { map: keep(makeHoardingTex()) }));
    instance(mergeGeometries(shell), standard(0xd4d8da, 0.6), modules, arch);
    instance(mergeGeometries(slabs), standard(0x1d6f66, 0.55), modules, arch);
  }

  /** Side of the lap the light rig stands on, and its distance from the middle of the road. */
  function rigAt(i: number): [side: 0 | 1, off: number] {
    const side = fineSides[1].gap[i] || fineSides[1].pit[i] > 0.05 ? 0 : 1;
    return [side, fineSides[side].wall[i] + 1.7];
  }

  // The light rig: one truss at 10 m along the whole lap, a projector every 4 m, a pylon every 32 m
  function buildFloodlights() {
    const spots: THREE.Vector3[] = [], aims: THREE.Vector3[] = [], modules: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], pylons: THREE.Matrix4[] = [];
    const at = (s: number) => {
      const u = (s / fine.totalLengthM) * n, i = Math.floor(u) % n, t = u % 1, f = frames[i], q = frames[(i + 1) % n];
      const [side] = rigAt(i), sign = side ? 1 : -1, wall = fineSides[side].wall, mix = (a: number, b: number) => a + (b - a) * t;
      const off = (mix(wall[i], wall[(i + 1) % n]) + 1.7) * sign, rx = mix(f.right[0], q.right[0]), rz = mix(f.right[2], q.right[2]);
      return { p: v3(mix(f.pos[0], q.pos[0]) + rx * off, mix(f.pos[1], q.pos[1]), mix(f.pos[2], q.pos[2]) + rz * off), side, inward: v3(-rx * sign, 0, -rz * sign).normalize(), gap: fineSides[side].gap[i] === 1 };
    };
    const count = Math.round(fine.totalLengthM / 4), step = fine.totalLengthM / count;
    for (let k = 0; k < count; k++) {
      const a = at(k * step), b = at((k + 1) * step), dir = b.p.clone().sub(a.p), len = dir.length();
      if (a.gap || b.gap || a.side !== b.side || len > 7 || len < 1) continue;
      const mid = a.p.clone().add(b.p).multiplyScalar(0.5), up = v3(0, 0, 0).crossVectors(a.inward, dir).normalize();
      if (up.y < 0) up.negate();
      const base = new THREE.Matrix4().makeBasis(a.inward, up, v3(0, 0, 0).crossVectors(a.inward, up)).setPosition(mid.x, mid.y + RIG_M, mid.z);
      modules.push(base.clone().scale(v3(1, 1, len / 4)));
      heads.push(base); spots.push(mid.clone().addScaledVector(a.inward, 0.85).setY(mid.y + RIG_M - 0.45)); aims.push(a.inward);
      if (k % 8 === 0) pylons.push(facing(mid.x - a.inward.x * 0.9, mid.y, mid.z - a.inward.z * 0.9, a.inward.x, a.inward.z));
    }
    // Triangular lattice: two chords below, one above, diagonals between
    const A = (z: number) => v3(-0.32, 0, z), B = (z: number) => v3(0.32, 0, z), T = (z: number) => v3(0, 0.55, z), truss = [A, B, T].map((f) => bar(f(-2), f(2), 0.045, 0.045, 4));
    for (let z = -2; z < 2; z++) for (const [p, q] of [[A(z), T(z + 0.5)], [T(z + 0.5), A(z + 1)], [B(z), T(z + 0.5)], [T(z + 0.5), B(z + 1)], [A(z), B(z + 1)]]) truss.push(bar(p, q, 0.022, 0.022, 3));
    const alu = standard(0xc3c8cc, 0.4, 0.7, { emissive: 0xdfe6f0, emissiveIntensity: 0 });
    const rig = new THREE.Group(); // the rig is the light source, so it throws no shadow
    arch.add(rig);
    instance(mergeGeometries([...truss, makeBox(0.42, 0.34, 0.62, 0.62, -0.3, 0), makeBox(0.06, 0.5, 0.06, 0.45, -0.05, 0)]), alu, modules, rig);
    instance(new THREE.PlaneGeometry(0.42, 0.62).rotateX(Math.PI / 2).rotateZ(0.7).translate(0.84, -0.42, 0), flood, heads, rig);
    flood.side = THREE.FrontSide; // from above only the housings show
    instance(mergeGeometries([
      new THREE.CylinderGeometry(0.1, 0.16, 11, 8, 1, true).translate(0, 5.2, 0), makeBox(0.09, 0.09, 1.1, 0, 10.05, 0.5), bar(v3(0, 8.6, 0), v3(0, 9.95, 0.9), 0.05, 0.05, 4), makeBox(0.8, 0.6, 0.8, 0, 0.1, -0.1),
    ]), alu, pylons, rig);
    rig.traverse((o) => { o.castShadow = false; });

    // Glare around every projector: a white point in a small halo, never under a few pixels, so far lamps join into one steady line instead of flickering
    const quad = new THREE.PlaneGeometry(2, 2), glareGeo = new THREE.InstancedBufferGeometry(), uHalfPx = { value: 400 };
    glareGeo.index = quad.index; glareGeo.setAttribute("position", quad.attributes.position); glareGeo.instanceCount = spots.length;
    glareGeo.setAttribute("aLamp", new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((p) => p.toArray())), 3));
    glareGeo.setAttribute("aAim", new THREE.InstancedBufferAttribute(new Float32Array(aims.flatMap((p) => [p.x, p.z])), 2));
    const glare = new THREE.Mesh(glareGeo, new THREE.ShaderMaterial({
      uniforms: { uHalfPx }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec3 aLamp; attribute vec2 aAim; uniform float uHalfPx; varying vec2 vP; varying float vK, vCore;
        void main() {
          vec3 e = cameraPosition - aLamp; float far = length(e); e /= far;
          // Drawn a little in front of the lamp, so its housing does not cut it; from above and behind only a rest of it shows
          vec4 c = viewMatrix * vec4(aLamp + e * min(0.6, far * 0.3), 1.0); float px = projectionMatrix[1][1] * uHalfPx / max(0.5, -c.z), r = clamp(1.0 * px, 4.0, 34.0);
          vK = mix(0.18, 1.0, smoothstep(-0.36, 0.1, dot(vec3(aAim.x * 0.34, -0.94, aAim.y * 0.34), e))) * smoothstep(2.0, 24.0, far) * exp(-far / 1100.0) * min(1.0, 1.6 * px / r);
          vCore = max(0.17 * px, 0.9) / r; vP = position.xy; c.xy += position.xy * r / px;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */ `varying vec2 vP; varying float vK, vCore;
        void main() { float d = dot(vP, vP); if (d > 1.0) discard; gl_FragColor = vec4(vec3(1.0, 0.985, 0.95) * vK * (5.0 * exp(-d / (vCore * vCore)) + 0.3 * pow(1.0 - sqrt(d), 2.0)), 0.0); }`,
    }));
    glare.onBeforeRender = (renderer) => { uHalfPx.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 2; (glare.material as THREE.ShaderMaterial).uniformsNeedUpdate = true; };
    glare.frustumCulled = false; glare.renderOrder = 3;
    arch.add(glare);

    // The light itself: multiplying layers over the track and the walls, so the asphalt keeps its texture and turns bright
    const lit = (geo: THREE.BufferGeometry, attrs: string, vary: string, glsl: string) => {
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
        vertexShader: `${attrs} varying vec3 vWPos; ${vary} gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vWPos = position; }`,
        fragmentShader: `varying vec3 vWPos; ${glsl}`,
      }));
      mesh.renderOrder = 1;
      arch.add(mesh);
      return mesh;
    };
    // `moon` in the scenery dims everything else at night; the floodlit road stays as bright as it is
    const dark = 1 / (sc.moon ?? 1);
    const layers = [
      lit(trackRibbon(), "attribute float aArc; attribute vec3 aRig;", "varying float vArc, vOut; varying vec3 vRig; void main() { vArc = aArc; vRig = aRig; vOut = uv.x;", /* glsl */ `varying float vArc, vOut; varying vec3 vRig;
        void main() {
          // A row of lamps ${RIG_M} m up and off metres to the side: brightest below it, much softer across the road than single lamps would be
          vec2 right = normalize(vRig.xy); float off = vRig.z, base = pow(1.0 + off * off / 100.0, -0.55);
          base *= 1.0 + 0.05 * exp(-off * off / 40.0) * cos(6.2832 * (vArc / ${step.toFixed(4)} - 0.5));
          // The row mirrored in rough asphalt: a sheen that runs towards the camera (GGX towards the point of the line that matters most for this view)
          vec3 v = normalize(cameraPosition - vWPos); float along = dot(v.xz, vec2(right.y, -right.x)), m = sqrt(max(1e-4, 1.0 - along * along));
          vec2 a = vec2(off, ${RIG_M}.0) / length(vec2(off, ${RIG_M}.0)), h = vec2(m * a.x + dot(v.xz, right), m * a.y + v.y);
          float t2 = h.x * h.x / max(1e-4, h.y * h.y), d = (1.0 + t2) / (1.0 + t2 / 0.05), fres = 0.05 + 0.95 * pow(1.0 - min(1.0, 0.5 * length(h)), 4.0);
          // Seen edge-on the varyings overshoot at a pixel's rim: without the limits single pixels blow up into balls of bloom
          gl_FragColor = vec4(vec3(1.1, 1.05, ${(1.04 - 0.34 / dark).toFixed(3)}) * min(${(1.6 * dark).toFixed(3)}, ${(1.35 * dark - 0.4).toFixed(3)} * base + ${(1.3 * dark + 0.4).toFixed(3)} * d * d * fres) * exp(-max(0.0, vOut) / 3.0), 1.0);
        }`),
      lit(extrudeDualWallProfile(fine, { left: fineSides[0].wall, right: fineSides[1].wall }, [[-0.14, 0.05, 0], [-0.14, 1.1, 1]], { mask: (i, s) => fineSides[s].gap[i] === 0 }), "", "void main() {", `void main() { gl_FragColor = vec4(vec3(1.05, 1.0, 0.82) * ${(0.92 * dark - 0.54).toFixed(3)}, 1.0); }`),
      glare,
    ];
    onNight.push((k) => { for (const l of layers) l.visible = k === 1; alu.emissiveIntensity = k === 1 ? 0.12 : 0; });
  }
  /** Fence to fence, a hair above the track, with the lamp row's place beside every vertex. */
  function trackRibbon() {
    // Where the rig changes sides its light crosses the road over some 40 m
    const lampLat = Float32Array.from(frames, (_, i) => { const [side, off] = rigAt(i); return side ? off : -off; }), soft = lampLat.map((_, i) => { let sum = 0; for (let k = -5; k <= 5; k++) sum += lampLat[(i + k + n) % n]; return sum / 11; });
    const rows: THREE.Vector3[][] = [], arc: number[] = [], rig: number[] = [], out: number[] = [];
    for (let i = 0; i <= n; i++) {
      const q = i % n, f = frames[q], [w0, w1] = fineSides.map((s) => Math.min(s.wall[q], s.edge[q])), [e0, e1] = fineSides.map((s, k) => Math.min(s.edge[q], [w0, w1][k] + 7));
      rows.push([-e0, -w0, w1, e1].map((lat) => {
        arc.push(i < n ? f.sMeters : fine.totalLengthM); rig.push(f.right[0], f.right[2], soft[q] - lat); out.push(Math.max(0, -lat - w0, lat - w1), 0);
        return v3(f.pos[0] + f.right[0] * lat, f.pos[1] + f.right[1] * lat + 0.035, f.pos[2] + f.right[2] * lat);
      }));
    }
    const geo = loft(rows);
    geo.setAttribute("aArc", new THREE.Float32BufferAttribute(arc, 1)); geo.setAttribute("aRig", new THREE.Float32BufferAttribute(rig, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(out, 2));
    return geo;
  }

  // The Padang and its white colonial buildings
  function buildColonial() {
    // s runs along St Andrew's Road from the straight's middle towards corner 10, t away from the field
    const along: XZ = [-0.514, 0.858], out: XZ = [0.858, 0.514], deg = 180 - THREE.MathUtils.radToDeg(Math.atan2(along[1], along[0]));
    const p = (s: number, t: number): XZ => [-637 + along[0] * s - out[0] * t, 1 + along[1] * s - out[1] * t];
    const stone = { tint: "#c6d3e8", lit: 0.35 }, copper = std(0x6f9f8c, 0.6, 0.2);
    const hall = (s: number, len: number, front: number, deep: number, h: number) => {
      const [x, z] = p(s, front + deep / 2), body = boxAt(x, z, len, deep, deg), [ex, ez] = p(s, front - 2.4);
      block(body, street - 3, street + 4, "plain", { tint: "#cfc9bb" });
      towers.volume(boxAt(x, z, len - 1, deep - 1, deg), street + 4, street + h, "stone", stone);
      towers.volume(boxAt(x, z, len + 1.6, deep + 1.6, deg), street + h, street + h + 1.6, "plain", { tint: "#ded8ca" });
      towers.volume(boxAt(x, z, len - 6, deep - 6, deg), street + h + 1.6, street + h + 5, "stone", stone);
      // Giant order of columns carrying the cornice, steps in front
      const cols: THREE.Matrix4[] = [], bays = Math.round((len - 22) / 4.6), ch = h - 5;
      for (let i = 0; i <= bays; i++) cols.push(new THREE.Matrix4().setPosition(V(...((q) => [q[0], street, q[1]] as const)(p(s - (len - 22) / 2 + (i * (len - 22)) / bays, front - 2.6)))));
      instance(mergeGeometries([new THREE.CylinderGeometry(0.62, 0.72, ch - 1.4, 12, 1, true).translate(0, 4 + (ch - 1.4) / 2, 0), makeBox(1.9, 0.7, 1.9, 0, 4 + ch - 1.1, 0), makeBox(1.9, 0.6, 1.9, 0, 4.2, 0)]), column, cols, arch);
      towers.volume(boxAt(ex, ez, len - 18, 3.4, deg), street + h - 1.7, street + h, "plain", { tint: "#ded8ca" });
      towers.volume(boxAt(ex, ez, len - 16, 5, deg), street - 3, street + 4, "plain", { tint: "#cfc9bb" });
      for (let i = 1; i < 6; i++) towers.volume(boxAt(...p(s, front - 4.8 - i * 0.7), 40, 0.75, deg), street - 3, street + 4 - i * 0.66, "plain", { tint: "#d8d3c6" });
    };
    hall(36, 104, 21, 48, 25);
    hall(134, 72, 21, 50, 23);
    // Green copper dome on a drum, a pediment below it
    const [dx, dz] = map.toWorld(...p(134, 38)), drumY = street + 28, [gx, gz] = map.toWorld(...p(134, 19));
    towers.volume(planRound(dx, dz, 9.5, 9.5, 8, 0.4), drumY - 6, drumY, "stone", stone);
    towers.volume(planRound(dx, dz, 7.6, 7.6, 24), drumY, drumY + 9, "stone", stone);
    towers.volume(planRound(dx, dz, 8.6, 8.6, 24), drumY + 9, drumY + 9.9, "plain", { tint: "#ded8ca" });
    const profile = Array.from({ length: 11 }, (_, i) => new THREE.Vector2(Math.cos((i / 10) * 1.48) * 7.9, Math.sin((i / 10) * 1.48) * 9.6)).reverse();
    whites.push(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-13, 0), new THREE.Vector2(13, 0), new THREE.Vector2(0, 5)]), { depth: 4, bevelEnabled: false }).applyMatrix4(facing(gx, street + 23, gz, ...dirWorld(out))));

    // Clubhouses at both ends of the field: verandahs under red tile roofs
    const tiles: THREE.BufferGeometry[] = [];
    const club = (x: number, z: number, w: number, d: number, a: number) => {
      block(boxAt(x, z, w, d, a), street - 2, street + 8, "stone", { tint: "#efece2", lit: 0.7 });
      const m = new THREE.Matrix4().makeRotationY(rad(a) - map.turn).setPosition(V(x, street + 8.3, z)), posts: THREE.Matrix4[] = [];
      for (const [rw, rd, rh, y] of [[w + 7, d + 7, 2.6, -4.4], [w + 2, d + 2, 5.4, 0]]) {
        const ring = (hw: number, hd: number, h: number) => [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a1, b1]) => v3(a1, h, b1));
        const roof = loft([ring(rw / 2, rd / 2, y), ring((rw - rd * 0.9) / 2, 0.1, y + rh)], true).toNonIndexed().applyMatrix4(m);
        roof.computeVertexNormals();
        tiles.push(roof);
      }
      for (let i = 0; i <= 12; i++) for (const e of [-1, 1]) posts.push(m.clone().multiply(new THREE.Matrix4().setPosition((i / 12 - 0.5) * (w + 4), -8.3, (e * (d + 4)) / 2)));
      instance(new THREE.CylinderGeometry(0.16, 0.16, 4.2, 6, 1, true).translate(0, 2, 0), white, posts, arch);
    };
    club(-663, 176, 46, 16, deg); club(-474, -158, 44, 14, -28);
    add(tiles, std(0xa4492f, 0.85, 0, { side: THREE.DoubleSide }));
    // Cricket square and boundary rope
    const [cx, cz] = map.toWorld(-575, 5);
    add([new THREE.PlaneGeometry(3, 22).rotateX(-Math.PI / 2).rotateY(0.54).translate(cx, street + 0.06, cz)], std(0xb9a878, 0.95), false);
    whites.push(new THREE.TorusGeometry(58, 0.12, 4, 72).rotateX(Math.PI / 2).translate(cx, street + 0.15, cz));
    // Cathedral: white nave, tall spire
    const nave: XZ = [-641, -196], [tx, tz] = map.toWorld(-666, -187), gothic = { tint: "#f0eee8", lit: 0.5 };
    block(boxAt(...nave, 52, 17, 20), street - 2, street + 15, "stone", gothic);
    towers.volume(boxAt(...nave, 53, 16, 20), street + 15, street + 22, "plain", { tint: "#8b6d5a", top: boxAt(...nave, 52, 0.8, 20) });
    towers.volume(planBox(tx, tz, 10, 10, rad(20)), street - 2, street + 32, "stone", gothic);
    towers.volume(planRound(tx, tz, 5, 5, 8, rad(22)), street + 32, street + 64, "plain", { tint: "#f3f1ec", top: planRound(tx, tz, 0.15, 0.15, 8, rad(22)) });
    for (const [a, b] of [[-4.4, -4.4], [4.4, -4.4], [4.4, 4.4], [-4.4, 4.4]]) whites.push(new THREE.ConeGeometry(0.9, 8, 6).translate(tx + a, street + 35, tz + b));
    // Four tapering memorial pillars
    for (const [a, b] of [[-3, 0], [3, 0], [0, 3], [0, -3]]) towers.volume(boxAt(-366 + a, -248 + b, 2.6, 2.6), street - 1, street + 67, "plain", { tint: "#f4f3ef", top: boxAt(-366 + a * 0.45, -248 + b * 0.45, 1.1, 1.1) });
    kit.claim(...map.toWorld(-366, -248), 14);
    // The great grey hotel at the river mouth
    const hotel: XZ[] = [[-590, 436], [-540, 430], [-516, 490], [-556, 566], [-600, 545]], cols: THREE.Matrix4[] = [];
    block(plan(hotel), street - 2, street + 31, "stone", { tint: "#b4c2d6", lit: 0.55 });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 0.8, 496 + (z - 496) * 0.8])), street + 31, street + 37, "stone", { tint: "#b4c2d6" });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 1.05, 496 + (z - 496) * 1.04])), street - 2, street + 7, "plain", { tint: "#c9c4b7" });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 1.05, 496 + (z - 496) * 1.04])), street + 26, street + 27.6, "plain", { tint: "#ddd8cc" });
    hotel.forEach((a, i) => {
      const b = hotel[(i + 1) % hotel.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      for (let t = 5; t < len - 4; t += 5.2) cols.push(new THREE.Matrix4().setPosition(V(a[0] + ux * t + uz * 0.6, street + 7, a[1] + uz * t - ux * 0.6)));
    });
    instance(new THREE.CylinderGeometry(0.75, 0.85, 19, 10, 1, true).translate(0, 9.5, 0), column, cols, arch);
    // Theatre with a clock tower across the water
    const [kx, kz] = map.toWorld(-668, 286);
    block(boxAt(-682, 292, 50, 24, 60), street - 2, street + 15, "stone", { tint: "#efebe0", lit: 0.5 });
    towers.volume(boxAt(-682, 292, 51, 23, 60), street + 15, street + 20, "plain", { tint: "#9a5540", top: boxAt(-682, 292, 34, 1, 60) });
    towers.volume(planBox(kx, kz, 7, 7, rad(60)), street - 2, street + 44, "stone", { tint: "#f1eee6", lit: 0.2 });
    towers.volume(planBox(kx, kz, 7.6, 7.6, rad(60)), street + 44, street + 45, "plain", { tint: "#e0dbcf" });
    add([0, 1, 2, 3].map((i) => new THREE.CircleGeometry(2.1, 20).translate(0, 0, 3.56).rotateY(rad(60) + (i * Math.PI) / 2).translate(kx, street + 39, kz)), lamp("#e8e6dd", "#fff0d0", 0.85), false);
    add([
      new THREE.LatheGeometry(profile, 28).translate(dx, drumY + 9.9, dz), new THREE.CylinderGeometry(1.1, 1.3, 3, 10).translate(dx, drumY + 20.6, dz), new THREE.ConeGeometry(1.3, 2.6, 10).translate(dx, drumY + 23.4, dz),
      new THREE.SphereGeometry(3, 14, 8, 0, 7, 0, 1.57).translate(kx, street + 45, kz), new THREE.ConeGeometry(0.4, 5, 6).translate(kx, street + 50, kz),
    ], copper);
  }

  // The old steel arches on the lap, the viaduct above it, the double helix over the bay, footbridges
  function buildBridges() {
    const i0 = nearest(...map.toWorld(-582, 350)), len = nearest(...map.toWorld(-512, 416)) - i0, frame: THREE.BufferGeometry[] = []; // what spans the road dissolves under the helicopter
    if (len > 4 && len < 60) {
      const cream: THREE.BufferGeometry[] = [], gates: THREE.BufferGeometry[] = [];
      let half = 0;
      for (let k = 0; k <= len; k++) half = Math.max(half, fineSides[0].wall[i0 + k] + 1.5, fineSides[1].wall[i0 + k] + 1.5);
      const at = (k: number, lat: number, y: number) => { const f = frames[(i0 + k) % n]; return v3(f.pos[0] + f.right[0] * lat, f.pos[1] + y, f.pos[2] + f.right[2] * lat); };
      const hump = (q: number) => 2.6 + 5.6 * Math.sin((Math.PI * q) / len);
      for (const s of [-half, half]) for (let k = 0; k < len; k++) {
        const lo = at(k, s, 0.9), hi = at(k, s, hump(k)), lo2 = at(k + 1, s, 0.9), hi2 = at(k + 1, s, hump(k + 1));
        cream.push(bar(hi, hi2, 0.34), bar(lo, lo2, 0.28), bar(lo, hi, 0.17, 0.17, 5), bar(lo, hi2, 0.11, 0.11, 4), bar(hi, lo2, 0.11, 0.11, 4));
      }
      // Overhead bracing only where the ribs are high enough for the cameras
      for (let k = Math.ceil(len * 0.26); k <= len * 0.74; k += 2) {
        cream.push(bar(at(k, -half, hump(k)), at(k, half, hump(k)), 0.2, 0.2, 5));
        if (k + 2 <= len * 0.74) cream.push(bar(at(k, -half, hump(k)), at(k + 2, half, hump(k + 2)), 0.09, 0.09, 4), bar(at(k, half, hump(k)), at(k + 2, -half, hump(k + 2)), 0.09, 0.09, 4));
      }
      add(cream, standard(0xdfe0da, 0.5, 0.2));
      // Stone gateways at both ends
      for (const k of [-1, len + 1]) {
        const f = frames[(i0 + k + n) % n], m = facing(f.pos[0], f.pos[1], f.pos[2], f.tangent[0], f.tangent[2]), w = half + 3.2; // the light rig passes inside
        for (const s of [-w, w]) {
          gates.push(...[makeBox(2.6, 12, 3, s, 3.4, 0), makeBox(3.2, 0.7, 3.6, s, 9.6, 0), makeBox(2.2, 1.4, 2.6, s, 10.6, 0)].map((g) => g.applyMatrix4(m)));
          warms.push(new THREE.SphereGeometry(0.45, 10, 8).translate(s, 11.8, 0).applyMatrix4(m));
        }
        frame.push(makeBox(w * 2, 1.3, 1.6, 0, 8.7, 0).applyMatrix4(m));
      }
      add(gates, standard(0xaaa8a2, 0.9));
    }

    // Road decks on piers, curving through the given points
    const decks: THREE.BufferGeometry[] = [], tarmac: THREE.BufferGeometry[] = [], lines: THREE.BufferGeometry[] = [];
    const deckRoad = (path: Array<[number, number, number]>, width: number, thick: number, pierEvery: number) => {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => V(x, street + y, z)), false, "centripetal"), steps = Math.round(curve.getLength() / 12), rows: THREE.Vector3[][] = [], road: THREE.Vector3[][] = [], paint: THREE.Vector3[][] = [], w = width / 2;
      for (let i = 0; i <= steps; i++) {
        const p = curve.getPointAt(i / steps), t = curve.getTangentAt(i / steps), r = v3(-t.z, 0, t.x).normalize(), q = (lat: number, y: number) => p.clone().addScaledVector(r, lat).setY(p.y + y), m = facing(p.x, p.y, p.z, t.x, t.z);
        rows.push([q(-w, 0.9), q(-w, -thick * 0.45), q(-w * 0.45, -thick), q(w * 0.45, -thick), q(w, -thick * 0.45), q(w, 0.9), q(w - 0.4, 0.9), q(w - 0.4, 0), q(0.4 - w, 0), q(0.4 - w, 0.9)]);
        road.push([q(0.6 - w, 0.25), q(w - 0.6, 0.25)]); paint.push([q(-0.5, 0.3), q(0.5, 0.3)]);
        if (i % 4 === 0) lights.push({ p: q(0, 8), color: "#ffd9a8", size: 1 });
        if (i % Math.round(pierEvery / 12) === 0 && trackDistance(p.x, p.z) > 16 && p.y > street + 4) concretes.push(makeBox(3.4, p.y - thick - seaY + 6, 2.2, 0, (seaY - 6 - p.y - thick) / 2, 0).applyMatrix4(m));
        if (i % 3 === 0) { steels.push(makeBox(0.16, 9, 0.16, 0, 4.5, 0).applyMatrix4(m), makeBox(7, 0.12, 0.16, 0, 9, 0).applyMatrix4(m)); for (const s of [-3.2, 3.2]) warms.push(makeBox(1, 0.12, 0.35, s, 8.9, 0).applyMatrix4(m)); }
      }
      decks.push(loft(rows, true).toNonIndexed()); tarmac.push(loft(road)); lines.push(loft(paint));
    };
    deckRoad([[1500, 9, -560], [950, 13, -690], [720, 14, -640], [560, 14, -575], [440, 14, -470], [385, 14, -330], [373, 14, -180], [373, 14, 20], [376, 14, 215], [390, 17, 350], [420, 18, 460], [500, 15, 580], [560, 12, 720], [540, 10, 900], [430, 9, 1150], [300, 8, 1500]], 26, 2.4, 48);
    deckRoad([[330, 0.4, 226], [330, 4, 300], [332, 5, 380], [334, 4, 460], [338, 0.4, 540]], 20, 1.6, 40);
    add(decks, cutaway(std(0xb7b4ac, 0.9, 0, { side: THREE.DoubleSide }))); add(tarmac, cutaway(std(0x44464a, 0.95, 0, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 }))); add(lines, cutaway(std(0xb9b9b2, 0.9, 0, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -80 })));

    // Double helix footbridge
    const helix = new THREE.CatmullRomCurve3([V(276, street + 1, 232), V(272, street + 2.6, 300), V(240, street + 3, 370), V(196, street + 1, 441)]), length = helix.getLength(), N = Math.round(length / 1.1), walk: THREE.Vector3[][] = [];
    let last: THREE.Vector3[] | null = null;
    for (let i = 0; i <= N; i++) {
      const p = helix.getPointAt(i / N), t = helix.getTangentAt(i / N), r = v3(-t.z, 0, t.x).normalize(), a = ((i / N) * length * Math.PI * 2) / 15;
      const q = (lat: number, y: number) => p.clone().addScaledVector(r, lat).setY(p.y + y), pair = [q(Math.cos(a) * 5.2, 3 + Math.sin(a) * 5.2), q(Math.cos(1.2 - a) * 4.4, 3 + Math.sin(1.2 - a) * 4.4)];
      walk.push([q(-3, 0), q(-3, -0.6), q(3, -0.6), q(3, 0)]);
      if (i % 4 === 0) cools.push(new THREE.SphereGeometry(0.16, 5, 4).translate(pair[0].x, pair[0].y, pair[0].z));
      if (i % 9 === 0) lights.push({ p: q(0, 8), color: "#c9a0ff", size: 0.9 });
      if (i && i % 36 === 0) for (const s of [-1, 1]) steels.push(bar(q(s * 2.4, 0), q(s * 5, seaY - 4 - p.y), 0.3));
      if (last) steels.push(bar(last[0], pair[0], 0.17, 0.17, 5), bar(last[1], pair[1], 0.17, 0.17, 5));
      steels.push(bar(pair[0], pair[1], 0.05, 0.05, 3));
      last = pair;
    }
    add([loft(walk, true).toNonIndexed()], dark);

    // Covered footbridges over the straights, dressed with our own boards
    const boards: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[230, -74], [30, 110], [663, -330], [-590, -80]] as XZ[]) {
      const i = nearest(...map.toWorld(x, z)), f = frames[i], w = Math.max(fineSides[0].wall[i], fineSides[1].wall[i]) + 3.4, m = facing(f.pos[0], f.pos[1], f.pos[2], f.tangent[0], f.tangent[2]);
      if (fineSides[0].pit[i] > 0.1 || fineSides[1].pit[i] > 0.1) continue;
      const parts = [makeBox(w * 2 + 4, 0.5, 3.6, 0, 6.2, 0), makeBox(w * 2 + 5, 0.22, 4.4, 0, 9.3, 0)];
      for (const s of [-1, 1]) {
        parts.push(makeBox(0.5, 9.5, 0.5, s * w, 2.2, 1.5), makeBox(0.5, 9.5, 0.5, s * w, 2.2, -1.5), makeBox(3.4, 0.4, 3.4, s * (w + 1.2), 3.2, 0));
        for (let k = 0; k < 9; k++) parts.push(makeBox(3, 0.18, 0.5, s * (w + 1.8), 0.3 + k * 0.66, 2.4 + (8 - k) * 0.5));
        const g = new THREE.PlaneGeometry(w * 1.9, 1.15), a = g.attributes.uv;
        for (let q = 0; q < a.count; q++) a.setX(q, a.getX(q) * 0.5);
        boards.push((s > 0 ? g : g.rotateY(Math.PI)).translate(0, 7.05, s * 1.86).applyMatrix4(m));
      }
      for (let k = -6; k <= 6; k++) for (const s of [-1.8, 1.8]) parts.push(makeBox(0.1, 3, 0.1, (k / 6) * w, 7.8, s));
      cools.push(makeBox(w * 1.9, 0.08, 0.3, 0, 9.12, 0).applyMatrix4(m));
      frame.push(...parts.map((g) => g.applyMatrix4(m)));
    }
    add(frame, cutaway(standard(0xe6e6e2, 0.55))); add(boards, cutaway(standard(0xffffff, 0.6, 0, { map: keep(makeHoardingTex()) })));
  }

  // Observation wheel behind the pits
  function buildWheel() {
    const c = V(581, street + 88, 130), R = 75, [ux, uz] = dirWorld([0.707, 0.707]), u = v3(ux, 0, uz).normalize(), w = v3(-u.z, 0, u.x), basis = new THREE.Matrix4().makeBasis(u, v3(0, 1, 0), w).setPosition(c);
    const at = (a: number, r: number, z: number) => v3(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(basis), pods: THREE.Matrix4[] = [], cables: THREE.Vector3[] = [], N = 112;
    for (const z of [-1.7, 1.7]) steels.push(new THREE.TorusGeometry(R, 0.42, 6, N).translate(0, 0, z).applyMatrix4(basis));
    steels.push(new THREE.TorusGeometry(R - 3, 0.3, 5, N).applyMatrix4(basis));
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      for (const z of [-1.7, 1.7]) steels.push(bar(at(a, R - 3, 0), at(b, R, z), 0.13, 0.13, 4));
      if (i % 2 === 0) cables.push(at(a + 0.9, 1.6, i % 4 ? 5 : -5), at(a, R - 3, 0));
      if (i % 4 === 0) pods.push(basis.clone().multiply(new THREE.Matrix4().setPosition(Math.cos(a) * (R + 3.6), Math.sin(a) * (R + 3.6), 0)));
      if (i % 8 === 0) lights.push({ p: at(a, R, 0), color: "#7a6cff", size: 3 });
    }
    instance(new THREE.CapsuleGeometry(1.9, 3.2, 4, 12).rotateX(Math.PI / 2), std(0x8ba0ac, 0.15, 0.5), pods, arch);
    instance(mergeGeometries([1.2, -1.2].map((z) => new THREE.TorusGeometry(2.05, 0.16, 5, 18).translate(0, 0, z))), white, pods, arch);
    add([new THREE.TorusGeometry(R - 1.2, 0.34, 5, N * 2).applyMatrix4(basis)], violet, false);
    whites.push(bar(at(0, 0, -13), at(0, 0, 13), 1.6, 1.6, 16));
    for (const s of [-1, 1]) {
      const top = at(0, 0, s * 12);
      whites.push(bar(at(0, 0, s * 16).setY(street), top, 1.7, 1.3, 14));
      for (const e of [-1, 1]) for (let k = 0; k < 2; k++) cables.push(top, at(0, 0, s * (34 + k * 9)).addScaledVector(u, e * (22 + k * 12)).setY(street));
    }
    const wire = new THREE.LineBasicMaterial({ color: 0xb8c0c8, transparent: true });
    onNight.push((k) => { wire.color.set(k === 1 ? 0x8f6cff : 0xb8c0c8); wire.opacity = k === 1 ? 0.3 : 0.45; });
    arch.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cables), wire));
    // Terminal: glass floors under the wheel
    for (const [r, y0, y1] of [[42, -2, 5], [46, 5, 6], [40, 6, 11], [45, 11, 12]]) towers.volume(planRound(c.x, c.z, r, r * 0.72, 40, 0, rad(-45)), street + y0, street + y1, y1 - y0 > 2 ? "glass" : "plain", { tint: y1 - y0 > 2 ? "#9fb4bd" : "#e4e4df", lit: 0.8 });
    kit.claim(c.x, c.z, 52);
  }

  // Three leaning towers under one long boat of a roof
  function buildHotel() {
    const spine = new THREE.CatmullRomCurve3([V(204, 0, 938), V(243, 0, 880), V(293, 0, 783), V(328, 0, 682), V(344, 0, 600), V(347, 0, 545)]), H = 191, y0 = street, deckY = y0 + H + 4;
    /** t along the deck from south to north, lat metres towards the sea (east) */
    const at = (t: number, lat: number, along = 0): XZ => { const p = spine.getPointAt(t), d = spine.getTangentAt(t), l = Math.hypot(d.x, d.z); return [p.x + (d.x * along - d.z * lat) / l, p.z + (d.z * along + d.x * lat) / l]; };
    const slab = (t: number, a: number, b: number, half: number, mid = 0): Plan => [at(t, a, mid - half), at(t, a, mid + half), at(t, b, mid + half), at(t, b, mid - half)];
    // spread: how far the eastern leg stands off at the foot
    for (const [t, spread, half] of [[0.17, 30, 33], [0.415, 22, 34], [0.655, 16, 33]]) {
      const look = { tint: "#a8bcc0", base: y0, lit: 0.42, seed: 20 + t }, rows = [[0, 1], [0.2, 0.62], [0.4, 0.32], [0.62, 0.05], [1, 0]];
      for (let i = 1; i < rows.length; i++) {
        const [h0, s0] = rows[i - 1], [h1, s1] = rows[i], ya = y0 + H * h0 - (i === 1 ? 3 : 0), yb = y0 + H * h1;
        const west = (s: number) => -13 - s * 5, east = (s: number) => 13 + s * spread;
        towers.volume(slab(t, west(s0), west(s0) + 12.5, half), ya, yb, "glass", { ...look, top: slab(t, west(s1), west(s1) + 12.5, half) });
        towers.volume(slab(t, east(s0) - 12.5, east(s0), half), ya, yb, "bands", { ...look, tint: "#cfd3cd", top: slab(t, east(s1) - 12.5, east(s1), half) });
        // White edge fins make the split legs readable from the side
        for (const e of [-half, half]) for (const edge of [west, east]) towers.volume(slab(t, edge(s0) - 0.5, edge(s0) + 0.5, 0.6, e), ya, yb, "plain", { tint: "#e8e8e4", top: slab(t, edge(s1) - 0.5, edge(s1) + 0.5, 0.6, e) });
      }
      towers.volume(slab(t, 0, spread, half * 0.94), y0, y0 + 24, "glass", { tint: "#8fa7ad", lit: 0.8 });
      for (let k = -1; k <= 1; k++) { const [x, z] = at(t, -14, k * 24); lights.push({ p: v3(x, y0 + 90, z), color: "#ffcf96", size: 7 }, { p: v3(x, y0 + 150, z), color: "#cfe2ff", size: 6 }); }
      claimPlan(slab(t, -18, 13 + spread, half));
    }
    const rows: THREE.Vector3[][] = [], rail: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, w = 19.5 * Math.min(1, (0.16 + 2.6 * t) ** 0.6, (0.05 + 3.4 * (1 - t)) ** 0.7), depth = 7 * Math.min(1, 0.35 + 4.8 * Math.min(t, 1 - t)), lift = 2.2 * (2 * t - 1) ** 2;
      const q = (lat: number, y: number) => { const [x, z] = at(t, lat); return v3(x, deckY + y + lift, z); };
      rows.push([q(-w, depth * 0.2), q(-w * 0.86, -depth * 0.35), q(-w * 0.45, -depth * 0.8), q(0, -depth), q(w * 0.45, -depth * 0.8), q(w * 0.86, -depth * 0.35), q(w, depth * 0.2), q(w, 2.6), q(w - 0.6, 2.6), q(w - 0.6, 1.6), q(0.6 - w, 1.6), q(0.6 - w, 2.6), q(-w, 2.6)]);
      if (w > 4) rail.push(q(-w - 0.15, 2.2));
    }
    const hull = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide, emissive: 0xffe2bd, emissiveIntensity: 0 });
    onNight.push((k) => { hull.emissiveIntensity = k * 0.13; });
    add([loft(rows, true)], hull);
    // Infinity pool along the middle of the roof deck, and a warm lit canopy walk beside it
    const pool = loft(Array.from({ length: 13 }, (_, i) => { const t = 0.47 + (i / 12) * 0.11, w = 19.5 * 0.5, lift = 2.2 * (2 * t - 1) ** 2; return [-w, w].map((lat) => { const [x, z] = at(t, lat); return v3(x, deckY + 1.75 + lift, z); }); }));
    const water = std(0x1a9fd0, 0.05, 0.1, { side: THREE.DoubleSide, emissive: 0x23c8ff, emissiveIntensity: 0 });
    onNight.push((k) => { water.emissiveIntensity = k * 0.9; });
    add([pool], water, false);
    rail.forEach((p, i) => { if (i) warms.push(bar(rail[i - 1], p, 0.3, 0.3, 4)); });
    for (const [t, lat, w, d, h, look] of [[0.17, 2, 24, 14, 11, "glass"], [0.42, 5, 40, 8, 6, "glass"], [0.62, 5, 30, 9, 7, "glass"], [0.7, -3, 16, 12, 12, "plain"], [0.84, 0, 22, 14, 6, "glass"]] as const) {
      const dir = spine.getTangentAt(t);
      towers.volume(planBox(...at(t, lat), w, d, Math.atan2(-dir.z, dir.x)), deckY + 1, deckY + h, look, { tint: "#d5d9d8", lit: 0.8 });
    }
    const crowns: THREE.Matrix4[] = [];
    for (let i = 0; i < 46; i++) { const t = 0.1 + rand() * 0.72, lat = (rand() > 0.5 ? 1 : -1) * (6 + rand() * 9); if (t > 0.455 && t < 0.595) continue; const [x, z] = at(t, lat), s = 0.8 + rand() * 0.6; crowns.push(facing(x, deckY + 1.4, z, rand() - 0.5, 1, s, s, s)); }
    instance(mergeGeometries([new THREE.IcosahedronGeometry(2.1, 1).scale(1, 0.75, 1).translate(0, 4, 0), new THREE.CylinderGeometry(0.14, 0.18, 3, 5).translate(0, 1.5, 0)]), std(0x35502a, 0.95), crowns, arch);
    // Shopping galleries on the waterfront under curved shell roofs, convention hall behind, glass pavilions in the water
    const shells: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d, a] of [[150, 760, 150, 64, -58], [28, 922, 176, 64, -52]]) {
      block(boxAt(x, z, w, d, -a), street - 2, street + 15, "glass", { tint: "#a9bfc6", lit: 0.85 });
      const m = new THREE.Matrix4().makeRotationY(rad(-a) - map.turn).setPosition(V(x, street + 15, z));
      shells.push(loft(Array.from({ length: 15 }, (_, i) => Array.from({ length: 13 }, (_, j) => v3((i / 14 - 0.5) * (w + 10), 12 * Math.sin((j / 12) * 2.7) + 2.5 * Math.sin((i / 14) * Math.PI * 7), (0.5 - j / 12) * (d + 14))))).applyMatrix4(m));
      for (let k = 0; k < 7; k++) lights.push({ p: v3((k / 6 - 0.5) * w, -6, -d / 2).applyMatrix4(m), color: "#ffc98c", size: 5 });
    }
    add(shells, whiteTwo);
    block(boxAt(120, 1090, 130, 180, -30), street - 2, street + 32, "grid", { tint: "#c9c6bf", lit: 0.2 });
    block(planRound(...map.toWorld(-54, 818), 15, 15, 24), seaY - 2, street + 10, "glass", { tint: "#b6c9d2", lit: 0.9, crown: 1 });
    block(planRound(...map.toWorld(62, 622), 20, 14, 7), seaY - 2, street + 12, "glass", { tint: "#b6c9d2", lit: 0.9 });
  }

  // Lotus museum: ten petals around a bowl
  function buildLotus() {
    const c = V(132, street, 509), petals: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.35, tall = 0.5 + 0.5 * Math.cos(a + 0.6), reach = 27 + 9 * tall, H = 26 + 26 * tall, out = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-out.z, 0, out.x), rows: THREE.Vector3[][] = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14, r = 4 + reach * Math.sin(t * 1.5) ** 0.9 * (1 - 0.1 * t ** 6), y = 5 + H * t ** 1.75, w = 2.6 + 6.6 * Math.sin(Math.min(1, t * 1.15) * 1.6) * (1 - 0.12 * t), thick = 1 + 6.5 * Math.sin(t * Math.PI * 0.72);
        const q = (lat: number, o: number) => c.clone().addScaledVector(out, r + o).addScaledVector(side, lat).setY(c.y + y - o * 0.45);
        rows.push([q(-w, 0), q(-w * 0.72, thick * 0.55), q(0, thick * 0.85), q(w * 0.72, thick * 0.55), q(w, 0), q(0, -thick * 0.18)]);
      }
      petals.push(loft(rows, true));
      const last = rows[14], mid = last.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / 6);
      tips.push(loft([last, last.map(() => mid)], true));
      lights.push({ p: mid, color: "#e8ecff", size: 4 });
      const b = (i / 10) * Math.PI * 2;
      whites.push(bar(v3(c.x + Math.cos(b) * 15, street - 1, c.z + Math.sin(b) * 15), v3(c.x + Math.cos(b) * 9, street + 9, c.z + Math.sin(b) * 9), 0.6, 0.5));
    }
    const petal = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide, emissive: 0xb9c4e6, emissiveIntensity: 0 });
    onNight.push((k) => { petal.emissiveIntensity = k * 0.24; });
    add(petals, petal); add(tips, std(0x33424c, 0.15, 0.6, { side: THREE.DoubleSide }));
    block(planRound(c.x, c.z, 13, 13, 20), street - 2, street + 8, "glass", { tint: "#93a7ae", lit: 0.9 });
    add([new THREE.CircleGeometry(38, 40).rotateX(-Math.PI / 2).translate(c.x, street + 0.3, c.z)], std(0x2f4a52, 0.1, 0.4), false);
  }

  // Twin domes under thousands of pointed sunshades
  function buildDomes() {
    const shells: THREE.BufferGeometry[] = [], spikes: THREE.Matrix4[] = [], glow = std(0x5c5d4c, 0.25, 0.4, { emissive: 0xffdc9a });
    onNight.push((k) => { glow.emissiveIntensity = k * 0.1; });
    for (const [x, z, rx, rz, h, a] of [[-300, 152, 44, 33, 27, 20], [-240, 92, 40, 32, 26, 40]]) {
      const [cx, cz] = map.toWorld(x, z), turn = rad(a), base = street + 9, local = new THREE.Matrix4().makeRotationY(turn).setPosition(cx, base, cz);
      shells.push(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(rx, h, rz).applyMatrix4(local));
      block(planRound(cx, cz, rx * 0.95, rz * 0.95, 36, 0, turn), street - 2, base, "glass", { tint: "#b6aa92", lit: 0.95 });
      towers.volume(planRound(cx, cz, rx + 2, rz + 2, 48, 0, turn), base - 1.2, base + 0.4, "plain", { tint: "#d8d6cd" });
      for (let i = 0; i < 17; i++) {
        const el = ((i + 0.4) / 17.6) * (Math.PI / 2), ring = Math.max(6, Math.round(66 * Math.cos(el) ** 0.9));
        for (let k = 0; k < ring; k++) {
          const t = ((k + (i % 2) / 2) / ring) * Math.PI * 2, p = v3(Math.cos(t) * Math.cos(el) * rx, Math.sin(el) * h, Math.sin(t) * Math.cos(el) * rz);
          const nrm = v3(p.x / rx ** 2, p.y / h ** 2, p.z / rz ** 2).normalize(), up = v3(0, 1, 0).addScaledVector(nrm, -nrm.y).normalize(), s = 0.75 + 0.35 * Math.cos(el);
          spikes.push(local.clone().multiply(new THREE.Matrix4().makeBasis(v3(0, 0, 0).crossVectors(up, nrm), up, nrm).scale(v3(s, s, s)).setPosition(p)));
        }
      }
      for (let k = 0; k < 5; k++) lights.push({ p: v3(cx + (k - 2) * 16, base + 12, cz + 30), color: "#ffd27a", size: 6 });
    }
    // Each shade is a folded beak that hangs open downwards
    const beak = new THREE.BufferGeometry();
    beak.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.7, 0.2, -2.2, 0, 0.1, 0, -0.5, 2.1, 2.2, 0, 0.1, 0, 1.7, 0.2, 0, -0.5, 2.1], 3));
    beak.computeVertexNormals();
    add(shells, glow); instance(beak, std(0xc6c1b2, 0.42, 0.45, { side: THREE.DoubleSide }), spikes, arch);
    // Low wing and the waterfront stage roof
    block(boxAt(-196, 150, 60, 40, 10), street - 2, street + 11, "stone", { tint: "#d5c8ae", lit: 0.6 });
    add([loft(Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => V(-226 + (i - 4) * 5.6, street + 9 + 5 * Math.cos((i - 4) * 0.36) + (j - 4) * 0.7, 206 + (j - 4) * 4))))], whiteTwo);
    for (const s of [-1, 1]) steels.push(bar(V(-226 + s * 24, street, 214), V(-226 + s * 21, street + 26, 200), 0.4, 0.2, 8));
  }

  // Floating stage and its big grandstand on the bay
  function buildFloat() {
    const [sx, sz] = map.toWorld(92, 158), len = 156, stamp = new THREE.Matrix4().makeRotationY(-map.turn).setPosition(sx, street, sz), people: THREE.BufferGeometry[] = [], back: THREE.BufferGeometry[] = [];
    // Seats look south over the water, so the straight passes behind the stand
    for (let r = 0; r < 26; r++) {
      const y = 1.6 + r * 0.66, z = 20 - r * 1.35, row = new THREE.PlaneGeometry(len, 1.1).rotateX(-0.45).translate(0, y + 0.45, z), a = row.attributes.uv;
      concretes.push(makeBox(len, 0.66, 1.35, 0, y - 0.33, z).applyMatrix4(stamp));
      for (let k = 0; k < a.count; k++) a.setXY(k, a.getX(k) * 4, (a.getY(k) + (r % 8)) / 8);
      people.push(row.applyMatrix4(stamp));
    }
    back.push(makeBox(len, 1.2, 0.5, 0, 19, -15.6), makeBox(len, 5.4, 0.3, 0, 15.6, -15.2));
    for (let k = 0; k <= 26; k++) {
      const x = (k / 26 - 0.5) * len;
      back.push(makeBox(0.45, 19, 0.45, x, 9.5, -15.4), makeBox(0.3, 0.3, 34, x, 0.8, 3), bar(v3(x, 1, 14), v3(x, 17, -15), 0.18, 0.18, 4));
      if (k < 26) back.push(bar(v3(x, k % 2 ? 1 : 12.6, -15.4), v3(x + len / 26, k % 2 ? 12.6 : 1, -15.4), 0.12, 0.12, 4));
    }
    whites.push(...back.map((g) => g.applyMatrix4(stamp)));
    // The road runs along its back: a lit wall of boards up there, and lamps in the bays below
    const banner = new THREE.PlaneGeometry(len, 4).rotateY(Math.PI).translate(0, 15.6, -15.45), bu = banner.attributes.uv;
    for (let k = 0; k < bu.count; k++) bu.setX(k, bu.getX(k) * 1.25);
    const wall = standard(0xffffff, 0.6, 0, { map: keep(makeHoardingTex()), emissive: 0xffffff, emissiveIntensity: 0 });
    wall.emissiveMap = wall.map; onNight.push((k) => { wall.emissiveIntensity = k * 0.35; });
    add([banner.applyMatrix4(stamp)], wall, false);
    for (let k = 1; k < 26; k += 3) warms.push(makeBox(3.4, 0.12, 0.3, (k / 26 - 0.5) * len, 12.4, -15.7).applyMatrix4(stamp), makeBox(2.4, 0.12, 0.3, (k / 26 - 0.5) * len, 4.2, -13).applyMatrix4(stamp));
    // Block colours of the seats with a scattered crowd
    const crowd = keep(makeCanvasTex(1024, 256, (ctx) => {
      const seats = ["#6a5872", "#51627f", "#a39a72", "#8c5f5f", "#5d7f7c"];
      ctx.fillStyle = "#66696e"; ctx.fillRect(0, 0, 1024, 256);
      for (let r = 0; r < 8; r++) for (let x = 0; x < 1024; x += 14) {
        ctx.fillStyle = seats[Math.floor(x / 205) % 5]; ctx.fillRect(x + 1, r * 32 + 9, 11, 23);
        if (rand() > 0.45) continue;
        ctx.fillStyle = `hsl(${rand() * 360} ${8 + rand() * 30}% ${38 + rand() * 32}%)`; ctx.fillRect(x + 1, r * 32 + 12, 11, 20);
        ctx.fillStyle = `hsl(${18 + rand() * 12} 40% ${35 + rand() * 40}%)`; ctx.beginPath(); ctx.arc(x + 6.5, r * 32 + 8, 4, 0, 7); ctx.fill();
      }
    }, true));
    add(people, std(0xffffff, 0.95, 0, { map: crowd, side: THREE.DoubleSide }));
    claimPlan(boxAt(92, 158, len, 44), 4);
    // Platform, gangways, stage frame with a dark screen
    towers.volume(boxAt(97, 292, 124, 84), seaY - 1, seaY + 1.7, "plain", { tint: "#8f9394" });
    towers.volume(boxAt(97, 292, 112, 72), seaY + 1.7, seaY + 1.85, "plain", { tint: "#4c7a35" });
    // Pitch lines
    for (const [x, z, w, d] of [[97, 262, 104, 0.4], [97, 320, 104, 0.4], [45, 291, 0.4, 58], [149, 291, 0.4, 58], [97, 291, 0.4, 58]]) towers.volume(boxAt(x, z, w, d), seaY + 1.85, seaY + 1.9, "plain", { tint: "#dfe2dc" });
    const [px, pz] = map.toWorld(97, 291);
    whites.push(new THREE.TorusGeometry(9, 0.2, 4, 40).rotateX(Math.PI / 2).translate(px, seaY + 1.8, pz));
    for (const x of [45, 97, 149]) towers.volume(boxAt(x, 243, 6, 18), seaY + 0.8, seaY + 1.6, "plain", { tint: "#a4a7a8" });
    towers.volume(boxAt(97, 326, 46, 1.2), seaY + 5, seaY + 19, "plain", { tint: "#15181c" });
    for (const [x, y, w, h] of [[73, 11, 1, 22], [121, 11, 1, 22], [97, 21.6, 50, 1]]) { const p = V(x, seaY + y, 327); steels.push(makeBox(w, h, 1, p.x, p.y, p.z)); }
    for (let k = 0; k < 7; k++) { const p = V(97 + (k - 3) * 18, seaY + 2.6, 249); cools.push(makeBox(0.4, 1.6, 0.4, p.x, p.y, p.z)); lights.push({ p, color: "#a8c8ff", size: 1.6 }); }
  }

  // Glass garden domes and steel trees across the channel
  function buildGardens() {
    const glass = std(0x9fb9b4, 0.12, 0.35, { emissive: 0xbfe6c8, transparent: true, opacity: 0.85 }), bark = std(0x7d5270, 0.7, 0.2, { emissive: 0xa040ff }), planted = std(0x4d6239, 0.95, 0, { emissive: 0x4a2a70 }), shells: THREE.BufferGeometry[] = [];
    onNight.push((k) => { glass.emissiveIntensity = k * 0.35; bark.emissiveIntensity = k * 0.28; planted.emissiveIntensity = k * 0.25; });
    for (const [x, z, rx, rz, h, a] of [[752, 702, 84, 46, 38, -14], [894, 772, 50, 40, 52, -20]]) {
      const m = new THREE.Matrix4().makeRotationY(rad(a)).setPosition(V(x, street, z)), at = (el: number, t: number) => { const c = Math.cos(t) * Math.cos(el); return v3(c * rx, Math.sin(el) * h * (1 + 0.25 * c), Math.sin(t) * Math.cos(el) * rz).applyMatrix4(m); };
      shells.push(loft(Array.from({ length: 13 }, (_, i) => Array.from({ length: 36 }, (_, j) => at((1 - i / 12) * (Math.PI / 2), (j / 36) * Math.PI * 2))), true));
      for (let k = 0; k < 18; k++) for (let i = 0; i < 9; i++) whites.push(bar(at((i / 9) * 1.5, (k / 18) * Math.PI * 2), at(((i + 1) / 9) * 1.5, (k / 18) * Math.PI * 2), 0.35, 0.35, 4));
    }
    add(shells, glass);
    const trees = [[601, 930, 42], [640, 955, 50], [672, 985, 38], [625, 1000, 34], [588, 975, 30], [660, 930, 32], [700, 950, 36], [640, 1030, 30], [560, 1010, 26], [600, 1070, 28], [760, 850, 34], [700, 1040, 30]]
      .map(([x, z, h]) => new THREE.Matrix4().makeScale(h / 40, h / 40, h / 40).setPosition(V(x, street, z)));
    const ribs: THREE.BufferGeometry[] = [new THREE.TorusGeometry(13.6, 0.16, 4, 32).rotateX(Math.PI / 2).translate(0, 39.8, 0)];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, q = (r: number, y: number) => v3(Math.cos(a) * r, y, Math.sin(a) * r); ribs.push(bar(q(2.4, 27), q(6, 35), 0.16, 0.13, 4), bar(q(6, 35), q(14, 40), 0.13, 0.08, 4)); }
    instance(mergeGeometries(ribs), bark, trees, arch);
    instance(new THREE.CylinderGeometry(2, 3.4, 32, 12, 1, true).translate(0, 16, 0), planted, trees, arch);
  }

  function buildCity() {
    for (const [x, z, w, d, h, deg, kind, tint] of TOWERS) {
      const [wx, wz] = map.toWorld(x, z);
      claimPlan(boxAt(x, z, w, d, deg), 9);
      towers.tower(wx, street, wz, w, d, h, rad(deg) - map.turn, rand, kind, nightTone(tint, wx + wz));
      // Tall towers wear a coloured LED band just under the roof, so the skyline is not one shade of window
      if (h >= 110) towers.volume(boxAt(x, z, w + 0.7, d + 0.7, deg), street + h - 5, street + h - 3.4, "glow", { tint: LED[Math.abs(Math.round(x * 7 + z)) % LED.length], lit: 1.5 });
      if (h > 80 && shoreDistance(x, z) < 260) for (let k = 0; k < 4; k++) lights.push({ p: v3(wx, street + h * (0.2 + k * 0.22), wz), color: ["#ffd3a0", "#dfe9ff", "#ffe0b8"][k % 3], size: w * 0.16 });
    }
    // Pyramid crown on the tallest tower of Marina Centre
    towers.volume(boxAt(264, -214, 40, 40), street + 205, street + 226, "glass", { tint: "#8d9ba5", crown: 1, lit: 0.7, top: boxAt(264, -214, 2, 2) });
    for (const [p, h, look, tint, lit] of LOW_BLOCKS) {
      const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length;
      block(plan(p), street - 2, street + h, look, { tint: nightTone(tint, cx + cz), lit });
      towers.volume(plan(p.map(([x, z]) => [cx + (x - cx) * 0.6, cz + (z - cz) * 0.6])), street + h, street + h + 4.5, "plain", { tint: "#a9aba9" });
    }
    for (const [area, deg, pitch, lo, hi] of DISTRICTS) {
      const cx = area.reduce((s, p) => s + p[0], 0) / area.length, cz = area.reduce((s, p) => s + p[1], 0) / area.length, c = Math.cos(rad(deg)), s = Math.sin(rad(deg)), R = 1300;
      for (let a = -R; a < R; a += pitch) for (let b = -R; b < R; b += pitch * 0.8) {
        const x = cx + a * c + b * s, z = cz + b * c - a * s;
        if (!inPlan(area, x, z) || shoreDistance(x, z) < 34) continue;
        const w = pitch * (0.55 + rand() * 0.22), d = pitch * (0.42 + rand() * 0.18), roll = rand(), [wx, wz] = map.toWorld(x, z), r = Math.hypot(w, d) / 2;
        if (trackDistance(wx, wz) < r + 16 || [[0, 0], [w, d], [w, -d], [-w, d], [-w, -d]].some(([u, v]) => !kit.clear(wx + (u * c + v * s) / 2, wz + (v * c - u * s) / 2, 2))) continue;
        kit.claim(wx, wz, r + 2);
        towers.tower(wx, street, wz, w, d, lo + (hi - lo) * roll ** 2.2, rad(deg) - map.turn, rand, undefined, nightTone(undefined, wx + wz));
      }
    }
  }

  // Rain trees along the boulevards, palms on the waterfront, groups on the lawns and beside the walls
  function buildGreenery() {
    const picks = { palm: [] as THREE.Matrix4[], broadleaf: [] as THREE.Matrix4[] }, beds: XZ[] = [];
    const roomFor = (wx: number, wz: number, back: number) => {
      if (!kit.clear(wx, wz, 2.6, 9) || shoreAt(wx, wz) < 3) return false;
      // Leave the outside of corners and the main straight to the grandstands
      const i = nearest(wx, wz), f = frames[i], dx = wx - f.pos[0], dz = wz - f.pos[2], side = dx * f.right[0] + dz * f.right[2] > 0 ? 1 : 0, d = Math.hypot(dx, dz);
      return d > fineSides[side].edge[i] + back && (d > fineSides[side].wall[i] + 24 || (fineSides[side].runoff[i] < 0.4 && Math.min(f.sMeters, fine.totalLengthM - f.sMeters) > 290));
    };
    const plant = (kind: "palm" | "broadleaf", wx: number, wz: number, size: number) => {
      if (!roomFor(wx, wz, 8)) return false; // off the asphalt strip, crowns clear of the fence
      const a = rand() * 6.28, s = size * (0.85 + rand() * 0.3);
      picks[kind].push(facing(wx, kit.ground(wx, wz).h - 0.1, wz, Math.sin(a), Math.cos(a), s, s * (0.9 + rand() * 0.25), s));
      kit.claim(wx, wz, 4);
      beds.push(map.toMap(wx, wz));
      return true;
    };
    // The boulevard: rain trees in a lawn behind the barriers, a lamp after every second one
    const lawns = [new Uint8Array(n), new Uint8Array(n)];
    lawns.forEach((lawn, side) => {
      for (let s = 0, k = 0; s < fine.totalLengthM - 8; s += 10, k++) {
        const i = Math.floor((s / fine.totalLengthM) * n), f = frames[i], spot = (back: number): XZ => { const off = (fineSides[side].edge[i] + back) * (side ? 1 : -1); return [f.pos[0] + f.right[0] * off, f.pos[2] + f.right[2] * off]; };
        if (shoreAt(...spot(LAWN_M)) < 14) continue;
        if (k % 3 === 2) { const [x, z] = spot(7.6); if (roomFor(x, z, 7)) lampPost(x, kit.ground(x, z).h, z, 5); }
        else if (plant("broadleaf", ...spot(11), 1.35)) for (let q = -3; q <= 3; q++) lawn[(i + q + n) % n] = 1;
      }
    });
    for (const [kind, gap, size, p] of AVENUES) for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < len; t += gap) plant(kind, ...map.toWorld(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len), size);
    }
    for (const lawn of LAWNS.slice(1)) {
      const xs = lawn.map((p) => p[0]), zs = lawn.map((p) => p[1]), x0 = Math.min(...xs), w = Math.max(...xs) - x0, z0 = Math.min(...zs), d = Math.max(...zs) - z0;
      for (let i = 0; i < (w * d) / 420; i++) { const x = x0 + rand() * w, z = z0 + rand() * d; if (inPlan(lawn, x, z) && shoreDistance(x, z) > 9) plant(rand() > 0.75 ? "palm" : "broadleaf", ...map.toWorld(x, z), 1.2 + rand() * 0.5); }
    }
    for (let tries = 0; tries < 500; tries++) {
      const i = Math.floor(rand() * n), f = frames[i], side = rand() > 0.5 ? 1 : 0, off = (fineSides[side].edge[i] + 21 + rand() * 44) * (side ? 1 : -1);
      plant(rand() > 0.6 ? "palm" : "broadleaf", f.pos[0] + f.right[0] * off, f.pos[2] + f.right[2] * off, 1.1 + rand() * 0.4);
    }
    for (let i = 0; i < 1500; i++) plant(rand() > 0.85 ? "palm" : "broadleaf", kit.cx + (rand() - 0.5) * 1900, kit.cz + (rand() - 0.5) * 1700, 1.1 + rand() * 0.5);
    // A round pit under every tree in the paving
    if (groundPaint) for (const [x, z] of beds) { groundPaint.fillStyle = "#f00"; groundPaint.beginPath(); groundPaint.arc(x, z, 2.4, 0, 7); groundPaint.fill(); }
    paintLap((i, side) => lawns[side][i] === 1);
    const spots = (["palm", "broadleaf"] as const).flatMap((kind) => picks[kind].map(({ elements: e }) =>
      ({ kind, x: e[12], y: e[13], z: e[14], height: Math.hypot(e[4], e[5], e[6]) * 8.2, open: true })));
    kit.group.add(buildForest(spots, rand, keep, 70));
  }

  // Night lights mirrored in the bay as long streaks
  function buildReflections() {
    const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry(), tint = new THREE.Color();
    geo.index = quad.index; geo.setAttribute("position", quad.attributes.position); geo.instanceCount = lights.length;
    geo.setAttribute("aLight", new THREE.InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => [l.p.x, l.p.y, l.p.z, l.size])), 4));
    geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => tint.set(l.color).toArray())), 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uNight, uTime: kit.uTime, uSea: { value: seaY + 0.06 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aLight; attribute vec3 aTint; uniform float uSea; varying vec2 vQ; varying vec3 vTint; varying float vSeed;
        void main() {
          // Where the eye sees the lamp in still water; waves smear that point along the line of sight
          vec3 cam = cameraPosition; float up = max(0.1, cam.y - uSea), high = max(0.1, aLight.y - uSea);
          vec2 to = aLight.xz - cam.xz; float dist = max(1.0, length(to)); vec2 dir = to / dist, side = vec2(-dir.y, dir.x);
          float len = dist * mix(0.1, 0.5, smoothstep(0.35, 0.02, up / dist)) * (0.5 + 0.5 * smoothstep(0.0, 60.0, high));
          // Narrower the nearer it lies, as in perspective
          vec2 p = cam.xz + to * up / (up + high) + dir * position.y * len + side * position.x * aLight.w * 2.6 * up / (up + high);
          vQ = position.xy * 2.0; vTint = aTint / (1.0 + 0.45 * aLight.w); vSeed = fract(aLight.x * 0.137 + aLight.z * 0.071) * 90.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uSea, p.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform float uNight, uTime; varying vec2 vQ; varying vec3 vTint; varying float vSeed; ${GLSL_NOISE}
        void main() {
          // Waves break the streak into flat glints that wander sideways
          float y = vQ.y * 26.0 + vSeed, x = vQ.x + (vnoise(vec2(y * 0.8, uTime * 0.7)) - 0.5) * 0.9;
          float body = exp(-x * x * 5.0) * pow(max(0.0, 1.0 - vQ.y * vQ.y), 1.5);
          float rip = smoothstep(0.3, 0.75, vnoise(vec2(x * 1.5 + vSeed, y * 1.6 - uTime * 1.3)));
          gl_FragColor = vec4(vTint * body * rip * 0.8 * smoothstep(0.3, 1.0, uNight), 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 2;
    // The bay itself goes nearly black at night, so the streaks carry it
    const bay = (group.getObjectByName("Water") as THREE.Mesh).material as THREE.MeshStandardMaterial, day = bay.color.clone(), shine = bay.envMapIntensity;
    onNight.push((k) => { mesh.visible = k > 0; bay.color.copy(day).multiplyScalar(k === 1 ? 0.4 : 1); bay.envMapIntensity = shine * (k === 1 ? 0.4 : 1); });
    arch.add(mesh);
  }

  // The only real light added: soft, shadowless fill, as wide as the projectors that ring the lap
  const fill = new THREE.HemisphereLight(0xfff4e4, 0x96918a, 0);
  group.add(fill);
  let casters: THREE.Object3D[] | null = null;

  return {
    skip: ["pit", "masts", "bridges", "city", "trees"],
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      uNight.value = night;
      towers.setNight(night);
      for (const f of onNight) f(night);
      fill.intensity = night === 1 ? 0.7 : 0;
      // At midnight the lamps along the lap light it from above the cars: a deck, a stand or a tower must not throw a moon shadow over the road then
      if (!casters) { casters = []; arch.traverse((o) => { if (o.castShadow) casters!.push(o); }); }
      for (const o of casters) o.castShadow = night < 1;
    },
  };
}

export const marinaBay: Venue = { shape, build };
