import * as THREE from "three";
import { HELI_CAM, type BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, clamp, computeTrackside, densifyCircuit, groundUniforms, makeBox, makeCanvasTex, mergeGeometries, sampleFrame, surfaceMaterial } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { facadeTextures } from "./nightflight-buildings";
import { fbm, mulberry, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type Person, type StandRow } from "./nightflight-people";
import { SUN_DIR } from "./nightflight-sky";
import { buildForest } from "./nightflight-vegetation";
import { buildWater } from "./nightflight-water";
import { buildTunnel } from "./nightflight-venue-monaco-tunnel";
import { buildLandmarks } from "./nightflight-venue-monaco-landmarks";
import { buildHarbour, ROCK } from "./nightflight-venue-monaco-harbour";

// ============================================================================
// Monte Carlo. Landmarks are drawn on one hand-made map (metres, x east, z south);
// the map is fitted to the corners of whichever season's lap is loaded.
// ============================================================================

type P2 = [x: number, z: number];

const MAP_CORNERS: Record<number, P2> = {
  1: [-345, -24], 2: [27, -120], 3: [166, -193], 4: [119, -304], 5: [253, -476], 6: [313, -385], 7: [291, -448], 8: [366, -472], 9: [281, -165],
  10: [-23, -52], 11: [-67, -36], 12: [-290, -5], 13: [-323, 134], 14: [-307, 159], 15: [-282, 289], 16: [-293, 308], 17: [-278, 380], 18: [-201, 460], 19: [-276, 474],
};
const QUAY_Y = 1.1;

export interface Layout {
  to: (x: number, z: number) => P2;
  /** Distance to the shoreline, positive on land; quay = built-up waterfront. */
  shore: (x: number, z: number) => { s: number; quay: boolean };
  rock: (x: number, z: number) => number; // positive inside the headland
  trackY: (x: number, z: number) => number;
  /** What to add to ground of height h so that the town's slope starts at the tunnel's roof instead of at its road. */
  bank: (x: number, z: number, h: number) => number;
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
  // The sea comes close to the tunnel, so that it can be seen through its open side
  const gallery: Layout["coast"] = [];
  for (let u = 0.545; u > 0.455; u -= 0.004) { const f = sampleFrame(circuit.frames, u); gallery.push({ p: [f.pos[0] - f.right[0] * 30, f.pos[2] - f.right[2] * 30], quay: true }); }
  const coast = [
    ...natural([[-9500, 5200], [-4200, 2900], [-3000, 2350], [-2400, 1750], [-1700, 1320], [-1150, 1040], [-800, 920], [-660, 850], [-480, 800], [-300, 768], [-100, 748], [60, 712], [170, 650], [240, 580]]),
    ...built([[226, 520], [100, 503], [-60, 498], [-176, 498]]), ...front,
    ...built([[-20, -10], [60, -15], [125, -28], [165, -45]]), ...gallery, ...built([[418, -392], [436, -430], [432, -470]]),
    ...natural([[450, -520], [500, -590], [600, -665], [760, -740], [1000, -840], [1400, -1000], [2200, -1500], [3400, -2200], [5000, -2100], [5600, -1500], [6200, -2600], [9500, -5200]]),
  ];
  const sea: P2[] = [...coast.map((c) => c.p), [9500, 9500], [-9500, 9500]], rockPoly = ROCK.map(([x, z]) => to(x, z));
  const fx = Float64Array.from(circuit.frames, (f) => f.pos[0]), fy = Float64Array.from(circuit.frames, (f) => f.pos[1]), fz = Float64Array.from(circuit.frames, (f) => f.pos[2]);
  // Flat arrays: the terrain and the building rows ask for the shore some hundred thousand times
  const sx = Float64Array.from(sea, (p) => p[0]), sz = Float64Array.from(sea, (p) => p[1]), m = sea.length;
  const [tIn, tOut] = circuit.tunnel!, cover = circuit.frames.filter((f) => f.progress >= tIn && f.progress <= tOut);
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
    bank: (x, z, h) => {
      let best = Infinity, f = cover[0];
      for (const c of cover) { const d2 = (c.pos[0] - x) ** 2 + (c.pos[2] - z) ** 2; if (d2 < best) { best = d2; f = c; } }
      const dx = x - f.pos[0], dz = z - f.pos[2], l = dx * f.right[0] + dz * f.right[2], s = dx * f.tangent[0] + dz * f.tangent[2];
      const k = smooth(10, 19, l) * smooth(110, 80, l) * smooth(-20, -2, s) * smooth(26, 6, s);
      return k * (f.pos[1] + Math.min(17, 7 + Math.max(0, l - 20) * 0.17) - h);
    },
  };
  layouts.set(circuit, layout);
  return layout;
}

/** The quay is level at the water and climbs to meet the road behind it. */
const quayTop = (road: number, s: number) => Math.min(road, QUAY_Y + Math.max(0, s - 15) * 0.5);

/** Steep town, then the limestone: a wall of cliffs above the last houses and a second step behind it. One bluff stands to the west, the high mountain to the north. */
function hillAt(x: number, z: number, s: number): number {
  const mid = fbm(x / 240 + 3, z / 240 + 9), e = s + (fbm(x / 900 + 7, z / 900 + 2) - 0.5) * 1100 + (mid - 0.5) * 300 + (fbm(x / 70, z / 70) - 0.5) * 60;
  return 10 + clamp(s, 0, 380) * 0.17 + clamp(s - 380, 0, 900) * 0.13 + 90 * smooth(600, 1200, e) + 170 * smooth(1240, 1320, e) + clamp(e - 1320, 0, 700) * 0.09 + 150 * smooth(1980, 2090, e) + (mid - 0.5) * 70 * smooth(500, 1100, s)
    + 330 * smooth(1000, 250, Math.hypot(x + 2000, (z - 300) * 1.3)) + 420 * smooth(2600, 300, Math.hypot(x - 1000, z + 3900));
}
const MASSIF = [720, 5600] as const; // from, to: metres from the middle of town
/** Outside the town the terrain grid is far too coarse for cliffs: there it ducks under a sheet of its own (see "The limestone"). */
function sinkAt(L: Layout, x: number, z: number, s = L.shore(x, z).s): number {
  const [ox, oz] = L.to(0, 0), r = Math.hypot(x - ox, z - oz);
  return r < MASSIF[0] || r > MASSIF[1] || s < 60 ? 0 : 150 * smooth(MASSIF[0], 1060, r) * smooth(MASSIF[1], 5000, r) * smooth(60, 200, s) * smooth(-60, -150, L.rock(x, z));
}

