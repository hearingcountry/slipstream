import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import {
  computeCircuitMetrics, computeTrackside, cutaway, densifyCircuit, extrudeDualWallProfile, groundUniforms, makeBox, makeCanvasTex,
  mergeGeometries, surfaceMaterial,
} from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { createTowers, planBox, planRound, type Plan, type TowerLook } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type Person, type StandRow } from "./nightflight-people";
import { bar, buildLandmarks, createParts, loft, prefab, rad, standard, v3, type MapFrame, type Part, type Prefab, type XZ } from "./nightflight-venue-marina-bay-landmarks";
import { buildNightLights } from "./nightflight-venue-marina-bay-lights";
import { buildForest } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Marina Bay, Singapore. Everything below is laid out on the 2026 telemetry map (metres, x east, z south) and moved
// onto each season's track by its corner numbers. Positions follow the real city; the shapes are our own.
// The houses, streets and trees round the track are from OpenStreetMap (public/3d/marina-bay.bin), © OpenStreetMap contributors.
// ============================================================================

/** Corners 1-15 as they lie on the 2026 map; later corners differ between the old and the new last sector. */
const CORNERS: XZ[] = [
  [647, -383], [586, -412], [528, -448], [502, -312], [535, -74], [111, -86], [-215, -254], [-358, -96], [-498, -206],
  [-719, 152], [-621, 266], [-593, 339], [-478, 448], [-312, -50], [-139, 86],
];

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
  [[185, 146], [325, 146], [332, 214], [262, 214]], [[395, -310], [478, -310], [494, -120], [396, -120]], [[440, 90], [530, 105], [545, 190], [420, 190]], [[620, 50], [668, 40], [672, 190], [600, 196]], // green between the tents, round the wheel
  [[100, 480], [196, 458], [330, 510], [300, 560], [150, 600], [98, 560]], [[20, 800], [70, 712], [120, 690], [150, 706], [60, 850]], [[380, 560], [530, 590], [460, 800], [400, 780]], // round the museum and the hotel
  [[-420, 100], [-392, 60], [-345, 60], [-352, 120], [-400, 175]], [[-30, 200], [-66, 214], [-190, 190], [-180, 160], [-60, 150]], [[-760, 440], [-700, 440], [-640, 420], [-600, 400], [-612, 450], [-700, 500], [-770, 500]],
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
  [22, [1000, -760], [1200, -400], [1500, 100]], [9, [-428, -130], [-452, -20], [-466, 35], [-530, 110], [-600, 190]],
];
/** Footpaths over the lawns. */
const PATHS: XZ[][] = [
  [[-402, -86], [-440, 60], [-500, 150], [-556, 226]], [[-452, 40], [-428, 60]], [[-515, 130], [-505, 172]], [[-415, -240], [-366, -248], [-322, -200]], [[-366, -290], [-366, -248], [-372, -175]], [[-685, -210], [-641, -170], [-575, -190]],
  [[400, -300], [440, -210], [400, -125]], [[440, -210], [488, -200]], [[395, -40], [460, 30], [540, 60]], [[560, -325], [604, -240], [590, -130]], [[200, 150], [262, 190], [322, 150]], [[450, 98], [500, 150], [430, 185]], [[540, 150], [500, 150]],
  [[100, 540], [160, 575], [290, 555]], [[190, 462], [230, 500], [325, 512]], [[390, 565], [440, 680], [420, 780]], [[-760, 470], [-690, 460], [-610, 425]], [[540, 760], [640, 860], [820, 900], [990, 800]], [[640, 860], [600, 1000], [480, 1120]],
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

/** Open grandstands: a map point beside the lap, length, rows at best, seat colour. */
const STANDS: Array<[x: number, z: number, length: number, rows: number, tint: number]> = [
  [715, -95, 415, 22, 0], [690, -410, 74, 14, 4], [560, -395, 50, 10, 1], [500, -475, 124, 16, 2], [478, -250, 74, 10, 3], [575, -110, 98, 14, 0], [500, -30, 74, 12, 1],
  [-230, -290, 100, 14, 2], [-335, -160, 98, 12, 4], [-520, -225, 74, 12, 1], [-595, -20, 220, 16, 0], [-755, 170, 74, 10, 3], [-430, 60, 122, 14, 2], [-110, 130, 50, 10, 4],
  [330, 100, 74, 12, 1], [500, 195, 98, 12, 3], [715, 215, 196, 14, 0], [745, 60, 74, 16, 4],
];
/** What stands where: the nearest of these points decides. */
const ZONES: Array<[x: number, z: number, kind: keyof typeof ROWS]> = [
  [760, -100, "quay"], [610, -330, "paddock"], [600, -200, "paddock"], [600, -60, "paddock"], [640, 100, "paddock"], [520, -500, "service"], [430, -330, "village"], [440, -180, "village"], [430, -100, "village"], [460, 10, "village"],
  [250, -20, "hotel"], [250, -120, "hotel"], [100, -140, "hotel"], [60, -50, "hotel"], [-20, -190, "hotel"], [-60, -110, "hotel"], [-120, -250, "park"], [-270, -290, "village"], [-300, -170, "park"], [-240, -190, "hotel"], [-390, -210, "park"], [-400, -90, "civic"],
  [-470, -230, "service"], [-450, -140, "civic"], [-570, -210, "park"], [-560, -80, "civic"], [-660, -60, "civic"], [-600, 40, "civic"], [-680, 120, "civic"], [-760, 180, "service"], [-660, 200, "civic"], [-660, 290, "service"], [-560, 250, "quay"], [-560, 440, "service"], [-430, 470, "quay"],
  [-430, 130, "park"], [-380, 130, "quay"], [-420, 20, "park"], [-340, 30, "village"], [-250, 50, "village"], [-190, 0, "hotel"], [-120, 60, "hotel"], [-130, 130, "village"], [0, 70, "hotel"], [150, 80, "hotel"], [-20, 150, "village"], [220, 160, "village"], [300, 80, "village"], [420, 150, "village"], [340, 190, "park"], [430, 250, "quay"], [560, 190, "village"], [600, 250, "quay"], [730, 230, "quay"],
];
/** Per zone: on the service road, behind it, and in the second line. */
const ROWS = {
  village: [["crowd", "marshals", "crowd", "green"], ["tents", "kiosk", "marquee", "screen", "tents", "flags", "suite"], ["marquee", "tents", "toilets", "containers", "kiosk", "green"]],
  paddock: [["van", "marshals", "truck", "green"], ["containers", "suite", "trucks", "marquee", "mast"], ["trucks", "containers", "cars", "marquee"]],
  hotel: [["crowd", "taxis", "marshals", "green", "coach"], ["podium", "podium", "tents", "podium", "flags"], ["green"]],
  park: [["crowd", "green", "marshals", "green"], ["green", "tents", "kiosk", "green", "screen", "flags"], ["green", "marquee", "tents"]],
  civic: [["crowd", "marshals", "green", "van"], ["green", "marquee", "tents", "camera", "green", "flags"], ["green", "containers", "green"]],
  service: [["marshals", "ambulance", "van", "truck"], ["containers", "crane", "mast", "trucks", "camera", "marquee"], ["trucks", "containers", "cars", "toilets"]],
  quay: [["crowd", "marshals", "crowd", "green"], ["kiosk", "tents", "flags", "green", "tents"], ["green"]],
};
const WARM_POOL = "#ffcf94", COOL_POOL = "#dce8ff", BLUE_POOL = "#7fb4ff", CARS = ["#d9dcde", "#1c1f24", "#8d949a", "#e8e6e0", "#5b1f22", "#22344f", "#3f464d"];

/** LED band colours for the tall towers. */
const LED = ["#e0508c", "#3fb4e0", "#58c9a4", "#f0b060", "#8f80e0", "#e07858"];

const inPlan = (plan: XZ[], x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = plan.length - 1; i < plan.length; j = i++) {
    const [ax, az] = plan[j], [bx, bz] = plan[i];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
  }
  return inside;
};
/** Night walls keep only 30% of their colour, so beige and grey walls go muddy brown. Pale neutrals get cool tones instead. */
const NIGHT_TONES = ["#5f8fae", "#6fae98", "#8a94cc", "#5fb0bf", "#94bcc8", "#7088b8"];
const nightTone = (hex: string | undefined, key: number): string => {
  const hsl = { h: 0, s: 0, l: 0 };
  if (hex) new THREE.Color(hex).getHSL(hsl);
  return !hex || (hsl.s < 0.2 && hsl.l > 0.6) ? NIGHT_TONES[Math.abs(Math.round(key)) % NIGHT_TONES.length] : hex;
};

/** A box that stands at height y. */
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => makeBox(w, h, d, x, y + h / 2, z);
/** A sheet through 3 or 4 points. */
const sheet = (...p: Array<[number, number, number]>) => loft([[v3(...p[0]), v3(...p[1])], [v3(...(p[3] ?? p[2])), v3(...p[2])]]).toNonIndexed();
const flat = (g: THREE.BufferGeometry) => { const out = g.index ? g.toNonIndexed() : g; out.computeVertexNormals(); return out; };
/** Side outline (length, height) pulled out to a width across z. */
const pull = (outline: XZ[], wide: number) => new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth: wide, bevelEnabled: false }).translate(0, 0, -wide / 2);
const wheels = (r: number, half: number, ...at: number[]): Part[] => at.flatMap((x) => [-half, half].flatMap((z): Part[] => [
  [new THREE.CylinderGeometry(r, r, 0.3, 12).rotateX(Math.PI / 2).translate(x, r, z), "#15161a"], [new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.32, 8).rotateX(Math.PI / 2).translate(x, r, z), "#8f959b"]]));
const lamps = (front: number, back: number, y: number, half: number): Part[] => [-half, half].flatMap((z): Part[] => [[box(0.06, 0.16, 0.34, front, y, z), "#f4f2e6", 0.9], [box(0.06, 0.16, 0.3, -back, y, z), "#c8201a", 0.7]]);

