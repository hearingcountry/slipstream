import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { C, clamp, groundUniforms, makeBox, makeCanvasTex, makeHoardingTex, mergeGeometries, sampleFrame, surfaceMaterial } from "./nightflight-scene-builders";
import { facadeTextures } from "./nightflight-buildings";
import { fbm, smooth } from "./nightflight-noise";
import { buildForest } from "./nightflight-vegetation";
import { buildWater } from "./nightflight-water";

// ============================================================================
// Monte Carlo. Landmarks are drawn on one hand-made map (metres, x east, z south);
// the map is fitted to the corners of whichever season's lap is loaded.
// ============================================================================

type P2 = [x: number, z: number];

const MAP_CORNERS: Record<number, P2> = {
  1: [-345, -24], 2: [27, -120], 3: [166, -193], 4: [119, -304], 5: [253, -476], 6: [313, -385], 7: [291, -448], 8: [366, -472], 9: [281, -165],
  10: [-23, -52], 11: [-67, -36], 12: [-290, -5], 13: [-323, 134], 14: [-307, 159], 15: [-282, 289], 16: [-293, 308], 17: [-278, 380], 18: [-201, 460], 19: [-276, 474],
};
const ROCK: P2[] = [[-470, 640], [-400, 596], [-300, 578], [-200, 566], [-60, 552], [60, 546], [150, 543], [210, 550], [226, 582], [150, 650], [50, 700], [-100, 735], [-300, 755], [-460, 770], [-520, 720]];
const TUNNEL: P2 = [0.452, 0.563]; // lap progress in and out
const QUAY_Y = 1.1;

interface Layout {
  to: (x: number, z: number) => P2;
  /** Distance to the shoreline, positive on land; quay = built-up waterfront. */
  shore: (x: number, z: number) => { s: number; quay: boolean };
  rock: (x: number, z: number) => number; // positive inside the headland
  trackY: (x: number, z: number) => number;
  coast: Array<{ p: P2; quay: boolean }>;
}

const inside = (poly: P2[], x: number, z: number) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
};
const segDist2 = (a: P2, b: P2, x: number, z: number) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2;
};

const layouts = new WeakMap<BuiltCircuit3D, Layout>();
function layoutOf(circuit: BuiltCircuit3D): Layout {
  const known = layouts.get(circuit);
  if (known) return known;
  // Least-squares turn, scale and shift from the map's corners to this lap's corners
  const pairs = circuit.corners.filter((c) => MAP_CORNERS[c.number] && !c.letter).map((c) => [...MAP_CORNERS[c.number], c.x, c.z]);
  const mean = [0, 1, 2, 3].map((k) => pairs.reduce((s, p) => s + p[k], 0) / (pairs.length || 1));
  let re = 0, im = 0, norm = 0;
  for (const p of pairs) {
    const [x, z, u, v] = p.map((value, k) => value - mean[k]);
    re += x * u + z * v; im += x * v - z * u; norm += x * x + z * z;
  }
  if (norm > 0) { re /= norm; im /= norm; } else re = 1;
  const to = (x: number, z: number): P2 => [mean[2] + (x - mean[0]) * re - (z - mean[1]) * im, mean[3] + (x - mean[0]) * im + (z - mean[1]) * re];

  const natural = (pts: P2[]) => pts.map(([x, z]) => ({ p: to(x, z), quay: false })), built = (pts: P2[]) => pts.map(([x, z]) => ({ p: to(x, z), quay: true }));
  // The harbour front follows the track itself, a little further out where grandstands need the room
  const front: Layout["coast"] = [];
  for (let u = 0.866; u > 0.645; u -= 0.004) {
    const f = sampleFrame(circuit.frames, u), room = smooth(0.712, 0.722, u) * smooth(0.75, 0.742, u) + smooth(0.818, 0.826, u) * smooth(0.85, 0.842, u);
    const off = 17 + 9 * room;
    front.push({ p: [f.pos[0] - f.right[0] * off, f.pos[2] - f.right[2] * off], quay: true });
  }
  const coast = [
    ...natural([[-9500, 5200], [-4200, 2900], [-3000, 2350], [-2400, 1750], [-1700, 1320], [-1150, 1040], [-800, 920], [-660, 850], [-480, 800], [-300, 768], [-100, 748], [60, 712], [170, 650], [240, 580]]),
    ...built([[226, 520], [100, 503], [-60, 498], [-176, 498]]), ...front,
    ...built([[-20, -10], [60, -15], [125, -28], [210, -50], [300, -78], [338, -98], [392, -122], [412, -165], [402, -212], [428, -255], [434, -310], [432, -350], [447, -392], [436, -430], [432, -470]]),
    ...natural([[450, -520], [500, -590], [600, -665], [760, -740], [1000, -840], [1400, -1000], [2200, -1500], [3400, -2200], [5000, -2100], [5600, -1500], [6200, -2600], [9500, -5200]]),
  ];
  const sea: P2[] = [...coast.map((c) => c.p), [9500, 9500], [-9500, 9500]], rockPoly = ROCK.map(([x, z]) => to(x, z));
  const fx = Float64Array.from(circuit.frames, (f) => f.pos[0]), fy = Float64Array.from(circuit.frames, (f) => f.pos[1]), fz = Float64Array.from(circuit.frames, (f) => f.pos[2]);
  // Flat arrays: the terrain and the building rows ask for the shore some hundred thousand times
  const sx = Float64Array.from(sea, (p) => p[0]), sz = Float64Array.from(sea, (p) => p[1]), m = sea.length;
  const layout: Layout = {
    to, coast,
    shore: (x, z) => {
      let best = Infinity, at = 1, wet = false;
      for (let i = 0, j = m - 1; i < m; j = i++) {
        const ax = sx[j], az = sz[j], bx = sx[i], bz = sz[i], dx = bx - ax, dz = bz - az;
        if (az > z !== bz > z && x < (dx * (z - az)) / dz + ax) wet = !wet;
        if (i === 0 || i >= coast.length) continue; // The outer edge of the sea is not a shore
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const u = ax + dx * t - x, v = az + dz * t - z, d = u * u + v * v;
        if (d < best) { best = d; at = i; }
      }
      return { s: Math.sqrt(best) * (wet ? -1 : 1), quay: coast[at].quay && coast[at - 1].quay };
    },
    rock: (x, z) => {
      let best = Infinity;
      for (let i = 0, j = rockPoly.length - 1; i < rockPoly.length; j = i++) best = Math.min(best, segDist2(rockPoly[i], rockPoly[j], x, z));
      return Math.sqrt(best) * (inside(rockPoly, x, z) ? 1 : -1);
    },
    trackY: (x, z) => {
      // Between two roads the ground climbs from one to the other, but never within reach of the lower one
      let sum = 0, w = 0, cap = Infinity;
      for (let i = 0; i < fx.length; i++) {
        const d2 = (fx[i] - x) ** 2 + (fz[i] - z) ** 2, r = d2 + 30, k = 1 / (r * r * r);
        sum += fy[i] * k; w += k;
        const y = d2 < 961 ? fy[i] : fy[i] + 1.4 * (Math.sqrt(d2) - 31);
        if (y < cap) cap = y;
      }
      return Math.min(sum / w, cap);
    },
  };
  layouts.set(circuit, layout);
  return layout;
}

/** The quay is level at the water and climbs to meet the road behind it. */
const quayTop = (road: number, s: number) => Math.min(road, QUAY_Y + Math.max(0, s - 15) * 0.5);

function shape(x: number, z: number, _h: number, d: number, circuit: BuiltCircuit3D): number {
  const L = layoutOf(circuit), { s, quay } = L.shore(x, z), road = L.trackY(x, z) - 0.55, [ox, oz] = L.to(0, 0);
  // Steep town, then limestone ridges; one bluff stands to the west, the high mountain to the north
  const ridge = 1 - Math.abs(fbm(x / 900 + 7, z / 900 + 2) * 2 - 1), rough = fbm(x / 170, z / 170);
  let hill = 10 + Math.max(0, s) * 0.17 + Math.max(0, s - 380) * 0.33 * (0.45 + 0.85 * ridge) + (rough - 0.5) * 60 * smooth(500, 1100, s);
  if (hill > 520) hill = 520 + (hill - 520) * 0.3;
  hill += 330 * smooth(1000, 250, Math.hypot(x - ox + 2000, (z - oz - 300) * 1.3)) + 420 * smooth(2600, 300, Math.hypot(x - ox - 1000, z - oz + 3900));
  let h = road + (hill - road) * smooth(30, 230, d);
  const r = L.rock(x, z);
  if (r > -60) h += (5 - h) * smooth(-60, -10, r);
  if (quay) h = Math.min(h, quayTop(h, s)) - 0.8 * smooth(105, 82, s);
  return h + (-11 - h) * smooth(quay ? 26 : 34, quay ? 6 : -4, s);
}

// --- Geometry helpers -------------------------------------------------------

type Part = [geo: THREE.BufferGeometry, color: string];
/** Merged geometry with one flat colour per part, so a whole prop is a single draw. */
function bake(parts: Part[]): THREE.BufferGeometry {
  const counts = parts.map(([g]) => (g.index ? g.index.count : g.attributes.position.count)), geo = mergeGeometries(parts.map(([g]) => g));
  const col = new Float32Array(geo.attributes.position.count * 3);
  let at = 0;
  parts.forEach(([, hex], i) => { const c = C(hex); for (let k = 0; k < counts[i]; k++, at += 3) col.set([c.r, c.g, c.b], at); });
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}
/** A flat-coloured part; its UVs point at a bare piece of wall in the facade tile. */
const tag = (g: THREE.BufferGeometry, hex: string): Part => {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.01, 0.98);
  return [g, hex];
};

const TILE = 14, FLOOR = 3.5, BASE = 16; // facade tile, storey, and how far a building reaches below its street
/** Walls with windows at real scale, front towards +z. */
function walls(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h + BASE, d).translate(0, (h - BASE) / 2, 0), uv = g.attributes.uv, nrm = g.attributes.normal, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.98);
    else uv.setXY(i, Math.round((uv.getX(i) * (Math.abs(nrm.getX(i)) > 0.5 ? d : w)) / FLOOR) / 4, pos.getY(i) / TILE);
  }
  return g;
}
const pyramid = (w: number, h: number, d: number, y: number) => new THREE.ConeGeometry(0.7072, 1, 4).rotateY(Math.PI / 4).scale(w, h, d).translate(0, y + h / 2, 0);

type Style = "belle" | "modern" | "tower";
type Roof = "hip" | "step" | "garden";
interface Model { style: Style; w: number; d: number; floors: number; tiled?: boolean; far?: boolean; roof?: Roof }
const MODELS: Model[] = [
  { style: "belle", w: 14, d: 12, floors: 8, tiled: true }, { style: "belle", w: 21, d: 13, floors: 8 },
  { style: "modern", w: 17.5, d: 13, floors: 11 }, { style: "modern", w: 24.5, d: 14, floors: 12 },
  { style: "belle", w: 21, d: 14, floors: 9, far: true }, { style: "belle", w: 14, d: 14, floors: 7, tiled: true, far: true }, { style: "modern", w: 28, d: 14, floors: 13, far: true },
  { style: "tower", w: 21, d: 21, floors: 27, far: true }, { style: "tower", w: 31.5, d: 17.5, floors: 20, far: true },
  // Roof variants for the hillside: terracotta hip, a set-back penthouse, a planted roof garden
  { style: "belle", w: 18, d: 13, floors: 7, roof: "hip", far: true }, { style: "modern", w: 21, d: 14, floors: 12, roof: "step", far: true },
  { style: "modern", w: 16, d: 12, floors: 10, roof: "garden" }, { style: "belle", w: 15, d: 12, floors: 8, roof: "hip" },
];
const NEAR = [0, 1, 1, 2, 3, 11, 12], FAR = [4, 4, 5, 6, 6, 9, 10, 10], TOWERS = [7, 8];