function shape(x: number, z: number, _h: number, d: number, circuit: BuiltCircuit3D): number {
  const L = layoutOf(circuit), { s, quay } = L.shore(x, z), road = L.trackY(x, z) - 0.55, [ox, oz] = L.to(0, 0);
  const hill = hillAt(x - ox, z - oz, s);
  let h = road + (hill - road) * smooth(30, 230, d);
  const r = L.rock(x, z);
  if (r > -60) h += (5 - h) * smooth(-60, -10, r);
  if (d < 115) h = Math.max(h, h + L.bank(x, z, h));
  if (quay) h = Math.min(h, quayTop(h, s)) - 0.8 * smooth(105, 82, s);
  return h + (-11 - h) * smooth(quay ? 26 : 34, quay ? 6 : -4, s) - sinkAt(L, x, z, s);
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

/** Continuous glazing for the hotel over the tunnel; the second canvas is the night mask. */
function modernTextures() {
  const draw = (night: boolean) => makeCanvasTex(512, 512, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f4f1ec"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 128, wx = x + 7, wy = Math.floor(i / 4) * 128 + 26, w = 114, h = 96;
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      if (night) { g.addColorStop(0, "#fff"); g.addColorStop(1, "#777"); } else { g.addColorStop(0, "#34434d"); g.addColorStop(0.6, "#74868d"); g.addColorStop(1, "#4a5a63"); }
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = night ? "rgba(0,0,0,.55)" : "rgba(236,230,218,.6)"; ctx.fillRect(wx + ((i * 37) % 70), wy, 26, h); // Curtain
      if (!night) {
        if (i % 5 === 1) { ctx.fillStyle = "rgba(214,150,84,.85)"; ctx.fillRect(wx, wy, w, 24); }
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

// --- The town ---------------------------------------------------------------
// Every wall is drawn in metres by one shader: windows and loggias are holes that the view ray and the sun ray are
// traced into, so they have depth from any side and no two houses share a picture. What sticks out is geometry.

type P3 = [x: number, y: number, z: number];
/** House styles, by their number in the shader: Belle Epoque, sun terraces, plain blocks, towers. */
type Style = 0 | 1 | 2 | 3;
const STREET = 4.4, STOREY = [3.5, 3, 3.1, 3.2], BAY = [3.3, 5, 3.3, 3.1], ATTIC = [1.2, 0.9, 0.7, 1.4]; // ground floor, storeys, bays, wall above the last storey
const SOLID = 10, TILES = 11, ASHLAR = 12, CLOTH = 13, LEAVES = 14, PANE = 15, GRAVEL = 16, STEEL = 17;

const TOWN_GLSL = /* glsl */ `
  vec3 tone = vColor.rgb, wn = normalize(vWN), hitN = wn, bounce = vec3(1.0, 0.86, 0.68); vec2 m = vM, px = max(fwidth(vM), vec2(1e-4));
  vec3 col = tone; float kind = floor(vLook.x), real = step(0.1, fract(vLook.x)), rough = 0.88, metal = 0.0;
  float seed = floor(fract(vLook.y) * 997.0), up = dot(uSun, wn), wide = max(px.x, px.y);
  if (kind < 9.5) {
    float nb = floor(vLook.y), bw = vLook.z, top = vLook.w, fh = kind < 0.5 ? 3.5 : kind < 1.5 ? 3.0 : kind < 2.5 ? 3.1 : 3.2;
    float s1 = hash21(vec2(seed, 1.7)), s2 = hash21(vec2(seed, 9.1)), s3 = hash21(vec2(seed, 4.3)), grime = fbm2(vec2(m.x * 0.4 + seed, m.y * 0.07)) * 0.6 + fbm2(m * 0.9 + seed) * 0.4;
    vec3 plaster = tone * mix(0.8, 1.1, grime); col = plaster;
    if (m.y < 0.0) {
      // Rubble masonry down to whatever the hill does
      float row = floor(m.y / 0.42), cell = m.x / 0.9 + 0.5 * mod(row, 2.0) + 0.2 * hash21(vec2(row, 3.0));
      vec2 e = vec2(0.5 - abs(fract(cell) - 0.5), 0.5 - abs(fract(m.y / 0.42) - 0.5)) * vec2(0.9, 0.42);
      col = mix(vec3(0.34, 0.3, 0.235), vec3(0.5, 0.45, 0.36), hash21(vec2(floor(cell), row)) * 0.6 + grime * 0.4) * (1.0 - 0.45 * (1.0 - smoothstep(0.015, 0.04 + wide, min(e.x, e.y))) * (1.0 - smoothstep(0.1, 0.3, wide)));
    } else {
      float nf = floor((top - 4.4) / fh + 0.02), f = m.y < 4.4 ? 0.0 : min(floor((m.y - 4.4) / fh) + 1.0, nf + 1.0), y = f < 0.5 ? m.y : m.y - 4.4 - (f - 1.0) * fh;
      float bay = floor(m.x / bw), x = m.x - bay * bw, mid = bw * 0.5, valid = step(-0.5, bay) * step(bay, nb - 0.5) * step(f, nf + 0.5), shop = step(f, 0.5);
      float cb = hash21(vec2(bay * 1.7, seed)), r = hash21(vec2(bay * 7.3 + 1.0, f * 3.1 + seed)), r2 = fract(r * 57.3), deep = 0.0, D = 0.28;
      vec4 o; vec3 accent = s3 < 0.3 ? vec3(0.13, 0.24, 0.2) : s3 < 0.5 ? vec3(0.17, 0.25, 0.32) : s3 < 0.75 ? vec3(0.28, 0.2, 0.12) : vec3(0.5, 0.47, 0.41);
      if (shop > 0.5) { o = s2 < 0.65 ? vec4(0.28, 0.35, bw - 0.28, 3.05) : vec4(mid - 0.75, 0.9, mid + 0.75, 3.0); D = 0.5; if (cb < 0.25) o = vec4(mid - 0.7, 0.05, mid + 0.7, 2.9); }
      else if (kind < 0.5) { float hf = 0.56 + 0.1 * s1; o = vec4(mid - hf, 0.12, mid + hf, 2.5); }
      else if (kind < 1.5) { deep = step(cb, 0.62 + 0.38 * s1); D = mix(0.2, 1.45, deep); o = mix(vec4(mid - 0.95, 0.85, mid + 0.95, 2.3), vec4(0.14, 0.0, bw - 0.14, fh - 0.3), deep); }
      else if (kind < 2.5) { o = cb < 0.22 ? vec4(mid - 0.4, 1.25, mid + 0.4, 2.3) : cb < 0.62 ? vec4(mid - 0.85, 0.85, mid + 0.85, 2.35) : vec4(mid - 0.8, 0.1, mid + 0.8, 2.35); D = 0.24; }
      else { o = vec4(0.06, 0.85, bw - 0.06, fh - 0.35); D = 0.3; }
      vec2 p = vec2(x, y), a = px * 0.7, e0 = smoothstep(o.xy - a, o.xy + a, p) * (1.0 - smoothstep(o.zw - a, o.zw + a, p)); float hole = e0.x * e0.y * valid;
      // Into the hole: where the view ray meets a side or the back, and whether the sun gets there
      vec3 T = vec3(wn.z, 0.0, -wn.x), V = normalize(vWPos - cameraPosition); vec2 vt = vec2(dot(V, T), V.y) / max(-dot(V, wn), 0.07); vt += mix(vec2(-1e-3), vec2(1e-3), step(0.0, vt));
      vec2 tt = (mix(o.xy, o.zw, step(0.0, vt)) - p) / vt; float side = min(tt.x, tt.y), t = clamp(side, 0.0, D); vec2 q = p + vt * t;
      vec2 sq = q + vec2(dot(uSun, T), uSun.y) / max(up, 0.05) * t, lit2 = smoothstep(o.xy - 0.05, o.xy + 0.05, sq) * (1.0 - smoothstep(o.zw - 0.05, o.zw + 0.05, sq));
      float sunny = up > 0.0 ? lit2.x * lit2.y : 1.0, back = smoothstep(-0.02, 0.02, side - D);

      // Behind it: glass in its frame, curtains, blinds; on a loggia first the room's outer wall
      vec4 g = mix(o, vec4(0.4, 0.02, bw - 0.4, 2.25), deep); float gw = g.z - g.x, leaves = max(1.0, floor(gw / 0.75 + 0.5));
      vec2 ge = min(q - g.xy, g.zw - q); float inGlass = step(0.0, min(ge.x, ge.y)), post = 0.5 - abs(fract((q.x - g.x) / gw * leaves) - 0.5);
      float frame = 1.0 - smoothstep(0.045, 0.06 + wide, min(min(ge.x, ge.y), post * gw / leaves)); if (kind < 0.5 && shop < 0.5) frame = max(frame, 1.0 - smoothstep(0.02, 0.03 + wide, abs(q.y - 1.85)));
      vec3 glassCol = vec3(0.12, 0.155, 0.18) * (0.75 + 0.5 * fract(r * 91.0));
      float drape = step(0.35, r2) * (1.0 - smoothstep(0.16, 0.2, abs(abs((q.x - g.x) / gw - 0.5) - 0.5))) * (1.0 - shop), blind = r2 < 0.3 ? step(g.w - (g.w - g.y) * (0.25 + 2.0 * r2), q.y) * (1.0 - shop) : 0.0;
      vec3 cloth = vec3(0.5, 0.46, 0.38) * (0.85 + 0.15 * sin(q.x * 42.0) * (1.0 - smoothstep(0.02, 0.07, wide))), slat = vec3(0.55, 0.52, 0.45) * (0.82 + 0.18 * sin(q.y * 78.0) * (1.0 - smoothstep(0.01, 0.04, wide)));
      if (shop > 0.5) glassCol = mix(vec3(0.09, 0.1, 0.1), vec3(0.42, 0.3, 0.17), 0.5 * step(0.45, r) * smoothstep(1.6, 0.2, abs(q.y - 1.5))) * (0.6 + 0.8 * vnoise(q * vec2(3.0, 2.0) + seed));
      vec3 paintwork = shop > 0.5 ? accent : kind < 0.5 ? vec3(0.62, 0.59, 0.52) : vec3(0.55, 0.55, 0.53);
      vec3 pane = mix(mix(mix(glassCol, cloth, drape), slat, blind), paintwork, frame); float shiny = inGlass * (1.0 - frame) * (1.0 - blind) * (1.0 - 0.7 * drape);
      vec3 rear = mix(plaster * 0.96, pane, inGlass), inner = mix(plaster * 0.9, rear, back);
      inner *= mix(1.0, 0.42, 1.0 - sunny) * mix(1.0, 0.62, clamp(t / 1.5, 0.0, 1.0) * (1.0 - 0.4 * clamp(q.y / 2.4, 0.0, 1.0)));
      hitN = normalize(mix(wn, back > 0.5 ? wn : tt.x < tt.y ? -sign(vt.x) * T : vec3(0.0, -sign(vt.y), 0.0), step(0.5, hole)));
      if (back > 0.5 && hole > 0.5) hitN = normalize(hitN + shiny * 0.03 * (vec3(r, r2, cb) - 0.5));
      float gloss = shiny * back * hole;

      // The wall round it
      if (shop > 0.5) {
        float ash = smoothstep(0.02, 0.035 + wide, 0.25 - abs(fract(m.y / 0.5) - 0.5) * 0.5) * 0.12 + 0.9; col = mix(plaster, vec3(0.5, 0.46, 0.38), 0.5) * ash;
        float sign0 = step(3.2, y) * step(y, 3.85) * valid * step(s2, 0.65); col = mix(col, accent * 0.9, sign0);
        col = mix(col, tone * 1.12, smoothstep(4.02, 4.06, y));
      } else if (kind < 0.5) {
        vec2 d = max(o.xy - p, p - o.zw); float ring = (1.0 - smoothstep(0.13, 0.15 + wide, max(d.x, d.y))) * valid; col = mix(col, tone * 1.16 + 0.03, ring);
        // Shutters: folded back beside the window, or closed in front of it
        float half0 = o.z - mid, sx = abs(x - mid) - half0, shut = step(r, 0.16), leaf = valid * step(o.y, y) * step(y, o.w) * mix(step(0.04, sx) * step(sx, half0 * 0.95), step(sx, 0.0), shut);
        vec3 wood = accent * (0.9 + 0.3 * r2) * (0.74 + 0.26 * smoothstep(0.2, 0.5, abs(fract(y / 0.075) - 0.5) * 2.0 + smoothstep(0.02, 0.06, wide))) * (1.0 - 0.5 * (1.0 - smoothstep(0.02, 0.035 + wide, abs(sx))) * shut);
        col = mix(col, wood, leaf); hole *= 1.0 - shut * leaf; gloss *= 1.0 - shut * leaf;
        float band = 1.0 - smoothstep(0.16, 0.18 + wide, y); col = mix(col, tone * 1.12, band * 0.8); col *= 1.0 - 0.22 * smoothstep(0.35, 0.18, y) * (1.0 - band);
        float corner = 1.0 - valid * step(f, nf + 0.5); if (f < nf + 0.5) col *= 1.0 - corner * 0.3 * (1.0 - smoothstep(0.02, 0.04 + wide, abs(fract(m.y / 0.5) - 0.5) * 0.5));
      } else if (kind < 1.5) { float slab = max(step(fh - 0.3, y), step(y, 0.05)); col = mix(col, tone * 1.07, slab); }
      else if (kind < 2.5) { col *= 1.0 - 0.16 * (1.0 - smoothstep(0.02, 0.04 + wide, abs(y - 0.02))); col *= 1.0 - 0.14 * (1.0 - smoothstep(0.2, 0.7, abs(x - mid))) * step(y, o.y) * vnoise(vec2(m.x * 9.0, m.y * 0.6));
        vec2 d = max(o.xy - p, p - o.zw); col = mix(col, tone * 1.13 + 0.02, (1.0 - smoothstep(0.1, 0.12 + wide, max(d.x, d.y))) * valid); col = mix(col, tone * 1.1, (1.0 - smoothstep(0.1, 0.12 + wide, abs(y - 0.1))) * step(0.3, s1));
        // Two in three have folded shutters, the others a band of another colour between the windows
        float half0 = o.z - mid, sx = abs(x - mid) - half0, leaf = valid * step(o.y, y) * step(y, o.w) * step(0.05, sx) * step(sx, min(half0, mid - half0) * 0.92);
        col = s2 < 0.66 ? mix(col, accent * (0.95 + 0.3 * r2) * (0.78 + 0.22 * smoothstep(0.2, 0.5, abs(fract(y / 0.075) - 0.5) * 2.0 + smoothstep(0.02, 0.06, wide))), leaf) : mix(col, tone * vec3(0.78, 0.72, 0.64), valid * step(o.y, y) * step(y, o.w) * step(0.05, sx)); }
      else { float fin = 1.0 - smoothstep(0.12, 0.14 + wide, min(x, bw - x)); col = mix(col, tone * 0.86, fin * s1); }
      col = mix(col, inner, hole); metal = 0.62 * gloss; rough = mix(rough, 0.07, gloss);

      // Railings and parapets in front, painted on where no real balcony is built
      float cb2 = step(0.45, cb) * step(0.5, f) * valid * (1.0 - real), bars = 0.32 + 0.68 * (1.0 - smoothstep(0.012, 0.02 + px.x, abs(fract(x / 0.13) - 0.5) * 0.13)) * (1.0 - smoothstep(0.03, 0.08, wide));
      if (kind > 0.5 && kind < 1.5) {
        float front = deep * hole * step(y, 0.98) * (1.0 - real); vec3 par = s2 < 0.5 ? tone * 1.05 * mix(0.9, 1.05, grime) : s2 < 0.75 ? mix(col, vec3(0.2, 0.28, 0.3), 0.6) : mix(col, vec3(0.05), bars);
        col = mix(col, par, front); metal *= 1.0 - front; rough = mix(rough, 0.6, front); if (front > 0.5) hitN = wn;
        // Awnings let down over some of the terraces
        float awn = deep * hole * step(r, 0.24) * step(fh - 1.0, y); col = mix(col, mix(vec3(0.6, 0.56, 0.47), s1 < 0.4 ? vec3(0.07, 0.16, 0.36) : s1 < 0.7 ? vec3(0.62, 0.24, 0.07) : vec3(0.52, 0.42, 0.24), step(0.5, fract(x / 0.42))), awn); if (awn > 0.5) { metal = 0.0; rough = 0.9; hitN = wn; }
      } else if (kind < 2.5 && cb2 > 0.5) {
        float b = step(abs(x - mid), mid * 0.72), slab = b * step(y, 0.12), rail = b * step(y, 1.0) * step(0.12, y), under = b * smoothstep(fh - 0.75, fh, y) * step(f, nf - 0.5);
        col = mix(col, kind < 0.5 ? mix(col, vec3(0.045), bars) : tone * 0.98, rail); col = mix(col, tone * 1.1, slab); col *= 1.0 - 0.4 * under; metal *= 1.0 - rail; rough = mix(rough, 0.8, rail);
      }
      // Cornice line, and dirt that gathers under it and along the pavement
      float ledge = step(nf + 0.5, f); col = mix(col, tone * 1.08, ledge * step(0.25, y)); col *= 1.0 - 0.3 * ledge * smoothstep(0.25, 0.1, abs(y - 0.12)); col *= mix(0.78, 1.0, smoothstep(0.0, 1.6, m.y));
      // Too far away for windows: their average
      float far = smoothstep(0.5, 1.5, wide); vec3 avg = tone * (kind < 1.5 ? 0.66 : 0.72);
      col = mix(col, avg, far); metal *= 1.0 - far; rough = mix(rough, 0.85, far); hitN = normalize(mix(hitN, wn, far));
    }
  } else if (kind < 10.5) col *= mix(0.86, 1.08, fbm2(m * vec2(0.8, 0.5) + vWPos.xz * 0.1));
  else if (kind < 11.5) {
    float row = floor(m.y / 0.36), pan = abs(fract(m.x / 0.23) - 0.5) * 2.0, fade = 1.0 - smoothstep(0.05, 0.18, wide);
    col *= mix(0.82, 1.25, hash21(vec2(floor(m.x / 0.23), row))) * 0.35 + 0.65 * mix(0.75, 1.2, fbm2(m * 0.6 + vWPos.xz * 0.2)); col *= mix(1.0, (0.62 + 0.5 * (1.0 - pan * pan)) * (0.72 + 0.28 * smoothstep(0.0, 0.3, fract(m.y / 0.36))), fade);
  } else if (kind < 12.5) {
    float row = floor(m.y / 0.5), cell = m.x / 1.15 + 0.5 * mod(row, 2.0); vec2 e = vec2(0.5 - abs(fract(cell) - 0.5), 0.5 - abs(fract(m.y / 0.5) - 0.5)) * vec2(1.15, 0.5);
    col *= mix(0.78, 1.12, hash21(vec2(floor(cell), row)) * 0.5 + 0.5 * fbm2(m * 0.5 + vWPos.x * 0.05)) * (1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.03 + wide, min(e.x, e.y))) * (1.0 - smoothstep(0.1, 0.3, wide)));
  } else if (kind < 13.5) { col = mix(vec3(0.68, 0.64, 0.55), tone, seed > 600.0 ? 1.0 : mix(step(0.5, fract(m.x / 0.36)), 0.5, smoothstep(0.1, 0.3, px.x))); rough = 0.95; col *= 0.9 + 0.2 * vnoise(m * 1.7); }
  else if (kind < 14.5) {
    vec3 w = vWPos * 1.9; float n1 = vnoise(w.xz + w.y * 0.7), n2 = vnoise(w.xy * 2.3 + w.z), n3 = vnoise(w.zy * 5.7 + w.x * 4.1);
    col *= (0.35 + 1.3 * smoothstep(0.2, 0.8, n1 * 0.4 + n2 * 0.3 + mix(n3, 0.5, smoothstep(0.05, 0.2, wide)) * 0.3)) * (0.62 + 0.38 * wn.y); rough = 1.0; bounce *= 0.5;
  } else if (kind < 15.5) {
    float post = 1.0 - smoothstep(0.03, 0.045 + px.x, abs(fract(m.x / 1.3) - 0.5) * 1.3); col = mix(tone * mix(0.8, 1.15, vnoise(m * vec2(0.7, 0.3))), vec3(0.6), post * step(0.5, vLook.z)); metal = 0.55 * (1.0 - post); rough = mix(0.07, 0.5, post);
  } else if (kind < 16.5) { vec2 w = vWPos.xz; col *= mix(0.7, 1.15, fbm2(w * 0.35)) * mix(0.86, 1.1, vnoise(w * 2.6)); }
  else { metal = 0.5; rough = 0.45; }
  // Light thrown back by the sunlit town across the street
  totalGlow = col * bounce * (1.0 - metal) * (0.1 + 0.09 * smoothstep(0.35, -0.2, up)) * (0.75 + 0.25 * wn.y);
  diffuseColor.rgb = col;
`;

interface Block {
  x: number; y: number; z: number; dx: number; dz: number; w: number; d: number; floors: number; style: Style; tint: THREE.Color;
  /** Close enough to the road for real balconies, awnings and roof terraces. */
  near?: boolean;
  /** Metres of wall below the street, and storeys the back goes down to a lower street. */
  below?: number; rear?: number;
  roof?: "flat" | "hip" | "mansard";
  /** Metres free above the wall for whatever stands on a flat roof. */
  headroom?: number;
}

function createTown(rand: () => number, people: Person[]) {
  const vary = "varying vec2 vM; flat varying vec4 vLook; varying vec3 vWPos, vWN;", any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff });
  wallMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSun = { value: SUN_DIR.daylight };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nattribute vec4 aLook; ${vary}`).replace("#include <begin_vertex>", "#include <begin_vertex>\nvM = uv; vLook = aLook; vWPos = position; vWN = normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uSun; vec3 totalGlow; ${vary}\n${GLSL_NOISE}`)
      .replace("#include <color_fragment>", TOWN_GLSL).replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(mat3(viewMatrix) * hitN);").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = totalGlow;");
  };
  wallMat.customProgramCacheKey = () => "monaco-town";
  // Iron railings: bars where a pixel can hold them, an even veil further away; MSAA turns the cover into samples
  const railMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3, alphaToCoverage: true });
  railMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vM;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvM = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vM;").replace("#include <color_fragment>", `
      vec2 w = max(fwidth(vM), vec2(1e-4)); float bar = clamp((0.011 - abs(fract(vM.x / 0.125) - 0.5) * 0.125) / w.x + 0.5, 0.0, 1.0);
      vec3 line = clamp((vec3(0.035, 0.02, 0.012) - abs(vM.y - vec3(0.965, 0.08, 0.8))) / w.y + 0.5, 0.0, 1.0) * min(vec3(1.0), vec3(0.09, 0.05, 0.03) / w.y);
      float cover = max(mix(bar, 0.24, smoothstep(0.03, 0.07, w.x)), max(line.x, max(line.y, line.z)));
      diffuseColor = vec4(vColor.rgb, floor(cover * 4.0 + 0.5) / 4.0); // whole MSAA samples: anything between them is dithered into dots`);
  };
  railMat.customProgramCacheKey = () => "monaco-rail";

  interface Bucket { pos: number[]; nor: number[]; uv: number[]; look: number[]; col: number[]; idx: number[] }
  const cells = new Map<string, Bucket>(), empty = (): Bucket => ({ pos: [], nor: [], uv: [], look: [], col: [], idx: [] });

  /** A plot of land: x to the right as seen from the front, y up from the street, z towards the front. All shapes are given in those metres. */
  const site = (ox: number, oy: number, oz: number, dx: number, dz: number, cell = 170) => {
    const l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, bucket = (size: number, what: string) => { const key = `${what} ${Math.floor(ox / size)} ${Math.floor(oz / size)}`, b = cells.get(key) ?? empty(); cells.set(key, b); return b; }, pair = [bucket(cell, cell > 200 ? "far" : "near"), bucket(480, "rail")];
    const at = ([a, h, b]: P3): P3 => [ox + fz * a + fx * b, oy + h, oz - fx * a + fz * b];
    /** Corners run anticlockwise as seen from outside; u and v in metres. */
    const face = (p: P3[], uv: number[], kind: number, c: THREE.Color, seed = 0.5, bw = 0, top = 0, rail = false) => {
      const b = pair[rail ? 1 : 0], n = b.pos.length / 3, w = p.map(at), e1 = [0, 1, 2].map((k) => w[1][k] - w[0][k]), e2 = [0, 1, 2].map((k) => w[2][k] - w[0][k]), nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], m = Math.hypot(nx, ny, nz) || 1;
      w.forEach((t, k) => { b.pos.push(...t); b.nor.push((nx / m) * 127, (ny / m) * 127, (nz / m) * 127, 0); b.uv.push(uv[k * 2], uv[k * 2 + 1]); b.look.push(kind, seed, bw, top); b.col.push(c.r * 255, c.g * 255, c.b * 255, 255); });
      b.idx.push(n, n + 1, n + 2); if (p.length > 3) b.idx.push(n, n + 2, n + 3);
    };
    /** Box from x0..x1, y0..y1, z0..z1; `skip` names faces nobody sees: f(ront) b(ack) l r u(p) d(own). */
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind: number, c: THREE.Color, skip = "", seed?: number, bw?: number) => {
      const wall = (k: string, xa: number, za: number, xb: number, zb: number, u: number) => { if (!skip.includes(k)) face([[xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za]], [0, y0, u, y0, u, y1, 0, y1], kind, c, seed, bw); };
      wall("f", x0, z1, x1, z1, x1 - x0); wall("b", x1, z0, x0, z0, x1 - x0); wall("r", x1, z1, x1, z0, z1 - z0); wall("l", x0, z0, x0, z1, z1 - z0);
      if (!skip.includes("u")) face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [x0, z1, x1, z1, x1, z0, x0, z0], kind, c, seed, bw);
      if (!skip.includes("d")) face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [x0, z0, x1, z0, x1, z1, x0, z1], kind, c, seed, bw);
    };
    const rail = (x0: number, z0: number, x1: number, z1: number, y: number, c: THREE.Color, h = 1) => { const u = Math.hypot(x1 - x0, z1 - z0); face([[x0, y, z0], [x1, y, z1], [x1, y + h, z1], [x0, y + h, z0]], [0, 0, u, 0, u, 1, 0, 1], 0, c, 0, 0, 0, true); };
    /** A wall of windows from one corner to the next; `lift` counts storeys from a lower street. */
    const front = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, style: Style, c: THREE.Color, seed: number, real = false, lift = 0) => {
      const w = Math.hypot(x1 - x0, z1 - z0), edge = style === 1 ? 0.25 : 0.6, nb = Math.max(1, Math.round((w - 2 * edge) / BAY[style])), bw = (w - 2 * edge) / nb;
      face([[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], [-edge, y0 + lift, w - edge, y0 + lift, w - edge, y1 + lift, -edge, y1 + lift], style + (real ? 0.25 : 0), c, nb + seed, bw, y1 + lift);
      return { nb, bw, edge };
    };
    /** Cloth on two arms, seen from both sides. */
    const awning = (x0: number, x1: number, y: number, z: number, out: number, drop: number, c: THREE.Color, seed: number) => {
      const p: P3[] = [[x0, y - drop, z + out], [x1, y - drop, z + out], [x1, y, z], [x0, y, z]], w = x1 - x0;
      face(p, [0, out, w, out, w, 0, 0, 0], CLOTH, c, seed); face([p[1], p[0], p[3], p[2]], [w, out, 0, out, 0, 0, w, 0], CLOTH, c, seed);
      face([[x0, y - drop - 0.22, z + out], [x1, y - drop - 0.22, z + out], p[1], p[0]], [0, 0, w, 0, w, 0.2, 0, 0.2], CLOTH, c, seed);
    };
    const bush = (x: number, y: number, z: number, r: number, h = r, c = any(GREENS)) => {
      const t = rand() * 2, ring = [0, 1, 2, 3, 4].map((k): P3 => { const a = t + k * 1.2566, q = r * (0.85 + rand() * 0.3); return [x + Math.cos(a) * q, y + h * 0.35, z - Math.sin(a) * q]; }), cap: P3 = [x, y + h, z];
      const top = r > 1.3 ? null : ring.map(([a, , b]): P3 => [x + (a - x) * 0.72, y + h * 0.82, z + (b - z) * 0.72]);
      ring.forEach((p, k) => { const n = ring[(k + 1) % 5]; if (top) { const q = top[k], m = top[(k + 1) % 5]; face([p, n, m, q], [0, 0, 1, 0, 1, 1, 0, 1], LEAVES, c); face([q, m, cap], [0, 0, 1, 0, 0, 1], LEAVES, c); } else face([p, n, cap], [0, 0, 1, 0, 0, 1], LEAVES, c); face([[p[0] * 0.6 + x * 0.4, y - 0.05, p[2] * 0.6 + z * 0.4], [n[0] * 0.6 + x * 0.4, y - 0.05, n[2] * 0.6 + z * 0.4], n, p], [0, 0, 1, 0, 1, 1, 0, 1], LEAVES, c); });
    };
    const person = (x: number, y: number, z: number, kind: Person["kind"], sit = false, turn = (rand() - 0.5) * 1.6) => { const p = at([x, y, z]); people.push({ x: p[0], y: p[1], z: p[2], look: Math.atan2(fx, fz) + turn, kind, sit }); };
    return { at, face, box, rail, front, awning, bush, person };
  };

  const block = ({ x, y, z, dx, dz, w, d, floors, style, tint, near = false, below = 9, rear = 0, roof = "flat", headroom = 9 }: Block) => {
    const s = site(x, y, z, dx, dz, near ? 170 : 480), fh = STOREY[style], seed = 0.04 + rand() * 0.9, H = STREET + floors * fh + ATTIC[style], lift = rear * fh, X = w / 2, Z = d / 2;
    const trim = tint.clone().lerp(WHITE, 0.45), foot = Math.max(below, lift + 1.5), { nb, bw, edge } = s.front(-X, Z, X, Z, -Math.min(below, 4), H, style, tint, seed, near);
    s.front(X, -Z, -X, -Z, -foot, H, style, tint, seed + 0.013, false, lift);
    const flank = (style === 1 ? 2 : style) as Style;
    s.front(X, Z, X, -Z, -foot, H, flank, tint, seed + 0.02, false, lift); s.front(-X, -Z, -X, Z, -foot, H, flank, tint, seed + 0.03, false, lift);
    // --- Roof
    const top = H - 0.75, slate = any(SLATES), clay = any(CLAYS);
    if (roof === "flat") s.face([[-X, top, Z], [X, top, Z], [X, top, -Z], [-X, top, -Z]], [0, 0, 1, 0, 1, 1, 0, 1], GRAVEL, any(ROOFS));
    else {
      const o = roof === "hip" ? 0.55 : 0.25, i = roof === "hip" ? Math.min(X, Z) * 0.98 : 1.9, rise = roof === "hip" ? Math.min(X, Z) * 0.42 : 2.9, a = X + o, b = Z + o, kind = roof === "hip" ? TILES : SOLID, c = roof === "hip" ? clay : slate, run = Math.hypot(i, rise);
      if (near) s.box(-a, a, H - 0.28, H, -b, b, SOLID, trim, "u");
      const lo: P3[] = [[-a, H, b], [a, H, b], [a, H, -b], [-a, H, -b]], hi: P3[] = [[-a + i, H + rise, b - i], [a - i, H + rise, b - i], [a - i, H + rise, -b + i], [-a + i, H + rise, -b + i]];
      for (let k = 0; k < 4; k++) { const e = k % 2 ? 2 * b : 2 * a; s.face([lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k]], [0, 0, e, 0, e - i, run, i, run], kind, c); }
      s.face(hi, [0, 0, 1, 0, 1, 1, 0, 1], GRAVEL, c);
      if (roof === "mansard") for (let k = 0; k < nb; k++) { const q = -X + edge + (k + 0.5) * bw; s.box(q - 0.75, q + 0.75, H + 0.25, H + 2.2, Z - 1.6, Z - 0.35, SOLID, trim, "bd"); s.face([[q - 0.5, H + 0.45, Z - 0.33], [q + 0.5, H + 0.45, Z - 0.33], [q + 0.5, H + 2, Z - 0.33], [q - 0.5, H + 2, Z - 0.33]], [0, 0, 1, 0, 1, 1.5, 0, 1.5], PANE, SHADE); }
      else for (const k of [-0.35, 0.4]) s.box(X * k - 0.45, X * k + 0.45, H, H + rise + 1.1, -0.35, 0.35, SOLID, tint, "d");
    }
    if (roof === "flat") {
      // A flat top without anything on it is what gives a model town away
      const lx = (rand() - 0.5) * w * 0.5, big = w > 15 && rand() < 0.45;
      const lid = (x0: number, x1: number, yy: number, z0: number, z1: number) => s.face([[x0, yy, z1], [x1, yy, z1], [x1, yy, z0], [x0, yy, z0]], [0, 0, 1, 0, 1, 1, 0, 1], GRAVEL, any(ROOFS));
      if (headroom < 3.7) { if (near && headroom > 0.6) for (const q of [-0.3, 0.05, 0.32]) { s.box(w * q - 0.7, w * q + 0.7, top, top + 0.5, -Z * 0.3, -Z * 0.3 + 0.6, SOLID, trim, "d"); s.bush(w * q, top + 0.4, -Z * 0.3 + 0.3, 0.7, 0.8); } }
      else if (big) { const a = w * (0.25 + rand() * 0.1), y1 = top + 3.1, zb = -Z + d * 0.62; s.front(lx * 0.4 - a, zb, lx * 0.4 + a, zb, top, y1 + 0.5, style === 0 ? 2 : style, tint, seed + 0.007); s.box(lx * 0.4 - a, lx * 0.4 + a, top, y1 + 0.5, -Z + 1.4, zb, SOLID, trim, "fdu"); s.box(lx * 0.4 - a - 0.5, lx * 0.4 + a + 0.5, y1 + 0.5, y1 + 0.75, -Z + 1, zb + 1.6, SOLID, trim, near ? "u" : "ud"); lid(lx * 0.4 - a - 0.5, lx * 0.4 + a + 0.5, y1 + 0.75, -Z + 1, zb + 1.6); for (const q of [-0.5, 0.35]) s.box(lx * 0.4 + a * q - 0.8, lx * 0.4 + a * q + 0.8, y1 + 0.75, y1 + 1.65, -Z + 2, -Z + 3.4, SOLID, any(ROOFS), "d"); }
      else { s.box(lx - 1.9, lx + 1.9, top, top + 2.9, -1.4 - Z * 0.2, 1.5 - Z * 0.2, SOLID, trim, "du"); lid(lx - 1.9, lx + 1.9, top + 2.9, -1.4 - Z * 0.2, 1.5 - Z * 0.2); }
      if (headroom > 1.5 && rand() < 0.7) s.box(-lx - 1, -lx + 0.6, top, top + 1.2, -Z * 0.7, -Z * 0.7 + 1.1, SOLID, any(ROOFS), "d");
      if (near) {
        s.face([[X, top, Z - 0.02], [-X, top, Z - 0.02], [-X, H, Z - 0.02], [X, H, Z - 0.02]], [0, 0, w, 0, w, 1, 0, 1], SOLID, trim); s.box(-X - 0.12, X + 0.12, H - 0.02, H + 0.12, Z - 0.3, Z + 0.14, SOLID, trim, "d");
        for (const e of [-1, 1]) { s.face(e > 0 ? [[X - 0.02, top, -Z], [X - 0.02, top, Z], [X - 0.02, H, Z], [X - 0.02, H, -Z]] : [[-X + 0.02, top, Z], [-X + 0.02, top, -Z], [-X + 0.02, H, -Z], [-X + 0.02, H, Z]], [0, 0, d, 0, d, 1, 0, 1], SOLID, trim); }
        if (headroom > 1.2) for (let k = 0; k < 4; k++) { const q = (rand() - 0.5) * (w - 3); if (rand() < 0.6) { s.box(q - 0.8, q + 0.8, top, top + 0.5, Z - 1.1, Z - 0.6, SOLID, trim, "d"); s.bush(q, top + 0.45, Z - 0.85, 0.75, 0.9); } }
        if (headroom > 3 && rand() < 0.6) { const q = (rand() - 0.5) * w * 0.5, c = any(CANVAS), p: P3[] = [[q - 1.4, top + 2.2, Z - 4], [q + 1.4, top + 2.2, Z - 4], [q + 1.4, top + 2.2, Z - 1.2], [q - 1.4, top + 2.2, Z - 1.2]]; for (let k = 0; k < 4; k++) s.face([p[(k + 1) % 4], p[k], [q, top + 2.8, Z - 2.6]], [0, 0, 1, 0, 0, 1], CLOTH, c, 0.9); s.box(q - 0.04, q + 0.04, top, top + 2.7, Z - 2.64, Z - 2.56, SOLID, trim, "ud"); s.person(q + 1, top, Z - 0.8, "guest"); }
      }
    }
    if (!near) return;
    // --- The front in relief
    const bayAt = (k: number) => -X + edge + k * bw, hue = any(CANVAS), stripe = rand() * 0.8, look = rand();
    const guest = (x0: number, x1: number, yy: number, zz: number, f: number) => { if (f < 7 && rand() < (f < 4 ? 0.3 : 0.14)) for (let k = rand() < 0.4 ? 2 : 1; k; k--) s.person(x0 + 0.4 + rand() * Math.max(0.1, x1 - x0 - 0.8), yy, zz, "guest"); };
    /** Slab, and in front of it iron bars, a masonry parapet or glass. */
    const balcony = (x0: number, x1: number, yy: number, out: number, wall: "iron" | "solid" | "glass", f: number) => {
      s.box(x0, x1, yy - 0.2, yy, Z, Z + out, SOLID, trim, "b");
      const e = Z + out - 0.04;
      if (wall === "iron") { s.rail(x0 + 0.04, e, x1 - 0.04, e, yy, IRON); s.rail(x0 + 0.04, Z, x0 + 0.04, e, yy, IRON); s.rail(x1 - 0.04, e, x1 - 0.04, Z, yy, IRON); }
      else {
        const k = wall === "glass" ? PANE : SOLID, c = wall === "glass" ? SMOKE : trim;
        s.box(x0, x1, yy, yy + 0.92, e - 0.08, e + 0.04, k, c, "d", 0.5, 1); s.box(x0, x0 + 0.1, yy, yy + 0.92, Z, e - 0.08, k, c, "dfb", 0.5, 1); s.box(x1 - 0.1, x1, yy, yy + 0.92, Z, e - 0.08, k, c, "dfb", 0.5, 1);
      }
      guest(x0, x1, yy, Z + out * 0.55, f);
      if (rand() < 0.3) s.bush(x0 + 0.5 + rand() * Math.max(0.1, x1 - x0 - 1), yy + (wall === "solid" ? 0.55 : 0.05), Z + out - 0.4, 0.42, 1);
    };
    for (let k = 0; k < nb; k++) if (rand() < 0.62) s.awning(bayAt(k) + 0.15, bayAt(k + 1) - 0.15, 3.15, Z, 1.15, 0.6, hue, stripe);
    if (style === 0) {
      s.box(-X - 0.1, X + 0.1, STREET - 0.12, STREET + 0.12, Z, Z + 0.22, SOLID, trim, "b");
      if (roof === "flat") { s.box(-X - 0.35, X + 0.35, H - 0.62, H - 0.3, Z, Z + 0.55, SOLID, trim, "b"); s.box(-X - 0.2, X + 0.2, H - 0.85, H - 0.62, Z, Z + 0.3, SOLID, trim, "bu"); }
      const cols = Array.from({ length: nb }, () => rand() < 0.72);
      for (let f = 1; f <= floors; f++) {
        const yy = STREET + (f - 1) * fh + 0.12;
        if (f === 1 || (f === floors && look < 0.6)) balcony(bayAt(0) + 0.3, bayAt(nb) - 0.3, yy, 0.95, "iron", f);
        else for (let k = 0; k < nb; k++) if (cols[k]) { balcony(bayAt(k) + bw * 0.14, bayAt(k + 1) - bw * 0.14, yy, 0.72, "iron", f); if (rand() < 0.09) s.awning(bayAt(k) + bw * 0.2, bayAt(k + 1) - bw * 0.2, yy + 2.5, Z, 0.95, 0.5, hue, stripe); }
      }
    } else if (style === 1) {
      const wall = look < 0.42 ? "solid" : look < 0.78 ? "glass" : "iron", out = 1.25 + rand() * 0.5, step = nb > 3 ? 2 : nb;
      for (let f = 1; f <= floors + 1; f++) {
        const yy = STREET + (f - 1) * fh;
        if (f > floors) { s.box(-X, X, yy - 0.2, yy, Z, Z + out, SOLID, trim, "b"); break; }
        balcony(-X, X, yy, out, wall, f);
        for (let k = 0; k < nb; k++) if (rand() < 0.13) s.awning(bayAt(k) + 0.1, bayAt(k + 1) - 0.1, yy + 2.65, Z, out + 0.1, 0.75, hue, stripe);
      }
      for (let k = 0; k <= nb; k += step) { const q = clamp(bayAt(k), -X + 0.1, X - 0.1); s.box(q - 0.1, q + 0.1, STREET, STREET + floors * fh - 0.2, Z, Z + out - 0.12, SOLID, trim, "bud"); }
    } else for (let k = 0; k < nb; k++) if (rand() < 0.5) for (let f = 1; f <= floors; f++) {
      const yy = STREET + (f - 1) * fh + 0.05;
      balcony(bayAt(k) + 0.15, bayAt(k + 1) - 0.15, yy, 1.15, look < 0.6 ? "solid" : "iron", f);
      if (rand() < 0.16) s.awning(bayAt(k) + 0.25, bayAt(k + 1) - 0.25, yy + 2.55, Z, 1.2, 0.7, hue, stripe);
    }
  };

  const flush = (parent: THREE.Group) => {
    for (const [key, b] of cells) {
      if (!b.idx.length) continue;
      const rail = key.startsWith("rail");
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(b.nor), 4, true)); g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute("color", new THREE.BufferAttribute(Uint8Array.from(b.col), 4, true)); if (!rail) g.setAttribute("aLook", new THREE.Float32BufferAttribute(b.look, 4));
      g.setIndex(b.idx);
      const mesh = new THREE.Mesh(g, rail ? railMat : wallMat); mesh.castShadow = key.startsWith("near"); mesh.receiveShadow = true; mesh.name = "MonacoTown";
      parent.add(mesh);
    }
    cells.clear();
  };
  return { site, block, flush };
}
const WHITE = C("#f6f2e8"), IRON = C("#2b2d2f"), SHADE = C("#26343d"), SMOKE = C("#8ea6ad");
const GREENS = ["#4e6b2f", "#5c7a37", "#3f5a2b", "#6b7f40"].map(C), CLAYS = ["#b8694a", "#a95b3f", "#c27a55"].map(C), SLATES = ["#7c8086", "#8b8a86"].map(C), ROOFS = ["#a08f7c", "#8d8274", "#a9a196", "#86796c", "#a97f66"].map(C), CANVAS = ["#2f5d8a", "#c25a26", "#3d6b52", "#a8322f", "#c9a14e", "#1f3a5f"].map(C);

