import * as THREE from "three";
import type { BuiltCircuit3D, NightFlightAtmosphere } from "./nightflight-types";
import {
  C, WORLD_UP, bankRise, clamp, computeCircuitMetrics, computeTrackside, createDisposer, densifyCircuit, extrudeDualWallProfile, groundUniforms, makeBox, makeCanvasTex,
  mergeGeometries, surfaceMaterial,
  type TracksideSide,
} from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { createTowers, facadeTextures } from "./nightflight-buildings";
import { fbm, mulberry, smooth } from "./nightflight-noise";
import { buildForest, type TreeKind, type TreeSpot } from "./nightflight-vegetation";
import { planHelicopter, type HeliOffset } from "./nightflight-heli";
import { DEFAULT_RENDER_QUALITY, type RenderQuality } from "./nightflight-quality";
import { VENUES } from "./nightflight-venues";
import { buildWater } from "./nightflight-water";

// ============================================================================
// Trackside world: terrain, water, trees, buildings, grandstands, pit building.
// The track itself is real telemetry; everything around it is a stylised guess
// at the venue's landscape, not a survey of the actual buildings.
// ============================================================================

export interface Scenery {
  sunTurn?: number; // degrees from east towards south that the whole sky turns, so that the sun stands where it does on race day
  moon?: number; // share of the usual night light, for venues with their own lamps or none at all
  street: boolean; // walls right at the track edge
  streetPaint?: boolean; // dashed road markings and crossings behind race markings
  armco?: boolean; // steel barriers instead of concrete on a street circuit
  ground: "grass" | "desert" | "city";
  groundA: string; groundB: string;
  trees: TreeKind[]; treeCount: number;
  hillsM: number;
  city: number; // buildings along the track
  facade: "tower" | "riviera";
  waterDeg: number | null; // direction of the shoreline from the circuit centre
  kerb?: string; // second kerb colour next to red, white unless given
  orbit?: { from: number; to: number; elev: number; dist: number }; // low start view: behind turn `from`, looking at turn `to`
}

const PARK: Scenery = {
  street: false, ground: "grass", groundA: "#41582a", groundB: "#5f6f35", trees: ["broadleaf"], treeCount: 3600,
  hillsM: 60, city: 0, facade: "tower", waterDeg: null,
};
const DRY: Scenery = { ...PARK, groundA: "#7c7f45", groundB: "#9a8d58", treeCount: 2200, hillsM: 120 };
const FOREST: Scenery = { ...PARK, groundA: "#385026", groundB: "#51682f", trees: ["conifer", "conifer", "broadleaf"], treeCount: 5200, hillsM: 260 };
const DESERT: Scenery = { ...PARK, ground: "desert", groundA: "#b99a6b", groundB: "#cfb384", trees: ["palm"], treeCount: 260, hillsM: 45 };
const CITY: Scenery = { ...PARK, street: true, ground: "city", groundA: "#6f6d68", groundB: "#85827b", treeCount: 1100, hillsM: 40, city: 420 };

const SCENERY: Record<string, Partial<Scenery> & { base: Scenery }> = {
  melbourne: { base: PARK, city: 60 },
  shanghai: { base: PARK, hillsM: 15, city: 90 },
  silverstone: { base: PARK, hillsM: 12, treeCount: 1300 },
  hockenheimring: { base: FOREST, hillsM: 40 },
  monza: { base: PARK, treeCount: 5200, hillsM: 120 },
  imola: { base: PARK, hillsM: 140, city: 50, facade: "riviera" },
  montreal: { base: PARK, street: true, waterDeg: 200, city: 60 },
  interlagos: { base: PARK, trees: ["broadleaf", "palm"], city: 160 },
  suzuka: { base: PARK, treeCount: 4800, hillsM: 200 },
  sepang: { base: PARK, trees: ["palm", "broadleaf"], treeCount: 3800, hillsM: 90 },
  zandvoort: { base: DRY, groundA: "#b8a877", groundB: "#d4c79a", trees: ["conifer", "conifer", "broadleaf"], treeCount: 500, hillsM: 30, waterDeg: 270 }, // pale dune sand
  istanbul: { base: DRY }, catalunya: { base: DRY, groundA: "#938a50", groundB: "#b7a56c", treeCount: 1100, hillsM: 150 }, "paul-ricard": { base: DRY }, portimao: { base: DRY, treeCount: 900 },
  austin: { base: DRY, hillsM: 30 }, hungaroring: { base: DRY, treeCount: 1600, hillsM: 90, groundA: "#a39a55", groundB: "#c9b974" }, mugello: { base: PARK, hillsM: 240, treeCount: 4400 },
  spielberg: { base: FOREST, hillsM: 520, treeCount: 4200, groundA: "#46692b", groundB: "#6a8638" }, "spa-francorchamps": { base: FOREST, treeCount: 6000, hillsM: 210, moon: 0.6, kerb: "#f0b400", orbit: { from: 2, to: 3, elev: 11, dist: 320 } }, nurburgring: { base: FOREST },
  "mexico-city": { base: PARK, city: 120, hillsM: 220 },
  bahrain: { base: DESERT }, lusail: { base: DESERT, city: 30, moon: 0.14 },
  "yas-marina": { base: DESERT, city: 28, treeCount: 700, waterDeg: 300, hillsM: 10 },
  jeddah: { base: CITY, trees: ["palm"], ground: "desert", groundA: "#7a6e5c", groundB: "#92856f", waterDeg: null, hillsM: 10, city: 220, treeCount: 300, moon: 0.14 },
  miami: { base: CITY, trees: ["palm"], ground: "grass", groundA: "#5d7a34", groundB: "#7d8f48", hillsM: 0, city: 150 },
  "las-vegas": { base: DESERT, street: true, groundA: "#58503f", groundB: "#6f6450", hillsM: 420, treeCount: 500, moon: 0.14 },
  "marina-bay": { base: CITY, trees: ["palm", "broadleaf"], waterDeg: 90, hillsM: 0 },
  baku: { base: CITY, ground: "desert", waterDeg: 90, hillsM: 120, groundA: "#8a8070", groundB: "#a89d86", treeCount: 450 },
  monaco: { base: CITY, sunTurn: 73, streetPaint: false, moon: 0.5, armco: true, facade: "riviera", groundA: "#77726a", groundB: "#928b7e", hillsM: 0, treeCount: 3400 },
  sirius: { base: CITY, waterDeg: 250, hillsM: 420, city: 120 },
  madring: { base: CITY, ground: "desert", groundA: "#9a8a64", groundB: "#b2a074", hillsM: 90, city: 260 },
};