function buildModel({ style, w, d, floors, tiled, far, roof }: Model): THREE.BufferGeometry {
  const h = floors * FLOOR, parts: Part[] = [[walls(w, h, d), "#ffffff"]];
  const add = (hex: string, bw: number, bh: number, bd: number, x: number, y: number, z: number) => parts.push(tag(makeBox(bw, bh, bd, x, y, z), hex));
  if (tiled || roof === "hip") {
    parts.push(tag(pyramid(w + 1, 2.8, d + 1, h + 0.25), "#b96a47"));
    add("#e8dfcf", w + 0.9, 0.35, d + 0.9, 0, h + 0.1, 0);
  } else {
    add("#8d8780", w - 0.6, 0.1, d - 0.6, 0, h + 0.06, 0);
    for (const s of [-1, 1]) { add("#f5f1ea", w, 1, 0.25, 0, h + 0.5, s * (d / 2 - 0.12)); add("#f5f1ea", 0.25, 1, d - 0.5, s * (w / 2 - 0.12), h + 0.5, 0); }
    add("#e9e4da", w * 0.32, 2.7, d * 0.4, -w * 0.18, h + 1.35, -d * 0.15);
    add("#a8a8a6", 1.6, 1.1, 1.2, w * 0.2, h + 0.6, -d * 0.2); add("#b4b2ad", 1.2, 0.9, 1.6, w * 0.33, h + 0.5, d * 0.05);
    add(style === "belle" ? "#5f7347" : "#c9c2b4", w * 0.4, 0.9, 1.1, w * 0.12, h + 0.6, d * 0.36);
    if (roof === "step") { add("#e9e4da", w * 0.6, 3.2, d * 0.6, 0, h + 1.7, d * 0.1); add("#8d8780", w * 0.64, 0.14, d * 0.64, 0, h + 3.4, d * 0.1); }
    if (roof === "garden") { add("#5d7d3c", w * 0.72, 0.5, d * 0.4, 0, h + 0.35, d * 0.2); add("#4d6b30", w * 0.5, 0.9, d * 0.22, -w * 0.12, h + 0.8, -d * 0.2); }
  }
  if (far) return bake(parts);
  if (style === "belle") {
    add("#fbf7ee", w + 0.7, 0.45, 0.7, 0, h - 0.35, d / 2 + 0.15);
    for (let f = 1; f < floors; f++) {
      const span = f % 3 === 1 ? w - 1.4 : w * 0.46, y = f * FLOOR;
      add("#efe8da", span, 0.18, 1.1, 0, y + 0.02, d / 2 + 0.55);
      add("#33363a", span, 0.07, 0.07, 0, y + 1.02, d / 2 + 1.06); parts.push(tag(new THREE.PlaneGeometry(span, 0.05).translate(0, y + 0.55, d / 2 + 1.06), "#5b5d5f"));
      for (let k = 0; k <= 8; k++) parts.push(tag(new THREE.PlaneGeometry(0.06, 0.95).translate((k / 8 - 0.5) * span, y + 0.55, d / 2 + 1.06), "#33363a"));
    }
  } else {
    // Full-width sun terraces: the look of the 1970s blocks above the harbour
    for (let f = 1; f <= floors; f++) {
      const y = f * FLOOR;
      add("#ffffff", w, 0.22, 1.9, 0, y, d / 2 + 0.95);
      if (f < floors) { add("#f3efe7", w, 0.92, 0.12, 0, y + 0.56, d / 2 + 1.84); add("#8fa0a8", w, 0.07, 0.1, 0, y + 1.1, d / 2 + 1.84); }
    }
    for (const x of [-w / 2 + 0.15, 0, w / 2 - 0.15]) add("#f7f3ec", 0.25, h, 1.7, x, h / 2, d / 2 + 0.85);
  }
  return bake(parts);
}