/** Everything that stands about behind the barriers. Length runs along x, the front looks to +z. */
function trackProps() {
  const ring = (half: number, y: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => v3(a * half, y, b * half));
  const tent = prefab([
    [flat(loft([ring(2.6, 2.35), ring(1.75, 2.95), ring(0.85, 3.8), ring(0.08, 5.1)], true)), "~1", 0.1], [flat(loft([ring(2.62, 2.02), ring(2.6, 2.36)], true)), "~0.9", 0.1], [box(0.07, 0.6, 0.07, 0, 5), "#c9ccd0"],
    ...[[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]].map(([x, z]): Part => [box(0.1, 2.9, 0.1, x, -0.5, z), "#d5d7d9"]),
    [box(5, 2.5, 0.05, 0, -0.4, -2.5), "#e8e0cf", 0.38], [box(0.05, 2.5, 5, -2.5, -0.4), "#e4dccb", 0.26], [box(0.05, 2.5, 5, 2.5, -0.4), "#e4dccb", 0.26],
    [box(4.2, 1.05, 0.7, 0, -0.1, 1.5), "~0.75", 0.08], [box(4.3, 0.06, 0.85, 0, 0.95, 1.5), "#d9d4c8", 0.2], [box(4.4, 0.1, 0.3, 0, 1.95, -2.2), "#ffd9a0", 1.6],
  ]);
  const marquee = prefab([
    [box(12, 3.4, 8, 0, -0.5), "#dedcd4", 0.1], [flat(sheet([-6.2, 2.9, 4.3], [6.2, 2.9, 4.3], [6.2, 4.9, 0], [-6.2, 4.9, 0])), "~0.95", 0.07], [flat(sheet([-6.2, 2.9, -4.3], [6.2, 2.9, -4.3], [6.2, 4.9, 0], [-6.2, 4.9, 0])), "~0.95", 0.07],
    [flat(sheet([-6, 2.9, 4], [-6, 2.9, -4], [-6, 4.85, 0])), "#d6d4cc", 0.12], [flat(sheet([6, 2.9, 4], [6, 2.9, -4], [6, 4.85, 0])), "#d6d4cc", 0.12],
    ...[-4.8, -2.4, 0, 2.4, 4.8].flatMap((x): Part[] => [[box(1.9, 1.9, 0.06, x, 0.6, 4.01), "#ffdca4", 0.75], [box(1.9, 1.5, 0.06, x, 0.9, -4.01), "#ffdca4", 0.5], ...[-1, 1].map((e): Part => [bar(v3(x + 1.2, 2.93, e * 4.3), v3(x + 1.2, 4.93, 0), 0.05, 0.05, 4), "~0.7"])]),
    [box(3, 0.1, 2.2, 0, 2.6, 5), "~0.8"], [box(0.08, 2.9, 0.08, -1.4, -0.3, 6), "#c9ccd0"], [box(0.08, 2.9, 0.08, 1.4, -0.3, 6), "#c9ccd0"], [box(1.6, 1.2, 1, 7, -0.2, -2), "#8d9296"],
  ]);
  const container = prefab([
    [box(6.06, 2.85, 2.44, 0, -0.25), "~0.85"], ...Array.from({ length: 8 }, (_, i): Part => [box(0.3, 2.3, 2.5, -2.6 + i * 0.745, 0.15), "~0.68"]), [box(6.1, 0.12, 2.5, 0, 2.52), "~1"], [box(6.1, 0.14, 2.5, 0, -0.02), "~0.6"],
    [box(0.05, 2.1, 0.06, 3.06, 0.25, 0), "#c9ccd0"], [box(0.05, 2.1, 0.06, 3.06, 0.25, 0.6), "#c9ccd0"], [box(1.1, 0.9, 0.05, -1.7, 1, 1.26), "#cfe4f2", 0.35], [box(0.5, 0.1, 0.14, 1.4, 2.2, 1.3), "#fff0cc", 2],
  ]);
  const generator = prefab([[box(3.4, 1.9, 1.5, 0, -0.1), "~1"], [box(1.1, 1, 1.54, 0.8, 0.5), "#30353a"], [box(0.5, 0.35, 0.5, -1, 1.8), "#3b4046"], [box(3.6, 0.3, 1.6, 0, -0.35), "#2b2f33"], [box(0.12, 0.12, 0.06, -1.3, 1.3, 0.76), "#40ff70", 2]]);
  const cab: Part[] = [[pull([[3.4, 0.55], [5.7, 0.55], [5.7, 1.6], [5.45, 2.95], [3.4, 3.1]], 2.4), "~1"], [flat(sheet([5.72, 1.65, -1.05], [5.72, 1.65, 1.05], [5.5, 2.75, 1.05], [5.5, 2.75, -1.05])), "#141a20"], [box(0.9, 0.85, 2.44, 4.9, 1.7), "#141a20"]];
  const truck = prefab([...cab, [box(8.6, 2.75, 2.5, -1.1, 1.05), "#d3d6d8"], [box(8.64, 0.5, 2.54, -1.1, 1.5), "~1"], [box(8.6, 0.06, 2.4, -1.1, 3.8), "#b9bdc0"], [box(9, 0.3, 1.8, -1.1, 0.7), "#22262a"], ...wheels(0.52, 1.08, 4.6, -3.3, -4.4), ...lamps(5.72, 5.42, 0.85, 0.95)]);
  const van = prefab([
    [pull([[-2.7, 0.35], [2.7, 0.35], [2.72, 0.95], [2.35, 1.2], [1.5, 2.25], [-2.6, 2.32], [-2.7, 2.1]], 1.95), "~1"], [flat(sheet([2.38, 1.22, -0.85], [2.38, 1.22, 0.85], [1.55, 2.22, 0.8], [1.55, 2.22, -0.8])), "#10161c"],
    [box(1.1, 0.6, 1.99, 0.95, 1.3), "#10161c"], ...wheels(0.36, 0.85, 1.75, -1.7), ...lamps(2.7, 2.7, 0.75, 0.7),
  ]);
  const beacon = prefab([[box(0.5, 0.14, 1.3, 0.9, 2.28), "#3f7dff", 2.6], [box(5.42, 0.22, 1.99, 0, 1.0), "#d02a22"]]);
  const car = prefab([
    [pull([[-2.15, 0.28], [2.1, 0.28], [2.2, 0.62], [1.95, 0.8], [1.1, 0.95], [-1.7, 1.0], [-2.15, 0.92]], 1.78), "~1"], [pull([[1.15, 0.92], [0.35, 1.42], [-0.95, 1.45], [-1.75, 0.96]], 1.56), "#0e1318"], [box(1.25, 0.05, 1.44, -0.3, 1.42), "~0.95"],
    ...wheels(0.32, 0.78, 1.32, -1.32), ...lamps(2.16, 2.14, 0.62, 0.66),
  ]);
  const taxi = prefab([[box(0.5, 0.16, 0.2, -0.3, 1.47), "#8dff9a", 1.4]]);
  const coach = prefab([
    [pull([[-6, 0.35], [6, 0.35], [6.05, 1.2], [5.8, 3.2], [-6, 3.25]], 2.5), "~1"], [box(11, 1.05, 2.54, -0.3, 1.45), "#ffe9c4", 0.42], ...Array.from({ length: 9 }, (_, i): Part => [box(0.12, 1.05, 2.56, -5.2 + i * 1.3, 1.45), "~0.7"]),
    [flat(sheet([6.07, 1.25, -1.1], [6.07, 1.25, 1.1], [5.85, 2.9, 1.1], [5.85, 2.9, -1.1])), "#1a2128"], [box(9, 0.25, 1.6, -0.6, 3.22), "#c9ccd0"], ...wheels(0.5, 1.05, 4, -3.6), ...lamps(6.06, 6.02, 0.8, 0.95),
  ]);
  const crane = prefab([
    [box(4.6, 0.8, 2.1, 0, 0.75), "#d99a12"], [box(1.5, 1.5, 0.9, 0.2, 1.5, 0.6), "#141a20"], [box(1.6, 0.1, 1, 0.2, 3, 0.6), "#d99a12"], [bar(v3(-1.9, 2, -0.4), v3(5.4, 5.6, -0.4), 0.24, 0.24, 4), "#e0a21a"], [bar(v3(3.6, 4.7, -0.4), v3(7.2, 6.5, -0.4), 0.16, 0.16, 4), "#3a3e43"],
    [bar(v3(7.1, 6.4, -0.4), v3(7.1, 3.6, -0.4), 0.03, 0.03, 4), "#22262a"], [box(0.4, 0.5, 0.4, 7.1, 3.1, -0.4), "#e0a21a"], [box(0.24, 0.24, 0.24, 0.2, 3.1, 0.6), "#ffa21a", 3], ...wheels(0.7, 1.15, 1.6, -1.6),
  ]);
  const toilets = prefab(Array.from({ length: 6 }, (_, i): Part[] => [[box(1.1, 2.5, 1.15, -3 + i * 1.2, -0.3), "~1"], [box(0.7, 1.7, 0.04, -3 + i * 1.2, 0.15, 0.59), "~1.5"], [box(1.14, 0.16, 1.2, -3 + i * 1.2, 2.2), "#dfe3e6", 0.1]]).flat());
  const kiosk = prefab([
    [box(4.4, 2.6, 2.2, 0, 0.05), "~1"], [box(3.2, 1.05, 0.06, -0.3, 1.15, 1.1), "#ffe0a8", 1], [box(3.4, 0.08, 0.5, -0.3, 1.1, 1.35), "#d9d4c8"], [flat(sheet([-2.1, 2.35, 1.1], [1.5, 2.35, 1.1], [1.5, 2.05, 2.5], [-2.1, 2.05, 2.5])), "#efe9da", 0.16],
    ...[0, 1, 2].map((i): Part => [flat(sheet([-1.6 + i * 1.2, 2.36, 1.1], [-1 + i * 1.2, 2.36, 1.1], [-1 + i * 1.2, 2.06, 2.51], [-1.6 + i * 1.2, 2.06, 2.51])), "~1", 0.1]), [box(4.5, 0.1, 2.3, 0, 2.62), "#cfd2d4"], [box(3, 0.5, 0.1, -0.3, 2.75, 0.9), "~1.3", 0.5], ...wheels(0.34, 0.95, -1.3, 1.3),
  ]);
  const rail = prefab([[box(2.2, 0.05, 0.04, 0, 1.05), "#aeb4b9"], [box(2.2, 0.05, 0.04, 0, 0.18), "#aeb4b9"], ...Array.from({ length: 9 }, (_, i): Part => [new THREE.PlaneGeometry(0.03, 0.88).translate(-1.08 + i * 0.27, 0.62, 0), "#a2a8ad"]), [box(0.05, 0.05, 0.6, -0.8), "#8d9398"], [box(0.05, 0.05, 0.6, 0.8), "#8d9398"]]);
  const banner = prefab([[bar(v3(0, -0.3, 0), v3(0, 4.6, 0), 0.03, 0.02, 4), "#d5d7d9"], [new THREE.ShapeGeometry(new THREE.Shape([[0.02, 0.9], [0.75, 1.05], [0.82, 3.6], [0.6, 4.3], [0.02, 4.6]].map(([x, y]) => new THREE.Vector2(x, y)))), "~1", 0.14], [new THREE.PlaneGeometry(0.3, 2.2).translate(0.42, 2.6, 0.012), "#f1efe8", 0.16], [new THREE.CylinderGeometry(0.3, 0.34, 0.12, 8), "#33383d"]]);
  const planter = prefab([[box(2.4, 0.95, 0.9, 0, -0.35), "#77797a"], [box(2.2, 0.05, 0.75, 0, 0.58), "#2a231b"], ...[-0.75, 0, 0.75].map((x, i): Part => [new THREE.IcosahedronGeometry(0.46 + 0.06 * i, 1).scale(1, 0.85, 0.85).translate(x, 0.88, 0), i % 2 ? "#4a6a2c" : "#3c5a28"])]);
  const parasol = prefab([[new THREE.ConeGeometry(1.5, 0.55, 8, 1, true).translate(0, 2.55, 0), "~1", 0.1], [box(0.06, 2.4, 0.06), "#c9ccd0"], [new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10).translate(0, 1.05, 0), "#e3e0d8"], [box(0.05, 0.1, 0.05, 0, 1.08), "#ffcf8a", 2.4]]);
  const tower = prefab([
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]): Part => [box(0.08, 6.4, 0.08, x, -0.4, z), "#b3b8bd"]), ...[0, 2, 4].flatMap((y): Part[] => [[bar(v3(-1, y, 1), v3(1, y + 2, 1), 0.03, 0.03, 4), "#b3b8bd"], [bar(v3(1, y, -1), v3(-1, y + 2, -1), 0.03, 0.03, 4), "#b3b8bd"], [bar(v3(1, y, 1), v3(1, y + 2, -1), 0.03, 0.03, 4), "#b3b8bd"], [bar(v3(-1, y, -1), v3(-1, y + 2, 1), 0.03, 0.03, 4), "#b3b8bd"]]),
    [box(2.3, 0.12, 2.3, 0, 4.6), "#4a4f55"], [box(2.3, 1, 0.05, 0, 4.7, 1.1), "~1"], [box(2.3, 1, 0.05, 0, 4.7, -1.1), "~1"], [box(0.05, 1, 2.2, -1.1, 4.7), "~0.8"], [box(2.5, 0.08, 2.5, 0, 6.05), "~0.9"],
  ]);
  const mast = prefab([[box(1.6, 0.9, 1.1, 0, -0.1), "#d2a417"], [bar(v3(0, 0.6, 0), v3(0, 7.6, 0), 0.09, 0.05), "#aeb4b9"], ...[-0.55, 0.55].flatMap((x): Part[] => [[box(0.7, 0.42, 0.16, x, 7.3), "#2a2e33"], [box(0.6, 0.32, 0.04, x, 7.35, 0.1), "#eef4ff", 7]])]);
  // Two floors of glass with a terrace on each, 6 m wide; the lit rooms come from the pit building's picture
  const suite = prefab([
    [box(6, 0.75, 9, 0, -0.6, -0.5), "#565b60"], ...[3.5, 6.95].map((y): Part => [box(6.04, 0.3, 9.4, 0, y, -0.3), "#d9dcde"]), [box(6, 6.8, 0.2, 0, 0.1, -4.9), "#c3c7ca"], ...[-2.95, 2.95].flatMap((x): Part[] => [[box(0.14, 7, 0.14, x, 0, 4.2), "#e3e5e6"], [box(0.14, 7, 0.14, x, 0, 1.45), "#aab0b5"]]),
    ...[0.15, 3.8, 7.25].flatMap((y): Part[] => [[box(5.8, 0.95, 0.04, 0, y, 4.3), "#9fc3d6", 0.09], [box(5.9, 0.05, 0.08, 0, y + 0.97, 4.3), "#e3e5e6"]]), [box(5.8, 0.06, 2.4, 0, 3.4, 2.7), "#fff0d6", 0.7], [box(6, 0.42, 0.06, 0, 3.45, 4.42), "~1", 0.16], [box(6, 0.42, 0.06, 0, 6.9, 4.42), "~1", 0.16],
    [box(6, 0.04, 9, 0, 7.25, -0.4), "#7b6249"], [box(2.6, 0.42, 0.9, -1.2, 7.28, -2.4), "#dcd8cf"], [box(0.9, 0.42, 2, 1.8, 7.28, -1.2), "#dcd8cf"], [box(1.7, 1.2, 1.2, 1.6, 7.25, -4), "#8f959a"], [box(5.9, 0.9, 0.06, 0, 7.25, -4.85), "#c3c7ca"],
  ]);
  const frame = prefab([
    [box(10.8, 6.5, 0.7, 0, 3.6, -0.4), "#1c2024"], ...[-4.9, 4.9].flatMap((x): Part[] => [...[-0.9, 0.35].map((z): Part => [box(0.14, 11, 0.14, x, -0.4, z - 0.4), "#9aa0a6"]), ...[0, 2, 4, 6, 8].map((y): Part => [bar(v3(x, y, -1.3), v3(x, y + 2, -0.05), 0.045, 0.045, 4), "#9aa0a6"]), [box(1.6, 0.9, 2.6, x, -0.2, -0.6), "#8b8e90"]]), [box(10.8, 0.12, 0.12, 0, 10.5, -0.5), "#9aa0a6"],
  ]);
  /** Scaffold stand, 24 m wide: rising rows of seats in three sections, open sides with braces, a rail at the front and at the back. */
  const stand = (rows: number) => {
    const deep = rows * TREAD, top = STAND_Y + rows * RISE, parts: Part[] = [], poles = Math.ceil(deep / 2.6);
    for (let r = 0; r < rows; r++) {
      const y = STAND_Y + r * RISE, z = -r * TREAD;
      parts.push([sheet([-12, y, z], [12, y, z], [12, y, z - TREAD], [-12, y, z - TREAD]), "#7d8388"], [sheet([-12, y - RISE, z], [12, y - RISE, z], [12, y, z], [-12, y, z]), "#4d5359"]);
      for (const [a, b] of SECTIONS) parts.push([box(b - a, 0.07, 0.42, (a + b) / 2, y + 0.4, z - 0.52), r % 5 === 4 ? "~0.75" : "~1"], [box(b - a, 0.36, 0.06, (a + b) / 2, y + 0.45, z - 0.73), "~0.85"]);
      for (const x of [-3.95, 3.95]) parts.push([box(1, 0.2, 0.32, x, y, z - 0.66), "#9aa0a5"]);
    }
    for (const x of [-12, 12]) {
      parts.push([flat(sheet([x * 0.995, -0.6, 0], [x * 0.995, -0.6, -deep], [x * 0.995, top - RISE, -deep], [x * 0.995, STAND_Y - RISE, 0])), "#23272c"]);
      for (let k = 0; k <= poles; k++) { const z = (-deep * k) / poles, y = STAND_Y + (rows * RISE * k) / poles; parts.push([box(0.09, y + 1.6, 0.09, x, -0.6, z), "#a9afb4"]); if (k < poles) parts.push([bar(v3(x, k % 2 ? y - 0.4 : 0.1, z), v3(x, k % 2 ? 0.1 : y + 0.4, z - deep / poles), 0.035, 0.035, 4), "#a9afb4"]); }
      parts.push([bar(v3(x, STAND_Y + 1, 0), v3(x, top + 1, -deep), 0.04, 0.04, 4), "#c9cdd1"], [bar(v3(x, STAND_Y + 0.5, 0), v3(x, top + 0.5, -deep), 0.03, 0.03, 4), "#c9cdd1"]);
    }
    parts.push([box(24, top + 0.4, 0.06, 0, -0.6, -deep), "#262a2f"], [box(24, 0.06, 0.06, 0, top + 1.05, -deep), "#c9cdd1"], [box(24, 0.06, 0.06, 0, STAND_Y + 1, 0.02), "#c9cdd1"], [box(24, 0.05, 0.05, 0, STAND_Y + 0.5, 0.02), "#c9cdd1"], [box(24, 2.4, 0.05, 0, -0.6, 0), "#2b2f34"]);
    for (let k = 0; k <= 9; k++) parts.push([box(0.09, top + 1.6, 0.09, -12 + (k * 24) / 9, -0.6, -deep - 0.06), "#a9afb4"], [box(0.05, 1, 0.05, -12 + (k * 24) / 9, STAND_Y, 0.02), "#c9cdd1"]);
    for (let k = 0; k < 9; k++) parts.push([bar(v3(-12 + (k * 24) / 9, k % 2 ? 0.2 : top - 1, -deep - 0.08), v3(-12 + ((k + 1) * 24) / 9, k % 2 ? top - 1 : 0.2, -deep - 0.08), 0.035, 0.035, 4), "#a9afb4"]);
    for (const x of [-8, 0, 8]) parts.push([box(1.6, 0.1, 0.12, x, 2.5, -deep - 0.12), "#ffe2b0", 2]);
    return prefab(parts);
  };
  return { tent, marquee, container, generator, truck, van, beacon, car, taxi, coach, crane, toilets, kiosk, rail, banner, planter, parasol, tower, mast, suite, frame, stand };
}
const TREAD = 0.82, RISE = 0.42, STAND_Y = 2, SECTIONS: XZ[] = [[-11.7, -4.6], [-3.3, 3.3], [4.6, 11.7]];