export function sceneryFor(circuitId: string): Scenery {
  const { base, ...over } = SCENERY[circuitId] ?? { base: PARK };
  return { ...base, ...over };
}

/** What a hand-made venue gets to build with; everything is in world metres, y up. */
export interface VenueKit {
  circuit: BuiltCircuit3D; sc: Scenery; sides: [left: TracksideSide, right: TracksideSide];
  cx: number; cz: number; radius: number; seaY: number;
  /** Added objects are disposed with the scenery; `arch` can be switched off by the user, `group` cannot. */
  group: THREE.Group; arch: THREE.Group;
  rand: () => number; uTime: { value: number };
  ground: (x: number, z: number) => { h: number; d: number };
  /** Height of the terrain as it is drawn: its triangles are 14 m wide, so it differs a little from `ground`. */
  surface: (x: number, z: number) => number;
  clear: (x: number, z: number, margin: number, pitMargin?: number) => boolean;
  /** The barrier on each side at every frame of `densifyCircuit(circuit, 3)`, without its quick steps: whatever runs along the track starts behind it. */
  front: [left: Float32Array, right: Float32Array];
  /** Moves a footprint behind the barriers while preserving its height above the ground. Null when no clear position is within `reach`. */
  settle: <T extends { x: number; y: number; z: number; inX: number; inZ: number }>(spot: T, half: number, deep: number, reach?: number) => T | null;
  claim: (x: number, z: number, r: number) => void;
  /** True on claimed ground, round the pit lane and in the sea. */
  taken: (x: number, z: number) => boolean;
  facing: (x: number, y: number, z: number, dirX: number, dirZ: number, sx?: number, sy?: number, sz?: number) => THREE.Matrix4;
  instance: (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], parent: THREE.Group, colors?: THREE.Color[]) => void;
  keep: <T extends THREE.Texture | null>(texture: T) => T;
  /** The quality preset in force; it picks the size of downloaded photos. */
  quality: RenderQuality;
}
export interface Venue {
  /** What has to be there before anything can be built, such as the map of a town. */
  load?: () => Promise<unknown>;
  /** Reshapes the terrain; h is the generic height, d the distance to the track. */
  shape?: (x: number, z: number, h: number, d: number, circuit: BuiltCircuit3D) => number;
  /** Where woods stand: 0 open ground to 1 closed forest, the share of conifers in it, and tarmac (0..1) for car parks and paddocks. */
  woods?: (x: number, z: number, d: number, circuit: BuiltCircuit3D) => { wood: number; conifer: number; paved?: number };
  /** Runs before the generic props, so whatever it claims stays free of them. `skip` turns generic parts off. */
  build: (kit: VenueKit) => {
    skip?: Array<"terrain" | "pit" | "stands" | "masts" | "bridges" | "city" | "trees">;
    applyAtmosphere?: (atmosphere: NightFlightAtmosphere) => void;
    update?: (elapsedSec: number, camera: THREE.PerspectiveCamera) => void;
    /** For real towns: the helicopter camera flies round whatever would hide the car. */
    planHeli?: boolean;
  };
}

export interface BuiltNightEnvironment {
  group: THREE.Group;
  architectureGroup: THREE.Group;
  applyAtmosphere: (atmosphere: NightFlightAtmosphere) => void;
  update: (elapsedSec: number, camera: THREE.PerspectiveCamera) => void;
  /** Where the helicopter camera belongs at a point of the lap; null = the usual place. */
  heli: ((progress: number) => HeliOffset) | null;
  dispose: () => void;
}

/** Without its map a venue falls back to the generic scenery, so a failed download costs the town and not the race. */
export const loadScenery = async (circuitId: string): Promise<void> => { await VENUES[circuitId]?.load?.().catch((error: unknown) => console.warn("3D scenery:", error)); };