/** Continuous glazing behind the terraces, or a tower's window bands; the second canvas is the night mask. */
function modernTextures(tower: boolean) {
  const draw = (night: boolean) => makeCanvasTex(512, 512, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f4f1ec"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 128, wx = x + (tower ? 14 : 7), wy = Math.floor(i / 4) * 128 + 26, w = tower ? 100 : 114, h = tower ? 66 : 96;
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      if (night) { g.addColorStop(0, "#fff"); g.addColorStop(1, "#777"); } else { g.addColorStop(0, "#34434d"); g.addColorStop(0.6, "#74868d"); g.addColorStop(1, "#4a5a63"); }
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = night ? "rgba(0,0,0,.55)" : "rgba(236,230,218,.6)"; ctx.fillRect(wx + ((i * 37) % 70), wy, 26, h); // Curtain
      if (!night) {
        if (!tower && i % 5 === 1) { ctx.fillStyle = "rgba(214,150,84,.85)"; ctx.fillRect(wx, wy, w, 24); }
        ctx.fillStyle = "rgba(70,62,54,.28)"; ctx.fillRect(x, wy + 92, 128, 3);
      }
      ctx.fillStyle = night ? "#000" : "#dcdedd"; for (const k of [1, 2]) ctx.fillRect(wx + (w * k) / 3 - 1.5, wy, 3, h);
    }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/** Facade paint plus a per-building, per-window lottery for the lights, and glass that reflects the sky. */
function facadeMaterial(maps: { map: THREE.Texture | null; emissiveMap: THREE.Texture | null }) {
  const mat = new THREE.MeshStandardMaterial({ ...maps, vertexColors: true, roughness: 0.88, emissive: 0xffffff, emissiveIntensity: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vSeed;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vSeed = floor(fract(instanceMatrix[3].xz * 0.0137) * 90.0) + floor(abs(normal.xz) * 2.5) * 7.0;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vSeed;
        float pick(vec2 p) { p = fract(p * vec2(0.1031, 0.1197)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }`)
      .replace("#include <roughnessmap_fragment>", `
        float glazed = texture2D(emissiveMap, vEmissiveMapUv).r;
        float roughnessFactor = mix(roughness, 0.16, smoothstep(0.15, 0.4, glazed));`)
      .replace("#include <emissivemap_fragment>", `
        float luck = pick(floor(vEmissiveMapUv * 4.0) + vSeed), blur = smoothstep(0.35, 0.9, max(fwidth(vEmissiveMapUv.x), fwidth(vEmissiveMapUv.y)) * 4.0);
        vec3 lamp = mix(vec3(1.0, 0.62, 0.27), vec3(1.0, 0.84, 0.6), fract(luck * 17.0));
        totalEmissiveRadiance *= glazed * mix(step(0.7, luck) * (0.3 + 1.1 * fract(luck * 7.0)), 0.24, blur) * lamp;`);
  };
  mat.customProgramCacheKey = () => "monaco-facade";
  return mat;
}

// --- Yachts -----------------------------------------------------------------

const beamAt = (t: number) => (t < 0.45 ? 0.92 + 0.18 * t : Math.max(0.02, 1 - ((t - 0.45) / 0.55) ** 2.1));
/** Hull lofted from stations and closed by its deck; bow towards +z. */
function hull(len: number, beam: number, free: number): [sides: THREE.BufferGeometry, deck: THREE.BufferGeometry] {
  const N = 9, ring = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N, half = (beam / 2) * beamAt(t), z = (t - 0.5) * len, top = free * (1 + 0.45 * t * t), rake = t * t * len * 0.035;
    return [[-half, top, z + rake], [-half * 0.86, -0.5, z - rake], [half * 0.86, -0.5, z - rake], [half, top, z + rake]];
  });
  const side: number[] = [], deck: number[] = [];
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) {
    const a = ring[i], b = ring[i + 1];
    quad(side, a[0], a[1], b[1], b[0]); quad(side, a[2], a[3], b[3], b[2]); quad(deck, a[0], b[0], b[3], a[3]);
  }
  quad(side, ring[0][3], ring[0][2], ring[0][1], ring[0][0]);
  const geo = (pos: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  };
  return [geo(side), geo(deck)];
}
/** Cabin with a raked windscreen: a box whose top is pulled back from the bow. */
function cabin(w: number, h: number, d: number, y: number, z: number, rake: number) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.9); p.setZ(i, p.getZ(i) + rake * (p.getZ(i) > 0 ? -1 : 0.15)); }
  g.computeVertexNormals();
  return g.translate(0, y + h / 2, z);
}
function yacht(len: number, decks: number): { body: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const sail = decks === 0, beam = sail ? len * 0.27 : len * (len > 35 ? 0.19 : 0.27), free = sail ? 1.1 : 0.7 + len * 0.045, white = "#f4f5f4", [side, deck] = hull(len, beam, free);
  const body: Part[] = [tag(side, white), tag(deck, "#d8c9b0"), tag(makeBox(beam * 0.75, 0.25, len * 0.06, 0, 0.3, -len * 0.525), "#b99b74")], glass: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex = white) => body.push(tag(g, hex));
  if (sail) {
    add(cabin(beam * 0.55, 0.6, len * 0.34, free, len * 0.03, 0.9)); add(makeBox(0.16, len * 1.25, 0.16, 0, free + len * 0.625, len * 0.1), "#dfe3e6");
    add(makeBox(0.3, 0.3, len * 0.42, 0, free + 1.7, -len * 0.12), "#28406b"); add(makeBox(beam * 0.7, 0.05, 0.05, 0, free + len * 0.8, len * 0.1), "#dfe3e6");
    glass.push(cabin(beam * 0.57, 0.25, len * 0.22, free + 0.2, len * 0.02, 0.3));
  } else {
    const step = len > 35 ? 2.5 : len > 18 ? 2 : 1.5;
    for (let k = 0; k < decks; k++) {
      const l = len * (0.56 - k * 0.12), w = beam * (0.8 - k * 0.09), y = free + k * step, z = -len * (0.06 + k * 0.025), rake = step * 1.1;
      add(cabin(w, step, l, y, z, rake)); add(makeBox(w * 1.12, 0.14, l * 1.13, 0, y + step, z - l * 0.05));
      glass.push(cabin(w * 1.015, step * 0.42, l * 0.93, y + step * 0.38, z + 0.12, rake * 0.45));
    }
    // Sun loungers on the aft deck, clear of the saloon
    for (const s of [-1, 1]) add(makeBox(beam * 0.16, 0.22, len * 0.09, s * beam * 0.22, free * 1.01 + 0.2, -len * 0.43), "#f4f2ec");
    if (decks > 1) {
      // Striped awning over the aft deck on four slim posts, and the ensign at the stern
      const aw = free + 2.1, az = -len * 0.4;
      for (let k = 0; k < 5; k++) add(makeBox(beam * 0.15, 0.07, len * 0.15, (k - 2) * beam * 0.15, aw, az), k % 2 ? "#e9dfc9" : "#2f5d8a");
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(makeBox(0.05, 1.9, 0.05, sx * beam * 0.37, free + 1.1, az + sz * len * 0.07), "#d8d8d4");
      add(makeBox(0.02, 0.5, 0.8, 0, free + 1.5, -len * 0.495), "#b73a30");
    }
    if (len > 30) { const z = len * 0.33, y = free * 1.34; add(makeBox(beam * 0.2, 0.3, len * 0.12, 0, y + 0.15, z), "#e9e9e6"); add(makeBox(beam * 0.13, 0.26, len * 0.05, 0, y + 0.43, z - len * 0.012), "#2c3238"); add(makeBox(beam * 0.2, 0.06, len * 0.12, 0, y + 0.02, z), "#3a3f45"); }
    const top = free + decks * step;
    add(makeBox(beam * 0.5, 0.2, 0.9, 0, top + step * 0.6, -len * 0.14)); add(makeBox(0.2, step * 1.3, 0.3, 0, top + step * 0.6, -len * 0.14));
    glass.push(makeBox(beam * 0.7, len * 0.02, 0.1, 0, free * 0.55, -len * 0.502));
    if (len > 35) add(new THREE.SphereGeometry(0.8, 8, 6).translate(beam * 0.2, top + 1, -len * 0.18));
  }
  return { body: bake(body), glass: mergeGeometries(glass) };
}

// --- The venue --------------------------------------------------------------

const build: Venue["build"] = (kit: VenueKit) => {
  const { circuit, sides, group, arch, rand, uTime, ground, clear, facing, instance, keep, sc, seaY } = kit, { frames, trackHalfWidthM: hw } = circuit, n = frames.length;
  const L = layoutOf(circuit), len = circuit.totalLengthM, any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const wallAt = (u: number, side: 0 | 1) => { const i = (((u % 1) + 1) % 1) * n, a = Math.floor(i) % n, w = sides[side].wall; return w[a] + (w[(a + 1) % n] - w[a]) * (i % 1); };
  const at = (u: number) => Math.floor((((u % 1) + 1) % 1) * n) % n;
  /** World point beside the track: `off` metres past the barrier on one side, plus the direction away from the track. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(frames, u), s = side ? 1 : -1, l = (wallAt(u, side) + off) * s;
    return { x: f.pos[0] + f.right[0] * l, y: f.pos[1], z: f.pos[2] + f.right[2] * l, ox: f.right[0] * s, oz: f.right[2] * s };
  };
  const flat = (color: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more });
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent = arch, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  /** Materials that light up after dark, with their full strength. */
  const nightLights: Array<[THREE.MeshStandardMaterial, number]> = [], nightOnly: THREE.Object3D[] = [], glow: Array<[x: number, y: number, z: number]> = [];
  const lampMat = flat(0xfff3dc, { emissive: 0xffc27a, emissiveIntensity: 0 });
  nightLights.push([lampMat, 4.5]);
  const spotTex = keep(makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(0.7, "#222"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }));
  const poolsOfLight = (mats: THREE.Matrix4[], r: number, strength: number, always: boolean) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, map: spotTex, fog: false });
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2).translate(0, 0.07, 0), mat, mats.length);
    mats.forEach((x, i) => m.setMatrixAt(i, x));
    m.renderOrder = 1;
    arch.add(m);
    if (!always) nightOnly.push(m);
  };

  // --- Sea and quays ---
  group.add(buildWater(kit.cx, kit.cz, seaY, uTime));
  const own: THREE.Texture[] = [], uniforms = { ...groundUniforms(sc, own), uSea: { value: seaY } };
  own.forEach(keep);
  const paving = surfaceMaterial("monaco-paving", uniforms, [], /* glsl */ `
    float a = texture2D(tAsphalt, vWPos.xz / 3.3).r, fw = max(fwidth(vWPos.x), fwidth(vWPos.z));
    vec2 slab = abs(fract(vWPos.xz / 1.6) - 0.5);
    float joint = smoothstep(0.47 - fw, 0.49, max(slab.x, slab.y)) * (1.0 - smoothstep(0.1, 0.5, fw));
    col = mix(vec3(0.3, 0.275, 0.24), vec3(0.4, 0.375, 0.33), fbm2(vWPos.xz * 0.11)) * (0.65 + 0.7 * a) * (1.0 - 0.3 * joint);
    rough = 0.9;
  `, [], { side: THREE.DoubleSide });
  const stone = surfaceMaterial("monaco-stone", uniforms, [], /* glsl */ `
    float along = vWPos.x + vWPos.z, row = floor(vWPos.y / 0.55), fw = fwidth(vWPos.y) / 0.55;
    vec2 blk = vec2(fract(along / 1.3 + row * 0.5), fract(vWPos.y / 0.55));
    float joint = max(1.0 - smoothstep(0.02, 0.06, blk.x), 1.0 - smoothstep(0.05, 0.14, blk.y)) * (1.0 - smoothstep(0.15, 0.5, fw));
    col = mix(vec3(0.33, 0.29, 0.235), vec3(0.47, 0.42, 0.35), mix(hash21(vec2(floor(along / 1.3 + row * 0.5), row)), fbm2(vec2(along, vWPos.y) * 0.3), 0.6)) * (1.0 - 0.4 * joint);
    col *= mix(1.0, 0.5, smoothstep(uSea + 1.4, uSea + 0.3, vWPos.y)); // Tide line
  `, ["uSea"], { side: THREE.DoubleSide });

  const quay: P2[] = [];
  L.coast.forEach(({ p, quay: q }, i) => {
    const prev = L.coast[i - 1];
    if (!q) return;
    if (prev?.quay) { const m = Math.ceil(Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]) / 7); for (let k = 1; k < m; k++) quay.push([prev.p[0] + ((p[0] - prev.p[0]) * k) / m, prev.p[1] + ((p[1] - prev.p[1]) * k) / m]); }
    quay.push(p);
  });
  const inward = quay.map((_, i): P2 => {
    const a = quay[Math.max(0, i - 1)], b = quay[Math.min(quay.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  const quayY = (x: number, z: number, s: number) => quayTop(L.trackY(x, z) - 0.3, s);
  {
    const cols = [0, 3, 8, 14, 20, 27, 35, 44, 54, 66, 80], pos: number[] = [], wall: number[] = [], idx: number[] = [], wIdx: number[] = [];
    quay.forEach(([x, z], i) => {
      const [ix, iz] = inward[i], y = quayY(x, z, 0);
      for (const c of cols) { const px = x + ix * c, pz = z + iz * c; pos.push(px, quayY(px, pz, c), pz); }
      wall.push(x, y + 0.25, z, x, seaY - 5, z, x + ix * 0.7, y + 0.25, z + iz * 0.7, x + ix * 0.7, y - 0.3, z + iz * 0.7);
      if (!i) return;
      const a = (i - 1) * cols.length, b = i * cols.length, w = (i - 1) * 4;
      // The strip folds over itself in tight corners; only triangles that still face up are kept
      const up = (i0: number, i1: number, i2: number) => (pos[i1 * 3 + 2] - pos[i0 * 3 + 2]) * (pos[i2 * 3] - pos[i0 * 3]) - (pos[i1 * 3] - pos[i0 * 3]) * (pos[i2 * 3 + 2] - pos[i0 * 3 + 2]) > 0;
      for (let k = 0; k < cols.length - 1; k++) for (const t of [[a + k, b + k, a + k + 1], [a + k + 1, b + k, b + k + 1], [a + k, a + k + 1, b + k], [a + k + 1, b + k + 1, b + k]] as const) if (up(...t)) idx.push(...t);
      for (const [p, q] of [[0, 1], [0, 2], [2, 3]]) wIdx.push(w + p, w + q, w + 4 + p, w + 4 + p, w + q, w + 4 + q);
    });
    const surface = (list: number[], index: number[], smoothed: boolean) => {
      let g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(list, 3)); g.setIndex(index);
      if (!smoothed) g = g.toNonIndexed();
      g.computeVertexNormals();
      return g;
    };
    const deck = surface(pos, idx, true), up = deck.attributes.normal;
    for (let i = 0; i < up.count; i++) up.setXYZ(i, 0, 1, 0);
    mesh(deck, paving, group, false);
    mesh(surface(wall, wIdx, false), stone, group, false);
  }

  // --- Headland with the old town ---
  const rockY = (x: number, z: number) => -9 + 67 * smooth(-3, 17, L.rock(x, z) + (fbm(x / 26, z / 26) - 0.5) * 16);
  {
    const step = 5, xs = ROCK.map((p) => p[0]), zs = ROCK.map((p) => p[1]), x0 = Math.min(...xs) - 24, z0 = Math.min(...zs) - 24;
    const nx = Math.ceil((Math.max(...xs) + 24 - x0) / step), nz = Math.ceil((Math.max(...zs) + 24 - z0) / step), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [x, z] = L.to(x0 + i * step, z0 + j * step), h = rockY(x, z), face = smooth(2, 12, h) * smooth(54, 44, h);
      pos.push(x + (fbm(z / 9, h / 11) - 0.5) * 7 * face, h, z + (fbm(x / 9 + 5, h / 11) - 0.5) * 9 * face);
      if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute("aUp", new THREE.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, (_, i) => g.attributes.normal.getY(i)), 1));
    mesh(g, surfaceMaterial("monaco-rock", uniforms, ["aUp"], /* glsl */ `
      float strata = fbm2(vec2(vWPos.y * 0.42 + fbm2(vWPos.xz * 0.05) * 5.0, (vWPos.x + vWPos.z) * 0.035)), grit = texture2D(tGravel, vec2(vWPos.x + vWPos.z, vWPos.y) / 5.0).r;
      float across = vWPos.x + vWPos.z, crack = abs(vnoise(vec2(across * 0.16, vWPos.y * 0.045 + 3.0)) - 0.5) * 2.0, chip = vnoise(vec2(across * 0.55, vWPos.y * 0.8));
      col = mix(vec3(0.27, 0.235, 0.19), vec3(0.54, 0.49, 0.41), strata * 0.6 + chip * 0.4) * (0.5 + 0.9 * grit) * mix(0.45, 1.0, smoothstep(0.0, 0.22, crack));
      float shrub = smoothstep(0.35, 0.75, v_aUp + (fbm2(vWPos.xz * 0.16 + vWPos.y * 0.1) - 0.5) * 1.3), top = smoothstep(56.0, 57.5, vWPos.y);
      col = mix(col, vec3(0.045, 0.075, 0.025) * (0.5 + 1.2 * vnoise(vWPos.xz * 0.7)), shrub * (1.0 - top));
      col = mix(col, vec3(0.33, 0.29, 0.24) * (0.7 + 0.5 * grit), top);
      bump = (grit * 0.12 + chip * 0.25 + smoothstep(0.0, 0.3, crack) * 0.4) * (1.0 - smoothstep(60.0, 200.0, dist));
    `), group);
  }

  // --- Room for buildings: nothing may stand between the helicopter camera and the car ---
  const CELL = 4, key = (x: number, z: number) => Math.round(x / CELL) * 65536 + Math.round(z / CELL), roomY = new Map<number, number>(), used = new Set<number>();
  {
    const off = new THREE.Vector3(), goal = new THREE.Vector3(), aim = (u: number, out: THREE.Vector3) => { const f = sampleFrame(frames, u); out.set(14 * f.right[0] - 28 * f.tangent[0], 30, 14 * f.right[2] - 28 * f.tangent[2]); return f; };
    aim(0.9, off);
    for (let u = 0.9; u < 1.91; u += 3 / len) {
      const f = aim(u, goal);
      off.lerp(goal, 1 - Math.exp((-4.6 * 3) / Math.max(12, f.speedHintKph / 3.6)));
      for (let t = 0.1; t <= 1.12; t += 0.05) {
        const k = key(f.pos[0] + off.x * t, f.pos[2] + off.z * t), y = f.pos[1] + off.y * t - 2;
        if (y < (roomY.get(k) ?? Infinity)) roomY.set(k, y);
      }
    }
  }
  const footprint = (x: number, z: number, dx: number, dz: number, w: number, d: number, visit: (px: number, pz: number) => boolean) => {
    const nw = Math.ceil(w / 2.7), nd = Math.ceil(d / 2.7);
    for (let i = 0; i <= nw; i++) for (let j = 0; j <= nd; j++) {
      const a = (i / nw - 0.5) * w, b = (j / nd - 0.5) * d;
      if (!visit(x + dz * a + dx * b, z - dx * a + dz * b)) return false;
    }
    return true;
  };
  const claim = (x: number, z: number, dx: number, dz: number, w: number, d: number) => { footprint(x, z, dx, dz, w, d, (px, pz) => { used.add(key(px, pz)); return true; }); };
  /** Room up to the nearest barrier, pit lane or shore. The rows ask thousands of times, so it is worked out once per 2 m cell. */
  const rooms = new Map<number, number>();
  const room = (x: number, z: number) => {
    const i = Math.round(x / 2), j = Math.round(z / 2), k = i * 65536 + j, known = rooms.get(k);
    if (known !== undefined) return known;
    const px = i * 2, pz = j * 2;
    let best = 40;
    for (let q = 0; q < n; q++) {
      const { pos, right } = frames[q], a = px - pos[0], b = pz - pos[2], d2 = a * a + b * b;
      if (d2 < 3600) best = Math.min(best, Math.sqrt(d2) - sides[a * right[0] + b * right[2] > 0 ? 1 : 0].wall[q]);
    }
    for (const p of circuit.pitLanePoints) best = Math.min(best, Math.hypot(p[0] - px, p[2] - pz) - 4);
    if (best > 0) best = Math.min(best, L.shore(px, pz).s);
    rooms.set(k, best);
    return best;
  };
  const free = (x: number, z: number, dx: number, dz: number, w: number, d: number, margin: number) =>
    footprint(x, z, dx, dz, w, d, (px, pz) => room(px, pz) > margin) && footprint(x, z, dx, dz, w - 3, d - 3, (px, pz) => !used.has(key(px, pz)));
  const ceiling = (x: number, z: number, dx: number, dz: number, w: number, d: number) => {
    let y = Infinity;
    footprint(x, z, dx, dz, w + 3, d + 3, (px, pz) => { y = Math.min(y, roomY.get(key(px, pz)) ?? Infinity); return true; });
    return y;
  };

  // --- Landmarks first, so that the rows fill in around them ---
  const facade = { belle: facadeMaterial(facadeTextures("riviera", () => 1)), modern: facadeMaterial(modernTextures(false)), tower: facadeMaterial(modernTextures(true)) };
  for (const m of Object.values(facade)) { keep(m.map); keep(m.emissiveMap); nightLights.push([m, 1.25]); }
  const palms: THREE.Matrix4[] = [], trees: THREE.Matrix4[] = [];
  let casinoAt: THREE.Matrix4 | null = null;
  const plant = (list: THREE.Matrix4[], x: number, y: number, z: number, size: number) => { const a = rand() * 6.28; list.push(facing(x, y - 0.1, z, Math.sin(a), Math.cos(a), size, size * (0.9 + rand() * 0.25), size)); };

  // Casino: long Belle Epoque palace with twin towers and green copper roofs, facing its square
  const squareY = frames[at(circuit.corners.find((c) => c.number === 4)?.progress ?? 0.266)].pos[1], [sqX, sqZ] = L.to(182, -318);
  {
    const [x, z] = L.to(236, -290), l = Math.hypot(sqX - x, sqZ - z), dx = (sqX - x) / l, dz = (sqZ - z) / l, copper = "#a3bcab", ivory = "#fff6df", gold = "#d9b45a", w = 70;
    const parts: Part[] = [[walls(w, 14, 28), "#ffffff"], [walls(28, 17.5, 34), "#ffffff"]], add = (hex: string, g: THREE.BufferGeometry) => parts.push(tag(g, hex));
    const mansard = (mw: number, h: number, d: number, y: number, mx = 0, mz = 0) => new THREE.CylinderGeometry(0.5, 0.7072, 1, 4, 1).rotateY(Math.PI / 4).scale(mw, h, d).translate(mx, y + h / 2, mz);
    add("#fbf4e4", makeBox(w + 7, 40, 35, 0, -20.4, 0));
    // Garden terraces step down towards the sea
    for (let k = 0; k < 3; k++) {
      const y = -7 * k - 0.4, tw = w + 6 + k * 3, tz = -20 - k * 7;
      if (k < 2) add("#fbf4e4", makeBox(tw, 30, 7.4, 0, y - 15, tz)); else parts.push([walls(tw, 21, 7.4).translate(0, y - 21, tz), "#ffffff"]); add("#fff6df", makeBox(tw + 0.6, 0.4, 0.5, 0, y + 0.95, tz - 3.5)); add("#fff6df", makeBox(tw, 0.35, 7.6, 0, y - 0.05, tz));
      add("#5d7d3c", makeBox(tw * 0.42, 0.7, 3.4, -tw * 0.25, y + 0.3, tz + 0.6)); add("#5d7d3c", makeBox(tw * 0.42, 0.7, 3.4, tw * 0.25, y + 0.3, tz + 0.6));
      for (let c = -8; c <= 8; c++) { add("#fff6df", makeBox(0.3, 0.9, 0.3, (c * tw) / 17, y + 0.5, tz - 3.5)); if (k < 2) add("#6d6350", makeBox(tw / 26, 3, 0.2, (c * tw) / 17.5, y - 2.6, tz - 3.72)); }
    } add(ivory, makeBox(w + 1.2, 1, 29.2, 0, 14.2, 0)); add(ivory, makeBox(29.2, 1, 35.2, 0, 17.8, 0)); add(copper, mansard(w, 5, 27, 14.6)); add(copper, mansard(28, 6, 33, 18.2));
    for (const s of [-1, 1]) {
      parts.push([walls(7, 24.5, 7).translate(s * 15, 0, 16), "#ffffff"]);
      add(ivory, makeBox(8.2, 0.8, 8.2, s * 15, 24.7, 16)); add(ivory, makeBox(5.4, 4, 5.4, s * 15, 27, 16));
      add(copper, new THREE.SphereGeometry(3.7, 12, 8, 0, 7, 0, 1.6).scale(1, 1.25, 1).translate(s * 15, 28.8, 16)); add(gold, new THREE.ConeGeometry(0.4, 4, 6).translate(s * 15, 35, 16));
      for (const c of [4.2, 9]) add(ivory, new THREE.CylinderGeometry(0.6, 0.7, 13, 10).translate(s * c, 6.5, 18.6));
    }
    add(ivory, makeBox(23, 1.6, 4, 0, 13.6, 18)); add(gold, new THREE.CylinderGeometry(2.1, 2.1, 0.5, 20).rotateX(Math.PI / 2).translate(0, 19.6, 17.8)); add("#fbfaf4", new THREE.CylinderGeometry(1.7, 1.7, 0.6, 20).rotateX(Math.PI / 2).translate(0, 19.6, 17.9));
    add("#5a4634", makeBox(3.4, 5, 0.3, 0, 2.6, 17.15)); add("#e8dcc4", makeBox(26, 0.9, 8, 0, 0.2, 20)); add("#b03a2e", makeBox(4, 0.08, 9, 0, 0.7, 20.6));
    casinoAt = facing(x, squareY, z, dx, dz);
    instance(bake(parts), facade.belle, [casinoAt], arch, [C("#f3e2c0")]);
    claim(x, z, dx, dz, w + 6, 40); claim(x - dx * 28, z - dz * 28, dx, dz, w + 14, 24);
    // Square: paving, lawn ring, flower bed, fountain, palms
    const disc = (r: number, h: number, y: number, hex: string) => tag(new THREE.CylinderGeometry(r, r, h, 40).translate(0, y, 0), hex);
    mesh(new THREE.CylinderGeometry(30, 30, 3, 48).translate(sqX, squareY - 1.5, sqZ), paving);
    mesh(bake([disc(17, 0.5, 0.15, "#d8cfbe"), disc(16.4, 0.5, 0.2, "#4d7a2c"), disc(9.4, 0.7, 0.3, "#b5476a"), disc(8.4, 0.7, 0.36, "#4d7a2c"), disc(6.4, 0.9, 0.45, "#e6ddcb"), disc(5.9, 0.9, 0.48, "#4fa3b5"), disc(1, 1.8, 1, "#e6ddcb"), disc(2.2, 0.3, 1.9, "#e6ddcb")]).translate(sqX, squareY, sqZ), paint);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, r = k % 2 ? 14 : 24, px = sqX + Math.cos(a) * r, pz = sqZ + Math.sin(a) * r; if (clear(px, pz, 4)) plant(palms, px, squareY, pz, 1.15 + rand() * 0.4); }
    claim(sqX, sqZ, 1, 0, 48, 48);
  }

  // Chapel in the ravine behind the first corner
  {
    const p = beside(0.0585, 0, 27), wall = "#f3e7cf", tile = "#b96a47", round = (r: number, y: number, hex: string) => tag(new THREE.CylinderGeometry(r, r, 0.2, 16).rotateX(Math.PI / 2).translate(0, y, 8.1), hex);
    const parts: Part[] = [tag(makeBox(9, 9, 16, 0, 2.5, 0), wall), tag(new THREE.CylinderGeometry(5.4, 5.4, 16.6, 3, 1).rotateY(Math.PI).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 8.5, 0), tile), tag(makeBox(3.4, 16, 3.4, -5.6, 6, -3), wall),
      tag(pyramid(3.8, 5, 3.8, 14).translate(-5.6, 0, -3), tile), tag(makeBox(2, 3.6, 0.2, 0, 1.8, 8.05), "#5a4634"), round(1.1, 5.4, "#41566b"), tag(makeBox(10, 0.5, 0.6, 0, 6.9, 8.1), "#ffffff")];
    if (free(p.x, p.z, -p.ox, -p.oz, 12, 16, 3)) { mesh(bake(parts).applyMatrix4(facing(p.x, p.y + 0.4, p.z, -p.ox, -p.oz)), paint); claim(p.x, p.z, -p.ox, -p.oz, 16, 18); }
  }

  // Swimming pool between the pit lane and the harbour chicane; +x runs along the track
  {
    const p = beside(0.79, 1, 12.5), m = facing(p.x, p.y, p.z, p.ox, p.oz), parts: Part[] = [tag(makeBox(46, 2.2, 19, 0, -0.75, 0), "#e9e2d4"), tag(makeBox(36, 0.3, 11.6, 0, 0.36, 0), "#f7f5ef"),
      tag(makeBox(0.7, 5.5, 0.7, 20.5, 2.8, 0), "#f7f5ef"), tag(makeBox(5, 0.3, 1.4, 18.6, 5.4, 0), "#5fb3c9"), tag(makeBox(4, 0.3, 1.2, 19, 3, 0), "#5fb3c9")];
    for (let k = 0; k < 14; k++) {
      const x = -19.5 + k * 3, z = (k % 2 ? 1 : -1) * 7.7;
      parts.push(tag(new THREE.ConeGeometry(1.4, 0.7, 8).translate(x, 2.9, z), k % 3 ? "#f5efe2" : "#3f86b0"), tag(makeBox(0.08, 2.4, 0.08, x, 1.4, z), "#ffffff"), tag(makeBox(0.7, 0.3, 1.9, x + 1.2, 0.6, z), "#ffffff"));
    }
    const blue = flat(0x1aa5c4, { roughness: 0.08, emissive: 0x18b7dd, emissiveIntensity: 0 });
    nightLights.push([blue, 0.9]);
    mesh(bake(parts).applyMatrix4(m), paint);
    mesh(makeBox(34, 0.1, 10, 0, 0.5, 0).applyMatrix4(m), blue, arch, false);
    mesh(mergeGeometries([-3.3, -1.1, 1.1, 3.3].map((z) => makeBox(33.6, 0.02, 0.16, 0, 0.57, z))).applyMatrix4(m), flat(0x1f5f93), arch, false);
    claim(p.x, p.z, p.ox, p.oz, 46, 19);
  }

  // Restaurant on the inside of the Rascasse
  {
    const p = beside(0.8715, 1, 8), drum = (r: number, h: number, y: number, hex: string) => tag(new THREE.CylinderGeometry(r, r, h, 14).translate(0, y, 0), hex), red = "#e6d6b6", ivory = "#f4efe4", dark = "#5b6b73";
    if (clear(p.x, p.z, 4, 6)) {
      mesh(bake([drum(6.5, 4, 2, red), drum(6.6, 0.8, 2.6, dark), drum(7.6, 0.4, 4.1, ivory), drum(4.6, 3, 5.6, ivory), drum(4.7, 0.7, 5.9, dark), tag(new THREE.ConeGeometry(6.2, 1.8, 14).translate(0, 8, 0), "#b96a47")]).translate(p.x, p.y, p.z), paint);
      claim(p.x, p.z, 1, 0, 15, 15);
    }
  }

  // Seafront hotel: stepped hexagons on the tunnel's sea side, then the hall with the painted roof
  {
    const hex = (r: number, h: number, y: number) => {
      const g = new THREE.CylinderGeometry(r, r, h, 6, 1, true).toNonIndexed(), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 6 * Math.round(r / FLOOR)) / 4, (uv.getY(i) * h) / TILE);
      g.computeVertexNormals();
      return g.translate(0, y + h / 2, 0);
    };
    const lid = (r: number, y: number, c: string) => tag(new THREE.CylinderGeometry(r, r, 0.5, 6).translate(0, y, 0), c), hotel: Part[] = [], mats: THREE.Matrix4[] = [];
    for (const [r, y, h] of [[23, -14, 21], [19, 7, 7], [15, 14, 7]]) hotel.push([hex(r, h, y), "#ffffff"], lid(r + 1, y + h, "#f4eee2"), lid(r - 1, y + h + 0.12, "#6d8a4c"));
    hotel.push(lid(9, 21.3, "#d9cdb8"));
    for (const u of [0.466, 0.4865, 0.532]) { const p = beside(u, 0, 31); mats.push(facing(p.x, 6, p.z, p.ox, p.oz)); claim(p.x, p.z, p.ox, p.oz, 44, 44); }
    instance(bake(hotel), facade.modern, mats, arch, mats.map(() => C("#f5efe4")));
    const p = beside(0.51, 0, 38), hue = ["#d8572f", "#e9a13b", "#3f79b8", "#5c4fa0", "#79b6d8", "#efe6d0"], roof: Part[] = [[hex(26, 21, -14), "#ffffff"], lid(27, 7, "#f4eee2")];
    for (let k = 5; k > 0; k--) for (let s = 0; s < 6; s++) roof.push(tag(new THREE.CylinderGeometry(k * 5, k * 5, 0.3, 1, 1, false, (s * Math.PI) / 3, Math.PI / 3).translate(0, 7.35 + (5 - k) * 0.12, 0), hue[(s + k * 2) % 6]));
    instance(bake(roof), facade.modern, [facing(p.x, 6, p.z, p.ox, p.oz)], arch, [C("#ffffff")]);
    claim(p.x, p.z, p.ox, p.oz, 48, 48);
  }

  // --- Tunnel ---
  /** Extrudes a cross-section of [lateral, height] points along part of the lap; every facet keeps its own normal. */
  const ribbon = (from: number, to: number, profile: (u: number) => P2[], stepM = 5) => {
    const steps = Math.max(2, Math.ceil(((to - from) * len) / stepM)), pos: number[] = [], uv: number[] = [];
    let prev: number[][] = [];
    for (let i = 0; i <= steps; i++) {
      const u = from + ((to - from) * i) / steps, f = sampleFrame(frames, u), row = profile(u).map(([l, h]) => [f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l]);
      if (i) for (let k = 1; k < row.length; k++) {
        const a = (i - 1) / 2, b = i / 2;
        pos.push(...prev[k - 1], ...prev[k], ...row[k], ...prev[k - 1], ...row[k], ...row[k - 1]); uv.push(a, 0, a, 1, b, 1, a, 0, b, 1, b, 0);
      }
      prev = row;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  /** Seen from above, the roof dissolves around the camera, so the helicopter still sees its car. */
  const cutaway = (mat: THREE.MeshStandardMaterial) => {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPos;").replace("#include <begin_vertex>", `#include <begin_vertex>
        vec4 wp4 = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWPos = (modelMatrix * wp4).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWPos;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        if (cameraPosition.y > vWPos.y + 4.0 && distance(cameraPosition, vWPos) < 92.0 + 3.0 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;`);
    };
    mat.customProgramCacheKey = () => "monaco-cutaway";
    return mat;
  };
  const [tIn, tOut] = TUNNEL, inL = (u: number) => -wallAt(u, 0) - 1, inR = (u: number) => wallAt(u, 1) + 0.9, H = 6.4;
  {
    // Gardens and paths on the roof
    for (const [a, b, c] of [[0.5, 5, 0x5d7d3c], [7.5, 11.5, 0x55753a], [-7, -1.5, 0x64843f]]) mesh(ribbon(tIn + 0.003, tOut - 0.003, (u) => [[inR(u) + a, H + 1.4], [inR(u) + a, H + 1.75], [inR(u) + b, H + 1.75], [inR(u) + b, H + 1.4]]), cutaway(flat(c, { side: THREE.DoubleSide, emissiveIntensity: 0 })), arch, false);
    const lining = flat(0x8f8371, { side: THREE.DoubleSide, emissive: 0xff9a45, emissiveIntensity: 0.06 }), roofMat = cutaway(flat(0x9a9184, { side: THREE.DoubleSide, emissive: 0xff9a45, emissiveIntensity: 0.03 }));
    const tube = cutaway(flat(0xfff1d8, { emissive: 0xffb565, emissiveIntensity: 3.2 }));
    mesh(ribbon(tIn, tOut, (u) => [[inR(u), -0.3], [inR(u), H]]), lining);
    mesh(ribbon(tIn, tOut, (u) => [[inL(u) - 1.4, H], [inR(u), H]]), roofMat);
    mesh(ribbon(tIn, tOut, (u) => [[inL(u) - 1.4, H - 0.9], [inL(u) - 1.4, H + 1.4], [inR(u) + 13, H + 1.4], [inR(u) + 13, -4]]), roofMat);
    mesh(ribbon(tIn, tOut, (u) => [[inL(u) - 0.1, -0.2], [inL(u) - 0.1, 0.9], [inL(u) - 1.3, 0.9], [inL(u) - 1.3, -9]]), stone);
    // Daylight does not reach the road in here
    mesh(ribbon(tIn, tOut, (u) => [[inL(u) + 1, 0.03], [inR(u) - 1, 0.03]]), new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide, fog: false }), arch, false).receiveShadow = false;
    const columns: THREE.Matrix4[] = [], tubes: THREE.Matrix4[] = [], spots: THREE.Matrix4[] = [], beams: THREE.Matrix4[] = [], steps = Math.floor(((tOut - tIn) * len) / 6);
    for (let i = 0; i <= steps; i++) {
      const u = tIn + ((tOut - tIn) * i) / steps, f = sampleFrame(frames, u), spot = (l: number, h: number) => facing(f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l, f.tangent[0], f.tangent[2]);
      columns.push(spot(inL(u) - 0.8, 0)); beams.push(spot((inL(u) + inR(u)) / 2, H - 0.25));
      if (i < steps) tubes.push(spot(-3.4, H - 0.35), spot(3.4, H - 0.35));
      spots.push(spot(0, 0));
    }
    instance(makeBox(0.8, H + 6, 1.1, 0, (H - 6) / 2, 0), lining, columns, arch);
    instance(makeBox(hw * 2 + 5, 0.5, 0.45), roofMat, beams, arch);
    instance(makeBox(0.34, 0.12, 2.6), tube, tubes, arch);
    poolsOfLight(spots, 13, 0.035, true);
    for (const u of [tIn, tOut]) {
      // Portal; facing() has +x to the left of the direction of travel
      const f = sampleFrame(frames, u), l = inL(u), r = inR(u);
      mesh(mergeGeometries([makeBox(r - l + 17, 3, 1.4, -(r + l + 13) / 2, H + 1.2, 0), makeBox(13.6, H + 8, 1.4, -(r + 6.8), H / 2 - 2, 0), makeBox(1.6, H + 6, 1.4, 1 - l, H / 2 - 1.6, 0)]).applyMatrix4(facing(f.pos[0], f.pos[1], f.pos[2], f.tangent[0], f.tangent[2])), roofMat);
    }
    for (let u = tIn + 0.003; u < tOut; u += 0.0035) { const p = beside(u, 1, 9); claim(p.x, p.z, p.ox, p.oz, 14, 16); }
  }

  // --- Harbour: moles, pontoons and the boats on them ---
  const inTunnel = (u: number, slack = 0) => { const v = ((u % 1) + 1) % 1; return v > tIn - slack && v < tOut + slack; };
  {
    const fleet = [[13, 1], [20, 2], [32, 2], [52, 3], [14, 0], [78, 4]].map(([l, k]) => ({ len: l, beam: l * (l > 35 ? 0.19 : 0.27), ...yacht(l, k), mats: [] as THREE.Matrix4[], cols: [] as THREE.Color[] }));
    const paints = ["#ffffff", "#ffffff", "#ffffff", "#f3efe6", "#dfe5ea", "#c3ccd4"].map(C), berths: Array<[x: number, z: number, r: number]> = [];
    const moor = (k: number, x: number, z: number, dx: number, dz: number) => {
      const b = fleet[k], s = 0.88 + rand() * 0.2;
      for (const a of [-0.52, 0, 0.5]) if (L.shore(x + dx * a * b.len, z + dz * a * b.len).s > -3.5) return false;
      const line = [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45].map((a) => [x + dx * a * b.len, z + dz * a * b.len]);
      if (line.some(([px, pz]) => used.has(key(px, pz)) || berths.some(([qx, qz, r]) => (qx - px) ** 2 + (qz - pz) ** 2 < (r + b.beam / 2 + 0.2) ** 2))) return false;
      b.mats.push(facing(x, seaY, z, dx, dz, s, s, s)); b.cols.push(any(paints));
      for (const [px, pz] of line) berths.push([px, pz, b.beam / 2]);
      if (b.len > 18) glow.push([x + dz * b.beam * 0.4, seaY + b.len * 0.12, z - dx * b.beam * 0.4]);
      return true;
    };
    const planks: Part[] = [], posts: THREE.Matrix4[] = [];
    /** A pier from a to b with boats stern-to on its left and right; sizes index the fleet. */
    const pier = (a: P2, b: P2, w: number, left: number[], right: number[], hex = "#a79c8b", top = 0.9) => {
      const [ax, az] = L.to(...a), [bx, bz] = L.to(...b), l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
      const g = makeBox(w, top + (w > 8 ? 6 : 0.7), l, 0, top - (top + (w > 8 ? 6 : 0.7)) / 2, 0);
      planks.push(tag(g.applyMatrix4(facing((ax + bx) / 2, seaY, (az + bz) / 2, dx, dz)), hex));
      claim((ax + bx) / 2, (az + bz) / 2, dx, dz, w, l);
      for (let t = 9; t < l; t += 22) { posts.push(facing(ax + dx * t, seaY + top, az + dz * t, dx, dz)); glow.push([ax + dx * t, seaY + top + 4.4, az + dz * t]); }
      for (const [sizes, s] of [[left, 1], [right, -1]] as const) {
        for (let t = 3; sizes.length && t < l;) {
          const k = any(sizes as number[]), f = fleet[k], off = w / 2 + 1 + f.len * 0.53;
          t += f.beam / 2 + 0.7;
          if (t > l) break;
          if (rand() > 0.07) moor(k, ax + dx * t + dz * s * off, az + dz * t - dx * s * off, dz * s, -dx * s);
          t += f.beam / 2 + 0.7;
        }
      }
    };
    pier([-268, 98], [-250, 215], 3, [0, 0, 4], [0, 0, 4]); pier([-250, 215], [-206, 412], 3, [0, 4, 0], [0, 0, 4]);
    pier([-214, 92], [-176, 330], 6, [2, 2, 1], [1, 1]); pier([-176, 330], [-160, 412], 4, [1, 1, 0], [0, 0]);
    pier([28, -14], [40, 62], 5, [1, 1], [1, 1]);
    pier([133, -28], [168, 128], 17, [2, 2, 1], [1, 2, 1], "#b9ae9b", 2); pier([322, -90], [402, 66], 14, [], [2, 1, 2], "#b9ae9b", 2.6);
    pier([-138, 498], [-146, 428], 3.5, [0, 0], [0, 4]); pier([-96, 498], [-104, 420], 3.5, [0, 1], [0, 0]); pier([-30, 498], [-52, 330], 4, [1, 1, 0], [1, 1]);
    pier([40, 500], [18, 350], 4, [1, 2], [1, 1]); pier([190, 512], [214, 222], 22, [3], [3, 3, 2], "#b9ae9b", 2.2);
    pier([262, 548], [518, 92], 24, [], [3], "#b3a894", 4.5); // Sea wall
    // Stern-to along the quays
    for (let i = 4, next = 0, run = 0; i < quay.length; i++) {
      const [x, z] = quay[i], [ix, iz] = inward[i];
      run += Math.hypot(x - quay[i - 1][0], z - quay[i - 1][1]);
      if (run < next || x > L.to(300, 0)[0]) continue;
      const k = rand() > 0.72 ? 2 : rand() > 0.4 ? 1 : 0, f = fleet[k];
      moor(k, x - ix * (f.len * 0.53 + 1.4), z - iz * (f.len * 0.53 + 1.4), -ix, -iz);
      next = run + f.beam + 1.8;
    }
    // At anchor
    for (const [x, z, k, a] of [[300, 262, 5, 2.6], [60, 230, 3, 0.4], [-60, 130, 2, 1.2], [90, 330, 2, 2.2], [640, -180, 5, 0.9], [760, 120, 5, 1.6], [620, -420, 3, 2.4], [900, -330, 5, 1.2], [560, 420, 5, 0.2], [840, 480, 3, 2.7], [1150, 60, 5, 1.9], [690, -40, 2, 0.6]]) moor(k, ...L.to(x, z), Math.sin(a), Math.cos(a));
    const gel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, envMapIntensity: 0.9 }), glass = flat(0x141b22, { roughness: 0.08, emissive: 0xffcf8f, emissiveIntensity: 0 });
    nightLights.push([glass, 1.3]);
    for (const b of fleet) { instance(b.body, gel, b.mats, arch, b.cols); instance(b.glass, glass, b.mats, arch); }
    // Light tower on the end of the sea wall
    const [lx, lz] = L.to(511, 104);
    planks.push(tag(new THREE.CylinderGeometry(1.5, 2.1, 12, 12).translate(lx, seaY + 10, lz), "#f4f1ea"), tag(new THREE.CylinderGeometry(2.4, 2.4, 0.5, 12).translate(lx, seaY + 16.2, lz), "#b23a30"));
    mesh(new THREE.CylinderGeometry(1.1, 1.1, 2, 10).translate(lx, seaY + 17.4, lz), lampMat); glow.push([lx, seaY + 17, lz]);
    mesh(bake(planks), paint);
    for (let i = 3; i < quay.length; i += 3) {
      const [x, z] = quay[i], [ix, iz] = inward[i], px = x + ix * 1.6, pz = z + iz * 1.6, y = quayY(px, pz, 1.6);
      if (!clear(px, pz, 2)) continue;
      posts.push(facing(px, y, pz, ix, iz)); glow.push([px, y + 4.4, pz]);
    }
    instance(mergeGeometries([makeBox(0.14, 4.4, 0.14, 0, 2.2, 0), makeBox(0.7, 0.1, 0.7, 0, 4.75, 0)]), flat(0x2d3a3c, { metalness: 0.4 }), posts, arch);
    instance(new THREE.SphereGeometry(0.3, 8, 6).translate(0, 4.45, 0), lampMat, posts, arch);
  }

  // --- Pit building, grandstands ---
  const boards = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 }), people = makeCanvasTex(1024, 256, (ctx) => {
    ctx.clearRect(0, 0, 1024, 256);
    const shirts = ["#d6d4cf", "#b5362f", "#e8e4da", "#c8742c", "#33507e", "#f1efe9", "#2a2c30", "#cbb873", "#8fb0c4", "#d9c7b4"], skin = ["#e9c19c", "#cf9b72", "#a06d47", "#74492c"];
    // Packed rows: a figure every 14 px, so the stand reads as full from the track
    // Shoulder to shoulder, two overlapping files per row: a figure every 8 px, some with caps, arms up or a pennant
    for (let r = 0; r < 4; r++) for (let x = -2; x < 1020; x += 8) {
      if (rand() > 0.975) continue;
      const px = x + rand() * 3, drop = 4 + rand() * 8, py = r * 64 + drop;
      ctx.fillStyle = any(shirts); ctx.fillRect(px, py + 15, 14, 47 - drop);
      if (rand() > 0.9) { ctx.fillRect(px - 2, py + 3, 3, 16); ctx.fillRect(px + 13, py + 3, 3, 16); }
      if (rand() > 0.965) { ctx.fillStyle = "#222"; ctx.fillRect(px + 14, py - 2, 1.5, 24); ctx.fillStyle = any(["#c8342b", "#f0c419", "#2f5d8a"]); ctx.fillRect(px + 15, py - 2, 9, 6); }
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(px + 7, py + 9, 5.6, 0, 7); ctx.fill();
      ctx.fillStyle = rand() > 0.4 ? any(shirts) : "#33251c"; ctx.beginPath(); ctx.arc(px + 7, py + 7, 6, Math.PI, 0); ctx.fill();
    }
  }, true);
  const boardStrip = (w: number, h: number) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * w) / 44); return g; };
  {
    const garages: THREE.Matrix4[] = [];
    for (let u = 0.982, last: P2 = [Infinity, 0]; u < 1.05; u += 1 / len) {
      const f = sampleFrame(frames, u), x = f.pos[0] + f.right[0] * 21.5, z = f.pos[2] + f.right[2] * 21.5;
      if (Math.hypot(x - last[0], z - last[1]) < 11.5 || !free(x, z, -f.right[0], -f.right[2], 12, 9, 1.2)) continue;
      garages.push(facing(x, f.pos[1], z, -f.right[0], -f.right[2]));
      claim(x, z, -f.right[0], -f.right[2], 12, 9);
      last = [x, z];
    }
    const parts: Part[] = [], add = (hex: string, w: number, h: number, d: number, x: number, y: number, z: number) => parts.push(tag(makeBox(w, h, d, x, y, z), hex));
    for (const y of [4, 7.4, 10.8]) add("#f3f4f3", 12, 0.35, y > 10 ? 11.5 : 10.5, 0, y, 0.6);
    add("#e4e6e5", 12, 14, 0.4, 0, 4, -4.5); add("#23272b", 11, 3.7, 0.2, 0, 1.9, 0.6);
    for (const x of [-5.85, -2, 2, 5.85]) add("#e9ebea", 0.3, 3.9, 9, x, 1.9, 0);
    for (const y of [5.1, 8.5]) { add("#c9cfd3", 12, 0.07, 0.07, 0, y, 5.7); add("#c9cfd3", 12, 0.05, 0.05, 0, y - 0.5, 5.7); }
    for (const x of [-5.9, 0, 5.9]) add("#e9ebea", 0.2, 7, 0.2, x, 7.4, 5.6);
    add("#aeb2b3", 11, 0.1, 9, 0, 11.02, 0.4); add("#d5d7d6", 2.4, 1.3, 1.8, -2.5, 11.6, -2); add("#c3c6c6", 1.4, 0.9, 1.4, 3, 11.4, -2.4);
    for (const y of [2.2, 5.9, 9.2]) add("#3a4a55", 11.2, y < 3 ? 1.2 : 1.9, 0.1, 0, y, -4.72);
    add("#c8342b", 12, 0.7, 0.1, 0, 11.3, -4.72); add("#d8dcde", 12, 0.2, 1.6, 0, 4.4, -5.4); add("#d8dcde", 12, 0.2, 1.6, 0, 7.7, -5.4);
    instance(bake(parts), paint, garages, arch);
    const box = flat(0x2f4350, { roughness: 0.12, metalness: 0.3, emissive: 0xffdca8, emissiveIntensity: 0 });
    nightLights.push([box, 0.7]);
    instance(mergeGeometries([makeBox(11.6, 2.7, 6, 0, 5.6, -0.4), makeBox(11.6, 2.7, 6, 0, 9, -0.4)]), box, garages, arch);
    instance(boardStrip(11, 0.55).translate(0, 3.95, 5.95), boards, garages, arch);
    instance(mergeGeometries([-3.8, 0, 3.8].map((x) => makeBox(1.8, 0.08, 0.3, x, 3.75, 3))), lampMat, garages, arch);

    // Open scaffold stands, as every May
    const stands: THREE.Matrix4[] = [];
    for (const [from, to, side, back] of [[0.713, 0.7475, 0, 1.6], [0.8225, 0.8465, 0, 1.6], [0.952, 1.012, 0, 3], [0.8, 0.86, 1, 3]] as Array<[number, number, 0 | 1, number]>) {
      for (let u = from, last: P2 = [Infinity, 0]; u < to; u += 1 / len) {
        const p = beside(u, side, back + 4);
        if (Math.hypot(p.x - last[0], p.z - last[1]) < 12.05 || !free(p.x, p.z, -p.ox, -p.oz, 12, 8, back - 0.6)) continue;
        stands.push(facing(p.x, p.y, p.z, -p.ox, -p.oz)); claim(p.x, p.z, -p.ox, -p.oz, 12, 8.5);
        last = [p.x, p.z];
      }
    }
    const seats: Part[] = [], rows: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 10; r++) {
      const y = 1.3 + r * 0.5, z = 3.5 - r * 0.78;
      seats.push(tag(makeBox(11.9, 0.12, 0.78, 0, y, z), "#8f979c"), tag(makeBox(11.7, 0.38, 0.1, 0, y + 0.3, z - 0.3), r % 5 === 4 ? "#e6e8ea" : "#2c4f86"));
      const g = new THREE.PlaneGeometry(11.6, 0.95).rotateX(-0.3).translate(0, y + 0.52, z), uv = g.attributes.uv, shift = rand();
      for (let k = 0; k < 4; k++) uv.setXY(k, uv.getX(k) * 0.45 + shift, (uv.getY(k) + (r % 4)) / 4);
      rows.push(g);
    }
    for (const x of [-5.9, -2, 2, 5.9]) for (let k = 0; k < 4; k++) { const z = 3.4 - k * 2.3, h = 1.2 + k * 1.45; seats.push(tag(makeBox(0.09, h + 3, 0.09, x, (h - 3) / 2, z), "#b9bfc4")); }
    for (const x of [-5.9, 5.9]) seats.push(tag(makeBox(0.06, 1.05, 8.6, x, 4.3, -0.05, 0.57), "#dfe3e6"));
    seats.push(tag(makeBox(12, 1.1, 0.06, 0, 6.6, -3.95), "#dfe3e6"), tag(makeBox(12, 0.9, 0.08, 0, 0.75, 3.95), "#e7e9eb"));
    instance(bake(seats), paint, stands, arch);
    instance(mergeGeometries(rows), new THREE.MeshStandardMaterial({ map: keep(people), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95 }), stands, arch);
    instance(boardStrip(12, 0.85).translate(0, 0.75, 4.01), boards, stands, arch);

    // Spectators at the Casino: on the central balcony and on the forecourt steps
    if (casinoAt) {
      const strip = (w: number, h: number, y: number, z: number, row: number) => { const g = new THREE.PlaneGeometry(w, h).translate(0, y, z), uv = g.attributes.uv, shift = rand(); for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (w / 11.6) * 0.45 + shift, (uv.getY(k) + row) / 4); return g; };
      instance(mergeGeometries([strip(21, 1.1, 15, 19.7, 0), strip(24, 1.2, 1.3, 22.6, 1)]), new THREE.MeshStandardMaterial({ map: people, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95 }), [casinoAt], arch);
    }

    // Rascasse waterfront: café umbrellas with pennant poles along the quay, tinted one by one
    const brolly: THREE.Matrix4[] = [], brollyTint: THREE.Color[] = [], poles: THREE.Matrix4[] = [], pennant: THREE.Color[] = [];
    const awnings = ["#c8342b", "#f0c419", "#2f5d8a", "#f4f1ea", "#3d8a5a", "#d9852b"].map(C);
    for (let u = 0.828, k = 0; u < 0.866; u += 5.2 / len, k++) {
      const p = beside(u, 0, 4.2 + (k % 2) * 3.4);
      if (!clear(p.x, p.z, 1.2, 4) || used.has(key(p.x, p.z)) || L.shore(p.x, p.z).s < 3.5) continue;
      const y = p.y - 0.3 - Math.max(0, p.y - quayY(p.x, p.z, L.shore(p.x, p.z).s));
      brolly.push(facing(p.x, y, p.z, -p.ox, -p.oz)); brollyTint.push(any(awnings));
      if (k % 3 === 0) { const q = beside(u + 2.5 / len, 0, 1.6); poles.push(facing(q.x, q.y - 0.3, q.z, -q.ox, -q.oz)); pennant.push(any(awnings)); }
    }
    instance(mergeGeometries([new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5).translate(0, 1.3, 0), makeBox(1.3, 0.04, 1.3, 0, 0.78, 1.4)]), flat(0xd6d2c8), brolly, arch);
    instance(new THREE.ConeGeometry(1.7, 0.55, 8).translate(0, 2.7, 0), flat(0xffffff, { side: THREE.DoubleSide }), brolly, arch, brollyTint);
    instance(mergeGeometries([new THREE.CylinderGeometry(0.05, 0.06, 7.5, 5).translate(0, 3.75, 0), makeBox(0.04, 0.05, 0.05, 0.4, 7.3, 0)]), flat(0xcfd2d4, { metalness: 0.4 }), poles, arch);
    instance(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 7.35, 0, 0, 6.2, 0, 2.1, 6.8, 0], 3)).setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)), flat(0xffffff, { side: THREE.DoubleSide }), poles, arch, pennant);
  }

  // --- Apartment blocks, wall to wall ---
  const slots = MODELS.map(() => ({ mats: [] as THREE.Matrix4[], cols: [] as THREE.Color[] }));
  const tints = ["#f2e6cf", "#eed9b4", "#e8c696", "#f0d3bd", "#e6b79b", "#f6efe2", "#ead9c4", "#dfae86", "#f3e3da", "#efe9df"].map(C), pale = ["#f4f1ea", "#ece6da", "#f1e7d6", "#e2dcd2", "#efe0cc", "#f3dfc0", "#f0d6c0"].map(C);
  const put = (k: number, x: number, y: number, z: number, dx: number, dz: number, floors: number, tint?: THREE.Color) => {
    const m = MODELS[k];
    // The model stands deeper in the ground when fewer storeys are wanted
    slots[k].mats.push(facing(x, y - (m.floors - floors) * FLOOR, z, dx, dz));
    slots[k].cols.push(tint ?? any(m.style === "belle" ? tints : pale));
    claim(x, z, dx, dz, m.w, m.d);
  };
  interface Row { from: number; to: number; side: 0 | 1; back: number; low: number; high: number; models?: number[]; tint?: THREE.Color; onGround?: boolean; topY?: (x: number, z: number) => number }
  const street = ({ from, to, side, back, low, high, models = NEAR, tint, onGround, topY }: Row) => {
    let last: P2 = [Infinity, 0], lastW = 0, k = any(models);
    for (let u = from; u < to; u += 1 / len) {
      const m = MODELS[k], p = beside(u, side, back + m.d / 2);
      if (Math.hypot(p.x - last[0], p.z - last[1]) < (lastW + m.w) / 2 + 1.2) continue; // A gap between neighbours, so blocks do not read as one wall
      if (!free(p.x, p.z, -p.ox, -p.oz, m.w, m.d, Math.min(back - 1.5, 2.5))) continue;
      if (onGround) p.y = ground(p.x - p.ox * 5, p.z - p.oz * 5).h + 0.3;
      const top = Math.min(ceiling(p.x, p.z, -p.ox, -p.oz, m.w, m.d + 3) - (m.tiled ? 3.5 : 1.5), topY?.(p.x + p.ox * 20, p.z + p.oz * 20) ?? Infinity);
      const floors = Math.min(low + Math.floor(rand() * (high - low + 1)), m.floors, Math.floor((top - p.y) / FLOOR));
      if (floors < 1) continue;
      put(k, p.x, p.y, p.z, -p.ox, -p.oz, floors, tint);
      last = [p.x, p.z]; lastW = m.w; k = any(models);
    }
  };
  const white = C("#f7f4ee");
  street({ from: 0.358, to: 0.387, side: 1, back: 6, low: 5, high: 6, models: [2, 3], tint: white }); // Hairpin hotel
  street({ from: 0.565, to: 0.594, side: 0, back: 13, low: 2, high: 2, models: [3], tint: white }); // Yacht club on the quay
  street({ from: 0.456, to: 0.56, side: 0, back: 30, low: 3, high: 5, models: [2, 3], tint: white, onGround: true });
  street({ from: 0.875, to: 1.052, side: 0, back: 17, low: 7, high: 11 });
  street({ from: 0.075, to: 0.2, side: 0, back: 5, low: 5, high: 10 });
  street({ from: 0.2, to: 0.29, side: 0, back: 5, low: 5, high: 7, models: [1], tint: C("#f1dfbd") }); // Grand hotels
  street({ from: 0.29, to: 0.356, side: 0, back: 5, low: 4, high: 9 });
  street({ from: 0.392, to: 0.432, side: 0, back: 7, low: 3, high: 6 });
  street({ from: 0.285, to: 0.31, side: 1, back: 9, low: 2, high: 3, models: [1] });
  // The streets behind the front row
  for (const back of [28, 52]) street({ from: 0.085, to: 0.2, side: 0, back, low: 5, high: 10, onGround: true });
  for (const back of [44, 70, 96]) street({ from: 0.872, to: 0.95, side: 0, back, low: 5, high: 9, onGround: true });
  street({ from: 0.29, to: 0.35, side: 0, back: 27, low: 6, high: 9, onGround: true });
  // Terraces under the climb: they face the harbour and stop below the road behind them
  const below = (x: number, z: number) => L.trackY(x, z) + 1;
  for (const back of [4, 22, 40, 58, 76]) street({ from: 0.567, to: 0.702, side: 1, back, low: 4, high: 8, onGround: back > 4, topY: below });
  for (const back of [18, 36, 54]) street({ from: 0.455, to: 0.567, side: 1, back, low: 3, high: 6, onGround: true, topY: below });

  // The hillside: rows that follow the coast, one street above the other
  const spine: P2[] = ([[-1150, 700], [-900, 560], [-640, 500], [-480, 420], [-425, 260], [-440, 60], [-430, -80], [-300, -125], [-100, -165], [60, -215], [84, -330], [180, -490], [270, -560], [430, -610], [600, -740], [900, -870], [1400, -1120], [1900, -1420]] as P2[]).map((p) => L.to(...p));
  const curve = new THREE.CatmullRomCurve3(spine.map(([x, z]) => new THREE.Vector3(x, 0, z))), P = new THREE.Vector3(), T = new THREE.Vector3(), total = curve.getLength(), steps = Math.ceil(total / 2);
  const line = Array.from({ length: steps + 1 }, (_, i) => { curve.getPointAt(i / steps, P); curve.getTangentAt(i / steps, T); return [P.x, P.z, T.z, -T.x]; });
  for (let row = 0, out = 0; row < 21; row++, out += 25 + row * 0.7) {
    let last: P2 = [Infinity, 0], lastW = 0, k = any(row < 3 ? NEAR : FAR);
    for (const [sx, sz, nx, nz] of line) {
      const m = MODELS[k], x = sx + nx * out, z = sz + nz * out;
      if (Math.hypot(x - last[0], z - last[1]) < (lastW + m.w) / 2 + 1.5) continue;
      const lone = Math.hypot(x - kit.cx, z - kit.cz), next = () => { last = [x, z]; lastW = m.w; k = row > 1 && rand() < 0.05 ? any(TOWERS) : any(row < 3 && lone < 700 ? NEAR : FAR); };
      // Side streets, and thinner towards the edge of town
      if (rand() < 0.05 + 0.85 * smooth(240, 620, out) + 0.6 * smooth(900, 1700, lone)) { next(); continue; }
      if (!free(x, z, -nx, -nz, m.w, m.d, 6) || L.rock(x, z) > -14) continue;
      // Out where the terrain mesh gets coarse, settle for the lowest ground around
      const coarse = Math.max(Math.abs(x - kit.cx), Math.abs(z - kit.cz)) > kit.radius + 110;
      const y = coarse ? Math.min(...[[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]].map(([a, b]) => ground(x + a, z + b).h)) : Math.min(ground(x - nx * 6, z - nz * 6).h, ground(x + nx * 6, z + nz * 6).h + 2), top = ceiling(x, z, -nx, -nz, m.w, m.d) - 2;
      const floors = Math.min(m.style === "tower" ? m.floors - Math.floor(rand() * 9) : 4 + Math.floor(rand() * (m.floors - 3)), Math.floor((top - y) / FLOOR));
      if (floors < 1) continue;
      put(k, x, y, z, -nx, -nz, floors);
      next();
    }
  }

  // Old town, palace, cathedral and the cliff-top museum on the headland
  {
    for (let gz = 575; gz < 750; gz += 21) for (let gx = -395 + (gz % 2) * 7; gx < 200; gx += 15.5 + rand() * 3) {
      const [x, z] = L.to(gx, gz + (rand() - 0.5) * 3);
      if (L.rock(x, z) < 20 || rand() < 0.13 || (gx < -330 && gz < 700) || (gx > 20 && gx < 100 && gz > 640)) continue;
      const k = rand() > 0.35 ? 5 : 4;
      put(k, x, 57.5, z, 0, rand() > 0.5 ? 1 : -1, 2 + Math.floor(rand() * 3));
    }
    // Port-side blocks at the foot of the cliff
    for (let gx = -158; gx < 196;) {
      const k = any([0, 1, 1]), m = MODELS[k], [x, z] = L.to(gx + m.w / 2, 527);
      put(k, x, QUAY_Y, z, 0, -1, 3 + Math.floor(rand() * 3));
      gx += m.w + (rand() < 0.15 ? 7 : 0);
    }
    const pale2 = "#fff3dc", big: Part[] = [[walls(63, 14, 21), "#ffffff"], [walls(24.5, 17.5, 24.5).translate(-34, 0, -12), "#ffffff"]];
    for (let k = -15; k <= 15; k++) big.push(tag(makeBox(1.1, 1.3, 0.6, k * 2.1, 14.6, 10.3), pale2));
    for (const [x, z, h] of [[-31, 10, 22], [31, 10, 20], [31, -9, 26], [-2, -9, 21]]) { big.push([walls(7, h, 7).translate(x, 0, z), "#ffffff"]); for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) big.push(tag(makeBox(1.3, 1.4, 1.3, x + a * 2.8, h + 0.7, z + b * 2.8), pale2)); }
    const [px, pz] = L.to(-392, 660);
    instance(bake(big), facade.belle, [facing(px, 57.5, pz, 0.35, -0.94)], arch, [C("#f3d9b4")]);
    const [mx, mz] = L.to(58, 672), museum: Part[] = [[walls(84, 17.5, 17.5), "#ffffff"], [walls(24.5, 24.5, 21), "#ffffff"], tag(makeBox(85.5, 1.2, 19, 0, 17.8, 0), "#fff9ec"), tag(makeBox(26, 1.4, 22.5, 0, 24.8, 0), "#fff9ec"), tag(makeBox(84, 46, 15, 0, -24, 0), "#e9ddc6")];
    for (let k = -4; k <= 4; k++) museum.push(tag(new THREE.CylinderGeometry(0.75, 0.85, 17, 8).translate(k * 2.7, 8.5, 11.4), "#fff9ec"));
    instance(bake(museum), facade.belle, [facing(mx, 57.5, mz, 0.42, 0.9)], arch, [C("#f7efde")]);
  }
  slots.forEach(({ mats, cols }, k) => {
    // Hundreds of blocks far up the hill: runs of 100 from west to east cost far fewer draws than instance()'s own grid
    const geo = buildModel(MODELS[k]), order = mats.map((_, i) => i).sort((a, b) => mats[a].elements[12] - mats[b].elements[12]);
    for (let i = 0; i < order.length; i += 100) { const run = order.slice(i, i + 100); instance(geo, facade[MODELS[k].style], run.map((j) => mats[j]), arch, run.map((j) => cols[j])); }
  });

  // --- Streets: retaining walls under the track, pavements, railings, lamps ---
  const runs = (ok: (u: number) => boolean) => {
    const out: P2[] = [];
    for (let i = 0, from = -1; i <= n; i++) {
      const good = i < n && ok(i / n);
      if (good && from < 0) from = i;
      if (!good && from >= 0) { if (i - from > 2) out.push([from / n, (i - 1) / n]); from = -1; }
    }
    return out;
  };
  {
    const skirts: THREE.BufferGeometry[] = [], walks: THREE.BufferGeometry[] = [], rails: THREE.BufferGeometry[] = [];
    for (const side of [0, 1] as const) {
      const s = side ? 1 : -1, open = (u: number) => !inTunnel(u, 0.001) && !sides[side].gap[at(u)] && sides[side].pit[at(u)] < 0.05;
      const ledge = (u: number) => { const e = sides[side].edge, i = u * n, k = Math.floor(i) % n; return e[k] + (e[(k + 1) % n] - e[k]) * (i % 1); };
      for (const [a, b] of runs((u) => !inTunnel(u, 0.001) && (!sides[side].gap[at(u)] || sides[side].pit[at(u)] > 0.05))) skirts.push(ribbon(a, b, (u) => [[s * (ledge(u) - 0.15), -0.03], [s * (ledge(u) + 0.5), -26]]));
      // Pavement wherever the ground beside the road is ours
      const walk = (u: number) => { const p = beside(u, side, 4.6); return open(u) && clear(p.x, p.z, 2.8, 5) && L.shore(p.x, p.z).s > 4; };
      for (const [a, b] of runs(walk)) walks.push(ribbon(a, b, (u) => [[s * (wallAt(u, side) + 0.7), 0.02], [s * (wallAt(u, side) + 0.7), 0.14], [s * (wallAt(u, side) + 4.6), 0.14], [s * (wallAt(u, side) + 4.6), -3]]));
      const drop = (u: number) => { const p = beside(u, side, 9); return walk(u) && ground(p.x, p.z).h < p.y - 2.2 && !used.has(key(p.x, p.z)); };
      for (const [a, b] of runs(drop)) rails.push(ribbon(a, b, (u) => [0.62, 1.05].flatMap((h): P2[] => [[s * (wallAt(u, side) + 4.45), h], [s * (wallAt(u, side) + 4.45), h + 0.1]])));
    }
    // Blind arches and hanging gardens, the way the climb out of the first corner is held up
    const skirt = mergeGeometries(skirts), suv = skirt.attributes.uv, arc = new Float32Array(suv.count), fall = new Float32Array(suv.count);
    for (let i = 0; i < suv.count; i++) { arc[i] = suv.getX(i) * 10; fall[i] = suv.getY(i) * 26; }
    skirt.setAttribute("aArc", new THREE.BufferAttribute(arc, 1)); skirt.setAttribute("aFall", new THREE.BufferAttribute(fall, 1));
    mesh(skirt, surfaceMaterial("monaco-arches", uniforms, ["aArc", "aFall"], /* glsl */ `
      vec2 blk = vec2(fract(v_aArc / 1.3 + floor(v_aFall / 0.55) * 0.5), fract(v_aFall / 0.55));
      float fw = fwidth(v_aFall) + fwidth(v_aArc), joint = max(1.0 - smoothstep(0.02, 0.06, blk.x), 1.0 - smoothstep(0.05, 0.14, blk.y)) * (1.0 - smoothstep(0.08, 0.3, fw));
      vec3 block = mix(vec3(0.36, 0.31, 0.24), vec3(0.5, 0.44, 0.35), fbm2(vec2(v_aArc, v_aFall) * 0.35)) * (1.0 - 0.35 * joint);
      vec2 q = vec2((fract(v_aArc / 8.0) - 0.5) * 8.0, v_aFall - 5.2);
      float niche = 1.0 - smoothstep(2.75 - fw, 2.75 + fw, q.y > 0.0 ? abs(q.x) : length(q)), ring = 1.0 - smoothstep(3.15 - fw, 3.15 + fw, q.y > 0.0 ? abs(q.x) : length(q));
      col = mix(block, vec3(0.56, 0.5, 0.41), max(ring - niche, 1.0 - smoothstep(0.6, 0.65 + fw, v_aFall)));
      // The recess is painted: dark under the crown, one jamb in shadow
      col = mix(col, block * mix(0.3, 0.75, smoothstep(-2.8, 5.0, q.y)) * mix(0.75, 1.0, smoothstep(-2.7, -1.6, q.x)), niche);
      float vine = smoothstep(0.56, 0.7, fbm2(vec2(v_aArc * 0.11, v_aFall * 0.08)) + 0.16 - v_aFall * 0.02 + (vnoise(vec2(v_aArc, v_aFall) * 2.4) - 0.5) * 0.22);
      col = mix(col, mix(vec3(0.05, 0.1, 0.025), vec3(0.3, 0.05, 0.16), step(0.72, vnoise(vec2(v_aArc, v_aFall) * 1.3))) * (0.5 + vnoise(vec2(v_aArc, v_aFall) * 5.0)), vine);
      // Single blossoms show up only close to the wall; from afar they average into the colour above
      // Close up the wall is leaves and round blossoms; both fade into the averaged colour with distance
      float near = 1.0 - smoothstep(0.1, 0.34, fw);
      vec2 lc = vec2(v_aArc, v_aFall) * 3.2, lid = floor(lc), lf = fract(lc) - 0.5, lo = vec2(hash21(lid + 3.0), hash21(lid + 11.0)) - 0.5;
      float leaf = (1.0 - smoothstep(0.2, 0.34, length((lf - lo * 0.3) * vec2(1.0, 1.7)))) * near;
      col = mix(col, vec3(0.06, 0.14, 0.035) * (0.6 + 1.1 * hash21(lid)), leaf * vine * 0.8);
      vec2 bc = vec2(v_aArc, v_aFall) * 4.4 + 17.0, bid = floor(bc), bf = fract(bc) - 0.5, bo = (vec2(hash21(bid + 5.0), hash21(bid + 9.0)) - 0.5) * 0.45;
      float bh = hash21(bid), bloom = (1.0 - smoothstep(0.1, 0.17 + fw, length(bf - bo))) * step(0.6, bh) * mix(0.35, 1.0, near);
      vec3 petal = bh > 0.93 ? vec3(0.92, 0.9, 0.82) : bh > 0.8 ? vec3(0.78, 0.18, 0.3) : vec3(0.82, 0.3, 0.55);
      col = mix(col, petal * (0.75 + 0.4 * hash21(bid + 2.0)), bloom * vine);
    `, [], { side: THREE.DoubleSide }), arch, false);
    mesh(mergeGeometries(walks), paving, arch, false);
    if (rails.length) mesh(mergeGeometries(rails), flat(0xf2f0ea, { side: THREE.DoubleSide }), arch, false);

    const lamps: THREE.Matrix4[] = [], spots: THREE.Matrix4[] = [];
    for (let i = 0, count = Math.floor(len / 24); i < count; i++) {
      const u = i / count, side = (i % 2) as 0 | 1, p = beside(u, side, 1.1), f = frames[at(u)];
      if (inTunnel(u, 0.002) || sides[side].gap[at(u)] || !clear(p.x, p.z, 0.4, 4.5)) continue;
      lamps.push(facing(p.x, p.y, p.z, -p.ox, -p.oz)); glow.push([p.x - p.ox * 2.4, p.y + 8.4, p.z - p.oz * 2.4]);
      const x = new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.right), new THREE.Vector3(...f.up), new THREE.Vector3(...f.tangent).negate());
      spots.push(x.setPosition(p.x - p.ox * 2.6, f.pos[1], p.z - p.oz * 2.6)); // Right under the lamp head
    }
    instance(mergeGeometries([new THREE.CylinderGeometry(0.07, 0.13, 8.6, 8).translate(0, 4.3, 0), makeBox(0.08, 0.08, 2.5, 0, 8.5, 1.2), makeBox(0.34, 0.12, 0.8, 0, 8.5, 2.5)]), flat(0x3a4446, { metalness: 0.4, roughness: 0.5 }), lamps, arch);
    instance(makeBox(0.26, 0.05, 0.62, 0, 8.42, 2.5), lampMat, lamps, arch);
    poolsOfLight(spots, 21, 0.3, false);
  }

  // --- Marquees on the quays and between the two straights ---
  {
    const tents: THREE.Matrix4[] = [];
    for (const [from, to, side, back] of [[0.596, 0.638, 0, 20], [0.75, 0.785, 1, 3], [0.8, 0.866, 1, 3], [0.9, 0.96, 1, 13], [0.9, 0.96, 1, 23], [0.434, 0.452, 0, 22]] as Array<[number, number, 0 | 1, number]>) {
      for (let u = from; u < to; u += 7.6 / len) {
        const p = beside(u, side, back + 3.5);
        if (!free(p.x, p.z, -p.ox, -p.oz, 7, 7, 2.4)) continue;
        tents.push(facing(p.x, p.y - 0.3 - (side ? 0 : Math.max(0, p.y - quayY(p.x, p.z, L.shore(p.x, p.z).s))), p.z, -p.ox, -p.oz)); claim(p.x, p.z, -p.ox, -p.oz, 7, 7);
      }
    }
    const parts: Part[] = [tag(pyramid(7.4, 1.9, 7.4, 3.1), "#fbfbf9"), tag(makeBox(7, 0.5, 7, 0, 2.9, 0), "#fbfbf9"), tag(makeBox(6.6, 2.8, 5, 0, 1.3, -0.9), "#dfe2e4"), tag(makeBox(2.8, 2.3, 0.1, 0, 1.2, 1.65), "#3b4a55")];
    for (const x of [-3.4, 3.4]) for (const z of [-3.4, 3.4]) parts.push(tag(makeBox(0.12, 4, 0.12, x, 1, z), "#c9cdd0"));
    instance(bake(parts), paint, tents, arch);
  }

  // --- Planting ---
  {
    const line2 = (from: number, to: number, side: 0 | 1, back: number, gap: number, list: THREE.Matrix4[], size: number) => {
      for (let u = from; u < to; u += gap / len) { const p = beside(u, side, back); if (!used.has(key(p.x, p.z)) && clear(p.x, p.z, 2.5, 5) && L.shore(p.x, p.z).s > 2.5) plant(list, p.x, list === palms ? p.y - 0.2 : ground(p.x, p.z).h, p.z, size * (0.9 + rand() * 0.25)); }
    };
    line2(0.89, 1.05, 0, 13.5, 9, trees, 1.15);
    line2(0.653, 0.705, 0, 5.2, 17, palms, 1.1); line2(0.75, 0.782, 0, 5.4, 15, palms, 1); line2(0.432, 0.45, 0, 7, 9, palms, 1.1); line2(0.268, 0.33, 1, 5, 13, palms, 1.2); line2(0.57, 0.64, 0, 6, 15, palms, 1.15);
    line2(0.64, 0.704, 1, 6, 6, trees, 0.75); line2(0.09, 0.19, 1, 6.5, 11, trees, 0.7);
    const [gx, gz] = L.to(0, 0);
    // The gardens below the casino
    for (let tries = 0; tries < 900 && trees.length < 420; tries++) {
      const x = gx - 60 + rand() * 390, z = gz - 470 + rand() * 410, g = ground(x, z);
      if (g.d > 95 || used.has(key(x, z)) || !clear(x, z, 4.5, 9) || L.shore(x, z).s < 50) continue;
      plant(trees, x, g.h, z, 0.6 + rand() * 0.6); used.add(key(x, z));
    }
    for (let tries = 0; tries < 9000 && trees.length < 1100; tries++) {
      const near = rand() < 0.7, x = gx + (near ? -420 + rand() * 860 : (rand() - 0.5) * 1400), z = gz + (near ? -560 + rand() * 1040 : (rand() - 0.5) * 1400);
      if (used.has(key(x, z)) || !clear(x, z, 6, 9)) continue;
      const { s } = L.shore(x, z);
      if (s < 7) continue;
      // Palms on the seafront, pines and planes further up
      if (s < 46) { if (rand() < 0.5 && x > gx + 60) { plant(palms, x, quayY(x, z, s), z, 0.9 + rand() * 0.4); used.add(key(x, z)); } continue; }
      const onRock = L.rock(x, z), g = ground(x, z);
      if (onRock > -20 && onRock < 14) continue;
      plant(trees, x, onRock > 0 ? 58 : g.h, z, 0.75 + rand() * 0.6);
      used.add(key(x, z));
    }
    const spots = ([["broadleaf", trees], ["palm", palms]] as const).flatMap(([kind, mats]) => mats.map(({ elements: e }) =>
      ({ kind, x: e[12], y: e[13], z: e[14], height: Math.hypot(e[4], e[5], e[6]) * 8.2, open: true })));
    group.add(buildForest(spots, rand, keep, 70));
  }

  // --- Harbour lights on the water: one stretched, rippling streak per lamp, laid where the reflection would be ---
  {
    const near = glow.filter(([x, , z]) => L.shore(x, z).s < 42), g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aLamp", new THREE.InstancedBufferAttribute(new Float32Array(near.flat()), 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime, uSea: { value: seaY + 0.08 }, uPower: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
      vertexShader: /* glsl */ `
        attribute vec3 aLamp; uniform float uSea; varying vec2 vP; varying vec2 vW; varying float vFade;
        void main() {
          vec2 away = cameraPosition.xz - aLamp.xz; float range = length(away); away /= max(range, 0.01);
          float up = aLamp.y - uSea, eye = max(cameraPosition.y - uSea, 0.5);
          // The mirror point, smeared towards and away from the eye by the waves
          float mid = range * up / (up + eye), reach = (0.35 + 0.14 * range / (eye + 6.0)) * up + 1.0;
          float t = mix(max(mid - reach, 0.0), min(mid + reach * 1.8, range - 1.0), position.y);
          vec2 p = aLamp.xz + away * t + vec2(-away.y, away.x) * position.x * (0.55 + range * 0.0022);
          vP = vec2(position.x, position.y); vW = p; vFade = 1.0 - smoothstep(500.0, 1500.0, range);
          gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uSea, p.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uPower; varying vec2 vP; varying vec2 vW; varying float vFade;
        void main() {
          // Each wavelet shows its own sliver of the lamp, a little to one side
          float wob = 0.3 * sin(vW.x * 4.3 + vW.y * 2.9 + uTime * 2.6) + 0.22 * sin(vW.y * 7.1 - vW.x * 5.3 - uTime * 3.7), gap = 0.55 + 0.45 * sin(vW.x * 6.7 + vW.y * 8.9 + uTime * 1.9);
          float across = exp(-pow((vP.x + wob * 0.6) * 2.2, 2.0)), along = smoothstep(0.0, 0.25, vP.y) * (1.0 - smoothstep(0.4, 1.0, vP.y));
          gl_FragColor = vec4(vec3(1.0, 0.66, 0.34) * across * along * gap * uPower * vFade, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const streaks = new THREE.Mesh(g, mat);
    streaks.frustumCulled = false; streaks.renderOrder = 1;
    arch.add(streaks);
    nightOnly.push(streaks);
    return {
      skip: ["pit", "stands", "masts", "bridges", "city", "trees"],
      applyAtmosphere: (a) => {
        const night = a === "midnight" ? 1 : a === "dusk" ? 0.5 : 0;
        for (const [m, full] of nightLights) m.emissiveIntensity = full * night;
        // Unlit walls sink back so that the windows carry the town
        for (const m of Object.values(facade)) m.color.setScalar(1 - 0.5 * smooth(0.5, 1, night));
        for (const o of nightOnly) o.visible = night > 0;
        mat.uniforms.uPower.value = night * 0.85;
      },
    };
  }
};

export const monaco: Venue = { shape, build };