/** The big screens along the lap: a made-up timing page with the lap drawn on it. */
const screenTex = () => makeCanvasTex(1024, 576, (ctx) => {
  const g = ctx.createLinearGradient(0, 0, 1024, 576);
  g.addColorStop(0, "#0a1530"); g.addColorStop(1, "#10394a"); ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 576);
  ctx.fillStyle = "#d3222a"; ctx.fillRect(0, 0, 1024, 74); ctx.fillStyle = "#fff"; ctx.font = "italic 800 46px sans-serif"; ctx.fillText("SLIPSTREAM  NIGHT RACE", 30, 53);
  ["#e0a02a", "#2fb8a0", "#c9342c", "#4f8fe0", "#d8dde2", "#8a5fd0", "#3fae5a", "#e07a2a"].forEach((c, i) => {
    const y = 100 + i * 57; ctx.fillStyle = i % 2 ? "#14233f" : "#1a2c4c"; ctx.fillRect(30, y, 420, 50); ctx.fillStyle = c; ctx.fillRect(30, y, 10, 50);
    ctx.fillStyle = "#fff"; ctx.font = "700 32px sans-serif"; ctx.fillText(String(i + 1), 58, y + 37); ctx.fillText(["ATLAS", "ORBIT", "DELTA", "NOVA", "ECHO", "VEGA", "LYRA", "PULSE"][i], 120, y + 37); ctx.fillStyle = "#9fd6ff"; ctx.fillText(i ? `+${(i * 1.7 + 0.4).toFixed(1)}` : "LAP 41", 318, y + 37);
  });
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 9; ctx.lineJoin = "round"; ctx.beginPath();
  CORNERS.concat([[343, 132], [382, 200], [644, 224], [715, 141]]).forEach(([x, z], i) => { const px = 740 + x * 0.32, py = 330 + z * 0.34; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
  ctx.closePath(); ctx.stroke(); ctx.fillStyle = "#ffdf3f"; ctx.beginPath(); ctx.arc(740 + 111 * 0.32, 330 - 86 * 0.34, 13, 0, 7); ctx.fill();
});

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
  const busy = new Set<string>(); // cells of 1.5 m that something close to the lap stands on
  let floorAt: (x: number, z: number) => number = () => street;
  const claimPlan = (p: Plan, margin = 6) => {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    for (let x = Math.min(...xs) - margin; x <= Math.max(...xs) + margin; x += 8) for (let z = Math.min(...zs) - margin; z <= Math.max(...zs) + margin; z += 8)
      if (inPlan(p, x, z) || p.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < margin * margin)) kit.claim(x, z, 0);
    for (let x = Math.min(...xs) - 2; x <= Math.max(...xs) + 2; x += 1.5) for (let z = Math.min(...zs) - 2; z <= Math.max(...zs) + 2; z += 1.5)
      if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => inPlan(p, x + a, z + b))) busy.add(`${Math.round(x / 1.5)},${Math.round(z / 1.5)}`);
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
  const white = std(0xe6e6e2, 0.55), steel = std(0x9aa1a6, 0.45, 0.6), concrete = std(0xaaa8a2, 0.9), dark = std(0x2a2e33, 0.7);
  /** White stone under its own floodlights. */
  const column = std(0xe6e6e2, 0.7, 0, { emissive: 0xffe6c4, emissiveIntensity: 0 });
  onNight.push((k) => { column.emissiveIntensity = k * 0.22; });
  /** Plain by day, a light source at night. */
  const lamp = (day: string, night: string, gain: number) => {
    const m = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide }), off = new THREE.Color(day), on = new THREE.Color(night).multiplyScalar(gain);
    onNight.push((k) => m.color.copy(k ? on : off));
    return m;
  };
  const warm = lamp("#c9c4b8", "#ffc27a", 2.2), cool = lamp("#d5d8da", "#bfe0ff", 2);
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow = true) => {
    if (parts.length === 0) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = mesh.receiveShadow = shadow;
    arch.add(mesh);
  };
  const whites: THREE.BufferGeometry[] = [], steels: THREE.BufferGeometry[] = [], concretes: THREE.BufferGeometry[] = [], warms: THREE.BufferGeometry[] = [], cools: THREE.BufferGeometry[] = [];

  let groundPaint: CanvasRenderingContext2D | null = null, paintLap: (lawnAt: (frame: number, side: number) => boolean) => void = () => {};
  /** Street lamps: post, warm head, and the pool of light it throws on the ground. */
  const posts: THREE.BufferGeometry[] = [], pools: Array<{ m: THREE.Matrix4; color: string }> = [], parts = createParts(uNight), panes: THREE.BufferGeometry[] = [];
  const poolAt = (q: Lot, x: number, z: number, r: number) => { const p = q.local(x, 0.05, z); return new THREE.Matrix4().makeScale(r, 1, r).setPosition(p.x, floorAt(p.x, p.z) + 0.05, p.z); };
  /** A window on lit rooms with guests; `v` 0.5 picks the lounge floors of the picture, 0 the garages. */
  const lounge = (m: THREE.Matrix4, w: number, h: number, x: number, y: number, z: number, u: number, v = 0.5) => {
    const g = new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, u + (a.getX(i) * w) / 48, v + a.getY(i) * 0.5);
    panes.push(g.applyMatrix4(m));
  };
  const lampPost = (x: number, y: number, z: number, high = 4.2) => {
    posts.push(new THREE.CylinderGeometry(0.06, 0.09, high, 5, 1, true).translate(x, y + high / 2, z));
    warms.push(new THREE.SphereGeometry(0.28, 6, 4).translate(x, y + high + 0.1, z));
    pools.push({ m: new THREE.Matrix4().makeScale(high * 1.7, 1, high * 1.7).setPosition(x, y + 0.05, z), color: "#ffcd90" });
  };
  const floorMat = buildGround();
  buildQuay(floorMat);
  buildPits();
  buildRiverDecks();
  buildBridges();
  buildLandmarks(kit, { map, street, V, plan, boxAt, dirWorld, onNight, towers, claimPlan, block, lights, std, lamp, add, column, parts, whites, steels, concretes, warms, cools });
  buildCity();
  buildTrackside();
  buildGreenery();
  buildPools();
  buildRooms();
  add(whites, white); add(steels, steel); add(concretes, concrete); add(warms, warm, false); add(cools, cool, false);
  towers.flush(arch);
  parts.flush(arch);
  onNight.push(buildNightLights(kit, { fine, sides: fineSides, lights, bar, loft }));

  // --- The real town, from OpenStreetMap: houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "marina-bay", townStyle: "night" }); // null when the map is missing
  if (town) {
    buildPeople(kit, town.people, arch); // guests on the balconies
    onNight.push(town.setNight);
  }

  // One mesh with painted lawns, streets and paving takes the place of the generic terrain
  function buildGround() {
    const M = { x: -1300, z: -1100, size: 2600 }, px = 2048, texs: THREE.Texture[] = [];
    const mask = keep(makeCanvasTex(px, px, (ctx) => {
      const k = px / M.size;
      groundPaint = ctx;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, px, px);
      ctx.setTransform(k, 0, 0, k, -M.x * k, -M.z * k); ctx.lineJoin = ctx.lineCap = "round";
      const path = (p: XZ[]) => { ctx.beginPath(); p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); };
      for (const p of LAWNS) { path(p); ctx.closePath(); ctx.fillStyle = ctx.strokeStyle = "#f00"; ctx.lineWidth = 9; ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = "#006000"; ctx.lineWidth = 4;
      for (const p of PATHS) { path(p); ctx.stroke(); }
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
      // Granite setts in half bond; bigger fields of two tones, worn and stained, so nothing repeats from above
      vec2 pv = vWPos.xz * mat2(0.86, -0.51, 0.51, 0.86) / vec2(0.9, 0.45); pv.x += 0.5 * mod(floor(pv.y), 2.0);
      vec2 pj = abs(fract(pv) - 0.5), pw = fwidth(pv);
      float nearBy = 1.0 - smoothstep(0.15, 0.6, max(pw.x, pw.y)), joint = max(smoothstep(0.47, 0.49, pj.x), smoothstep(0.44, 0.48, pj.y)) * nearBy;
      float fields = smoothstep(0.46, 0.54, fbm2(vWPos.xz * 0.045 + 7.0)), worn = fbm2(vWPos.xz * 0.35), spot = smoothstep(0.62, 0.8, fbm2(vWPos.xz * 0.6 + 31.0));
      col = mix(vec3(0.185, 0.18, 0.172), vec3(0.245, 0.236, 0.218), 0.55 * fields + 0.45 * big) * (0.78 + 0.3 * asph) * (0.82 + 0.36 * worn) * (1.0 - 0.3 * spot) * (1.0 + 0.2 * (hash21(floor(pv)) - 0.5) * nearBy) * (1.0 - 0.3 * joint);
      col = mix(col, vec3(0.33, 0.33, 0.315) * (0.8 + 0.3 * asph), kerb);
      col = mix(col, vec3(0.1, 0.102, 0.108) * (0.65 + 0.7 * asph) * (0.85 + 0.3 * big), road);
      float mow = smoothstep(-0.2, 0.2, sin((vWPos.x * 0.5 - vWPos.z * 0.86) * 0.5));
      col = mix(col, mix(vec3(0.085, 0.16, 0.035), vec3(0.15, 0.225, 0.055), 0.6 * big + 0.25 * mow) * (0.5 + 0.95 * gr), grass);
      // A pale edging stone and a dark bed of shrubs along every lawn
      float rim = smoothstep(0.3, 0.4, mk.r) * (1.0 - smoothstep(0.45, 0.55, mk.r)) * open;
      col = mix(col, vec3(0.3, 0.295, 0.28), rim * 0.8);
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
    const slot = (list: number[], v: number) => { let a = 0, b = list.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (list[m] <= v) a = m; else b = m - 1; } return a; };
    floorAt = (x, z) => {
      const i = slot(xs, x), j = slot(zs, z), u = (x - xs[i]) / (xs[i + 1] - xs[i]), w = (z - zs[j]) / (zs[j + 1] - zs[j]), h = (a: number, b: number) => pos[((j + b) * nx + i + a) * 3 + 1];
      return u + w < 1 ? h(0, 0) + u * (h(1, 0) - h(0, 0)) + w * (h(0, 1) - h(0, 0)) : h(1, 1) + (1 - u) * (h(0, 1) - h(1, 1)) + (1 - w) * (h(1, 0) - h(1, 1));
    };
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
    const field = plan(LAWNS[0]);
    for (let x = bounds.minX; x < bounds.maxX; x += 8) for (let z = bounds.minZ; z < bounds.maxZ; z += 8) if (inPlan(field, x, z)) kit.claim(x, z, 6);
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
      map: soft, fog: false, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    }), pools.length);
    const glow = new THREE.Color();
    pools.forEach(({ m, color }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, glow.set(color).multiplyScalar(3.6)); });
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
    const bay = (i: number) => map.toMap(frames[i].pos[0], frames[i].pos[2])[0] > -480;
    for (let i = 0; i < n; i += 6) {
      const f = frames[i];
      if (over[i] < 4 && bay(i)) for (const side of [0, 1]) for (const lean of [-1, 1]) {
        const off = (fineSides[side].edge[i] + 2.5) * (side ? 1 : -1), out = side ? 1 : -1, foot = v3(f.pos[0] + f.right[0] * off, f.pos[1], f.pos[2] + f.right[2] * off), head = foot.clone().add(v3(f.right[0] * out * 1.8 + f.tangent[0] * lean * 4.2, 12, f.right[2] * out * 1.8 + f.tangent[2] * lean * 4.2));
        whites.push(bar(foot, head, 0.16, 0.1, 5)); cools.push(bar(foot.clone().lerp(head, 0.35), head, 0.06, 0.06, 4).translate(-f.right[0] * out * 0.16, 0, -f.right[2] * out * 0.16));
      }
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
    const shell = [
      makeBox(12, 14, 0.4, 0, 7, -6), makeBox(12, 3, 13, 0, -1.55, 0), makeBox(0.5, 4.4, 7, 6, 2.2, 3), makeBox(12, 1.1, 0.4, 0, 4.95, 6.6),
      makeBox(0.3, 8.6, 0.3, -6, 9.7, 5.4), makeBox(0.3, 8.6, 0.3, 0, 9.7, 5.4), makeBox(12, 0.35, 15.5, 0, 14.6, 1.2, -0.05), makeBox(12, 0.1, 0.1, 0, 7, 8.1), makeBox(12, 0.1, 0.1, 0, 11.2, 7.1),
    ];
    const slabs = [makeBox(12, 0.5, 14.4, 0, 5.75, 1.1), makeBox(12, 0.5, 13.4, 0, 9.95, 0.6), makeBox(12, 0.7, 0.3, 0, 14.95, 8.9)], signs: THREE.BufferGeometry[] = [];
    modules.forEach((m, i) => {
      lounge(m, 12, 4.4, 0, 0, 2, i * 0.25, 0); lounge(m, 12, 3.7, 0, 6, 4.6, i * 0.25); lounge(m, 12, 4.2, 0, 10.2, 3.6, i * 0.25 + 0.4);
      const sign = new THREE.PlaneGeometry(11.6, 0.9).translate(0, 4.95, 6.82), a = sign.attributes.uv;
      for (let k = 0; k < a.count; k++) a.setX(k, a.getX(k) * 0.25 + i * 0.25);
      signs.push(sign.applyMatrix4(m));
    });
    add(signs, standard(0xffffff, 0.6, 0, { map: keep(makeHoardingTex()) }));
    // Plant, solar panels and a rail on the roof; crews in front of the garages
    const unit = (x: number, z: number, w: number, h: number, d: number): Part[] => [[box(w, h, d, x, 14.75, z), "#8f959a"], [new THREE.CylinderGeometry(d * 0.32, d * 0.32, 0.12, 12).translate(x, 14.8 + h, z), "#2a2e33"], [box(w + 0.3, 0.16, d + 0.3, x, 14.7, z), "#5d6368"]];
    const roofs = [
      prefab([...unit(-3.5, -3.4, 3, 1.5, 2), ...unit(1, -3.6, 2.2, 1.2, 1.8), [box(12, 0.3, 0.5, 0, 14.8, -1.6), "#a9aeb2"], ...[-4.4, -1.5, 1.4, 4.3].map((x): Part => [box(2.6, 0.08, 4, x, 14.98, 2.6), "#16243a"]), [box(12, 0.06, 0.06, 0, 15.9, 7.6), "#c9cdd1"], ...[-5, -2, 1, 4].map((x): Part => [box(0.06, 1.1, 0.06, x, 14.8, 7.6), "#c9cdd1"])]),
      prefab([...unit(3.2, -3.4, 3.4, 1.9, 2.2), [box(4, 2.6, 3.4, -3.2, 14.7, -2.6), "#b9bdc0"], [box(0.9, 2, 0.06, -3.2, 14.8, -0.87), "#ffdca4", 0.7], [box(12, 0.3, 0.5, 0, 14.8, -4.9), "#a9aeb2"], ...[-4, 0, 4].map((x): Part => [box(3, 0.05, 2.6, x, 14.8, 4.4), "#c6bfae"]), [box(12, 0.06, 0.06, 0, 15.9, 7.6), "#c9cdd1"], ...[-5, -2, 1, 4].map((x): Part => [box(0.06, 1.1, 0.06, x, 14.8, 7.6), "#c9cdd1"])]),
    ], crew: Person[] = [];
    modules.forEach((m, i) => {
      parts.place(roofs[i % 2], m, "#fff", 0.05);
      const look = Math.atan2(m.elements[8], m.elements[10]);
      for (let k = 0; k < 4; k++) { const p = v3((rand() - 0.5) * 11, 0, 7.4 + rand() * 1.6).applyMatrix4(m); crew.push({ x: p.x, y: p.y, z: p.z, look: look + (rand() - 0.5) * 2, kind: "crew" }); }
      for (const [y, z] of [[6, 7.4], [10.2, 6.4]]) for (let k = 0; k < 4; k++) { const p = v3((rand() - 0.5) * 11, y, z - rand() * 0.8).applyMatrix4(m); crew.push({ x: p.x, y: p.y, z: p.z, look: look + (rand() - 0.5), kind: "guest" }); }
    });
    buildPeople(kit, crew, arch);
    instance(mergeGeometries(shell), standard(0xd4d8da, 0.6), modules, arch);
    instance(mergeGeometries(slabs), standard(0x1d6f66, 0.55), modules, arch);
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
        parts.push(makeBox(0.5, 9.5, 0.5, s * w, 2.2, 1.5), makeBox(0.5, 9.5, 0.5, s * w, 2.2, -1.5), makeBox(2.6, 0.3, 4.6, s * (w + 1.6), 6.3, 0), makeBox(2.6, 0.25, 1.4, s * (w + 1.6), 3.1, -3));
        for (const [x, y0, y1, z0, z1] of [[1, -0.4, 3.1, 2.4, -2.4], [2.3, 3.1, 6.3, -2.4, 2.2]]) for (let k = 0; k < 10; k++) parts.push(makeBox(1.2, 0.35, 0.52, s * (w + x), y0 + ((y1 - y0) * (k + 0.5)) / 10, z0 + ((z1 - z0) * (k + 0.5)) / 10));
        for (const [x, z] of [[0.35, -3.6], [2.95, -3.6], [0.35, 2.4], [2.95, 2.4]]) parts.push(makeBox(0.16, 10, 0.16, s * (w + x), 4.3, z));
        parts.push(makeBox(3, 0.16, 6.6, s * (w + 1.65), 9.3, -0.6), makeBox(0.05, 1, 6, s * (w + 2.95), 4, -0.6), makeBox(0.05, 1, 6, s * (w + 2.95), 7, -0.6));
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

  function buildCity() {
    for (const [x, z, w, d, h, deg, kind, tint] of TOWERS) {
      const [wx, wz] = map.toWorld(x, z);
      claimPlan(boxAt(x, z, w, d, deg), 9);
      towers.tower(wx, street, wz, w, d, h, rad(deg) - map.turn, rand, kind, nightTone(tint, wx + wz));
      // Tall flat-topped towers wear a thin coloured line under the roof, round ones at the foot of their crown
      const led = { tint: LED[Math.abs(Math.round(x * 7 + z)) % LED.length], lit: 0.9 }, turned = rad(deg) - map.turn, c = Math.cos(turned), t = Math.sin(turned);
      if (h >= 110 && (kind === 1 || kind === 3)) for (const [a, b, u, v] of [[0, d / 2, w, 0.5], [0, -d / 2, w, 0.5], [w / 2, 0, 0.5, d], [-w / 2, 0, 0.5, d]]) towers.volume(planBox(wx + a * c + b * t, wz + b * c - a * t, u, v, turned), street + h - 3, street + h - 2.2, "glow", led);
      if (h >= 110 && kind === 5) towers.volume(planRound(wx, wz, w * 0.47, d * 0.47, 32, 0, turned), street + h, street + h + 0.8, "glow", led);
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

  /** The lit rooms behind all glass fronts along the lap. */
  function buildRooms() {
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
    const lit = new THREE.MeshBasicMaterial({ map: inside });
    onNight.push((k) => { lit.color.setScalar(k ? 0.85 : 0.45); });
    add(panes, lit, false);
  }

  // --- Everything right behind the barriers ---

  /** Distance behind the nearest barrier, the frame it belongs to and its side of the road. */
  function behind(x: number, z: number): { d: number; i: number; side: 0 | 1 } {
    let near = 0, best = Infinity;
    const look = (i: number) => { const f = frames[(i + n) % n], d = (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2; if (d < best) { best = d; near = (i + n) % n; } };
    for (let i = 0; i < n; i += 4) look(i);
    for (let i = near, k = -3; k <= 3; k++) look(i + k);
    const f = frames[near], side = (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] > 0 ? 1 : 0;
    return { d: Math.sqrt(best) - fineSides[side].edge[near], i: near, side };
  }
  /** The point `back` metres behind the barrier. */
  function beside(s: number, side: number, back: number): THREE.Vector3 {
    const u = (((s / fine.totalLengthM) % 1) + 1) % 1 * n, i = Math.floor(u) % n, t = u % 1, f = frames[i], q = frames[(i + 1) % n], edge = fineSides[side].edge, mix = (a: number, b: number) => a + (b - a) * t;
    const off = (mix(edge[i], edge[(i + 1) % n]) + back) * (side ? 1 : -1);
    return v3(mix(f.pos[0], q.pos[0]) + mix(f.right[0], q.right[0]) * off, mix(f.pos[1], q.pos[1]), mix(f.pos[2], q.pos[2]) + mix(f.right[2], q.right[2]) * off);
  }
  function overPlan(p: Plan, step: number, see: (x: number, z: number) => boolean | void): boolean {
    const [[ax, az], [bx, bz], , [dx, dz]] = p, w = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)), d = Math.max(1, Math.ceil(Math.hypot(dx - ax, dz - az) / step));
    for (let i = 0; i <= w; i++) for (let j = 0; j <= d; j++) if (see(ax + ((bx - ax) * i) / w + ((dx - ax) * j) / d, az + ((bz - az) * i) / w + ((dz - az) * j) / d) === false) return false;
    return true;
  }
  function onStreet(x: number, z: number) {
    const [a, b] = map.toMap(x, z);
    return STREETS.some(([w, ...p]) => p.some((q, i) => { if (!i) return false; const [ax, az] = p[i - 1], dx = q[0] - ax, dz = q[1] - az, t = Math.min(1, Math.max(0, ((a - ax) * dx + (b - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(a - ax - dx * t, b - az - dz * t) < w / 2 + 0.5; }));
  }
  function isBusy(x: number, z: number) { return busy.has(`${Math.round(x / 1.5)},${Math.round(z / 1.5)}`); }

  interface Lot { m: THREE.Matrix4; y: number; local: (x: number, y: number, z: number) => THREE.Vector3; look: number; lamp: number }
  /** Takes a free rectangle along the barrier, its front towards the road, or gives null when anything is there already. */
  function lot(s: number, side: number, len: number, back: number, deep: number, slope = 0.8): Lot | null {
    const a = beside(s, side, back), b = beside(s + len, side, back), dir = b.clone().sub(a).setY(0), run = dir.length();
    if (run < len * 0.75) return null;
    dir.normalize();
    const out = v3(-dir.z, 0, dir.x).multiplyScalar(side ? 1 : -1), mid = a.lerp(b, 0.5), spot = (x: number, z: number) => mid.clone().addScaledVector(dir, x).addScaledVector(out, z);
    for (let k = 0; k < 3; k++) mid.addScaledVector(out, Math.min(4, Math.max(0, ...[-0.5, -0.25, 0, 0.25, 0.5].map((e) => { const q = spot(e * len, 0); return back - behind(q.x, q.z).d; }))));
    const plan = (gap: number): Plan => [[-len / 2 + gap, gap], [len / 2 - gap, gap], [len / 2 - gap, deep - gap], [-len / 2 + gap, deep - gap]].map(([x, z]) => { const q = spot(x, z); return [q.x, q.z]; });
    let lo = Infinity, hi = -Infinity;
    const free = overPlan(plan(0.4), 2.4, (x, z) => {
      const y = floorAt(x, z);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      return hi - lo < slope && !isBusy(x, z) && behind(x, z).d > back - 0.7 && shoreAt(x, z) > 2.4 && !circuit.pitLanePoints.some((p) => (p[0] - x) ** 2 + (p[2] - z) ** 2 < 80);
    });
    if (!free) return null;
    overPlan(plan(0.7), 1, (x, z) => { busy.add(`${Math.round(x / 1.5)},${Math.round(z / 1.5)}`); });
    const y = (lo + hi) / 2, m = facing(mid.x, y, mid.z, -out.x, -out.z);
    return { m, y, look: Math.atan2(-out.x, -out.z), lamp: 0.4 * Math.exp(-back / 6), local: (x, h, z) => v3(x, h, z).applyMatrix4(m) };
  }
  function move(q: Lot, x: number, z: number, turn = 0, y = 0) { return q.m.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)); }
  function any<T>(list: readonly T[]): T { return list[Math.floor(rand() * list.length)]; }

  function buildTrackside() {
    const props = trackProps(), folk: Person[] = [], boards: THREE.BufferGeometry[] = [], screens: THREE.BufferGeometry[] = [], stands = new Map<number, Prefab>(), { place } = parts;
    const BRIGHT = ["#c9342c", "#1f5fae", "#e8e4da", "#1c8a7c", "#e0a02a", "#e8e4da", "#5a3f8c"], PALE = ["#f0ede4", "#f0ede4", "#e9e2d0", "#c9342c", "#1f5fae"], STEEL = ["#2f5f8a", "#8f3a2c", "#6f757a", "#2f6b57", "#c9ccd0", "#b0702a"], SEATS = ["#3f6fae", "#8f979e", "#b03a3a", "#2f8a86", "#c3c8cc", "#4c5560"];
    const person = (p: THREE.Vector3, look: number, kind: Person["kind"], sit = false) => folk.push({ x: p.x, y: p.y, z: p.z, look, kind, sit });
    /** People strolling and chatting in front of something. */
    const stroll = (q: Lot, count: number, half: number, near: number, far: number, kind: Person["kind"] = "fan") => { for (let i = 0; i < count; i++) { const p = q.local((rand() - 0.5) * 2 * half, 0, near + rand() * (far - near)); if (behind(p.x, p.z).d > 1.2) person(p.setY(floorAt(p.x, p.z)), rand() * 6.28, kind); } };
    const board = (q: Lot, wide: number, high: number, x: number, y: number, z: number) => {
      const g = new THREE.PlaneGeometry(wide, high), a = g.attributes.uv, from = Math.floor(rand() * 8) / 8;
      for (let i = 0; i < a.count; i++) a.setX(i, from + a.getX(i) * Math.max(1, Math.round(wide / high / 5)) / 8);
      boards.push(g.translate(x, y, z).applyMatrix4(q.m));
    };

    /** A run of open stands around a map point; `rows` high at best, lower where there is less room. */
    const grandstand = (x: number, z: number, length: number, rows: number, tint: string) => {
      const b = behind(...map.toWorld(x, z)), mid = (frames[b.i].sMeters), count = Math.round(length / 24.4), crowd: StandRow[] = [];
      if (b.d > 60) return;
      for (let k = 0; k < count; k++) for (let r = rows; r >= 6; r -= 4) {
        const q = lot(mid + (k - count / 2) * 24.4, b.side, 24, 2.4, r * TREAD + 1.6, 1.6);
        if (!q) continue;
        if (!stands.has(r)) stands.set(r, props.stand(r));
        place(stands.get(r)!, q.m, k % 4 === 3 ? "#c9ccd0" : tint, 0.12);
        board(q, 23.6, 1.2, 0, 1.05, 0.06); board(q, 23.6, 1.2, 0, STAND_Y + r * RISE - 0.1, -r * TREAD - 0.2);
        for (let i = 0; i < r; i++) for (const [from, to] of SECTIONS) crowd.push({ from: q.local(from, STAND_Y + i * RISE + 0.45, -i * TREAD - 0.5), to: q.local(to, STAND_Y + i * RISE + 0.45, -i * TREAD - 0.5), look: q.look });
        break;
      }
      buildStandCrowd(kit, crowd, arch, 0.88 + rand() * 0.08);
    };
    for (const [x, z, length, rows, tint] of STANDS) grandstand(x, z, length, rows, SEATS[tint]);

    // Each thing takes its place at metre s and answers how much length it used, 0 when it does not fit
    const things: Record<string, (s: number, side: number, back: number) => number> = {
      tents: (s, side, back) => {
        const count = 2 + Math.floor(rand() * 3), q = lot(s, side, count * 5.3, back, 6.5), tint = any(PALE);
        if (!q) return 0;
        for (let i = 0; i < count; i++) place(props.tent, move(q, (i - (count - 1) / 2) * 5.3, -3), rand() > 0.75 ? any(BRIGHT) : tint, q.lamp);
        stroll(q, count * 4, count * 2.6, -1.2, 2.6); pools.push({ m: poolAt(q, 0, 0.5, count * 3.4), color: WARM_POOL });
        return count * 5.3 + 2;
      },
      marquee: (s, side, back) => {
        const q = lot(s, side, 15.5, back, 11);
        if (!q) return 0;
        place(props.marquee, move(q, -0.7, -6.3), any(PALE), q.lamp); stroll(q, 9, 7, -1.5, 2);
        for (const x of [-5, 5]) place(props.banner, move(q, x, -0.6), any(BRIGHT), q.lamp);
        pools.push({ m: poolAt(q, 0, -1, 9), color: WARM_POOL });
        return 18;
      },
      suite: (s, side, back) => {
        const count = 4 + Math.floor(rand() * 3), q = lot(s, side, count * 6, back, 10.5, 0.6), tint = any(["#1c5fa8", "#1c8a7c", "#c9342c", "#2b2f36", "#c79a3a"]);
        if (!q) return 0;
        for (let i = 0; i < count; i++) {
          const x = (i - (count - 1) / 2) * 6;
          place(props.suite, move(q, x, -5, 0, 0.35), tint, q.lamp);
          for (const y of [0.5, 4.15]) lounge(q.m, 5.9, 3.1, x, y, -3.6, i * 0.125);
          if (i % 2) place(props.parasol, move(q, x + 1, -5.5, 0, 7.65), "#f0ede4");
          for (const y of [0.5, 4.15, 7.64]) for (let k = 0; k < 4; k++) person(q.local(x + (rand() - 0.5) * 5.4, y, -1.5 - rand() * (y > 7 ? 5 : 0.9)), q.look + (rand() - 0.5) * 1.6, "guest");
        }
        pools.push({ m: poolAt(q, 0, 1.5, count * 4), color: WARM_POOL });
        return count * 6 + 3;
      },
      containers: (s, side, back) => {
        const q = lot(s, side, 13.6, back, 6.2), high = rand() > 0.5;
        if (!q) return 0;
        for (let i = 0; i < 2; i++) for (let y = 0; y < (high && i ? 2 : 1); y++) place(props.container, move(q, (i - 0.5) * 6.6, -1.6 - (y ? 0.1 : 0), 0, y * 2.64), any(STEEL), q.lamp);
        place(props.generator, move(q, -3, -4.6), "#dfe2e4", q.lamp); place(props.container, move(q, 3.4, -4.7), any(STEEL), q.lamp);
        return 15;
      },
      truck: (s, side, back) => { const q = lot(s, side, 11.6, back, 2.9); if (!q) return 0; place(props.truck, move(q, 0, -1.45, rand() > 0.5 ? 0 : Math.PI), any(BRIGHT), q.lamp); return 13; },
      trucks: (s, side, back) => { const q = lot(s, side, 13, back, 12); if (!q) return 0; for (const x of [-4.4, 0, 4.4]) place(props.truck, move(q, x, -6, Math.PI / 2 * (rand() > 0.5 ? 1 : -1)), any(BRIGHT), q.lamp); return 15; },
      van: (s, side, back) => { const q = lot(s, side, 6.2, back, 2.5); if (!q) return 0; place(props.van, move(q, 0, -1.2, rand() > 0.5 ? 0 : Math.PI), any(["#e6e8ea", "#e6e8ea", "#23272c", "#1f5fae"]), q.lamp); return 8; },
      ambulance: (s, side, back) => { const q = lot(s, side, 6.2, back, 2.5); if (!q) return 0; const m = move(q, 0, -1.2, rand() > 0.5 ? 0 : Math.PI); place(props.van, m, "#eceeef", q.lamp); place(props.beacon, m); person(q.local(2.2, 0, 0.6), q.look, "crew"); return 9; },
      cars: (s, side, back) => { const q = lot(s, side, 17, back, 5.2); if (!q) return 0; for (let i = 0; i < 6; i++) if (rand() > 0.15) place(props.car, move(q, -7 + i * 2.8, -2.6, Math.PI / 2 * (rand() > 0.3 ? 1 : -1)), any(CARS), q.lamp); return 18; },
      coach: (s, side, back) => { const q = lot(s, side, 13.4, back, 3); if (!q) return 0; place(props.coach, move(q, 0, -1.5), any(["#2c8f5a", "#c9342c", "#e6e8ea", "#6a3f8c"]), q.lamp); return 15; },
      taxis: (s, side, back) => { const q = lot(s, side, 16.5, back, 2.3); if (!q) return 0; for (const x of [-5.6, 0, 5.6]) { const m = move(q, x, -1.1); place(props.car, m, any(["#2466b8", "#e0b41e", "#c9342c"]), q.lamp); place(props.taxi, m); } return 18; },
      crane: (s, side, back) => { const q = lot(s, side, 11, back, 3.2); if (!q) return 0; place(props.crane, move(q, -1.6, -1.6), "#fff", q.lamp); person(q.local(4, 0, -0.6), q.look, "marshal"); person(q.local(4.9, 0, -0.9), q.look + 1, "marshal"); return 13; },
      kiosk: (s, side, back) => { const q = lot(s, side, 6, back, 5); if (!q) return 0; place(props.kiosk, move(q, 0, -2.6), any(BRIGHT), q.lamp); stroll(q, 6, 2.6, -1.4, 0.8); pools.push({ m: poolAt(q, 0, -0.6, 4.5), color: WARM_POOL }); return 8; },
      toilets: (s, side, back) => { const q = lot(s, side, 8, back, 1.8); if (!q) return 0; place(props.toilets, move(q, 0, -0.8), any(["#2f6ca8", "#2f8a6a"]), q.lamp); return 10; },
      flags: (s, side, back) => { const q = lot(s, side, 12, back, 1.4); if (!q) return 0; const tint = any(BRIGHT); for (let i = 0; i < 5; i++) place(props.banner, move(q, -5.4 + i * 2.6, -0.7), i % 2 ? "#e8e4da" : tint, q.lamp); return 14; },
      mast: (s, side, back) => { const q = lot(s, side, 2.4, back, 1.6, 0.5); if (!q) return 0; place(props.mast, move(q, 0, -0.8, (rand() - 0.5) * 1.4 + (back > 12 ? 0 : Math.PI)), "#fff", q.lamp); pools.push({ m: poolAt(q, 0, back > 12 ? 5 : -6, 13), color: COOL_POOL }); return 5; },
      camera: (s, side, back) => { const q = lot(s, side, 2.8, back, 2.8, 0.6); if (!q) return 0; place(props.tower, move(q, 0, -1.4), any(BRIGHT), q.lamp); person(q.local(-0.3, 4.75, -1.2), q.look + 0.5, "photographer"); person(q.local(0.7, 4.75, -1.8), q.look - 0.6, "crew"); return 6; },
      screen: (s, side, back) => {
        const q = lot(s, side, 13, back, 4, 0.8);
        if (!q) return 0;
        place(props.frame, move(q, 0, -1), "#fff", q.lamp * 0.5);
        const g = new THREE.PlaneGeometry(10.4, 5.85).translate(0, 6.85, -1.04); screens.push(g.applyMatrix4(q.m));
        pools.push({ m: poolAt(q, 0, 4, 9), color: BLUE_POOL }); stroll(q, 10, 6, 1, 5);
        return 16;
      },
      crowd: (s, side, back) => {
        const len = 23, q = lot(s, side, len, back, 4, 1.6);
        if (!q) return 0;
        for (let x = 1.15; x < len; x += 2.3) { const p = beside(s + x, side, back + 0.3), a = beside(s + x - 1, side, back), b = beside(s + x + 1, side, back); place(props.rail, facing(p.x, floorAt(p.x, p.z), p.z, b.z - a.z, a.x - b.x), "#fff", q.lamp); }
        for (let r = 0; r < 4; r++) for (let x = rand(); x < len; x += 0.62 + rand() * (0.25 + r * 0.45)) { const p = beside(s + x, side, back + 0.75 + r * 0.72 + rand() * 0.3), f = beside(s + x, side, 0); person(p.setY(floorAt(p.x, p.z)), Math.atan2(f.x - p.x, f.z - p.z), "fan"); }
        return len + 1;
      },
      marshals: (s, side, back) => {
        const q = lot(s, side, 4, back, 1.6, 0.8);
        if (!q) return 0;
        for (let i = 0; i < 3; i++) person(q.local(-1.3 + i * 1.2, 0, -0.5 - rand() * 0.5), q.look + (rand() - 0.5) * 0.8, "marshal");
        return 6;
      },
      podium: (s, side, back) => {
        // A lit front of shops and lounges with awnings and planters; roof gardens and plant for the helicopter
        const len = 26 + Math.floor(rand() * 4) * 5, deep = 15 + rand() * 5, q = lot(s, side, len, back + 3, deep, 1.4);
        if (!q) return 0;
        const high = 9 + Math.floor(rand() * 4) * 3.6, rect = (x0: number, x1: number, z0: number, z1: number): Plan => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = q.local(x, 0, z); return [p.x, p.z]; }), e = len / 2, tint = any(["#5f8fae", "#94bcc8", "#8a94cc", "#6fae98", "#a9bccb"]), y = q.y;
        towers.volume(rect(-e, e, -deep, 0), y - 1.5, y + high, any(["glass", "bands", "glass"] as const), { tint, lit: 0.62, base: y });
        towers.volume(rect(-e - 0.4, e + 0.4, -deep - 0.4, 1.1), y + 4.9, y + 5.4, "plain", { tint: "#c9ccd0" });
        for (const [x0, x1, z0, z1] of [[-e, e, -0.4, 0], [-e, e, -deep, 0.4 - deep], [-e, 0.4 - e, -deep, 0], [e - 0.4, e, -deep, 0]]) towers.volume(rect(x0, x1, z0, z1), y + high, y + high + 1.1, "plain", { tint: "#b6babd" });
        towers.volume(rect(-e * 0.3, e * 0.25, -deep * 0.8, -deep * 0.45), y + high, y + high + 3.4, "plain", { tint: "#8f959a" });
        towers.volume(rect(-e + 1, e - 1, 1.12, 1.2), y + 5, y + 5.3, "glow", { tint: any(["#ffc27a", "#6fd0ff", "#ffc27a", "#ff7ab0"]), lit: 1.1 });
        for (let x = -e + 3; x < e - 2; x += 5.2) { place(props.planter, move(q, x, 1.9), "#fff", q.lamp); if (rand() > 0.4) place(props.parasol, move(q, x + 2.4, 2, 0, 0), any(PALE), q.lamp); }
        for (let i = 0; i < 5; i++) place(props.planter, move(q, -e + 3 + rand() * (len - 6), -2 - rand() * (deep * 0.35), 0, high + 0.3), "#fff");
        stroll(q, 9, e, 0.8, 2.8, "guest"); pools.push({ m: poolAt(q, 0, 2, len * 0.42), color: WARM_POOL });
        return len + 5;
      },
      green: () => 22,
    };
    const zoneAt = (p: THREE.Vector3) => { const [x, z] = map.toMap(p.x, p.z); let best: keyof typeof ROWS = "park", d = Infinity; for (const [a, b, kind] of ZONES) { const e = (a - x) ** 2 + (b - z) ** 2; if (e < d) { d = e; best = kind; } } return ROWS[best]; };
    /** Walks one side of the lap and sets up what the zone asks for, one thing after another. */
    const line = (row: 0 | 1 | 2, back: number, pause: number) => {
      for (const side of [0, 1]) for (let s = rand() * 6, last = ""; s < fine.totalLengthM - 6;) {
        const list = zoneAt(beside(s, side, 14))[row];
        let used = 0;
        for (let k = 0, from = Math.floor(rand() * list.length); !used && k < list.length; k++) {
          const name = list[(from + k) % list.length];
          if (name === last && list.length > 2) continue;
          used = things[name](s, side, back);
          if (used) last = name;
        }
        s += used ? used + rand() * pause : 4;
      }
    };
    line(0, 2.4, 14); line(1, 7.4, 3); line(2, 23, 9);

    paintRoads([props.car, props.coach]);
    const regions = new Map<string, Person[]>();
    for (const p of folk) { const key = `${Math.floor(p.x / 450)},${Math.floor(p.z / 450)}`; regions.set(key, [...(regions.get(key) ?? []), p]); }
    for (const people of regions.values()) buildPeople(kit, people, arch);
    const cloth = standard(0xffffff, 0.7, 0, { map: keep(makeHoardingTex()), emissive: 0xffffff, emissiveIntensity: 0 });
    cloth.emissiveMap = cloth.map; onNight.push((k) => { cloth.emissiveIntensity = k * 0.12; });
    add(boards, cloth, false);
    const show = new THREE.MeshBasicMaterial({ map: keep(screenTex()) });
    onNight.push((k) => { show.color.setScalar(k ? 1.25 : 0.7); });
    add(screens, show, false);
  }

  /** Paint, drains and covers on the service road, its kerbstones, and lanes, lamps and parked cars on the city streets. */
  function paintRoads(streetCars: [car: Prefab, coach: Prefab]) {
    const paint = createParts(uNight, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, roughness: 0.9 }), quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mark = prefab([[quad, "~1"]]);
    const drain = prefab([[new THREE.PlaneGeometry(0.42, 0.95).rotateX(-Math.PI / 2), "#4a4e52"], ...[-0.36, -0.18, 0, 0.18, 0.36].map((z): Part => [new THREE.PlaneGeometry(0.34, 0.08).rotateX(-Math.PI / 2).translate(0, 0.004, z), "#0c0d0f"])]);
    const cover = prefab([[new THREE.CircleGeometry(0.42, 14).rotateX(-Math.PI / 2), "#5a5e62"], [new THREE.RingGeometry(0.3, 0.34, 14).rotateX(-Math.PI / 2).translate(0, 0.004, 0), "#24272a"]]);
    const lay = (what: Prefab, p: THREE.Vector3, dx: number, dz: number, w: number, l: number, tint: string, lamp = 0) => paint.place(what, facing(p.x, floorAt(p.x, p.z) + 0.04, p.z, dx, dz, w, 1, l), tint, lamp);
    for (const side of [0, 1]) {
      let kerb: THREE.Vector3[][] = [];
      const finish = () => { if (kerb.length > 1) parts.place(prefab([[flat(loft(kerb)), "#a9a8a2", 0.12]]), new THREE.Matrix4()); kerb = []; };
      for (let s = 0, k = 0; s < fine.totalLengthM; s += 4, k++) {
        const p = beside(s, side, 5.5), q = beside(s + 4, side, 5.5), dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), on = Math.abs(behind(p.x, p.z).d - 5.5) < 0.35 && shoreAt(p.x, p.z) > 2 && !onStreet(p.x, p.z), open = on && !isBusy(p.x, p.z);
        if (open && len > 2) {
          const mid = p.clone().lerp(q, 0.5);
          lay(mark, mid, dx, dz, 0.11, len, "#b98f1c", 0.1); lay(mark, beside(s + 2, side, 5.25), dx, dz, 0.11, len, "#b98f1c", 0.1);
          if (k % 4 === 1) lay(drain, beside(s, side, 5.78), dx, dz, 1, 1, "#fff");
          if (k % 11 === 4) lay(cover, beside(s, side, 2.2 + (k % 3)), dx, dz, 1, 1, "#fff", 0.1);
        }
        const a = beside(s, side, 6.02), b = beside(s, side, 6.38), y = floorAt(a.x, a.z), y2 = floorAt(b.x, b.z);
        if (on && !isBusy(b.x, b.z)) kerb.push([a.clone().setY(y - 0.1), a.clone().setY(y + 0.13), b.clone().setY(y + 0.13), b.clone().setY(y2 - 0.1)]); else finish();
        if (kerb.length > 24) { const last = kerb[kerb.length - 1]; finish(); kerb.push(last); }
      }
      finish();
    }
    for (const [w, ...path] of STREETS) for (let i = 1; i < path.length; i++) {
      const a = V(path[i - 1][0], 0, path[i - 1][1]), b = V(path[i][0], 0, path[i][1]), dir = b.clone().sub(a), len = dir.length(), across = v3(-dir.z, 0, dir.x).normalize();
      dir.normalize();
      for (let t = 4, k = 0; t < len - 3; t += 8, k++) {
        const p = a.clone().addScaledVector(dir, t), d = behind(p.x, p.z).d;
        if (d < 8 || d > 700 || shoreAt(p.x, p.z) < 6) continue;
        lay(mark, p, dir.x, dir.z, 0.14, 3.4, "#d8d8d2", 0.12);
        for (const e of [-1, 1]) {
          lay(mark, p.clone().addScaledVector(across, e * (w / 2 - 0.7)), dir.x, dir.z, 0.13, 8, "#b98f1c", 0.1);
          if (w > 15) lay(mark, p.clone().addScaledVector(across, e * w * 0.22), dir.x, dir.z, 0.1, 2.2, "#c9c9c4", 0.08);
          if (k % 5 === (e > 0 ? 0 : 2)) { const q = p.clone().addScaledVector(across, e * (w / 2 + 1.6)); if (behind(q.x, q.z).d > 9) lampPost(q.x, floorAt(q.x, q.z), q.z, 7.5); }
          if (rand() < 0.16 && d > 24) { const q = p.clone().addScaledVector(across, e * w * (rand() > 0.5 ? 0.13 : 0.34)), big = rand() < 0.15; parts.place(streetCars[big ? 1 : 0], facing(q.x, floorAt(q.x, q.z), q.z, dir.z * e, -dir.x * e), big ? any(["#2c8f5a", "#c9342c", "#e6e8ea"]) : any(CARS), 0.05); }
        }
      }
    }
    paint.flush(arch);
  }

  // Rain trees along the boulevards, palms on the waterfront, groups on the lawns and beside the walls
  function buildGreenery() {
    const picks = { palm: [] as THREE.Matrix4[], broadleaf: [] as THREE.Matrix4[] }, beds: XZ[] = [];
    const roomFor = (wx: number, wz: number, back: number) => {
      if (!kit.clear(wx, wz, 2.6, 9) || shoreAt(wx, wz) < 3 || [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([a, b]) => isBusy(wx + a, wz + b))) return false;
      return behind(wx, wz).d > back;
    };
    const plant = (kind: "palm" | "broadleaf", wx: number, wz: number, size: number) => {
      if (!roomFor(wx, wz, 8)) return false; // off the asphalt strip, crowns clear of the fence
      const a = rand() * 6.28, s = size * (0.85 + rand() * 0.3);
      picks[kind].push(facing(wx, kit.ground(wx, wz).h - 0.1, wz, Math.sin(a), Math.cos(a), s, s * (0.9 + rand() * 0.25), s));
      kit.claim(wx, wz, 4);
      busy.add(`${Math.round(wx / 1.5)},${Math.round(wz / 1.5)}`);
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
    for (let i = 0; i < 700; i++) plant(rand() > 0.85 ? "palm" : "broadleaf", kit.cx + (rand() - 0.5) * 1900, kit.cz + (rand() - 0.5) * 1700, 1.1 + rand() * 0.5);
    // A round pit under every tree in the paving
    if (groundPaint) for (const [x, z] of beds) { groundPaint.fillStyle = "#f00"; groundPaint.beginPath(); groundPaint.arc(x, z, 2.4, 0, 7); groundPaint.fill(); }
    paintLap((i, side) => lawns[side][i] === 1);
    const spots = (["palm", "broadleaf"] as const).flatMap((kind) => picks[kind].map(({ elements: e }) =>
      ({ kind, x: e[12], y: e[13], z: e[14], height: Math.hypot(e[4], e[5], e[6]) * 8.2, open: true })));
    kit.group.add(buildForest(spots, rand, keep, 70));
  }

  return {
    skip: ["pit", "stands", "masts", "bridges", "city", "trees"],
    update: town?.update,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      uNight.value = night;
      towers.setNight(night);
      for (const f of onNight) f(night);
    },
  };
}

export const marinaBay: Venue = { load: () => loadMap("marina-bay"), shape, build }; // map made by: node scripts/circuit-3d.mjs map marina-bay