export function buildNightEnvironment(circuit: BuiltCircuit3D, sc: Scenery, circuitId: string, quality: RenderQuality = DEFAULT_RENDER_QUALITY): BuiltNightEnvironment {
  const venue = VENUES[circuitId];
  const group = new THREE.Group(), arch = new THREE.Group();
  group.name = "SlipstreamScenery";
  arch.name = "CircuitArchitectureProps";
  group.add(arch);
  const { frames, pitLanePoints: pit, trackHalfWidthM: hw } = circuit, n = frames.length;
  const { cx, cz, minY, radius } = computeCircuitMetrics(circuit);
  const rand = mulberry(Math.round(circuit.totalLengthM * 10)), textures: THREE.Texture[] = [], uTime = { value: 0 };
  // The very barriers the track mesh gets, read at every third of its frames
  const fine = densifyCircuit(circuit, 3), fineSides = computeTrackside(fine, sc.street), third = <T extends Float32Array | Uint8Array>(a: T) => a.filter((_, i) => i % 3 === 0) as T;
  const sides = fineSides.map((s) => ({ wall: third(s.wall), edge: third(s.edge), gap: third(s.gap), runoff: third(s.runoff), kerb: third(s.kerb), pit: third(s.pit) })) as unknown as [TracksideSide, TracksideSide];
  const keep = <T extends THREE.Texture | null>(t: T): T => { if (t) textures.push(t); return t; };

  // --- Terrain height: follows the nearest track, rolls away into hills, drops below the waterline on one side ---
  const fx = Float64Array.from(frames, (f) => f.pos[0]), fy = Float64Array.from(frames, (f) => f.pos[1]), fz = Float64Array.from(frames, (f) => f.pos[2]);
  const wdir = sc.waterDeg == null ? null : [Math.sin((sc.waterDeg * Math.PI) / 180), Math.cos((sc.waterDeg * Math.PI) / 180)];
  let shore = -Infinity;
  if (wdir) for (const p of [...frames.map((f) => f.pos), ...pit]) shore = Math.max(shore, (p[0] - cx) * wdir[0] + (p[2] - cz) * wdir[1]);
  shore += 70;
  const seaY = minY - 3, inland = (x: number, z: number) => (wdir ? shore + fbm(x / 160, z / 160) * 90 - ((x - cx) * wdir[0] + (z - cz) * wdir[1]) : Infinity);

  const ground = (x: number, z: number) => {
    let near = Infinity, env = Infinity, sum = 0, w = 0;
    for (let i = 0; i < n; i++) {
      const d2 = (fx[i] - x) ** 2 + (fz[i] - z) ** 2;
      if (d2 < near) near = d2;
      const k = 1 / (d2 + 30) ** 3;
      sum += fy[i] * k; w += k;
      env = Math.min(env, fy[i] + 0.2 * Math.max(0, Math.sqrt(d2) - 12));
    }
    const d = Math.sqrt(near);
    let h = Math.min(sum / w, env) - 0.55;
    h += (fbm(x / 95, z / 95) - 0.5) * 9 * smooth(45, 260, d) + fbm(x / 1150 + 5, z / 1150) ** 1.6 * sc.hillsM * 1.9 * smooth(260, 2300, d);
    const sea = inland(x, z);
    if (sea < 60) h += (seaY - 7 - h) * smooth(60, -10, sea);
    if (venue?.shape) h = venue.shape(x, z, h, d, circuit);
    return { h, d };
  };

  const axis = (c: number) => {
    const out: number[] = [], half = radius + 140;
    for (let v = -half; v <= half; v += 14) out.push(v);
    for (let v = out[out.length - 1], s = 20; v < 8200; s *= 1.22) { v += s; out.push(v); }
    for (let v = -half, s = 20; v > -8200; s *= 1.22) { v -= s; out.unshift(v); }
    return out.map((v) => v + c);
  };
  // Countryside gets woods; streets and deserts keep loose trees
  const wooded = sc.ground === "grass" && sc.treeCount >= 2000, share = sc.trees.filter((t) => t === "conifer").length / sc.trees.length;
  const woods = (x: number, z: number, d: number): { wood: number; conifer: number; paved?: number } => {
    if (venue?.woods) return venue.woods(x, z, d, circuit);
    const edge = 0.74 - sc.treeCount / 17000;
    return { wood: wooded ? smooth(edge, edge + 0.05, fbm(x / 170 + 40, z / 170)) : 0, conifer: share && smooth(0.62 - share * 0.35, 0.66 - share * 0.35, fbm(x / 210 + 9, z / 210 + 70)) };
  };
  const slot = (list: number[], v: number) => {
    let a = 0, b = list.length - 2;
    while (a < b) { const m = (a + b + 1) >> 1; if (list[m] <= v) a = m; else b = m - 1; }
    return a;
  };
  const xs = axis(cx), zs = axis(cz), nx = xs.length, tIdx: number[] = [];
  const tPos = new Float32Array(nx * zs.length * 3), far = new Float32Array(nx * zs.length), aWood = new Float32Array(nx * zs.length), aPaved = new Float32Array(nx * zs.length);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const v = j * nx + i, g = ground(x, z), cover = woods(x, z, g.d);
    tPos.set([x, g.h, z], v * 3); far[v] = g.d; aWood[v] = cover.wood; aPaved[v] = cover.paved ?? 0;
    if (i < nx - 1 && j < zs.length - 1) tIdx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
  }));
  /** Height and distance to the track read off the terrain mesh itself, so what stands on it neither floats nor sinks. */
  const onMesh = (x: number, z: number) => {
    const i = slot(xs, x), j = slot(zs, z), u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), w = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1), v = j * nx + i;
    const lerp = (get: (k: number) => number) => (u + w < 1
      ? get(v) + u * (get(v + 1) - get(v)) + w * (get(v + nx) - get(v))
      : get(v + nx + 1) + (1 - u) * (get(v + nx) - get(v + nx + 1)) + (1 - w) * (get(v + 1) - get(v + nx + 1)));
    return { h: lerp((k) => tPos[k * 3 + 1]), d: lerp((k) => far[k]) };
  };
  // The grid is far coarser than the road: wherever it comes through the road or its verge, that cell sinks by as much as it stands too high
  fine.frames.forEach((f, i) => {
    for (const s of [-1, 1]) {
      const edge = fineSides[s < 0 ? 0 : 1].edge[i], steps = Math.ceil(edge / 3.5);
      for (let k = 0; k <= steps; k++) {
        const lat = (s * edge * k) / steps, x = f.pos[0] + f.right[0] * lat, z = f.pos[2] + f.right[2] * lat;
        const top = f.pos[1] + bankRise(f.bank, lat, hw, Math.max(6, edge - hw)) - 0.6, over = onMesh(x, z).h - top, v = slot(zs, z) * nx + slot(xs, x);
        if (over > 0) for (const c of [v, v + 1, v + nx, v + nx + 1]) tPos[c * 3 + 1] = Math.max(tPos[c * 3 + 1] - over, Math.min(tPos[c * 3 + 1], top));
      }
    }
  });
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute("aFar", new THREE.BufferAttribute(far, 1));
  terrainGeo.setAttribute("aWood", new THREE.BufferAttribute(aWood, 1));
  terrainGeo.setAttribute("aPaved", new THREE.BufferAttribute(aPaved, 1));
  terrainGeo.setIndex(tIdx);
  terrainGeo.computeVertexNormals();
  const soil = groundUniforms(sc, textures);
  const terrain = new THREE.Mesh(terrainGeo, surfaceMaterial("terrain", {
    ...soil, uSeaY: { value: wdir ? seaY : -1e6 }, uCity: { value: sc.ground === "city" ? 1 : 0 },
    uGrass: { value: sc.ground === "grass" ? 1 : 0 }, uWooded: { value: sc.ground === "desert" || wooded ? 0 : clamp(sc.treeCount / 4000, 0.25, 1) },
  }, ["aFar", "aWood", "aPaved"], /* glsl */ `
    vec2 p = vWPos.xz;
    col = groundAlbedo(p, dist, bump);
    float wn = fbm2(p * 0.0062) * 0.7 + fbm2(p * 0.05) * 0.3;
    float fine = texture2D(tGravel, p / 3.0).r, mid = vnoise(p * 0.35) * 0.6 + vnoise(p * 1.3) * 0.4;
    if (uGrass > 0.5) {
      // Meadows of different ages, then rough grass gone to seed past the mown strip, then bare earth
      float meadow = vnoise(p * 0.0042 + 11.0), dry = fbm2(p * 0.021 + 3.0);
      col *= mix(vec3(0.78, 0.86, 0.72), vec3(1.16, 1.05, 0.9), smoothstep(0.25, 0.8, meadow * 0.6 + dry * 0.4));
      float rough0 = smoothstep(26.0, 40.0, v_aFar + (dry - 0.5) * 22.0);
      // Clumps blend together with distance, or they read as camouflage from the air
      float clump = mix(mid, 0.5, smoothstep(50.0, 220.0, dist) * 0.8), tufts = smoothstep(0.35, 0.75, clump * 0.75 + fine * 0.35);
      col = mix(col, mix(col * 0.62, vec3(0.2, 0.17, 0.075), tufts * 0.45) * (0.82 + 0.36 * clump), rough0 * 0.8);
      bump += rough0 * (mid * 0.35 + tufts * 0.12) * (1.0 - smoothstep(30.0, 160.0, dist));
      float dirt = smoothstep(0.66, 0.74, fbm2(p * 0.034 + 40.0) + (mid - 0.5) * 0.16) * smoothstep(20.0, 34.0, v_aFar);
      col = mix(col, vec3(0.17, 0.125, 0.082) * (0.5 + 0.95 * fine), dirt * 0.8);
      // Hay meadows and pasture where it is open and far from the track
      float strip = smoothstep(-0.25, 0.25, sin(dot(p, normalize(vec2(0.8, 0.6))) * 0.55));
      col = mix(col, col * mix(vec3(1.12, 1.08, 0.9), vec3(0.86, 0.92, 0.82), strip), smoothstep(170.0, 260.0, v_aFar) * (1.0 - smoothstep(500.0, 1500.0, dist)));
    }
    // Lawns between the blocks of a street circuit, woodland on the distant slopes
    // The branches below only skip noise whose weight is zero, so the picture is unchanged (the texture fetch stays outside: derivatives)
    float cityK = uCity * smoothstep(0.52, 0.56, wn) * smoothstep(34.0, 40.0, v_aFar);
    if (cityK > 0.0) col = mix(col, vec3(0.085, 0.15, 0.035) * (0.5 + fine), cityK);
    float woods = smoothstep(0.62 - uWooded * 0.3, 0.7 - uWooded * 0.25, wn) * smoothstep(220.0, 700.0, v_aFar) * step(0.01, uWooded);
    if (woods > 0.0) col = mix(col, vec3(0.03, 0.058, 0.02) * (0.55 + 0.9 * vnoise(p * 0.09)), woods);
    // Forest floor under the trees; from far away it has to pass for the canopy itself
    float floorK = smoothstep(0.25, 0.75, v_aWood + (mid - 0.5) * 0.3);
    if (floorK > 0.0) {
      vec3 litter = mix(vec3(0.062, 0.05, 0.03), vec3(0.04, 0.06, 0.022), smoothstep(0.35, 0.65, mid)) * (0.6 + 0.8 * fine);
      vec3 canopy = mix(vec3(0.022, 0.036, 0.016), vec3(0.05, 0.075, 0.024), vnoise(p * 0.012 + 5.0)) * (0.5 + 1.0 * vnoise(p * 0.07));
      col = mix(col, mix(litter, canopy, smoothstep(250.0, 900.0, dist)), floorK);
    }
    float paved = smoothstep(0.46, 0.54, v_aPaved + (fine - 0.5) * 0.05);
    float worn = texture2D(tAsphalt, p / 3.3).r;
    if (paved > 0.0) {
      col = mix(col, vec3(0.13, 0.13, 0.128) * (0.55 + 0.75 * worn) * (0.8 + 0.4 * fbm2(p * 0.05)), paved);
      bump *= 1.0 - paved;
    }
    // Beach at the waterline
    col = mix(col, vec3(0.45, 0.38, 0.27) * (0.6 + 0.7 * texture2D(tGravel, p / 2.4).r), 1.0 - smoothstep(uSeaY + 0.7, uSeaY + 1.7, vWPos.y));
  `, ["uSeaY", "uCity", "uGrass", "uWooded"]));
  // Bank from the verge down into the terrain, however deep that lies. Next to a lower piece of track it drops straight down, above one it is the thin edge of a bridge
  const bankGeo = extrudeDualWallProfile(fine, { left: fineSides[0].edge, right: fineSides[1].edge }, [[0, -0.02, 0], [2.6, -1.3, 1]], { verge: fineSides, meetVerge: true }), bankPos = bankGeo.attributes.position;
  for (let v = 0, m = fine.frames.length; v < bankPos.count; v += 2) {
    const i = (v >> 2) % m, f = fine.frames[i], s = v & 2 ? 1 : -1, x = bankPos.getX(v), y = bankPos.getY(v), z = bankPos.getZ(v);
    let room = Math.hypot(bankPos.getX(v + 1) - x, bankPos.getZ(v + 1) - z) < 2.5 ? 0 : 7, deck = false; // no room on the inside of a hairpin
    fine.frames.forEach((q, j) => {
      const apart = Math.abs(i - j), dx = x - q.pos[0], dz = z - q.pos[2], d = Math.hypot(dx, dz);
      if (d > 80 || q.pos[1] > y - 1 || Math.min(apart, m - apart) * circuit.totalLengthM < 45 * m) return;
      room = Math.min(room, d - fineSides[dx * q.right[0] + dz * q.right[2] > 0 ? 1 : 0].edge[j]);
      if (d < hw + 5) deck = true;
    });
    let out = deck ? 1.4 : clamp(room, 0.1, 2.6), h = 0;
    const at = () => onMesh(x + f.right[0] * s * out, z + f.right[2] * s * out).h;
    for (h = at(); !deck && out < room && y - h > out * 0.8; h = at()) out = Math.min(out + 0.8, room);
    bankPos.setXYZ(v + 1, x + f.right[0] * s * out, deck ? y - 0.15 : Math.min(y - 1.3, h - 0.3), z + f.right[2] * s * out);
  }
  bankGeo.computeVertexNormals();
  const bank = new THREE.Mesh(bankGeo, surfaceMaterial("bank", soil, [], "col = groundAlbedo(vWPos.xz, dist, bump);", [], { side: THREE.DoubleSide }));
  terrain.receiveShadow = bank.receiveShadow = true;
  group.add(terrain, bank);
  if (wdir) group.add(buildWater(cx, cz, seaY, uTime));

  // --- Placement helpers ---
  /** Clear of every barrier (on the side the point is on), the pit lane, the shoreline and earlier props. */
  const taken = new Set<string>(), cell = (v: number) => Math.round(v / 9);
  const clear = (x: number, z: number, margin: number, pitMargin = margin + 6) => {
    if (inland(x, z) < 62 + margin || taken.has(`${cell(x)},${cell(z)}`)) return false;
    for (let i = 0; i < n; i++) {
      const dx = x - fx[i], dz = z - fz[i], d2 = dx * dx + dz * dz;
      if (d2 > 6400) continue;
      const side = dx * frames[i].right[0] + dz * frames[i].right[2] > 0 ? 1 : 0;
      if (d2 < (sides[side].wall[i] + margin) ** 2) return false;
    }
    return !pit.some((p) => (p[0] - x) ** 2 + (p[2] - z) ** 2 < pitMargin ** 2);
  };
  const front = fineSides.map(({ wall }) => {
    const m = wall.length, near = Array.from({ length: 17 }, (_, k) => k - 8), out = wall.map((_, i) => Math.max(...near.map((d) => wall[(i + d + m) % m])));
    return out.map((_, i) => near.reduce((sum, d) => sum + out[(i + d + m) % m], 0) / near.length);
  }) as [Float32Array, Float32Array];
  const settle: VenueKit["settle"] = (spot, half, deep, reach = 60) => {
    const close = fine.frames.flatMap((f, i) => ((f.pos[0] - spot.x) ** 2 + (f.pos[2] - spot.z) ** 2 < (half + deep + reach + 45) ** 2 ? [i] : [])), wide = Math.ceil(half / 3), back = Math.ceil(deep / 4);
    const blocked = (x: number, z: number) => pit.some((p) => (p[0] - x) ** 2 + (p[2] - z) ** 2 < 36) || close.some((i) => {
      const f = fine.frames[i], dx = x - f.pos[0], dz = z - f.pos[2];
      return dx * dx + dz * dz < (fineSides[dx * f.right[0] + dz * f.right[2] > 0 ? 1 : 0].wall[i] + 1.2) ** 2;
    });
    for (let out = 0; out <= reach; out += 1.5) {
      const x = spot.x - spot.inX * out, z = spot.z - spot.inZ * out;
      let free = true;
      for (let a = -wide; free && a <= wide; a++) for (let b = 0; free && b <= back; b++) {
        const u = (a / wide) * half, v = (b / back) * deep;
        free = !blocked(x - spot.inX * v + spot.inZ * u, z - spot.inZ * v - spot.inX * u);
      }
      if (free) {
        if (out === 0) return spot;
        return { ...spot, x, y: spot.y + ground(x, z).h - ground(spot.x, spot.z).h, z };
      }
    }
    return null;
  };
  const claim = (x: number, z: number, r: number) => {
    for (let a = -r; a <= r; a += 8) for (let b = -r; b <= r; b += 8) if (a * a + b * b <= r * r) taken.add(`${cell(x + a)},${cell(z + b)}`);
  };
  const isTaken = (x: number, z: number) => taken.has(`${cell(x)},${cell(z)}`) || inland(x, z) < 62 || pit.some((p) => (p[0] - x) ** 2 + (p[2] - z) ** 2 < 32 ** 2);
  const facing = (x: number, y: number, z: number, dirX: number, dirZ: number, sx = 1, sy = 1, sz = 1) => {
    const face = new THREE.Vector3(dirX, 0, dirZ).normalize();
    return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(WORLD_UP, face), WORLD_UP, face).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z);
  };
  const instance = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], parent: THREE.Group, colors?: THREE.Color[]) => {
    if (mats.length === 0) { geo.dispose(); return; }
    // Big sets go in 350 m blocks so off-screen ones are culled from both the view and the shadow pass
    const blocks = new Map<string, number[]>();
    mats.forEach((m, i) => {
      const key = mats.length > 100 ? `${Math.floor(m.elements[12] / 350)},${Math.floor(m.elements[14] / 350)}` : "";
      const block = blocks.get(key);
      if (block) block.push(i); else blocks.set(key, [i]);
    });
    for (const ids of blocks.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, ids.length);
      ids.forEach((id, i) => { mesh.setMatrixAt(i, mats[id]); if (colors) mesh.setColorAt(i, colors[id]); });
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    }
  };

  const built = venue?.build({ circuit, sc, sides, cx, cz, radius, seaY, group, arch, rand, uTime, ground, surface: (x, z) => onMesh(x, z).h, clear, front, settle, claim, taken: isTaken, facing, instance, keep, quality });
  const skip = new Set(built?.skip);
  terrain.visible = !skip.has("terrain");

  const white = new THREE.MeshStandardMaterial({ color: 0xcfd2d5, roughness: 0.75 }), dark = new THREE.MeshStandardMaterial({ color: 0x24282d, roughness: 0.6 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x35505f, roughness: 0.12, metalness: 0.6, emissive: 0xffdca8, emissiveIntensity: 0 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, emissive: 0xfff1d0, emissiveIntensity: 0, roughness: 0.4 });
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };

  // --- Pit building: one 12 m garage module after another along the pit lane ---
  const garages: THREE.Matrix4[] = [];
  const pitLen = pit.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pit[i - 1][0], p[2] - pit[i - 1][2]) : 0), 0);
  let run = 0, next = pitLen * 0.28;
  for (let i = 1; i < pit.length && !skip.has("pit"); i++) {
    const a = pit[i - 1], b = pit[i], seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (; seg > 0.01 && run + seg >= next && next < pitLen * 0.76 && garages.length < 22; next += 12) {
      const t = (next - run) / seg, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t;
      let k = 0;
      for (let q = 1; q < n; q++) if ((fx[q] - x) ** 2 + (fz[q] - z) ** 2 < (fx[k] - x) ** 2 + (fz[k] - z) ** 2) k = q;
      // Garages face the track across the pit lane
      let rx = -(b[2] - a[2]) / seg, rz = (b[0] - a[0]) / seg;
      if ((x - fx[k]) * rx + (z - fz[k]) * rz < 0) { rx = -rx; rz = -rz; }
      const gx = x + rx * 15.5, gz = z + rz * 15.5;
      if (clear(gx, gz, 6, 11)) garages.push(facing(gx, y, gz, -rx, -rz));
    }
    run += seg;
  }
  for (const m of garages) claim(m.elements[12], m.elements[14], 14);
  instance(mergeGeometries([
    makeBox(12, 0.7, 12, 0, 4.2, 0), makeBox(12, 0.6, 14.5, 0, 8.6, 0.6), makeBox(12, 9, 0.5, 0, 4.4, -5.8),
    makeBox(0.6, 4, 12, -5.7, 2, 0), makeBox(0.6, 4, 12, 5.7, 2, 0), makeBox(12, 1, 0.12, 0, 5, 6.8), makeBox(12, 3, 12, 0, -1.55, 0),
  ]), white, garages, arch);
  instance(makeBox(10.8, 3.8, 0.2, 0, 1.95, -1), dark, garages, arch);
  instance(makeBox(12, 3.7, 10.5, 0, 6.4, 0), glass, garages, arch);
  instance(boardPlane(10.4, 0.8, 2).translate(0, 4.2, 6.1), boardMat, garages, arch);
  instance(mergeGeometries([-3.4, 0, 3.4].map((x) => makeBox(1.6, 0.08, 0.3, x, 3.8, 5.4))), lampMat, garages, arch);

  // --- Grandstands: the main straight first, then the outside of corners ---
  const stands: THREE.Matrix4[] = [], standXZ: Array<[number, number]> = [], metre = circuit.totalLengthM / n;
  const tryStand = (i: number, side: 0 | 1) => {
    const f = frames[i], wide = 17, deep = 6.5;
    const s = side === 0 ? -1 : 1, rl = Math.hypot(f.right[0], f.right[2]), rx = (f.right[0] / rl) * s, rz = (f.right[2] / rl) * s;
    const off = sides[side].wall[i] + 4.5 + deep, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    if (standXZ.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 34.5 ** 2)) return;
    for (const a of [-wide, 0, wide]) for (const b of [-deep, deep]) if (!clear(x - rz * a + rx * b, z + rx * a + rz * b, 2.2, 9)) return;
    stands.push(facing(x, f.pos[1], z, -rx, -rz));
    standXZ.push([x, z]);
  };
  if (!skip.has("stands")) for (const side of [0, 1] as const) for (let m = -260; m <= 260; m += 12) tryStand(((Math.round(m / metre) % n) + n) % n, side);
  const cap = skip.has("stands") ? 0 : stands.length + (sc.city > 200 ? 14 : 26);
  for (let i = 4; i < n && stands.length < cap; i += 4) {
    if (sides[0].runoff[i] > 0.55) tryStand(i, 0); else if (sides[1].runoff[i] > 0.55) tryStand(i, 1);
  }
  for (const [x, z] of standXZ) claim(x, z, 20);

  const steps: THREE.BufferGeometry[] = [], crowdRows: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 14; r++) {
    const y = 1.6 + r * 0.52, z = 5.6 - r * 0.82;
    steps.push(makeBox(34, y + 5, 0.82, 0, (y - 5) / 2, z));
    const row = new THREE.PlaneGeometry(33.4, 1.05).rotateX(-0.5).translate(0, y + 0.5, z), a = row.attributes.uv, shift = rand();
    for (let k = 0; k < a.count; k++) a.setXY(k, a.getX(k) + shift, (a.getY(k) + (r % 4)) / 4);
    crowdRows.push(row);
  }
  const crowdTex = keep(makeCanvasTex(2048, 256, (ctx) => {
    ctx.clearRect(0, 0, 2048, 256);
    const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#3f8580", "#c4ab4c", "#34363b", "#cfc8ba", "#56694a", "#9ea3aa", "#28324a", "#7b2a2c"];
    const skin = ["#f0c9a4", "#d9a67c", "#a8744c", "#6e4629", "#e8b48c"];
    const any = (list: string[]) => list[Math.floor(rand() * list.length)];
    for (let r = 0; r < 4; r++) for (let x = 6; x < 2020; x += 31) {
      if (rand() > 0.93) continue;
      const px = x + rand() * 6, drop = 6 + rand() * 7, py = r * 64 + drop;
      ctx.fillStyle = any(shirts);
      ctx.fillRect(px, py + 20, 24, 44 - drop); ctx.fillRect(px + 3, py + 18, 18, 4);
      if (rand() > 0.86) { ctx.fillRect(px - 2, py + 2, 5, 24); ctx.fillRect(px + 21, py + 2, 5, 24); }
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(px + 12, py + 11, 8, 0, 7); ctx.fill();
      ctx.fillStyle = rand() > 0.5 ? any(shirts) : "#2c211a"; ctx.beginPath(); ctx.arc(px + 12, py + 9, 8.5, Math.PI, 0); ctx.fill();
    }
  }, true));
  instance(mergeGeometries(steps), concrete, stands, arch);
  instance(mergeGeometries(crowdRows), new THREE.MeshStandardMaterial({ map: crowdTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95 }), stands, arch);
  const struts: THREE.BufferGeometry[] = [makeBox(35, 0.28, 13.5, 0, 13.1, 0.2, 0.09), makeBox(34.4, 13, 0.3, 0, 6.3, -6.3)];
  for (const x of [-16.6, -8.3, 0, 8.3, 16.6]) struts.push(makeBox(0.34, 13, 0.34, x, 6.4, -5.9), makeBox(0.16, 0.7, 12, x, 12.7, 0, 0.09));
  instance(mergeGeometries(struts), white, stands, arch);
  instance(boardPlane(33.6, 1.15, 6).translate(0, 0.95, 6.08), boardMat, stands, arch);
  instance(boardPlane(34, 0.95, 5).translate(0, 12.55, 6.98), boardMat, stands, arch);

  // --- Floodlights and two sponsor bridges ---
  const masts: THREE.Matrix4[] = [];
  for (let i = 3, k = 0; i < n && !skip.has("masts"); i += Math.max(4, Math.round(62 / metre)), k++) {
    const f = frames[i], side = (k % 2) as 0 | 1, s = side === 0 ? -1 : 1, off = sides[side].wall[i] + 2.6;
    const x = f.pos[0] + f.right[0] * s * off, z = f.pos[2] + f.right[2] * s * off;
    if (clear(x, z, 1.6, 6)) masts.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
  }
  instance(
    mergeGeometries([makeBox(0.24, 16, 0.24, 0, 5.8, 0), makeBox(0.18, 0.18, 2.2, 0, 13.7, 1), makeBox(2.2, 0.5, 0.3, 0, 13.7, 2.1, 0.5)]),
    new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: 0.5, metalness: 0.5 }), masts, arch,
  );
  instance(makeBox(2, 0.38, 0.1, 0, 13.6, 2.27, 0.5), lampMat, masts, arch);

  const bridges: THREE.Matrix4[] = [], half = hw + (sc.street ? 4 : 12);
  for (let i = Math.floor(n * 0.14); i < n * 0.92 && bridges.length < 2 && !skip.has("bridges"); i += 4) {
    const f = frames[i];
    if (Math.abs(f.curvature) > 0.0015 || sides.some((s) => s.gap[i] || s.wall[i] > half - 0.8) || (bridges.length && i < n * 0.55)) continue;
    bridges.push(facing(f.pos[0], f.pos[1], f.pos[2], -f.tangent[0], -f.tangent[2]));
  }
  instance(mergeGeometries([makeBox(1, 12, 2.4, -half, 3, 0), makeBox(1, 12, 2.4, half, 3, 0), makeBox(half * 2 + 1, 2.6, 2.4, 0, 8.4, 0)]), white, bridges, arch);
  instance(boardPlane(half * 1.94, 2.1, 3).translate(0, 8.4, 1.23), boardMat, bridges, arch);
  instance(boardPlane(half * 1.94, 2.1, 3).rotateY(Math.PI).translate(0, 8.4, -1.23), boardMat, bridges, arch);

  // --- Buildings ---
  const facades = facadeTextures(sc.facade, rand);
  keep(facades.map); keep(facades.emissiveMap);
  const facadeMat = new THREE.MeshStandardMaterial({ ...facades, roughness: 0.55, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0 });
  const towers = createTowers();
  if (sc.city > 0 && !skip.has("city")) {
    const riviera = sc.facade === "riviera";
    const palette = (riviera ? ["#e8c9a0", "#e9dcc3", "#d99f7a", "#f0e4cf", "#dcb48a", "#e6cdb8"] : ["#c9cdd1", "#aab4bd", "#d8d2c7", "#8fa0ae", "#bcb3a6", "#e3e4e4"]).map(C);
    // Fixed sizes keep the window grid at real scale; instances only move and turn
    const sizes: Array<[number, number, number]> = riviera
      ? [[18, 17, 14], [22, 24, 15], [16, 31, 15], [26, 20, 16]]
      : [[26, 20, 20], [22, 42, 20], [24, 74, 24], [30, 118, 28], [40, 14, 24]];
    const slots = sizes.map(() => ({ mats: [] as THREE.Matrix4[], cols: [] as THREE.Color[] }));
    for (let tries = 0, placed = 0; tries < sc.city * 14 && placed < sc.city; tries++) {
      const i = Math.floor(rand() * n), f = frames[i], side = rand() > 0.5 ? 1 : 0, s = side ? 1 : -1;
      const away = rand() ** 1.7 * (sc.street ? 330 : 700), k = Math.floor(rand() * sizes.length), [w, h, d] = sizes[k];
      if (h > 60 && away < 60) continue;
      const r = Math.hypot(w, d) / 2, off = sides[side].wall[i] + (sc.street ? 9 : 90) + d / 2 + away;
      const x = f.pos[0] + f.right[0] * s * off, z = f.pos[2] + f.right[2] * s * off;
      if (!clear(x, z, r + 1.5, r + 10) || !clear(x + 9, z, 0) || !clear(x - 9, z, 0) || !clear(x, z + 9, 0) || !clear(x, z - 9, 0)) continue;
      claim(x, z, r + 4);
      const turn = away < 90 ? [-f.right[0] * s, -f.right[2] * s] : [Math.sin(k), Math.cos(k)];
      slots[k].mats.push(facing(x, ground(x, z).h, z, turn[0], turn[1]));
      slots[k].cols.push(palette[Math.floor(rand() * palette.length)]);
      placed++;
    }
    if (!riviera) slots.forEach(({ mats }, k) => {
      const [w, h, d] = sizes[k];
      for (const { elements: e } of mats) towers.tower(e[12], e[13], e[14], w, d, h * (0.8 + rand() * 0.45), Math.atan2(e[8], e[10]), rand);
    });
    else slots.forEach(({ mats, cols }, k) => {
      const [w, h, d] = sizes[k], g = new THREE.BoxGeometry(w, h + 8, d).translate(0, h / 2 - 4, 0), uv = g.attributes.uv, nrm = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        // Roof samples plain wall; sides tile 14 m of facade
        if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.98);
        else uv.setXY(i, Math.round((uv.getX(i) * (Math.abs(nrm.getX(i)) > 0.5 ? d : w)) / 3.5) / 4, (uv.getY(i) * (h + 8)) / 14);
      }
      instance(g, facadeMat, mats, arch, cols);
      const roof = riviera
        ? new THREE.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4).scale(w * 1.02, 3.6, d * 1.02).translate(0, h + 1.8, 0)
        : mergeGeometries([makeBox(w * 0.4, 3, d * 0.35, w * 0.1, h + 1.5, 0), makeBox(w, 0.9, 0.4, 0, h + 0.45, d / 2 - 0.2), makeBox(w, 0.9, 0.4, 0, h + 0.45, -d / 2 + 0.2)]);
      instance(roof, riviera ? new THREE.MeshStandardMaterial({ color: 0xb0583a, roughness: 0.9 }) : concrete, mats, arch);
    });
  }

  towers.flush(arch);

  // --- Trees: closed woods where `woods` says so, wider apart and in bigger clumps with distance, plus loose ones ---
  const phone = matchMedia("(pointer: coarse)").matches, spots: TreeSpot[] = [];
  const TALL: Record<TreeKind, [min: number, spread: number]> = { conifer: [17, 11], broadleaf: [11, 9], palm: [8, 5], shrub: [1.6, 2.6] };
  const plant = (kind: TreeKind, x: number, z: number, y: number, scale: number, open: boolean, shade = 1) =>
    spots.push({ kind, x, y: y - 0.15, z, height: (TALL[kind][0] + rand() * TALL[kind][1]) * scale, open, shade });
  const free = (x: number, z: number, d: number, margin: number, pitMargin: number) =>
    d > 90 + margin ? inland(x, z) >= 62 + margin && !taken.has(`${cell(x)},${cell(z)}`) : clear(x, z, margin, pitMargin);
  const loose = sc.trees.filter((t) => t !== "conifer"), looseKind = () => (loose.length ? loose : sc.trees)[Math.floor(rand() * (loose.length || sc.trees.length))];
  if ((wooded || venue?.woods) && !skip.has("trees")) {
    const thin = phone ? 1.4 : 1;
    // Each band: spacing, distances from the track it covers, half size of the area, tree scale
    for (const [gap, from, to, half, scale] of [
      [7.4, 0, 130, radius + 140, 1], [10, 130, 400, radius + 400, 1.12], [17, 400, 1e9, radius + 1000, 1.4], [42, 0, 1e9, radius + 3600, 2.3],
    ]) {
      const step = gap * thin, outer = half > radius + 1100;
      for (let gx = cx - half; gx < cx + half; gx += step) for (let gz = cz - half; gz < cz + half; gz += step) {
        const x = gx + (rand() - 0.5) * step * 0.95, z = gz + (rand() - 0.5) * step * 0.95;
        if (outer && Math.max(Math.abs(x - cx), Math.abs(z - cz)) < radius + 1000) continue;
        const m = onMesh(x, z);
        if (m.d < from || m.d >= to) continue;
        const { wood, conifer } = woods(x, z, m.d);
        if (rand() > wood || !free(x, z, m.d, 7, 34)) continue;
        // Edge trees keep their low branches and are smaller; bushes close the gap below them
        const edge = wood < 0.93 || m.d < 42, kind = conifer > 0 ? (rand() < 0.06 + conifer * 0.88 ? "conifer" : "broadleaf") : looseKind();
        const grow = m.d < 60 ? 0.62 + 0.38 * smooth(20, 60, m.d) : 1, stand = 0.82 + 0.4 * fbm(x / 60 + 3, z / 60);
        plant(kind, x, z, m.h, scale * grow, edge, stand);
        if (edge && m.d < 130 && rand() < 0.75) {
          const bx = x + (rand() - 0.5) * 8, bz = z + (rand() - 0.5) * 8, b = onMesh(bx, bz);
          if (free(bx, bz, b.d, 4.5, 30)) plant("shrub", bx, bz, b.h, 1, true, stand);
        }
      }
    }
  }
  const single = skip.has("trees") ? 0 : Math.round((wooded ? 420 : sc.treeCount) * (phone ? 0.45 : 1));
  for (let tries = 0, placed = 0; tries < single * 5 && placed < single; tries++) {
    let x: number, z: number;
    if (rand() < 0.72) {
      const i = Math.floor(rand() * n), f = frames[i], side = rand() > 0.5 ? 1 : 0, off = (sides[side].wall[i] + 9 + rand() ** 1.8 * 210) * (side ? 1 : -1);
      x = f.pos[0] + f.right[0] * off; z = f.pos[2] + f.right[2] * off;
    } else {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (radius + 900);
      x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r;
    }
    if (!wooded && fbm(x / 130 + 40, z / 130) < 0.47 && rand() > 0.12) continue;
    const m = onMesh(x, z);
    if (!clear(x, z, 7, 34) || (wooded && woods(x, z, m.d).paved)) continue;
    plant(looseKind(), x, z, m.h, 0.85, true);
    placed++;
  }
  group.add(buildForest(spots, rand, keep, phone ? 55 : 95));

  const disposeAll = createDisposer(group, textures);
  return {
    group, heli: built?.planHeli ? planHelicopter(circuit, group) : null,
    architectureGroup: arch,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      facadeMat.emissiveIntensity = night * 0.5;
      towers.setNight(night);
      glass.emissiveIntensity = night * 0.4;
      lampMat.emissiveIntensity = night * 3;
      built?.applyAtmosphere?.(a);
    },
    update: (elapsedSec, camera) => { uTime.value = elapsedSec; built?.update?.(elapsedSec, camera); },
    dispose: disposeAll,
  };
}