// --- The venue --------------------------------------------------------------

const build: Venue["build"] = (kit: VenueKit) => {
  const { circuit, sides, group, arch, rand, uTime, ground, clear, facing, instance, keep, sc, seaY } = kit, { frames, trackHalfWidthM: hw } = circuit, n = frames.length;
  const L = layoutOf(circuit), len = circuit.totalLengthM, any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  // The track mesh has three times the frames: what stands beside the road has to follow those, or it cuts the corners
  const fine = densifyCircuit(circuit, 3), fineSides = computeTrackside(fine, sc.street), N = fine.frames.length;
  const wallAt = (u: number, side: 0 | 1) => { const i = (((u % 1) + 1) % 1) * N, a = Math.floor(i) % N, w = fineSides[side].wall; return w[a] + (w[(a + 1) % N] - w[a]) * (i % 1); };
  const at = (u: number) => Math.floor((((u % 1) + 1) % 1) * n) % n;
  /** World point beside the track: `off` metres past the barrier on one side, plus the direction away from the track. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(fine.frames, u), s = side ? 1 : -1, l = (wallAt(u, side) + off) * s;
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
    vec2 slab = vec2(vWPos.x * 0.88 + vWPos.z * 0.475, vWPos.z * 0.88 - vWPos.x * 0.475) / vec2(0.9, 0.6); slab.x += 0.5 * mod(floor(slab.y), 2.0);
    vec2 e = (0.5 - abs(fract(slab) - 0.5)) * vec2(0.9, 0.6); float near = 1.0 - smoothstep(0.03, 0.16, fw), joint = (1.0 - smoothstep(0.008, 0.016 + fw, min(e.x, e.y))) * near;
    col = mix(vec3(0.225, 0.212, 0.19), vec3(0.315, 0.297, 0.263), fbm2(vWPos.xz * 0.09)) * (0.72 + 0.56 * a) * mix(0.84, 1.1, fbm2(vWPos.xz * 0.7 + 9.0)) * (1.0 + 0.16 * near * (hash21(floor(slab)) - 0.5)) * (1.0 - 0.35 * joint);
    rough = 0.92;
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

  // --- Room for buildings: nothing may stand between the helicopter camera and the car ---
  const CELL = 4, key = (x: number, z: number) => Math.round(x / CELL) * 65536 + Math.round(z / CELL), roomY = new Map<number, number>(), used = new Set<number>();
  {
    const off = new THREE.Vector3(), goal = new THREE.Vector3(), aim = (u: number, out: THREE.Vector3) => { const f = sampleFrame(frames, u); out.set(HELI_CAM.right * f.right[0] - HELI_CAM.back * f.tangent[0], HELI_CAM.up, HELI_CAM.right * f.right[2] - HELI_CAM.back * f.tangent[2]); return f; };
    aim(0.9, off);
    for (let u = 0.9, cut = false; u < 1.91; u += 3 / len) {
      const f = aim(u, goal), under = (u % 1) - circuit.tunnel![0] > 4 / len && (u % 1) - circuit.tunnel![1] < 14 / len;
      // Under the roof the picture comes from the chase camera; the helicopter starts afresh behind the exit
      if (under || cut) off.copy(goal);
      cut = under;
      if (under) continue;
      off.lerp(goal, 1 - Math.exp((-HELI_CAM.follow * 3) / Math.max(12, f.speedHintKph / 3.6)));
      // Both the car and the road it is about to reach stay in sight
      for (const ahead of [0, 15]) {
        const aimAt = sampleFrame(frames, u + ahead / len).pos, [x, y0, z] = [0, 1, 2].map((i) => f.pos[i] - aimAt[i]);
        for (let t = 0.1; t <= 1.12; t += 0.05) {
          const k = key(aimAt[0] + (x + off.x) * t, aimAt[2] + (z + off.z) * t), y = aimAt[1] + (y0 + off.y) * t - 2;
          if (y < (roomY.get(k) ?? Infinity)) roomY.set(k, y);
        }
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

  // Its own dice, so that a change elsewhere does not reshuffle the streets
  const crowd: Person[] = [], town = createTown(mulberry(1929), crowd);

  // --- Landmarks first, so that the rows fill in around them ---
  const facade = { belle: facadeMaterial(facadeTextures("riviera", () => 1)), modern: facadeMaterial(modernTextures()) };
  for (const m of Object.values(facade)) { keep(m.map); keep(m.emissiveMap); nightLights.push([m, 1.25]); }
  const palms: THREE.Matrix4[] = [], trees: THREE.Matrix4[] = [];
  let casinoAt: THREE.Matrix4 | null = null;
  const plant = (list: THREE.Matrix4[], x: number, y: number, z: number, size: number) => { const a = rand() * 6.28; list.push(facing(x, y - 0.1, z, Math.sin(a), Math.cos(a), size, size * (0.9 + rand() * 0.25), size)); };

  // Casino square, Mirabeau, the hairpin hotel and Portier; the crowd further down stands on the casino's terrace
  const squareY = frames[at(circuit.corners.find((c) => c.number === 4)?.progress ?? 0.266)].pos[1];
  casinoAt = buildLandmarks({ kit, squareY, paving, to: L.to, beside, claim, nightLights, palm: (x, y, z, size) => plant(palms, x, y, z, size) });

  // --- Tunnel, with the seafront hotel on top ---
  /** Extrudes a cross-section of [lateral, height] points along part of the lap; every facet keeps its own normal. */
  const ribbon = (from: number, to: number, profile: (u: number) => P2[], stepM = 5) => {
    const steps = Math.max(2, Math.ceil(((to - from) * len) / stepM)), pos: number[] = [], uv: number[] = [];
    let prev: number[][] = [];
    for (let i = 0; i <= steps; i++) {
      const u = from + ((to - from) * i) / steps, f = sampleFrame(fine.frames, u), row = profile(u).map(([l, h]) => [f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l]);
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
  const [tIn, tOut] = circuit.tunnel!;
  const lightTunnel = buildTunnel(kit, {
    fine, uniforms, bake, tag, glazed: facade.modern, paint, stone,
    palm: (x, y, z, size) => plant(palms, x, y, z, size), tree: (x, y, z, size) => plant(trees, x, y, z, size),
  });
  for (let u = tIn - 0.011; u < tOut + 0.009; u += 0.0025) { const p = sampleFrame(fine.frames, u), l = u < tIn || u > tOut ? 15 : 1; claim(p.pos[0] + p.right[0] * l, p.pos[2] + p.right[2] * l, p.right[0], p.right[2], 9, u < tIn || u > tOut ? 14 : 46); }

  const inTunnel = (u: number, slack = 0) => { const v = ((u % 1) + 1) % 1; return v > tIn - slack && v < tOut + slack; };
  // --- Harbour front, pool, Rascasse, the boats and the headland ---
  const harbour = buildHarbour({
    kit, layout: L, quayTopY: QUAY_Y, uniforms, paint, stone, paving, masonry: facade.belle, quay, inward, quayY, beside, claim, free, ceiling, taken: (x, z) => used.has(key(x, z)), walls, pyramid, tag,
    lampMat, nightLights, nightOnly, glow, palm: (x, y, z, size) => plant(palms, x, y, z, size), tree: (x, y, z, size) => plant(trees, x, y, z, size),
  });

  // --- Pit building, grandstands and Sainte-Devote ---
  const boards: THREE.BufferGeometry[] = [], seatRows: StandRow[] = [];
  /** A strip of our own hoardings, `h` high, with its foot at (x, y, z) of a plot. */
  const board = (s: ReturnType<typeof town.site>, x0: number, x1: number, y: number, h: number, z: number, shift = 0) => {
    const g = new THREE.PlaneGeometry(1, 1), pos = g.attributes.position, uv = g.attributes.uv, corners: P3[] = [[x0, y + h, z], [x1, y + h, z], [x0, y, z], [x1, y, z]];
    corners.forEach((c, i) => { pos.setXYZ(i, ...s.at(c)); uv.setX(i, uv.getX(i) * ((x1 - x0) / (h * 40)) + shift); });
    g.computeVertexNormals(); boards.push(g);
  };
  {
    const white = C("#f1f2ef"), grey = C("#c9ccca"), dark = C("#2b3036"), glass = C("#5d7884"), red = C("#a8322f"), steel = C("#b4babd"), floorGrey = C("#8f9290"), blue = C("#23508c"), linen = C("#f7f5ee");
    // One long house between the pit lane and the harbour, 12 m at a time
    const pits: Array<{ x: number; y: number; z: number; ox: number; oz: number }> = [];
    const laneAt = (f: { pos: ArrayLike<number>; tangent: ArrayLike<number>; right: ArrayLike<number> }) => circuit.pitLanePoints.reduce((best, p) => { const a = p[0] - f.pos[0], b = p[2] - f.pos[2], along = Math.hypot(a, b) < 40 ? Math.abs(a * f.tangent[0] + b * f.tangent[2]) : Infinity; return along < best[0] ? [along, a * f.right[0] + b * f.right[2]] : best; }, [Infinity, 0])[1];
    for (let u = 0.93, last: P2 = [Infinity, 0]; u < 1.048; u += 0.5 / len) {
      const f = sampleFrame(fine.frames, u), l = laneAt(f) + 10.4, x = f.pos[0] + f.right[0] * l, z = f.pos[2] + f.right[2] * l;
      if (Math.hypot(x - last[0], z - last[1]) < 11.95 || !footprint(x, z, -f.right[0], -f.right[2], 11, 9.4, (px, pz) => room(px, pz) > 0.2 && !used.has(key(px, pz)))) continue;
      pits.push({ x, y: f.pos[1], z, ox: -f.right[0], oz: -f.right[2] }); last = [x, z];
    }
    pits.forEach(({ x, y, z, ox, oz }, i) => {
      claim(x, z, ox, oz, 12, 10.5);
      const s = town.site(x, y, z, ox, oz), end = (k: number) => !pits[k] || Math.hypot(pits[k].x - x, pits[k].z - z) > 13;
      // Garages: two boxes with their gear, some shutters half down
      for (const g of [-3, 3]) {
        const team = any(["#2f5d8a", "#a8322f", "#3d6b52", "#c9782c", "#d9dcdd", "#4a4f57"].map(C));
        s.face([[g - 2.6, 0, 0.4], [g + 2.6, 0, 0.4], [g + 2.6, 3.7, 0.4], [g - 2.6, 3.7, 0.4]], [0, 0, 5, 0, 5, 4, 0, 4], SOLID, team);
        for (const e of [-2.4, -1.2, 1.2, 2.4]) s.box(g + e - 0.5, g + e + 0.5, 0, 1.5 + rand() * 0.9, 0.4, 1.1, SOLID, rand() < 0.5 ? dark : grey, "bd");
        s.box(g - 2.6, g + 2.6, 3.55, 3.7, 1.6, 1.9, SOLID, linen, "ub");
        if (rand() < 0.3) s.box(g - 2.6, g + 2.6, 1.9 + rand(), 3.8, 4.55, 4.65, ASHLAR, grey, "ub");
        for (let k = 0; k < 3; k++) if (rand() < 0.75) s.person(g - 2 + rand() * 4, 0, 4.4 + rand() * 3.2, "crew", false, (rand() - 0.5) * 3);
      }
      s.face([[-6, 0.02, 5.4], [6, 0.02, 5.4], [6, 0.02, 0.4], [-6, 0.02, 0.4]], [0, 0, 1, 0, 1, 1, 0, 1], GRAVEL, floorGrey);
      s.face([[-6, 3.75, 0.4], [6, 3.75, 0.4], [6, 3.75, 5], [-6, 3.75, 5]], [0, 0, 1, 0, 1, 1, 0, 1], SOLID, grey);
      for (const e of [-6, -0.3, 5.7]) s.box(e, e + 0.3, 0, 3.75, 0.4, 5, SOLID, white, "bud");
      s.box(-6, 6, 3.75, 4.75, 4.6, 5.05, SOLID, i % 4 === 3 ? red : dark, "bu"); board(s, -6, 6, 3.95, 0.6, 5.07, i * 0.25);
      // Two glazed floors behind terraces, a thin roof far out over them
      for (const [k, back] of [[0, 3.2], [1, 2.4]] as const) {
        const y0 = 4.75 + k * 3.5, out = 6.1 - k * 0.7;
        s.box(-6, 6, y0 - 0.18, y0 + 0.02, back, out, SOLID, white, "b"); s.face([[-6, y0, back], [6, y0, back], [6, y0 + 3.32, back], [-6, y0 + 3.32, back]], [0, 0, 12, 0, 12, 3.3, 0, 3.3], PANE, glass, 0.5, 1);
        s.box(-6, 6, y0 + 0.02, y0 + 0.95, out - 0.08, out - 0.03, PANE, SMOKE, "d", 0.5, 1); s.box(-6, 6, y0 + 0.95, y0 + 1.03, out - 0.1, out, STEEL, steel, "d");
        for (let g = 0; g < 9; g++) if (rand() < 0.62) s.person(-5.6 + g * 1.35 + rand() * 0.5, y0 + 0.02, out - 0.55 - rand() * 1.1, "guest");
        for (const e of [-5.9, 0]) s.box(e - 0.1, e + 0.1, y0, y0 + 3.4, out - 0.35, out - 0.15, SOLID, white, "ud");
      }
      s.box(-6, 6, 11.75, 12, -5.2, 6.4, SOLID, white, ""); s.box(-6, 6, 11.55, 12.05, 6.4, 6.55, SOLID, i % 2 ? red : white, "b");
      // Hospitality on the roof: sails on masts, or plant
      if (i % 3 && ceiling(x, z, ox, oz, 12, 10) > y + 17.5) {
        const p: P3[] = [[-5, 14.4, 4.6], [5, 14.4, 4.6], [5, 14.4, -2.6], [-5, 14.4, -2.6]], tip: P3 = [0, 16.6, 1]; for (let k = 0; k < 4; k++) { s.face([p[k], p[(k + 1) % 4], tip], [0, 0, 1, 0, 0.5, 1], CLOTH, linen, 0.9); s.face([p[(k + 1) % 4], p[k], tip], [0, 0, 1, 0, 0.5, 1], CLOTH, grey, 0.9); }
        for (const [a, b] of [[-5, 4.6], [5, 4.6], [5, -2.6], [-5, -2.6]]) s.box(a - 0.07, a + 0.07, 12, 14.4, b - 0.07, b + 0.07, STEEL, steel, "ud"); s.box(-0.08, 0.08, 12, 17.4, 0.92, 1.08, STEEL, steel, "ud");
        s.rail(-6, 6.2, 6, 6.2, 12, IRON, 1.05); for (let g = 0; g < 10; g++) if (rand() < 0.7) s.person(-5.4 + g * 1.1, 12, 3.4 + rand() * 2.4, "guest");
      } else { s.box(-4, 1, 12, 14.2, -4, -1, SOLID, grey, "d"); s.box(2.4, 4.4, 12, 13.3, -3.6, -1.8, SOLID, floorGrey, "d"); }
      // Back towards the harbour
      s.front(6, -5, -6, -5, -4.5, 12, 3, white, 0.31 + (i % 3) * 0.1, false, 1.2); s.box(-6, 6, 4.6, 4.75, -6.3, -5, SOLID, white, "f"); s.rail(6, -6.2, -6, -6.2, 4.75, IRON);
      for (const e of [-1, 1]) if (end(i + e)) {
        // The track bends, so which neighbour lies left or right is a matter of where it stands
        const q = pits[i - e], left = q ? (q.x - x) * oz - (q.z - z) * ox > 0 : e < 0;
        if (left) s.front(-6, -5, -6, 5, -4.5, 12, 3, white, 0.71); else s.front(6, 5, 6, -5, -4.5, 12, 3, white, 0.71);
      }
    });

    // Scaffold stands, as every May
    const stand = (p: { x: number; y: number; z: number; ox: number; oz: number }, rows: number, shift: number) => {
      const s = town.site(p.x, p.y, p.z, -p.ox, -p.oz), Z = (rows * 0.8) / 2, look = Math.atan2(-p.ox, -p.oz);
      for (let r = 0; r < rows; r++) {
        const y = 1.25 + r * 0.43, z = Z - r * 0.8;
        s.box(-5.95, 5.95, y - 0.43, y, z - 0.8, z, SOLID, floorGrey, "blrd"); s.box(-5.8, 5.8, y + 0.32, y + 0.42, z - 0.72, z - 0.38, SOLID, r % 5 === 4 ? linen : blue, "bd"); s.face([[-5.8, y + 0.4, z - 0.7], [5.8, y + 0.4, z - 0.7], [5.8, y + 0.78, z - 0.76], [-5.8, y + 0.78, z - 0.76]], [0, 0, 11, 0, 11, 1, 0, 1], SOLID, r % 5 === 4 ? linen : blue);
        seatRows.push({ from: new THREE.Vector3(...s.at([-5.7, y + 0.42, z - 0.5])), to: new THREE.Vector3(...s.at([5.7, y + 0.42, z - 0.5])), look });
      }
      const top = 1.25 + rows * 0.43;
      for (const x of [-5.95, -2, 2, 5.95]) for (let k = 0; k <= 3; k++) { const z = Z - 0.1 - (k * (2 * Z - 0.2)) / 3, h = 0.9 + ((k * rows) / 3) * 0.43; s.box(x - 0.05, x + 0.05, -3, h + (k === 3 ? 1.3 : 0), z - 0.05, z + 0.05, STEEL, steel, "ud"); }
      // Cross bracing at the back and along the sides
      for (const x of [-5.95, -2, 2]) s.face([[x + 3.95, 0, -Z], [x, top, -Z], [x, top + 0.12, -Z], [x + 3.95, 0.12, -Z]], [0, 0, 1, 0, 1, 1, 0, 1], STEEL, steel);
      for (const y of [top * 0.35, top * 0.7]) s.box(-5.95, 5.95, y - 0.04, y + 0.04, -Z - 0.04, -Z + 0.04, STEEL, steel, "lrd");
      s.box(-5.95, 5.95, top + 0.2, top + 1.25, -Z - 0.06, -Z, SOLID, linen, "d");
      for (const x of [-5.98, 5.98]) { const out = x > 0 ? 1 : -1, q: P3[] = [[x, 0.3, Z], [x, 0.3, -Z], [x, top + 1, -Z], [x, 1.9, Z]]; s.face(out > 0 ? q : [q[1], q[0], q[3], q[2]], [0, 0, 8, 0, 8, 5, 0, 2], CLOTH, linen, 0.9); }
      s.box(-6, 6, -0.6, 1.25, Z, Z + 0.08, SOLID, grey, "bd"); board(s, -6, 6, 0.2, 0.95, Z + 0.1, shift);
    };
    for (const [from, to, side, back, rows] of [[0.713, 0.7475, 0, 1.6, 10], [0.8225, 0.8465, 0, 1.6, 10], [0.9, 0.913, 0, 2.6, 10], [0.952, 1.013, 0, 2.6, 11], [0.0375, 0.0515, 0, 2.6, 9], [0.0645, 0.0735, 0, 2.6, 9], [0.8, 0.86, 1, 3, 10]] as Array<[number, number, 0 | 1, number, number]>) {
      const deep = rows * 0.8;
      let k = 0;
      for (let u = from, last: P2 = [Infinity, 0]; u < to; u += 0.5 / len) {
        const p = beside(u, side, back + deep / 2);
        if (Math.hypot(p.x - last[0], p.z - last[1]) < 12.05 || !free(p.x, p.z, -p.ox, -p.oz, 12, deep, back - 0.8)) continue;
        stand(p, rows, k++ * 0.29); claim(p.x, p.z, -p.ox, -p.oz, 12, deep + 0.6); last = [p.x, p.z];
      }
    }

    // Sainte-Devote: the chapel in its ravine, in front of the railway arches
    {
      const p = beside(0.0585, 0, 25), y = Math.max(p.y, ground(p.x, p.z).h) + 0.2, s = town.site(p.x, y, p.z, -p.ox, -p.oz), ochre = C("#ecd3a2"), rim = C("#fbf4e2"), clay = CLAYS[0], wood = C("#5a4634");
      const gable = (x0: number, x1: number, y0: number, rise: number, z0: number, z1: number, o: number) => {
        const m = (x0 + x1) / 2, run = Math.hypot(m - x0 + o, rise);
        s.face([[x1 + o, y0, z1 + o], [x1 + o, y0, z0 - o], [m, y0 + rise, z0 - o], [m, y0 + rise, z1 + o]], [0, 0, z1 - z0, 0, z1 - z0, run, 0, run], TILES, clay); s.face([[x0 - o, y0, z0 - o], [x0 - o, y0, z1 + o], [m, y0 + rise, z1 + o], [m, y0 + rise, z0 - o]], [0, 0, z1 - z0, 0, z1 - z0, run, 0, run], TILES, clay);
        s.face([[x0, y0, z1], [x1, y0, z1], [m, y0 + rise * 0.94, z1]], [0, 0, x1 - x0, 0, 0, 3], SOLID, ochre); s.face([[x1, y0, z0], [x0, y0, z0], [m, y0 + rise * 0.94, z0]], [0, 0, x1 - x0, 0, 0, 3], SOLID, ochre);
      };
      s.box(-4.6, 4.6, -4, 8.4, -9, 7, SOLID, ochre, "ud"); gable(-4.6, 4.6, 8.4, 3.2, -9, 7, 0.5); s.box(-7.4, -4.6, -4, 5, -8, 4, SOLID, ochre, "rd"); s.box(4.6, 7.4, -4, 5, -8, 4, SOLID, ochre, "ld");
      // Front: portico, rose window, cornices, pilasters
      for (const x of [-4.4, -1.9, 1.9, 4.4]) s.box(x - 0.3, x + 0.3, 0, 8, 7, 7.25, SOLID, rim, "bd"); s.box(-4.9, 4.9, 8, 8.5, 6.8, 7.5, SOLID, rim, "b"); s.box(-4.8, 4.8, 4.7, 4.95, 6.8, 7.4, SOLID, rim, "b");
      s.box(-1.1, 1.1, 0, 3.3, 6.9, 7.12, SOLID, wood, "bd"); s.box(-1.5, 1.5, 3.3, 3.75, 6.9, 7.5, SOLID, rim, "b"); s.box(-2.4, 2.4, -1, 0.25, 7, 8.6, ASHLAR, rim, "bd"); s.box(-2.8, 2.8, -1, 0.1, 7, 9.1, ASHLAR, rim, "bd");
      const rose = Array.from({ length: 14 }, (_, k): P3 => [Math.cos((k / 14) * 6.2832) * 1.15, 6.5 + Math.sin((k / 14) * 6.2832) * 1.15, 7.03]); for (let k = 1; k < 13; k++) s.face([rose[0], rose[k], rose[k + 1]], [0, 0, 1, 0, 1, 1], PANE, C("#41566b"));
      for (const x of [-4.61, 4.61]) for (let k = 0; k < 4; k++) { const z = -6.6 + k * 3.6, q: P3[] = [[x, 5.7, z + 0.55], [x, 5.7, z - 0.55], [x, 7.6, z - 0.55], [x, 7.6, z + 0.55]]; s.face(x > 0 ? q : [q[1], q[0], q[3], q[2]], [0, 0, 1, 0, 1, 2, 0, 2], PANE, SHADE); }
      // Bell tower
      s.box(-8.2, -5, -4, 15, -2.6, 0.6, SOLID, ochre, "ud"); s.box(-8.5, -4.7, 15, 15.4, -2.9, 0.9, SOLID, rim, ""); s.box(-8.4, -4.8, 10.6, 10.85, -2.8, 0.8, SOLID, rim, "");
      for (const [a, b, c, d] of [[-7.2, 0.62, -6, 0.62], [-4.98, -0.4, -4.98, -1.6], [-6, -2.62, -7.2, -2.62], [-8.22, -1.6, -8.22, -0.4]]) s.face([[a, 11.4, b], [c, 11.4, d], [c, 14, d], [a, 14, b]], [0, 0, 1, 0, 1, 2, 0, 2], SOLID, C("#3a3128"));
      const cap: P3[] = [[-8.5, 15.4, 0.9], [-4.7, 15.4, 0.9], [-4.7, 15.4, -2.9], [-8.5, 15.4, -2.9]]; for (let k = 0; k < 4; k++) s.face([cap[k], cap[(k + 1) % 4], [-6.6, 19.4, -1]], [0, 0, 3.8, 0, 1.9, 4], TILES, clay);
      for (const [x, z] of [[-6.4, 9.5], [6.2, 9.8], [8.9, 5], [-10.4, 6]]) s.bush(x, 0, z, 1.2, 4.6); for (const x of [-4, 4.2]) for (let k = 0; k < 3; k++) s.bush(x + k * 0.8 * Math.sign(x), 0, 10.6, 0.8, 0.9);
      claim(p.x, p.z, -p.ox, -p.oz, 20, 22);
      // Seven arches across the ravine, 14 m up
      const q = beside(0.0585, 0, 47), y1 = 15, wide = 11, count = 7, shape0 = new THREE.Shape(), half = (count * wide) / 2;
      shape0.moveTo(-half, -8); shape0.lineTo(half, -8); shape0.lineTo(half, y1); shape0.lineTo(-half, y1); shape0.closePath();
      for (let k = 0; k < count; k++) { const c = -half + (k + 0.5) * wide, r = wide / 2 - 1.1, hole = new THREE.Path(); hole.moveTo(c - r, -7); hole.lineTo(c - r, y1 - 2 - r); hole.absarc(c, y1 - 2 - r, r, Math.PI, 0, true); hole.lineTo(c + r, -7); hole.closePath(); shape0.holes.push(hole); }
      const at0 = facing(q.x, y, q.z, -q.ox, -q.oz), arches = new THREE.ExtrudeGeometry(shape0, { depth: 5, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -2.5).applyMatrix4(at0);
      mesh(arches, stone); const v = town.site(q.x, y, q.z, -q.ox, -q.oz);
      v.box(-half, half, y1, y1 + 0.35, -3, 3, ASHLAR, rim, "d"); for (const z of [2.6, -2.9]) v.box(-half, half, y1 + 0.35, y1 + 1.3, z, z + 0.3, ASHLAR, ochre, "d");
      claim(q.x, q.z, -q.ox, -q.oz, half * 2, 8);
    }
  }

  // --- Streets of houses, wall to wall ---
  const old = ["#f0dcb4", "#ecd0a0", "#f3e6cb", "#e7c08e", "#f2d3b4", "#eab999", "#f6eedd", "#e0ab80", "#f4e2c0"].map(C), pale = ["#efe6d4", "#f5efe2", "#ebdfc8", "#f3e4c8", "#e2d5bd", "#faf6ec", "#ecd9b6"].map(C);
  const pick = (kinds: Style[]) => { const style = any(kinds); return { style, tint: any(style === 0 ? old : pale) }; };
  interface Row { from: number; to: number; side: 0 | 1; back: number; low: number; high: number; kinds?: Style[]; w?: [number, number]; d?: [number, number]; tint?: THREE.Color; onGround?: boolean; near?: boolean; topY?: (x: number, z: number) => number; gaps?: number; roofs?: Array<Block["roof"]> }
  const street = ({ from, to, side, back, low, high, kinds = [0, 0, 1, 2], w: [w0, w1] = [13, 23], d: [d0, d1] = [11, 14], tint, onGround, near = true, topY, gaps = 0.04, roofs = ["flat", "flat", "hip", "mansard"] }: Row) => {
    let last: P2 = [Infinity, 0], lastW = 0, w = w0 + rand() * (w1 - w0), d = d0 + rand() * (d1 - d0), gap = 0.5;
    for (let u = from; u < to; u += 1 / len) for (const k of [1, 0.75, 0.55]) {
      const wide = Math.max(9, w * k), p = beside(u, side, back + d / 2);
      if (Math.hypot(p.x - last[0], p.z - last[1]) < (lastW + wide) / 2 + gap) break;
      if (!free(p.x, p.z, -p.ox, -p.oz, wide, d, Math.min(back - 1, 2))) continue;
      const lowest = Math.min(...[-0.4, 0, 0.4].map((a) => ground(p.x - p.oz * wide * a + p.ox * d * 0.5, p.z + p.ox * wide * a + p.oz * d * 0.5).h)), kind = pick(kinds), fh = STOREY[kind.style], roof = kind.style === 0 ? any(roofs) : "flat";
      if (onGround) p.y = Math.max(ground(p.x - p.ox * 5, p.z - p.oz * 5).h, lowest - 5) + 0.3;
      const sky = Math.min(ceiling(p.x, p.z, -p.ox, -p.oz, wide, d), topY?.(p.x + p.ox * 20, p.z + p.oz * 20) ?? Infinity), top = sky - (roof === "flat" ? 0.4 : 3.8);
      const floors = Math.min(low + Math.floor(rand() * (high - low + 1)), Math.floor((top - p.y - STREET - ATTIC[kind.style]) / fh));
      if (floors < Math.min(1, low)) continue;
      const drop = Math.max(0, p.y - lowest);
      town.block({ x: p.x, y: p.y, z: p.z, dx: -p.ox, dz: -p.oz, w: wide, d, floors, style: kind.style, tint: tint ?? kind.tint, near, below: drop + 3, rear: Math.floor((drop + 0.6) / fh), roof, headroom: sky - p.y - STREET - floors * fh - ATTIC[kind.style] });
      claim(p.x, p.z, -p.ox, -p.oz, wide, d);
      last = [p.x, p.z]; lastW = wide; w = w0 + rand() * (w1 - w0); d = d0 + rand() * (d1 - d0); gap = rand() < gaps ? 7 + rand() * 6 : 0.5;
      break;
    }
  };
  street({ from: 0.565, to: 0.594, side: 0, back: 13, low: 1, high: 1, kinds: [3], w: [24, 25], d: [13, 14], tint: C("#f7f4ee") }); // Yacht club on the quay
  street({ from: 0.875, to: 1.04, side: 0, back: 16, low: 6, high: 9, kinds: [0, 1, 1, 2] });
  // The climb: a canyon. Uphill the houses stand at the pavement, on the harbour side lower ones turn their tall backs to the sea
  street({ from: 0.0755, to: 0.2, side: 0, back: 2.9, low: 5, high: 8, kinds: [0, 0, 1, 2], gaps: 0.1 });
  street({ from: 0.092, to: 0.2, side: 1, back: 2.4, low: 0, high: 6, kinds: [0, 0, 2, 1], d: [8, 10], w: [10, 16], gaps: 0.3 });
  street({ from: 0.29, to: 0.311, side: 0, back: 5, low: 4, high: 6, kinds: [0] });
  street({ from: 0.312, to: 0.326, side: 0, back: 14, low: 5, high: 6, kinds: [0], tint: C("#e6d3b1") });
  street({ from: 0.394, to: 0.416, side: 0, back: 19, low: 3, high: 4, kinds: [0], tint: C("#eeb596"), roofs: ["hip"] }); // Pink houses behind the pine terrace
  // The streets behind the front row
  for (const back of [19, 37, 56]) street({ from: 0.08, to: 0.2, side: 0, back, low: 7, high: 11, onGround: true, near: back < 20, gaps: 0.2, d: [12, 15] });
  for (const back of [36, 56, 78, 100]) street({ from: 0.872, to: 1.04, side: 0, back, low: 7, high: 10, onGround: true, near: false, gaps: 0.2 });
  street({ from: 0.29, to: 0.35, side: 0, back: 27, low: 5, high: 8, onGround: true, near: false });
  // Terraces under the climb: they face the harbour and stop below the road behind them
  const below = (x: number, z: number) => L.trackY(x, z) + 1;
  for (const back of [4, 21, 38, 56, 74]) street({ from: 0.567, to: 0.702, side: 1, back, low: 3, high: 7, onGround: back > 4, topY: below, near: back < 5 });
  for (const back of [18, 36, 54]) street({ from: 0.455, to: 0.567, side: 1, back, low: 2, high: 5, onGround: true, topY: below, near: false });

  // The hillside: rows that follow the coast, one street above the other
  const land = (x: number, z: number) => ground(x, z).h + sinkAt(L, x, z);
  const spine: P2[] = ([[-1150, 700], [-900, 560], [-640, 500], [-480, 420], [-425, 260], [-440, 60], [-430, -80], [-300, -125], [-100, -165], [60, -215], [84, -330], [180, -490], [270, -560], [430, -610], [600, -740], [900, -870], [1400, -1120], [1900, -1420]] as P2[]).map((p) => L.to(...p));
  const curve = new THREE.CatmullRomCurve3(spine.map(([x, z]) => new THREE.Vector3(x, 0, z))), P = new THREE.Vector3(), T = new THREE.Vector3(), total = curve.getLength(), steps = Math.ceil(total / 2);
  const line = Array.from({ length: steps + 1 }, (_, i) => { curve.getPointAt(i / steps, P); curve.getTangentAt(i / steps, T); return [P.x, P.z, T.z, -T.x]; });
  const grove = (x: number, z: number, count: number, spread: number) => { for (let k = 0; k < count; k++) { const a = x + (rand() - 0.5) * spread, b = z + (rand() - 0.5) * spread; if (!used.has(key(a, b)) && clear(a, b, 9, 12) && L.rock(a, b) < -14) town.site(a, land(a, b) - 0.6, b, 0, 1, 480).bush(0, 0, 0, 2.6 + rand() * 2.4, 4.5 + rand() * 4.5); } };
  for (let row = 0, out = 0; row < 24; row++, out += 23 + row * 0.8) {
    let last: P2 = [Infinity, 0], lastW = 0, w = 16, d = 13;
    for (const [sx, sz, nx, nz] of line) {
      const x = sx + nx * out, z = sz + nz * out;
      if (Math.hypot(x - last[0], z - last[1]) < (lastW + w) / 2 + 1.5) continue;
      const lone = Math.hypot(x - kit.cx, z - kit.cz), next = () => { last = [x, z]; lastW = w; w = 11 + rand() * 15; d = 11 + rand() * 4; };
      // Side streets and gardens, more of them towards the edge of town
      if (rand() < 0.1 + 0.8 * smooth(260, 640, out) + 0.6 * smooth(900, 1700, lone)) { if (rand() < 0.8) grove(x, z, 3, 18); next(); continue; }
      if (!free(x, z, -nx, -nz, w, d, 6) || L.rock(x, z) > -14) continue;
      const kind = pick(row < 4 ? [0, 0, 1, 1, 2] : [0, 0, 0, 1, 1, 2, 2]), high = row > 1 && w > 17 && rand() < 0.09, style: Style = high ? any([1, 3] as Style[]) : kind.style, fh = STOREY[style];
      const y = Math.min(land(x - nx * 6, z - nz * 6), land(x + nx * 6, z + nz * 6) + 2), low = Math.min(...[-0.5, 0.5].flatMap((a) => [-0.5, 0.5].map((b) => land(x + nz * w * a + nx * d * b, z - nx * w * a + nz * d * b)))), top = ceiling(x, z, -nx, -nz, w, d) - 3.4;
      const floors = Math.min(high ? 13 + Math.floor(rand() * 9) : (row < 4 ? 5 : 3) + Math.floor(rand() * (row < 4 ? 5 : 6)), Math.floor((top - y - STREET - ATTIC[style]) / fh));
      if (floors < 1) continue;
      // Not every house keeps to the line of its street
      const turn = (rand() - 0.5) * (row < 2 ? 0.08 : 0.5), dx = -nx * Math.cos(turn) - nz * Math.sin(turn), dz = -nz * Math.cos(turn) + nx * Math.sin(turn);
      town.block({ x, y, z, dx, dz, w, d, floors, style, tint: kind.tint, near: false, below: Math.max(4, y - low + 3), roof: style === 0 ? any(["hip", "hip", "flat", "mansard"] as const) : "flat" });
      claim(x, z, -nx, -nz, w, d); if (rand() < 0.45) grove(x + nx * d, z + nz * d, 2, 16);
      next();
    }
  }
  harbour.oldTown((model, x, y, z, dx, dz, floors) => { const [w, d] = model === 0 ? [14, 12] : model === 5 ? [14, 14] : [21, 13.5]; town.block({ x, y, z, dx, dz, w, d, floors: Math.max(1, floors - 1), style: 0, tint: any(old), near: false, below: 5, roof: any(["hip", "hip", "flat"] as const) }); claim(x, z, dx, dz, w, d); });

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
    // The generic earth bank would lie in front of these walls: fold it away wherever it falls steeply
    const bank = group.children.find((o): o is THREE.Mesh => o instanceof THREE.Mesh && (o.material as THREE.Material).customProgramCacheKey() === "bank"), bp = bank?.geometry.attributes.position;
    if (bp) { for (let v = 0; v < bp.count; v += 2) if (bp.getY(v) - bp.getY(v + 1) > 1.6) bp.setXYZ(v + 1, bp.getX(v), bp.getY(v) - 0.3, bp.getZ(v)); bp.needsUpdate = true; }
    const skirts: THREE.BufferGeometry[] = [], walks: THREE.BufferGeometry[] = [], parapets: THREE.BufferGeometry[] = [];
    const sheet = (pos: number[], uv: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
    for (const side of [0, 1] as const) {
      const s = side ? 1 : -1, open = (u: number) => !inTunnel(u, 0.001) && !sides[side].gap[at(u)] && sides[side].pit[at(u)] < 0.05;
      const ledge = (u: number) => { const e = fineSides[side].edge, i = u * N, k = Math.floor(i) % N; return e[k] + (e[(k + 1) % N] - e[k]) * (i % 1); };
      for (const [a, b] of runs((u) => !inTunnel(u, 0.001) && !(side === 0 && u > 0.366 && u < 0.392) && (!sides[side].gap[at(u)] || sides[side].pit[at(u)] > 0.05))) skirts.push(ribbon(a, b, (u) => [[s * (ledge(u) - 0.15), -0.03], [s * (ledge(u) + 0.5), -26]]));
      // Pavement wherever the ground beside the road is ours
      const walk = (u: number) => { const p = beside(u, side, 4.6); return open(u) && clear(p.x, p.z, 2.8, 5) && L.shore(p.x, p.z).s > 4; };
      for (const [a, b] of runs(walk)) walks.push(ribbon(a, b, (u) => [[s * (wallAt(u, side) + 0.7), 0.02], [s * (wallAt(u, side) + 0.7), 0.14], [s * (wallAt(u, side) + 4.6), 0.14], [s * (wallAt(u, side) + 4.6), -3]], 2.6));
      // Where the hill falls away the pavement ends at a parapet on top of its own retaining wall
      const drop = (u: number) => { const p = beside(u, side, 9); return walk(u) && ground(p.x, p.z).h < p.y - 2.2; }, w = (u: number, off: number) => s * (wallAt(u, side) + off);
      for (const [a, b] of runs(drop)) {
        skirts.push(ribbon(a, b, (u) => [[w(u, 4.62), 0.14], [w(u, 5.1), -26]]));
        for (const u of [a, b]) { const f = sampleFrame(fine.frames, u), q = ([l, h]: P2) => [f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l], c = ([[w(u, 0.7), 0.14], [w(u, 0.7), -26], [w(u, 5.1), -26], [w(u, 4.62), 0.14]] as P2[]).map(q); skirts.push(sheet([c[0], c[1], c[2], c[0], c[2], c[3]].flat(), [0, 0, 0, 1, 0.44, 1, 0, 0, 0.44, 1, 0.44, 0])); }
      }
      for (const [a, b] of runs((u) => { const p = beside(u, side, 6); return drop(u) && !used.has(key(p.x, p.z)); })) {
        parapets.push(ribbon(a, b, (u) => [[w(u, 4.2), 0.1], [w(u, 4.2), 0.86], [w(u, 4.1), 0.86], [w(u, 4.1), 1], [w(u, 4.72), 1], [w(u, 4.72), 0.86], [w(u, 4.62), 0.86], [w(u, 4.62), 0.1]], 2.6));
      }
      // Oleanders on the narrow ledges between two roads
      for (let u = 0; u < 1; u += 1.1 / len) { const p = beside(u, side, 0.95 + rand() * 0.3); if (!inTunnel(u, 0.004) && !sides[side].gap[at(u)] && sides[side].pit[at(u)] < 0.05 && !walk(u) && !used.has(key(p.x, p.z)) && ledge(u) > wallAt(u, side) + 0.7 && !(side === 0 && u > 0.35 && u < 0.4)) town.site(p.x, p.y - 0.1, p.z, 0, 1).bush(0, 0, 0, 0.6 + rand() * 0.2, 1 + rand() * 0.6); }
    }
    // Pennants on masts where the seaward side of the climb is open
    for (let u = 0.068, k = 0; u < 0.2; u += 15 / len) { const p = beside(u, 1, 0.8); if (used.has(key(p.x, p.z)) || !clear(p.x, p.z, 0.5, 4)) continue; const s = town.site(p.x, p.y - 0.4, p.z, frames[at(u)].tangent[0], frames[at(u)].tangent[2]), c = CANVAS[k++ % 2 ? 5 : 3]; s.box(-0.05, 0.05, 0, 8.4, -0.05, 0.05, STEEL, WHITE, "du"); for (const [y0, y1, tint] of [[4.7, 7.4, c], [7.4, 8.1, WHITE], [4.3, 4.7, WHITE]] as Array<[number, number, THREE.Color]>) s.box(0.08, 0.95, y0, y1, -0.015, 0.015, CLOTH, tint, "lrud", 0.9); }
    // The lower leg of the hairpin runs along the foot of the upper one: a single wall holds the road above, paved up to its barrier
    {
      const face: number[] = [], faceUv: number[] = [], top: number[] = [];
      for (let u = 0.3735, arc = 640, prev: number[] | null = null; u < 0.392; u += 2.6 / len, arc += 2.6) {
        const p = beside(u, 0, 0);
        let up = p, gap = Infinity;
        for (let v = 0.3714; v > 0.345; v -= 0.0004) { const q = beside(v, 0, 0), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < gap) { gap = d; up = q; } }
        const t = Math.min(0.65 / gap, 0.6), row = [p.x + (up.x - p.x) * t, up.y - 0.05, p.z + (up.z - p.z) * t, p.y - 0.8, up.x, up.z, arc];
        if (prev) {
          const [x0, y0, z0, b0, ux0, uz0, a0] = prev, [x1, y1, z1, b1, ux1, uz1, a1] = row;
          face.push(x0, y0, z0, x0, b0, z0, x1, b1, z1, x0, y0, z0, x1, b1, z1, x1, y1, z1); top.push(x0, y0, z0, x1, y1, z1, ux1, y1, uz1, x0, y0, z0, ux1, y1, uz1, ux0, y0, uz0);
          for (const [a, h] of [[a0, 0], [a0, y0 - b0], [a1, y1 - b1], [a0, 0], [a1, y1 - b1], [a1, 0]]) faceUv.push(a / 10, h / 26);
        }
        prev = row;
      }
      skirts.push(sheet(face, faceUv)); walks.push(sheet(top, new Array((top.length / 3) * 2).fill(0)));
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
    `, [], { side: THREE.DoubleSide, emissive: 0x33291c }), arch, false);
    mesh(mergeGeometries(walks), paving, arch, false);
    if (parapets.length) mesh(mergeGeometries(parapets), stone, arch);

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

  // --- The limestone: cliffs above the town, on a sheet fine enough to carry them ---
  {
    const [ox, oz] = L.to(0, 0), rings = 92, spokes = 320, pos: number[] = [], idx: number[] = [], on: boolean[] = [];
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= spokes; i++) {
      const r = MASSIF[0] * (MASSIF[1] / MASSIF[0]) ** (j / rings), a = (i / spokes) * Math.PI * 2, x = ox + Math.cos(a) * r, z = oz + Math.sin(a) * r, { s } = L.shore(x, z);
      const sink = s < 0 ? 0 : sinkAt(L, x, z, s), h = hillAt(x - ox, z - oz, s);
      on.push(sink > 0.5); pos.push(x, h + (-11 - h) * smooth(34, -4, s) - (sink > 0.5 ? 0 : 2), z);
    }
    for (let j = 0, w = spokes + 1; j < rings; j++) for (let i = 0; i < spokes; i++) { const a = j * w + i; if (on[a] || on[a + 1] || on[a + w] || on[a + w + 1]) idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute("aUp", new THREE.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, (_, i) => g.attributes.normal.getY(i)), 1));
    const m = mesh(g, surfaceMaterial("monaco-massif", uniforms, ["aUp"], /* glsl */ `
      vec2 p = vWPos.xz; float across = dot(p, vec2(0.88, -0.48)), n1 = fbm2(p * 0.012), n2 = vnoise(p * 0.045), n3 = vnoise(p * 0.16);
      float steep = smoothstep(0.86, 0.7, v_aUp + (n1 - 0.5) * 0.14 + (n3 - 0.5) * 0.08);
      float strata = fbm2(vec2(vWPos.y * 0.085 + n1 * 2.5, across * 0.004)), flute = abs(vnoise(vec2(across * 0.05, vWPos.y * 0.006 + 3.0)) - 0.5) * 2.0, chip = fbm2(vec2(across * 0.09, vWPos.y * 0.13));
      vec3 lime = mix(vec3(0.25, 0.24, 0.215), vec3(0.45, 0.43, 0.385), strata * 0.65 + chip * 0.35) * mix(0.72, 1.0, smoothstep(0.0, 0.4, flute));
      vec3 scrub = mix(vec3(0.05, 0.072, 0.028), vec3(0.115, 0.125, 0.055), n2) * (0.65 + 0.7 * n3), grass = mix(vec3(0.27, 0.25, 0.17), vec3(0.42, 0.4, 0.34), n3);
      col = mix(mix(grass, scrub, smoothstep(0.36, 0.52, n1 * 0.7 + n2 * 0.3)), lime, steep); col = mix(col, scrub * 1.2, steep * smoothstep(0.5, 0.62, fbm2(vec2(across * 0.02, vWPos.y * 0.05) + 7.0)) * 0.75);
      col = mix(col, vec3(0.3, 0.35, 0.42), 0.4 * smoothstep(500.0, 2600.0, distance(vWPos, cameraPosition))); bump = (chip * 3.0 + smoothstep(0.0, 0.4, flute) * 3.0) * steep;
    `), group, false);
    m.receiveShadow = false;
  }

  // --- People ---
  {
    // At the Casino: on the central balcony and on the forecourt steps
    if (casinoAt) for (const [half, y, z, gap] of [[10, 14.4, 19.5, 0.8], [11.5, 0.7, 22.8, 1.1]]) for (let x = -half; x < half; x += gap * (0.7 + rand() * 0.9)) { const p = new THREE.Vector3(x, y, z + (rand() - 0.5) * 0.9).applyMatrix4(casinoAt), e = casinoAt.elements; crowd.push({ x: p.x, y: p.y, z: p.z, look: Math.atan2(e[8], e[10]) + (rand() - 0.5), kind: "guest" }); }
    // Behind the fence, in knots of two to five
    for (const [from, to, side] of [[0.885, 0.95, 0], [0.013, 0.0735, 0], [0.076, 0.205, 0], [0.1, 0.2, 1]] as Array<[number, number, 0 | 1]>)
      for (let u = from; u < to; u += (6 + rand() * 16) / len) for (let k = 1 + Math.floor(rand() * 4); k; k--) {
        const p = beside(u + (rand() * 3) / len, side, 1.35 + rand() * 0.8);
        if (clear(p.x, p.z, 0.9, 3) && !used.has(key(p.x, p.z))) crowd.push({ x: p.x, y: p.y + 0.14, z: p.z, look: Math.atan2(-p.ox, -p.oz) + (rand() - 0.5) * 1.4, kind: "fan" });
      }
    town.flush(arch);
    if (boards.length) mesh(mergeGeometries(boards), new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 }), arch, false);
    buildPeople(kit, crowd, arch); buildStandCrowd(kit, seatRows, arch);
  }

  const lightWater = harbour.reflections();
  return {
    skip: ["pit", "stands", "masts", "bridges", "city", "trees"],
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.5 : 0;
      for (const [m, full] of nightLights) m.emissiveIntensity = full * night;
      // Unlit walls sink back so that the windows carry the town
      for (const m of Object.values(facade)) m.color.setScalar(1 - 0.5 * smooth(0.5, 1, night));
      for (const o of nightOnly) o.visible = night > 0;
      lightTunnel(night);
      lightWater(night);
    },
  };
};

export const monaco: Venue = { shape, build };
