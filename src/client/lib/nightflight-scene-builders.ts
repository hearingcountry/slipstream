import * as THREE from "three";
import type { BuiltCircuit3D, NightFlightLayers, SplineFrame3D, StraightZone3D } from "./nightflight-types";
import type { Scenery } from "./nightflight-scenery";
import { buildBarriers } from "./nightflight-barriers";

// ============================================================================
// Public Return Interfaces
// ============================================================================

export interface BuiltTrackMeshes {
  group: THREE.Group;
  updateUniforms: (elapsedSec: number) => void;
  setLayers: (layers: NightFlightLayers) => void;
  dispose: () => void;
}

// ============================================================================
// Shared constants (THREE.Color converts sRGB hex -> Linear working space)
// ============================================================================

export const WORLD_UP = new THREE.Vector3(0, 1, 0);
export const C = (hex: string) => new THREE.Color(hex);

// ============================================================================
// Shared Math, Procedural Textures, Geometry Extruders & Disposal Helpers
// ============================================================================

const wrap01 = (u: number): number => ((u % 1) + 1) % 1;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  return 0.62 * vnoise(p) + 0.38 * vnoise(m * p * 2.13 + vec2(13.7, 29.3));
}
`;

export function computeCircuitMetrics(circuit: BuiltCircuit3D) {
  const cx = (circuit.bounds.minX + circuit.bounds.maxX) * 0.5;
  const cz = (circuit.bounds.minZ + circuit.bounds.maxZ) * 0.5;
  let minY = Number.POSITIVE_INFINITY;
  for (const f of circuit.frames) if (f.pos[1] < minY) minY = f.pos[1];
  return { cx, cz, minY: Number.isFinite(minY) ? minY : 0, radius: Math.max(120, circuit.bounds.radius || 320) };
}

export function sampleFrame(frames: SplineFrame3D[], progress: number): SplineFrame3D {
  const n = frames.length, fIdx = wrap01(progress) * n;
  const i0 = Math.floor(fIdx) % n, i1 = (i0 + 1) % n, t = fIdx - Math.floor(fIdx);
  const a = frames[i0], b = frames[i1];
  const l3 = (p: [number, number, number], q: [number, number, number]): [number, number, number] => [
    p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t,
  ];
  const tan = new THREE.Vector3(...l3(a.tangent, b.tangent)).normalize();
  const right = new THREE.Vector3().crossVectors(tan, WORLD_UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, tan).normalize();
  return {
    progress: wrap01(progress), sMeters: a.sMeters + (b.sMeters - a.sMeters) * t,
    pos: l3(a.pos, b.pos), tangent: [tan.x, tan.y, tan.z], right: [right.x, right.y, right.z],
    up: [up.x, up.y, up.z], sector: t < 0.5 ? a.sector : b.sector,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    speedHintKph: a.speedHintKph + (b.speedHintKph - a.speedHintKph) * t,
    isStraightZone: t < 0.5 ? a.isStraightZone : b.isStraightZone,
    ...(a.bank || b.bank ? { bank: (a.bank ?? 0) + ((b.bank ?? 0) - (a.bank ?? 0)) * t } : {}),
  };
}

/** 12 m frames look faceted up close: Catmull-Rom them into `k` times as many for the visible meshes. */
export function densifyCircuit(circuit: BuiltCircuit3D, k: number): BuiltCircuit3D {
  const src = circuit.frames, n = src.length, frames: SplineFrame3D[] = [];
  for (let i = 0; i < n * k; i++) {
    const f = sampleFrame(src, i / (n * k)), i1 = Math.floor(i / k), t = (i % k) / k;
    const q = [-1, 0, 1, 2].map((d) => src[(i1 + d + n) % n].pos);
    const at = (a: number) => 0.5 * (2 * q[1][a] + (q[2][a] - q[0][a]) * t
      + (2 * q[0][a] - 5 * q[1][a] + 4 * q[2][a] - q[3][a]) * t * t + (3 * (q[1][a] - q[2][a]) + q[3][a] - q[0][a]) * t * t * t);
    // The last sample sits between the final frame and the lap end, not back at 0 m
    const sMeters = i1 === n - 1 ? src[i1].sMeters + (circuit.totalLengthM - src[i1].sMeters) * t : f.sMeters;
    frames.push({ ...f, pos: [at(0), at(1), at(2)], sMeters });
  }
  const m = frames.length;
  for (let i = 0; i < m; i++) {
    const a = frames[(i - 1 + m) % m].pos, b = frames[(i + 1) % m].pos;
    const tan = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const right = new THREE.Vector3().crossVectors(tan, WORLD_UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, tan).normalize();
    frames[i].tangent = [tan.x, tan.y, tan.z]; frames[i].right = [right.x, right.y, right.z]; frames[i].up = [up.x, up.y, up.z];
  }
  return { ...circuit, frames };
}

export interface TracksideSide {
  wall: Float32Array; // barrier distance from the centreline, metres
  edge: Float32Array; // where the paved/grass verge hands over to the terrain
  gap: Uint8Array; // 1 = no room for a barrier here (pit entry, crossover, back-to-back track)
  runoff: Float32Array; // 0..1 outside of a corner
  kerb: Float32Array; // 0..1, above 0.5 on a kerb: the crossing is where it starts or ends
  pit: Float32Array; // 1 where the pit lane runs alongside
}

/** Drops the lit stretches of a lap-long flag array that are shorter than `min` samples: a few metres of wall on their own read as litter. */
export function dropShortRuns(on: Uint8Array, min: number): Uint8Array {
  const n = on.length, start = on.indexOf(0), out = on.slice();
  if (start < 0) return out;
  for (let i = 1, run = 0; i <= n; i++) {
    const k = (start + i) % n;
    if (on[k]) { run++; continue; }
    if (run < min) for (let d = 1; d <= run; d++) out[(k - d + n) % n] = 0;
    run = 0;
  }
  return out;
}

/** From the edge of the road to the wall inside a tunnel. */
export const TUNNEL_VERGE_M = 1.1;

const KERB_BLOCK_M = 1.3, KERB_FADE_M = 20;

/** Kerbs of one side (-1 left, 1 right) as [from, to] in metres: a short one on the inside around each apex, and one on the outside where the car runs wide after it. */
function kerbRuns({ frames, totalLengthM: len, trackHalfWidthM: hw, tunnel }: BuiltCircuit3D, side: -1 | 1, street: boolean): Array<[from: number, to: number]> {
  const n = frames.length, step = len / n, at = (i: number) => frames[((i % n) + n) % n].curvature, near = Math.round(24 / step);
  // An apex is the tightest place within 24 m, unless the bend barely opens up between it and a tighter one
  const apexes: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = Math.abs(at(i));
    if (k < (street ? 0.0065 : 0.0042)) continue;
    let top = true;
    for (let d = 1; top && d <= near; d++) top = Math.abs(at(i - d)) < k && Math.abs(at(i + d)) <= k;
    if (!top) continue;
    const last = apexes[apexes.length - 1];
    let dip = k;
    if (last !== undefined) for (let j = last; j <= i; j++) dip = Math.min(dip, at(j) * Math.sign(at(i)));
    if (last === undefined || dip < 0.75 * Math.min(k, Math.abs(at(last)))) apexes.push(i);
    else if (k > Math.abs(at(last))) apexes[apexes.length - 1] = i;
  }
  const bends = apexes.map((i) => {
    const k = Math.abs(at(i)), within = (j: number, share: number) => at(j) * Math.sign(at(i)) > k * share;
    let from = i, to = i, out = i;
    while (i - from < n / 4 && within(from - 1, 0.8)) from--;
    while (to - i < n / 4 && within(to + 1, 0.8)) to++;
    while (out - i < n / 4 && within(out + 1, 0.45)) out++;
    return { inside: at(i) > 0 ? -1 : 1, r: 1 / k, from: from * step, to: to * step, out: out * step };
  });
  const runs: Array<[number, number]> = [];
  bends.forEach(({ inside, r, from, to, out }, c) => {
    if (inside === side) {
      // Measured along the kerb itself, which is shorter than the middle of the road in a tight corner
      const arc = to - from, long = (arc > 90 ? Math.min(60, arc * 0.45) : clamp(9 + r * 0.35, 12, 35)) * Math.min(2, r / Math.max(1, r - hw));
      runs.push([(from + to - long) / 2, (from + to + long) / 2]);
    } else {
      // On street circuits only where a straight follows; elsewhere up to the next bend
      const next = bends[(c + 1) % bends.length].from + (c + 1 === bends.length ? len : 0), room = next - out;
      const long = street ? (room > 150 && r < 60 ? 14 : 0) : Math.min(clamp(25 + r * 0.12, 25, 45), room + 4);
      if (long > 12) runs.push([out - 4, out - 4 + long]);
    }
  });
  const block = (m: number) => Math.round(m / KERB_BLOCK_M) * KERB_BLOCK_M, joined: Array<[number, number]> = [];
  for (const [from, to] of runs.map(([a, b]): [number, number] => [block(a), block(b)]).sort((a, b) => a[0] - b[0])) {
    if (tunnel && to > tunnel[0] * len - 20 && from < tunnel[1] * len + 20) continue;
    const last = joined[joined.length - 1];
    if (last && from - last[1] < 14) last[1] = Math.max(last[1], to); else joined.push([from, to]);
  }
  return joined;
}

/** Per-side verge layout: wide run-off outside corners, squeezed wherever another piece of track or the pit lane is close. */
export function computeTrackside(circuit: BuiltCircuit3D, street: boolean): [left: TracksideSide, right: TracksideSide] {
  const { frames, trackHalfWidthM: hw, totalLengthM: len, pitLanePoints: pit } = circuit, n = frames.length, step = len / n;
  const smooth = (src: Float32Array, rad: number, pick?: "min" | "max") => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let acc = pick === "min" ? Infinity : pick === "max" ? -Infinity : 0;
      for (let d = -rad; d <= rad; d++) {
        const v = src[(i + d + n) % n];
        acc = pick === "min" ? Math.min(acc, v) : pick === "max" ? Math.max(acc, v) : acc + v;
      }
      out[i] = pick ? acc : acc / (rad * 2 + 1);
    }
    return out;
  };
  const build = (side: -1 | 1): TracksideSide => {
    const outward = Float32Array.from(frames, (f) => clamp((f.curvature * side) / 0.011, 0, 1)), kerbs = kerbRuns(circuit, side, street);
    // Run-off starts before the apex and carries on ~140 m past the exit
    const runoff = new Float32Array(n);
    const ahead = Math.round(50 / step), behind = Math.round(140 / step);
    for (let i = 0; i < n; i++) {
      for (let d = -behind; d <= ahead; d++) {
        const fade = d < 0 ? 1 + d / behind : 1 - d / ahead;
        runoff[i] = Math.max(runoff[i], outward[(i + d + n) % n] * Math.min(1, fade * 1.7));
      }
    }
    const wall = new Float32Array(n), edge = new Float32Array(n), pitNear = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = frames[i], bend = -f.curvature * side;
      let trackLim = bend > 0.01 ? Math.max(hw + 0.6, 0.84 / bend) : 60, pitLim = 60;
      for (let j = 0; j < n; j += 2) {
        const arc = Math.abs(i - j) * step;
        if (Math.min(arc, len - arc) < 45) continue;
        const dx = frames[j].pos[0] - f.pos[0], dz = frames[j].pos[2] - f.pos[2];
        if (Math.abs(dx * f.tangent[0] + dz * f.tangent[2]) > 9) continue;
        const lat = side * (dx * f.right[0] + dz * f.right[2]);
        if (lat > -hw) trackLim = Math.min(trackLim, lat / 2);
      }
      for (const p of pit) {
        const dx = p[0] - f.pos[0], dz = p[2] - f.pos[2];
        if (Math.abs(dx * f.tangent[0] + dz * f.tangent[2]) > 9) continue;
        const lat = side * (dx * f.right[0] + dz * f.right[2]);
        if (lat > 0 && lat < 45) { pitLim = Math.min(pitLim, lat - 3.3); pitNear[i] = Math.max(pitNear[i], lat); }
      }
      const want = street ? hw + 1.7 + runoff[i] * 5 : hw + 8.5 + runoff[i] * 15;
      wall[i] = Math.min(want, trackLim, pitLim);
      edge[i] = Math.min(trackLim, Math.max(wall[i] + 1.4, pitNear[i] > 0 ? pitNear[i] + 26 : 0));
    }
    const w = smooth(smooth(wall, 3, "min"), 3), gap = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      w[i] = Math.min(w[i], foldLimit(frames, i, side < 0 ? 0 : 1) - 0.7);
      if (w[i] < hw + 0.95) { gap[i] = 1; w[i] = Math.max(w[i], hw + 0.2); }
    }
    dropShortRuns(gap.map((g) => 1 - g), 18 / step).forEach((v, i) => { gap[i] = 1 - v; });
    const e = smooth(smooth(edge, 2, "min"), 2);
    for (let i = 0; i < n; i++) e[i] = Math.max(Math.min(e[i], foldLimit(frames, i, side < 0 ? 0 : 1)), hw);
    // Keep nearby normal rays from crossing on tight bends and chicanes where trackLim skips or misses oblique legs.
    const maxSteps = Math.ceil(80 / step);
    for (let i = 0; i < n; i++) {
      const fi = frames[i], dxi = side * fi.right[0], dzi = side * fi.right[2];
      for (let d = 1; d <= maxSteps; d++) {
        const j = (i + d) % n, fj = frames[j], dxj = side * fj.right[0], dzj = side * fj.right[2];
        const det = -dxi * dzj + dzi * dxj;
        if (Math.abs(det) <= 0.02) continue;
        const dx = fj.pos[0] - fi.pos[0], dz = fj.pos[2] - fi.pos[2];
        const ti = (-dx * dzj + dz * dxj) / det, tj = (dxi * dz - dzi * dx) / det;
        if (ti > 0 && tj > 0 && ti <= e[i] && tj <= e[j]) {
          if (e[i] - ti > e[j] - tj && ti >= hw) e[i] = Math.max(hw, Math.min(e[i], ti * 0.92));
          else if (tj >= hw) e[j] = Math.max(hw, Math.min(e[j], tj * 0.92));
          else if (ti >= hw) e[i] = Math.max(hw, Math.min(e[i], ti * 0.92));
        }
      }
    }
    for (let i = 0; i < n; i++) if (!gap[i]) w[i] = Math.min(w[i], Math.max(hw + 0.2, e[i] - 0.3));
    const trackside: TracksideSide = {
      wall: w, edge: e, gap, runoff: smooth(runoff, 3),
      // Signed metres to the nearest kerb end, so that both kerb layers find the end between two frames
      kerb: Float32Array.from(frames, ({ sMeters: s }) => clamp(0.5 + Math.max(-1e9, ...kerbs.flatMap(([a, b]) => [-len, 0, len].map((l) => Math.min(s + l - a, b - s - l)))) / KERB_FADE_M, 0, 1)),
      pit: smooth(pitNear.map((v) => (v > 0 ? 1 : 0)), 3),
    };
    // A tunnel brings its own walls at one steady width; the barriers outside close in on it over the last 20 m
    const tunnel = circuit.tunnel;
    if (tunnel) for (let i = 0; i < n; i++) {
      const m = Math.min(frames[i].progress - tunnel[0], tunnel[1] - frames[i].progress) * len, t = clamp(1 + m / 20, 0, 1), k = t * t * (3 - 2 * t);
      w[i] += (hw + TUNNEL_VERGE_M - w[i]) * k; e[i] += (hw + TUNNEL_VERGE_M + 0.3 - e[i]) * k;
      if (m > 0) gap[i] = 1;
      trackside.runoff[i] *= 1 - k;
    }
    return trackside;
  };
  return [build(-1), build(1)];
}

// Ground colours are world-space so the verge ribbon and the terrain mesh meet without a seam.
export const GLSL_GROUND = /* glsl */ `
uniform sampler2D tGround, tAsphalt, tGravel, tNoise;
uniform vec3 uGroundA, uGroundB, uGravelCol, uKerbB;
vec3 groundAlbedo(vec2 p, float dist, out float bump) {
  float near = texture2D(tGround, p / 3.1).r, far = texture2D(tGround, p.yx / 19.0 + 0.37).r;
  float d = mix(near * 0.65 + far * 0.35, far, smoothstep(30.0, 260.0, dist));
  float m = fbm2(p * 0.016) * 0.6 + fbm2(p * 0.12 + 7.0) * 0.4;
  bump = near * 0.05 * (1.0 - smoothstep(20.0, 90.0, dist));
  return mix(uGroundA, uGroundB, smoothstep(0.3, 0.7, m)) * (0.45 + 1.1 * d);
}
`;

/** Base tone of all asphalt and the paint of both kerb layers: 1.3 m blocks, worn at the edges, with tyre marks drawn along them. */
const GLSL_ROAD = /* glsl */ `
const vec3 ROAD = vec3(0.0985, 0.0905, 0.0795);
vec3 kerbPaint(vec2 p, float s, float e, float asph, out float rough, out float bump) {
  float q = s / ${KERB_BLOCK_M}, fq = clamp(fwidth(q), 0.002, 1.0), tri = abs(fract(q * 0.5 + 0.25) - 0.5) * 2.0;
  float red = mix(smoothstep(0.5 - fq * 0.5, 0.5 + fq * 0.5, tri), 0.5, smoothstep(0.5, 1.0, fq));
  vec4 n = texture2D(tNoise, p / 5.3), wide = texture2D(tNoise, p / 23.0);
  vec3 c = mix(uKerbB, vec3(0.47, 0.022, 0.02), red);
  float joint = (1.0 - smoothstep(0.012, 0.02 + fq * 1.3, abs(fract(q + 0.5) - 0.5) * 1.3)) * min(1.0, 0.03 / fq);
  float chips = smoothstep(0.62, 0.72, asph * 0.7 + n.b * 0.35 + (wide.g - 0.5) * 0.5) * (1.0 - smoothstep(0.02, 0.08, fq));
  c = mix(c * (0.84 + 0.32 * asph), vec3(0.2, 0.19, 0.172) * (0.6 + 0.8 * asph), chips * 0.55);
  // Tyres cross a kerb at a shallow angle: thin black lines in bunches
  float mark = texture2D(tNoise, vec2(e * 0.42 + s * 0.05, s * 0.006)).b * 0.6 + texture2D(tNoise, vec2(e * 0.9 + s * 0.13 + 0.4, s * 0.012)).b * 0.4;
  mark = smoothstep(0.5, 0.68, mark + (wide.r - 0.5) * 0.45);
  c *= (1.0 - 0.66 * mark) * (1.0 - 0.45 * joint) * (0.86 + 0.24 * n.r);
  rough = 0.74 + 0.16 * chips; bump = asph * 0.004;
  return c;
}
`;

export type SurfaceUniforms = Record<string, THREE.IUniform>;

/** MeshStandardMaterial with a procedural albedo (`vec3 col`), `rough` and `bump`, so it keeps lights, fog and shadows. */
export function surfaceMaterial(key: string, uniforms: SurfaceUniforms, attrs: string[], glsl: string, floats: string[] = [], params: THREE.MeshStandardMaterialParameters = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...params });
  const vary = attrs.map((a) => `varying float v_${a};`).join("\n");
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${attrs.map((a) => `attribute float ${a};`).join("\n")}\n${vary}\nvarying vec3 vWPos;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${attrs.map((a) => `v_${a} = ${a};`).join("\n")}\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${vary}\nvarying vec3 vWPos;\n${floats.map((f) => `uniform float ${f};`).join("\n")}\n${GLSL_NOISE}\n${GLSL_GROUND}\n${GLSL_ROAD}`)
      .replace("#include <color_fragment>", `
        vec3 col = vec3(0.5); float rough = 0.95, bump = 0.0; float dist = length(cameraPosition - vWPos);
        ${glsl}
        diffuseColor.rgb = col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <normal_fragment_maps>", `
        vec3 bpx = dFdx(-vViewPosition), bpy = dFdy(-vViewPosition);
        vec3 bR1 = cross(bpy, normal), bR2 = cross(normal, bpx);
        float bDet = dot(bpx, bR1) * faceDirection;
        normal = normalize(abs(bDet) * normal - sign(bDet) * (dFdx(bump) * bR1 + dFdy(bump) * bR2));`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Height of a banked cross-section at `lat` metres to the right: linear across the track, back to level over `fall` m beside it. */
export function bankRise(bank: number | undefined, lat: number, hw: number, fall: number): number {
  if (!bank) return 0;
  const out = Math.max(0, Math.abs(lat) - hw);
  return Math.tan(bank) * Math.max(-hw, Math.min(hw, lat)) * (fall > 0 ? Math.max(0, 1 - out / fall) : 1);
}

/** The point a tight corner turns about, in metres to one side: anything built further in than this folds over itself. */
export function foldLimit(frames: SplineFrame3D[], i: number, side: 0 | 1): number {
  const n = frames.length;
  let limit = Infinity;
  for (let k = i + n - 5; k <= i + n + 5; k++) {
    for (const span of [1, 2]) {
      const a = frames[(k + n - span) % n], b = frames[(k + span) % n];
      const lax = a.tangent[0], laz = a.tangent[2], la = Math.hypot(lax, laz) || 1;
      const lbx = b.tangent[0], lbz = b.tangent[2], lb = Math.hypot(lbx, lbz) || 1;
      const ax = lax / la, az = laz / la, bx = lbx / lb, bz = lbz / lb;
      const right = ax * bz - az * bx;
      if (right * (side ? 1 : -1) > 0.005) {
        const dTan = Math.hypot(bx - ax, bz - az);
        if (dTan > 0.005) limit = Math.min(limit, (0.88 * Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2])) / dTan);
      }
    }
  }
  return limit;
}

function extrudeClosedRibbon(
  circuit: BuiltCircuit3D,
  yOffset: number | [left: number, right: number],
  getSpan: (fi: number) => [number, number],
  fall: number | ((fi: number) => number) = 0,
): THREE.BufferGeometry {
  const { frames, totalLengthM } = circuit, n = frames.length, cols = n + 1;
  const pos = new Float32Array(cols * 6), norm = new Float32Array(cols * 6), uv = new Float32Array(cols * 4);
  const aLat = new Float32Array(cols * 2), aCurv = new Float32Array(cols * 2), aArc = new Float32Array(cols * 2);
  const idx: number[] = [];
  const [leftY, rightY] = typeof yOffset === "number" ? [yOffset, yOffset] : yOffset;
  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], [latL, latR] = getSpan(fi), arcM = i === n ? totalLengthM : f.sMeters;
    const vL = i * 2, vR = vL + 1;
    const fallAt = typeof fall === "number" ? fall : fall(fi);
    const rL = bankRise(f.bank, latL, circuit.trackHalfWidthM, fallAt), rR = bankRise(f.bank, latR, circuit.trackHalfWidthM, fallAt), tilt = f.bank ? Math.tan(f.bank) : 0, nl = 1 / Math.hypot(1, tilt);
    for (let k = 0; k < 3; k++) {
      pos[vL * 3 + k] = f.pos[k] + f.right[k] * latL + f.up[k] * (leftY + rL);
      pos[vR * 3 + k] = f.pos[k] + f.right[k] * latR + f.up[k] * (rightY + rR);
      const nk = (f.up[k] - f.right[k] * tilt) * nl; // the higher edge leans the surface away from it
      norm[vL * 3 + k] = nk; norm[vR * 3 + k] = nk;
    }
    uv[vL * 2] = i / n; uv[vL * 2 + 1] = 0; uv[vR * 2] = i / n; uv[vR * 2 + 1] = 1;
    aLat[vL] = latL; aLat[vR] = latR; aCurv[vL] = f.curvature; aCurv[vR] = f.curvature;
    aArc[vL] = arcM; aArc[vR] = arcM;
    if (i < n) idx.push(vL, vR, vR + 2, vL, vR + 2, vL + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aLatMeters", new THREE.BufferAttribute(aLat, 1));
  geo.setAttribute("aCurvature", new THREE.BufferAttribute(aCurv, 1));
  geo.setAttribute("aArcMeters", new THREE.BufferAttribute(aArc, 1));
  geo.setIndex(idx);
  return geo;
}

/** Outward-facing CCW dual-side wall/strip/embankment extruder. */
export function extrudeDualWallProfile(
  circuit: BuiltCircuit3D,
  offsets: { left: Float32Array; right: Float32Array },
  profilePts: Array<[number, number, number]>,
  opts: { uvScaleM?: number; mask?: (fi: number, side: 0 | 1) => boolean; verge?: [left: TracksideSide, right: TracksideSide]; meetVerge?: boolean } = {},
): THREE.BufferGeometry {
  const { frames, totalLengthM } = circuit, n = frames.length, cols = n + 1;
  const pLen = profilePts.length, stride = pLen * 2;
  const pos = new Float32Array(cols * stride * 3), uv = new Float32Array(cols * stride * 2);
  const aArc = new Float32Array(cols * stride);
  const idx: number[] = [];

  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], arcM = i === n ? totalLengthM : f.sMeters;
    const uVal = opts.uvScaleM ? arcM / opts.uvScaleM : i / n;
    for (const side of [0, 1] as const) {
      const sign = side === 0 ? -1 : 1, baseOff = side === 0 ? offsets.left[fi] : offsets.right[fi];
      const vBase = i * stride + side * pLen, limit = Math.max(opts.meetVerge ? baseOff : 0, foldLimit(frames, fi, side));
      // On banked corners the verge falls in one plane from the road to its own edge, and what stands on it goes along
      const fall = Math.max(6, (opts.verge?.[side].edge[fi] ?? 0) - circuit.trackHalfWidthM);
      for (let p = 0; p < pLen; p++) {
        const [dOut, h, vCoord] = profilePts[p], lat = sign * Math.min(baseOff + dOut, limit), vIdx = vBase + p;
        const rise = h + bankRise(f.bank, lat, circuit.trackHalfWidthM, fall);
        pos[vIdx * 3] = f.pos[0] + f.right[0] * lat + f.up[0] * rise;
        pos[vIdx * 3 + 1] = f.pos[1] + f.right[1] * lat + f.up[1] * rise;
        pos[vIdx * 3 + 2] = f.pos[2] + f.right[2] * lat + f.up[2] * rise;
        uv[vIdx * 2] = side === 0 ? uVal : -uVal; uv[vIdx * 2 + 1] = vCoord; aArc[vIdx] = arcM;
      }
      if (i < n && (!opts.mask || (opts.mask(fi, side) && opts.mask((fi + 1) % n, side)))) {
        for (let seg = 0; seg < pLen - 1; seg++) {
          const a = vBase + seg, b = a + 1, c = a + stride, d = b + stride;
          // Verified outward CCW: left side uses (a,c,d,a,d,b); right side uses (a,b,d,a,d,c)
          if (side === 0) idx.push(a, c, d, a, d, b);
          else idx.push(a, b, d, a, d, c);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aArcMeters", new THREE.BufferAttribute(aArc, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Roofs over the road dissolve around a camera above them, so that the helicopter still sees its car. */
export function cutaway<T extends THREE.MeshStandardMaterial>(mat: T): T {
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
  mat.customProgramCacheKey = () => "cutaway";
  return mat;
}

export function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), norm = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let off = 0;
  for (let i = 0; i < list.length; i++) {
    const g = list[i], cnt = g.attributes.position.count;
    pos.set(g.attributes.position.array as Float32Array, off * 3);
    if (g.attributes.normal) norm.set(g.attributes.normal.array as Float32Array, off * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array as Float32Array, off * 2);
    off += cnt;
    if (g !== parts[i]) g.dispose();
  }
  for (const g of parts) g.dispose();
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return merged;
}

export function makeBox(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  return g.translate(x, y, z);
}

export function makeCanvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function createDisposer(root: THREE.Object3D, extraTextures: THREE.Texture[]): () => void {
  const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), texs = new Set<THREE.Texture>(extraTextures);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) {
      if (o.geometry) geos.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        mats.add(m);
        if ("map" in m && m.map instanceof THREE.Texture) texs.add(m.map);
      }
    }
  });
  return () => {
    geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
    geos.clear(); mats.clear(); texs.clear();
  };
}

// ============================================================================
// Track Meshes Builder
// ============================================================================

const detailTex = (name: string, cache: THREE.Texture[]) => {
  const tex = new THREE.TextureLoader().load(`/textures/${name}.webp`);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  cache.push(tex);
  return tex;
};

/** Tiling soft noise in four sizes (5, 16, 48 and 7 blobs to a tile). A texture and not a formula, because its mip levels keep the far road calm. */
let noiseData: Uint8Array | undefined;
function noiseTex(cache: THREE.Texture[]): THREE.DataTexture {
  const size = 256;
  if (!noiseData) {
    noiseData = new Uint8Array(size * size * 4);
    ([[5, 4], [16, 3], [48, 2], [7, 4]] as const).forEach(([cells, octaves], ch) => {
      const sum = new Float32Array(size * size);
      for (let o = 0, m = cells as number, amp = 0.75; o < octaves; o++, m *= 2, amp *= 0.5) {
        const grid = Float32Array.from({ length: m * m }, (_, k) => { const t = Math.sin(k * 127.1 + ch * 74.7 + o * 19.3) * 43758.5453; return t - Math.floor(t) - 0.5; });
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const u = (x * m) / size, v = (y * m) / size, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i1 = (i + 1) % m, j1 = ((j + 1) % m) * m;
          sum[y * size + x] += amp * ((grid[j * m + i] * (1 - p) + grid[j * m + i1] * p) * (1 - q) + (grid[j1 + i] * (1 - p) + grid[j1 + i1] * p) * q);
        }
      }
      sum.forEach((v, k) => { noiseData![k * 4 + ch] = 255 * clamp(0.5 + v, 0, 1); });
    });
  }
  const tex = new THREE.DataTexture(noiseData, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.push(tex);
  return tex;
}

export function groundUniforms(sc: Scenery, textures: THREE.Texture[]): SurfaceUniforms {
  const asphalt = detailTex("asphalt", textures), gravel = detailTex("gravel", textures);
  const ground = sc.ground === "grass" ? detailTex("grass", textures) : sc.ground === "desert" ? gravel : asphalt;
  return {
    tGround: { value: ground }, tAsphalt: { value: asphalt }, tGravel: { value: gravel }, tNoise: { value: noiseTex(textures) },
    uGroundA: { value: C(sc.groundA) }, uGroundB: { value: C(sc.groundB) }, uGravelCol: { value: C("#b7a184") },
  };
}

export function buildTrackMeshes(circuit: BuiltCircuit3D, sc: Scenery): BuiltTrackMeshes {
  const group = new THREE.Group();
  group.name = "SlipstreamTrackGroup";
  if (circuit.frames.length < 3) {
    return { group, updateUniforms: () => {}, setLayers: () => {}, dispose: () => {} };
  }

  const fine = densifyCircuit(circuit, 3), hw = fine.trackHalfWidthM, frames = fine.frames, n = frames.length;
  const sides = computeTrackside(fine, sc.street);
  // The road and what is painted beside it get twice the frames of the barriers: its white line shows every corner in a hairpin
  const six = densifyCircuit(circuit, 6), road = { ...six, frames: six.frames.map((f, i) => (i % 2 ? { ...sampleFrame(frames, i / (n * 2)), pos: f.pos, sMeters: f.sMeters } : frames[i / 2])) }, between = (a: Float32Array) => Float32Array.from({ length: a.length * 2 }, (_, i) => (a[i >> 1] + a[((i + 1) >> 1) % a.length]) / 2);
  const shoulders = sides.map((s) => ({
    wall: between(s.wall), edge: between(s.edge), runoff: between(s.runoff), kerb: between(s.kerb), pit: between(s.pit), gap: Uint8Array.from({ length: n * 2 }, (_, i) => s.gap[i >> 1] | s.gap[((i + 1) >> 1) % n]),
  })) as [TracksideSide, TracksideSide];
  const metrics = computeCircuitMetrics(circuit);
  const extraTextures: THREE.Texture[] = [], uTime = { value: 0 };
  const uniforms: SurfaceUniforms = {
    ...groundUniforms(sc, extraTextures), uHalf: { value: hw }, uLen: { value: fine.totalLengthM },
    uStreet: { value: sc.street ? 1 : 0 }, uStreetPaint: { value: sc.streetPaint !== false ? 1 : 0 }, uMow: { value: sc.ground === "grass" ? 1 : 0 },
    uKerbB: { value: sc.kerb ? C(sc.kerb) : new THREE.Color(0.66, 0.645, 0.61) },
  };

  // A. Verge: gutter strip or run-off on street circuits, shoulder, tarmac run-off, gravel and mown grass elsewhere, one ribbon per side
  const vergeMat = surfaceMaterial("verge", uniforms, ["aLatMeters", "aArcMeters", "aRunoff", "aKerb", "aPit", "aRoom", "aKerbWidth"], /* glsl */ `
    float e = abs(v_aLatMeters) - uHalf, fw = max(fwidth(e), 0.01), s = v_aArcMeters, fs = max(fwidth(s), 0.01), px = max(fw, fs);
    vec2 p = vWPos.xz;
    float asph = texture2D(tAsphalt, p / 2.7).r;
    vec4 n1 = texture2D(tNoise, p / 61.0), n2 = texture2D(tNoise, p.yx / 17.0 + 0.3);
    vec3 tarmac = ROAD * 1.2 * (0.55 + 0.9 * asph) * (0.84 + 0.32 * n1.r) * (0.93 + 0.14 * n2.g);

    if (uStreet > 0.5) {
      // The shoulder blends into older asphalt and concrete without transverse seams.
      float kind = smoothstep(0.32, 0.68, n1.b), lip = 0.34, wide = smoothstep(2.3, 3.4, v_aRoom);
      vec3 concrete = vec3(0.215, 0.206, 0.187) * (0.72 + 0.56 * asph) * (0.78 + 0.44 * n2.g);
      vec3 old = tarmac * 1.12;
      // Dust and leaves collect at the foot of the wall
      float foot = exp(-max(0.0, v_aRoom - e) / 0.22) * step(e, v_aRoom + 0.4);
      concrete = mix(concrete, vec3(0.075, 0.07, 0.055), foot * (0.35 + 0.5 * n2.b)); old = mix(old, vec3(0.12, 0.108, 0.085), foot * (0.2 + 0.6 * n2.b));
      vec3 strip = mix(old, concrete, kind);
      vec3 run = tarmac * 1.32 * (0.9 + 0.12 * n2.g);
      strip = mix(strip, run, wide);
      col = mix(mix(tarmac * 0.86, run, wide), strip, smoothstep(lip - 0.12 - fw, lip + 0.18 + fw, e));
      // Drain grates in the gutter
      float g = s / 21.0, gs = (fract(g) - 0.5) * 21.0, ge = e - lip - 0.24;
      float grate = step(0.45, hash21(vec2(floor(g), sign(v_aLatMeters) + 9.1))) * (1.0 - smoothstep(0.3 - fs, 0.3 + fs, abs(gs))) * (1.0 - smoothstep(0.17 - fw, 0.17 + fw, abs(ge))) * (1.0 - wide);
      float slots = mix(smoothstep(0.3, 0.45, abs(fract(gs / 0.075) - 0.5) * 2.0), 0.6, smoothstep(0.02, 0.06, fs));
      col = mix(col, vec3(0.05, 0.048, 0.045) * (0.3 + 1.1 * slots), grate);
      bump = asph * 0.006 * (1.0 - smoothstep(10.0, 50.0, dist));
    } else {
      col = groundAlbedo(p, dist, bump);
      float mow = smoothstep(-0.12, 0.12, sin(s * 0.42)) * 2.0 - 1.0;
      col *= 1.0 + mow * 0.07 * uMow;
      // Tarmac run-off widens out of the shoulder and narrows back into it; gravel fills what is left between it and the barrier
      float wob = (n2.g - 0.5) * 0.5, pave = 0.62 + 5.5 * smoothstep(0.2, 0.55, v_aRunoff);
      float isTarmac = 1.0 - smoothstep(pave - fw, pave + fw, e + wob * 0.25);
      isTarmac = max(isTarmac, smoothstep(0.4, 0.6, v_aPit) * smoothstep(5.0, 5.6, e));
      float bed = mix(v_aRoom + 1.0, pave, smoothstep(0.3, 0.62, v_aRunoff));
      float grav = smoothstep(bed - fw, bed + fw, e + wob) * smoothstep(0.29, 0.43, v_aRunoff) * (1.0 - smoothstep(0.3, 0.6, v_aPit)) * (1.0 - isTarmac);
      float gt = texture2D(tGravel, p / 2.2).r, rake = 0.93 + 0.14 * smoothstep(0.3, 0.7, fract(e / 0.9)) * (1.0 - smoothstep(0.08, 0.3, fw));
      col = mix(col, uGravelCol * rake * (0.85 + 0.3 * n1.r) * (0.45 + 1.1 * mix(gt, texture2D(tGravel, p / 13.0).r, smoothstep(25.0, 160.0, dist))), grav);
      col = mix(col, tarmac * 1.1, isTarmac);
      bump = mix(mix(bump, gt * 0.05 * (1.0 - smoothstep(20.0, 90.0, dist)), grav), asph * 0.006, isTarmac);
    }
    rough = 0.97;

    // The raised kerb painted flat below itself, so that nothing flickers from afar; astroturf behind it on permanent circuits
    float kd = (v_aKerb - 0.5) * ${KERB_FADE_M}.0, kerbOn = smoothstep(-fs * 0.5, fs * 0.5, kd);
    float turf = smoothstep(-fs, fs, kd - 1.5) * smoothstep(v_aKerbWidth - fw, v_aKerbWidth + fw, e) * (1.0 - smoothstep(2.6 - fw, 2.6 + fw, e)) * (1.0 - uStreet);
    col = mix(col, vec3(0.035, 0.12, 0.05) * (0.6 + 0.8 * asph) * (0.8 + 0.4 * n2.g), turf);
    float kerb = kerbOn * (1.0 - smoothstep(v_aKerbWidth - fw, v_aKerbWidth + fw, e));
    if (kerb > 0.0) { float kr, kb; vec3 kc = kerbPaint(p, s, e, asph, kr, kb); col = mix(col, kc, kerb); rough = mix(rough, kr, kerb); bump = mix(bump, kb, kerb); }
  `, ["uHalf", "uStreet", "uMow"], { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const kerbWidth = (side: 0 | 1, i: number) => { const s = shoulders[side]; return Math.max(0.1, Math.min(1.45, s.edge[i] - hw - 0.05, s.gap[i] ? 9 : s.wall[i] - hw - 0.12)); };
  shoulders.forEach((s, k) => {
    const geo = extrudeClosedRibbon(road, k === 0 ? [-0.02, 0] : [0, -0.02], (fi) => (k === 0 ? [-s.edge[fi], -hw] : [hw, s.edge[fi]]), (fi) => Math.max(6, s.edge[fi] - hw));
    // Keep the inside edge on the asphalt and the outside edge on the coarser terrain bank.
    const position = geo.attributes.position;
    for (let i = 1; i < road.frames.length; i += 2) {
      const at = i * 2 + k;
      position.setXYZ(at,
        (position.getX(at - 2) + position.getX(at + 2)) / 2,
        (position.getY(at - 2) + position.getY(at + 2)) / 2,
        (position.getZ(at - 2) + position.getZ(at + 2)) / 2);
    }
    const room = s.wall.map((w, i) => (s.gap[i] ? s.edge[i] : Math.min(w, s.edge[i])) - hw), width = room.map((_, i) => kerbWidth(k as 0 | 1, i));
    for (const [name, src] of [["aRunoff", s.runoff], ["aKerb", s.kerb], ["aPit", s.pit], ["aRoom", room], ["aKerbWidth", width]] as const) {
      const a = new Float32Array((src.length + 1) * 2);
      for (let i = 0; i <= src.length; i++) a[i * 2] = a[i * 2 + 1] = src[i % src.length];
      geo.setAttribute(name, new THREE.BufferAttribute(a, 1));
    }
    const mesh = new THREE.Mesh(geo, vergeMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  const kerbMesh = new THREE.Mesh(
    buildKerbs(road, shoulders, kerbWidth),
    surfaceMaterial("kerb", uniforms, ["aLatMeters", "aArcMeters"], "col = kerbPaint(vWPos.xz, v_aArcMeters, abs(v_aLatMeters) - uHalf, texture2D(tAsphalt, vWPos.xz / 2.7).r, rough, bump);", ["uHalf"], { side: THREE.DoubleSide }),
  );
  kerbMesh.receiveShadow = true;
  group.add(kerbMesh);

  // B. Racing surface: aggregate, rubbered line, repairs and skid marks, white track limits
  const asphaltGeo = extrudeClosedRibbon(road, 0, () => [-hw, hw]);
  // Heavy braking zones from the lap's speed: where it sheds 25 to 60+ km/h over the next ~40 m
  const brakeAt = Float32Array.from(frames, (f, i) => {
    const ahead = Math.max(2, Math.round(40 / (fine.totalLengthM / n)));
    return clamp((f.speedHintKph - frames[(i + ahead) % n].speedHintKph - 25) / 35, 0, 1);
  });
  const brakeSmooth = between(Float32Array.from(brakeAt, (_, i) => { let a = 0; for (let d = -3; d <= 3; d++) a += brakeAt[(i + d + n) % n]; return a / 7; }));
  const aBrake = new Float32Array((n * 2 + 1) * 2);
  for (let i = 0; i <= n * 2; i++) aBrake[i * 2] = aBrake[i * 2 + 1] = brakeSmooth[i % (n * 2)];
  asphaltGeo.setAttribute("aBrake", new THREE.BufferAttribute(aBrake, 1));
  const asphaltMesh = new THREE.Mesh(
    asphaltGeo,
    surfaceMaterial("asphalt", uniforms, ["aLatMeters", "aArcMeters", "aCurvature", "aBrake"], /* glsl */ `
      vec2 p = vWPos.xz;
      float s = v_aArcMeters, l = v_aLatMeters, al = abs(l), fl = max(fwidth(l), 0.004), fs = max(fwidth(s), 0.004), px = max(fl, fs);
      float a1 = texture2D(tAsphalt, p / 2.3).r, a2 = texture2D(tAsphalt, mat2(0.83, 0.56, -0.56, 0.83) * p / 5.9).r;
      vec4 big = texture2D(tNoise, p / 127.0), mid = texture2D(tNoise, p.yx / 31.0 + 0.37);

      // Continuous colour variation avoids hard joins across the road and at the lap wrap.
      float tone = (0.8 + 0.4 * big.r) * (0.91 + 0.18 * mid.g);
      tone *= mix(0.62 + 0.76 * (a1 * 0.55 + a2 * 0.45), 0.8 + 0.4 * a2, smoothstep(15.0, 110.0, dist));

      // Small resurfaced patches soften at the edges instead of drawing an outline.
      float cell = floor(s / 43.0), r1 = hash21(vec2(cell, 5.3)), r2 = hash21(vec2(cell, 1.9)), r3 = hash21(vec2(cell, 12.1)), rag = (mid.b - 0.5) * 0.22 + (a2 - 0.5) * 0.06;
      vec2 reach = vec2(0.7 + 4.5 * r2 * r2, 0.45 + 1.1 * r3), pd = vec2(abs(s - (cell + 0.5) * 43.0 - (r3 - 0.5) * 24.0), abs(l - (r2 - 0.5) * uHalf * 1.3)) - reach + rag;
      float patchEdge = max(0.25, px), inPatch = step(r1, mix(0.25, 0.55, uStreet)) * (1.0 - smoothstep(-patchEdge, patchEdge, max(pd.x, pd.y)));
      tone *= 1.0 + inPatch * (r3 > 0.6 ? 0.07 : -0.09);

      // Broad, diffuse rubber follows the racing line without thin looping streaks.
      float off = l + clamp(v_aCurvature * 60.0, -1.0, 1.0), bend = smoothstep(0.003, 0.02, abs(v_aCurvature)), brake = smoothstep(0.2, 0.8, v_aBrake), load = max(brake, bend * 0.8);
      float rubber = exp(-off * off / 7.5) * (0.2 + 0.26 * load) * (0.8 + 0.4 * mid.r) * (1.0 - smoothstep(uHalf - 0.6, uHalf, al));
      tone *= 1.0 + 0.2 * smoothstep(1.8, 4.6, abs(off)) * (0.5 + big.a); // dust where nobody drives
      col = ROAD * tone * (1.0 - 0.58 * rubber) * (1.0 - 0.1 * smoothstep(0.6, 0.8, mid.r));
      rough = 0.95 - 0.14 * rubber;
      bump = a1 * 0.007 * (1.0 - smoothstep(8.0, 45.0, dist));

      // Near the camera the aggregate shows: fine stones and sand grain, gone by 30 m so the far road stays calm
      float near = 1.0 - smoothstep(6.0, 30.0, dist);
      float grain = texture2D(tNoise, p / 0.42).r - 0.5, stone = texture2D(tNoise, p / 0.17 + 0.21).g - 0.5;
      col *= 1.0 + near * (0.32 * grain + 0.22 * stone) * (1.0 - 0.5 * rubber);
      rough += near * 0.06 * stone;

      float sg = s > uLen * 0.5 ? s - uLen : s, wear = 0.5 + 0.5 * smoothstep(0.3, 0.62, a1 * 0.4 + mid.g * 0.6 + 0.1 - 0.35 * rubber), paint = 0.0; // metres past the line
      if (uStreet > 0.5) {
        float hm = floor(s / 27.0), m1 = hash21(vec2(hm, 6.1)), m2 = hash21(vec2(hm, 9.4)), rd = length(vec2(s - (hm + 0.3 + 0.4 * m1) * 27.0, l - (m2 - 0.5) * uHalf * 1.35)), lidOn = step(0.62, hash21(vec2(hm, 2.2)));
        col *= 1.0 - 0.3 * lidOn * (1.0 - smoothstep(0.45 - px, 0.47 + px, rd + rag * 0.4));
        float lid = lidOn * (1.0 - smoothstep(0.32 - px, 0.32 + px, rd)), studs = smoothstep(0.2, 0.6, sin(s * 78.0) * sin(l * 78.0)) * (1.0 - smoothstep(0.01, 0.03, px));
        col = mix(col, vec3(0.062, 0.058, 0.053) * (0.7 + 0.5 * a1 + 0.5 * studs) * (1.0 - 0.6 * (1.0 - smoothstep(0.02, 0.035, abs(rd - 0.27))) * min(1.0, 0.03 / px)), lid);
        rough = mix(rough, 0.62, lid);
        // What is left of the everyday road: a dashed middle line the racing line wanders across, and a few zebra crossings
        float quiet = (1.0 - smoothstep(0.006, 0.011, abs(v_aCurvature))) * smoothstep(60.0, 90.0, abs(sg + 90.0) - 100.0);
        float middle = l - (texture2D(tNoise, vec2(0.61, s / 1300.0)).a - 0.5) * uHalf * 1.5, dash = fract(s / 7.5) * 7.5;
        paint = (1.0 - smoothstep(0.055, 0.065 + fl, abs(middle))) * min(1.0, 0.12 / fl) * smoothstep(0.0, fs, dash) * (1.0 - smoothstep(3.0, 3.0 + fs, dash)) * smoothstep(0.42, 0.55, texture2D(tNoise, vec2(0.17, s / 900.0)).r) * 0.42;
        float zc = floor(s / 263.0), zs = abs(s - (zc + 0.25 + 0.5 * hash21(vec2(zc, 7.7))) * 263.0), zebra = abs(fract(l / 1.1) - 0.5) * 1.1;
        paint = max(paint, (1.0 - smoothstep(1.4, 1.4 + fs, zs)) * (1.0 - smoothstep(0.27 - fl, 0.27 + fl, zebra)) * step(al, uHalf - 0.7) * step(0.4, hash21(vec2(zc, 1.3))) * 0.34) * quiet * smoothstep(0.35, 0.7, wear) * uStreetPaint;
      }
      // White edge lines, the chequered finish line and 22 grid boxes, 8 m apart
      float lw = max(0.075, min(dist * 0.0004, 0.2));
      paint = max(paint, 1.0 - smoothstep(lw - fl * 0.5, lw + fl, abs(al - (uHalf - 0.22))));
      float back = -sg - 9.0, row = floor(back / 8.0), rb = back - row * 8.0, gx = abs(l - (mod(row, 2.0) < 0.5 ? -1.0 : 1.0) * min(2.75, uHalf * 0.42));
      float bar = (1.0 - smoothstep(0.13, 0.13 + fs, rb)) * (1.0 - smoothstep(1.2 - fl, 1.2 + fl, gx)), legs = (1.0 - smoothstep(2.1, 2.1 + fs, rb)) * (1.0 - smoothstep(0.06, 0.06 + fl, abs(gx - 1.13)));
      if (back > 0.0 && row < 22.0) paint = max(paint, max(bar, legs) * min(1.0, 0.14 / px) * 0.95);
      float flag = (1.0 - smoothstep(0.66 - fs, 0.66 + fs, abs(sg))) * step(al, uHalf - 0.4);
      vec2 sq = clamp((abs(fract(vec2(l, sg + 0.66) / 0.88) - 0.5) * 2.0 - 0.5) / clamp(vec2(fl, fs) * 2.3, 0.02, 1.0), -0.5, 0.5);
      col = mix(col, vec3(0.022), flag * 0.8 * wear);
      paint = max(paint * (1.0 - flag), flag * (0.5 + 2.0 * sq.x * sq.y));
      col = mix(col, vec3(0.56, 0.548, 0.52) * (0.8 + 0.4 * a1) * (1.0 - 0.4 * rubber), paint * wear);
      rough = mix(rough, 0.86, paint);
    `, ["uHalf", "uLen", "uStreet", "uStreetPaint"]),
  );
  asphaltMesh.name = "AsphaltSurface";
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // C. Barriers, catch fence, tyre walls and hoardings
  group.add(buildBarriers(fine, sides, sc, extraTextures));

  // D. Start/finish, pit lane and the toggleable data layers
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.5, metalness: 0.35 });
  const pitLaneGroup = buildPitLaneLayer(fine, sides, uniforms);
  const straightZonesGroup = buildStraightZonesLayer(circuit, uTime);
  const racingLineMesh = buildRacingLineMesh(fine, uTime);
  racingLineMesh.visible = false;
  group.add(buildStartFinishAssembly(circuit, sides, gantryMat, metrics.minY - 0.25, extraTextures), pitLaneGroup, straightZonesGroup, racingLineMesh);

  const disposeAll = createDisposer(group, extraTextures);
  return {
    group,
    updateUniforms: (elapsedSec) => { uTime.value = elapsedSec; },
    setLayers: (layers) => {
      pitLaneGroup.visible = layers.pitLane;
      straightZonesGroup.visible = layers.straightModeZones;
      racingLineMesh.visible = layers.racingLine;
    },
    dispose: disposeAll,
  };
}

/** Raised kerbs over exactly the stretches the verge paints: a gentle ramp away from the road, down to road level at both ends. */
function buildKerbs(road: BuiltCircuit3D, sides: [left: TracksideSide, right: TracksideSide], width: (side: 0 | 1, i: number) => number): THREE.BufferGeometry {
  const { frames, totalLengthM: len, trackHalfWidthM: hw } = road, n = frames.length, pos: number[] = [], lat: number[] = [], arc: number[] = [], idx: number[] = [];
  const profile = [[0, 0.002], [0.12, 0.022], [0.45, 0.043], [0.88, 0.056], [0.97, 0.05], [1, -0.02]]; // share of the width, height
  for (const side of [0, 1] as const) {
    const { kerb, edge } = sides[side], sign = side ? 1 : -1, depth = (i: number) => (kerb[i % n] - 0.5) * KERB_FADE_M;
    for (let i = 0; i < n; i++) {
      if (depth(i) > 0 || depth(i + 1) <= 0) continue;
      let j = i + 1;
      while (depth(j + 1) > 0) j++;
      // Rows at every frame, where the edge of the road bends, and closer together on the end ramps
      const from = i + depth(i) / (depth(i) - depth(i + 1)), to = j + depth(j) / (depth(j) - depth(j + 1)), ramp = 1.8 / (len / n), rows = new Set([from, to]);
      for (let k = i + 1; k <= j; k++) rows.add(k);
      for (const t of [0.12, 0.3, 0.5, 0.7, 1]) {
        const d = ramp * t;
        if (d < to - from) { rows.add(from + d); rows.add(to - d); }
      }
      [...rows].sort((a, b) => a - b).forEach((row, r) => {
        const k = Math.floor(row), t = row - k, h = clamp(Math.min(row - from, to - row) / ramp, 0, 1), lift = h * h * (3 - 2 * h);
        const ends = [k, k + 1].map((q) => { const f = frames[q % n], w = width(side, q % n); return { f, w, s: f.sMeters + Math.floor(q / n) * len, fall: Math.max(6, edge[q % n] - hw) }; });
        profile.forEach(([share, up], c) => {
          for (let a = 0; a < 3; a++) {
            const [u, v] = ends.map(({ f, w, fall }) => { const l = sign * (hw + share * w); return f.pos[a] + f.right[a] * l + f.up[a] * (bankRise(f.bank, l, hw, fall) - 0.016 + (up + 0.016) * lift); });
            pos.push(u + (v - u) * t);
          }
          lat.push(sign * (hw + share * (ends[0].w + (ends[1].w - ends[0].w) * t))); arc.push(ends[0].s + (ends[1].s - ends[0].s) * t);
          const v = lat.length - 1, b = v - profile.length;
          if (r && c) idx.push(...(side ? [b - 1, b, v, b - 1, v, v - 1] : [b - 1, v, b, b - 1, v - 1, v]));
        });
      });
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aLatMeters", new THREE.Float32BufferAttribute(lat, 1));
  geo.setAttribute("aArcMeters", new THREE.Float32BufferAttribute(arc, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// Track Assembly Helpers (Start/Finish, Pit Lane, Straight Zones, Racing Line)
// ============================================================================

function buildStartFinishAssembly(
  circuit: BuiltCircuit3D,
  sides: [left: TracksideSide, right: TracksideSide],
  gantryMat: THREE.MeshStandardMaterial,
  floorY: number,
  extraTextures: THREE.Texture[],
): THREE.Group {
  const sf = new THREE.Group();
  sf.name = "StartFinishAssembly";
  const f0 = circuit.frames[0];
  // FIA Start/Finish Gantry Bridge (9.2m clearance + 5 crisp red starting light pods)
  const gantry = new THREE.Group();
  const legL = sides[0].wall[0] + 0.8, legR = sides[1].wall[0] + 0.8, spanHalf = (legL + legR) / 2, clearH = 9.2, beamH = 1.45, legDrop = Math.max(0.5, f0.pos[1] - floorY);
  const legH = clearH + beamH + legDrop, legY = (clearH + beamH - legDrop) * 0.5;
  gantry.add(
    new THREE.Mesh(mergeGeometries([
      makeBox(0.95, legH, 1.35, -spanHalf, legY, 0), makeBox(0.95, legH, 1.35, spanHalf, legY, 0),
      makeBox(spanHalf * 2 + 1.2, beamH, 1.65, 0, clearH + beamH * 0.5, 0),
      makeBox(spanHalf * 1.45, 0.42, 2.05, 0, clearH + beamH + 0.21, 0),
    ]), gantryMat),
    new THREE.Mesh(makeBox(spanHalf * 2 + 0.6, 0.14, 1.72, 0, clearH + 0.08, 0), new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.5, metalness: 0.2 })),
  );

  const housings: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
  for (let p = -2; p <= 2; p++) {
    const px = p * 1.65;
    housings.push(makeBox(0.56, 0.92, 0.42, px, clearH - 0.52, -0.35));
    lamps.push(makeBox(0.32, 0.22, 0.08, px, clearH - 0.36, -0.58), makeBox(0.32, 0.22, 0.08, px, clearH - 0.68, -0.58));
  }
  gantry.add(
    new THREE.Mesh(mergeGeometries(housings), new THREE.MeshStandardMaterial({ color: 0x0f131a, roughness: 0.6, metalness: 0.3 })),
    new THREE.Mesh(mergeGeometries(lamps), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.15, roughness: 0.3 })),
  );
  const signTex = makeCanvasTex(1024, 96, (ctx) => {
    ctx.fillStyle = "#e10600"; ctx.fillRect(0, 0, 1024, 96);
    ctx.fillStyle = "#fff"; ctx.font = "italic 800 64px 'Chakra Petch', Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("SLIPSTREAM", 256, 52); ctx.fillText("START / FINISH", 768, 52);
  });
  if (signTex) extraTextures.push(signTex);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 });
  for (const back of [true, false]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(spanHalf * 1.8, beamH * 0.92), signMat);
    sign.position.set(0, clearH + beamH * 0.5, back ? -0.84 : 0.84);
    if (back) sign.rotation.y = Math.PI;
    gantry.add(sign);
  }
  gantry.traverse((o) => { o.castShadow = true; });
  const flatFwd = new THREE.Vector3(f0.tangent[0], 0, f0.tangent[2]).normalize();
  const flatLeft = new THREE.Vector3().crossVectors(WORLD_UP, flatFwd).normalize();
  gantry.position.set(f0.pos[0], f0.pos[1], f0.pos[2]).addScaledVector(flatLeft, (legL - legR) / 2); // both legs right behind their barrier
  gantry.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(flatLeft, WORLD_UP, flatFwd));
  sf.add(gantry);
  return sf;
}

function buildPitLaneLayer(fine: BuiltCircuit3D, sides: [left: TracksideSide, right: TracksideSide], uniforms: SurfaceUniforms): THREE.Group {
  const pit = new THREE.Group();
  pit.name = "PitLaneLayer";
  const { frames, pitLanePoints: raw, trackHalfWidthM: hw } = fine, m = frames.length, halfW = 2.7, railW = 0.16, stepM = 4;
  if (raw.length < 3) return pit;
  /** Nearest frame to a point and metres to its right. */
  const locate = (x: number, z: number) => {
    let i = 0, best = Infinity;
    for (let k = 0; k < m; k++) { const d = (frames[k].pos[0] - x) ** 2 + (frames[k].pos[2] - z) ** 2; if (d < best) { best = d; i = k; } }
    const f = frames[i];
    return { i, f, lat: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
  };
  const side = raw.reduce((sum, p) => sum + locate(p[0], p[2]).lat, 0) < 0 ? -1 : 1, path: Array<[x: number, z: number]> = [];
  for (let k = 1; k < raw.length; k++) {
    const a = raw[k - 1], b = raw[k], parts = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / stepM));
    for (let q = k > 1 ? 1 : 0; q <= parts; q++) path.push([a[0] + ((b[0] - a[0]) * q) / parts, a[2] + ((b[2] - a[2]) * q) / parts]);
  }
  // The trace wanders over the road by a few metres: the lane stays beside it, and only its two ends taper into its edge
  const n = path.length, line = path.map(([x, z], i): [number, number] => {
    const { f, lat } = locate(x, z), beside = (hw + halfW + railW) * clamp((Math.min(i, n - 1 - i) * stepM) / 40, 0, 1), move = Math.max(lat * side, beside) * side - lat;
    return [x + f.right[0] * move, z + f.right[2] * move];
  });

  const lanePos = new Float32Array(n * 6), laneIdx: number[] = [], railPos = new Float32Array(n * 12), railIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)], c = line[i], b = line[Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / len, rz = (b[0] - a[0]) / len;
    [-halfW - railW, -halfW, halfW, halfW + railW].forEach((off, k) => {
      const at = locate(c[0] + rx * off, c[1] + rz * off), lat = Math.max(at.lat * side, hw + 0.05) * side, f = at.f;
      const x = c[0] + rx * off + f.right[0] * (lat - at.lat), z = c[1] + rz * off + f.right[2] * (lat - at.lat);
      // Height of the verge there: between the cross-sections before and after the point
      const ahead = (q: SplineFrame3D) => (x - q.pos[0]) * f.tangent[0] + (z - q.pos[2]) * f.tangent[2], next = frames[(at.i + (ahead(f) < 0 ? m - 1 : 1)) % m], t = Math.abs(ahead(f)) / (Math.abs(ahead(f)) + Math.abs(ahead(next)) || 1);
      const y = f.pos[1] + (next.pos[1] - f.pos[1]) * t + bankRise(f.bank, lat, hw, Math.max(6, sides[side < 0 ? 0 : 1].edge[at.i] - hw));
      railPos.set([x, y + 0.02, z], (i * 4 + k) * 3);
      if (k === 1 || k === 2) lanePos.set([x, y, z], (i * 2 + k - 1) * 3);
    });
    const l = i * 2, r = i * 4;
    if (i < n - 1) {
      laneIdx.push(l, l + 1, l + 3, l, l + 3, l + 2);
      railIdx.push(r, r + 1, r + 5, r, r + 5, r + 4, r + 2, r + 3, r + 7, r + 2, r + 7, r + 6);
    }
  }
  for (const [pos, idx, key, glsl, offset] of [
    [lanePos, laneIdx, "pit-lane", "vec4 q = texture2D(tNoise, vWPos.xz / 41.0); col = ROAD * (0.55 + 0.9 * texture2D(tAsphalt, vWPos.xz / 2.3).r) * (0.82 + 0.3 * q.r) * (0.9 + 0.2 * q.b);", -1],
    [railPos, railIdx, "pit-line", "col = vec3(0.56, 0.548, 0.52) * (0.7 + 0.5 * texture2D(tNoise, vWPos.xz / 9.0).g); rough = 0.86;", -2],
  ] as const) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex([...idx]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, surfaceMaterial(key, uniforms, [], glsl, [], { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset }));
    mesh.receiveShadow = true;
    pit.add(mesh);
  }
  return pit;
}

function buildStraightZonesLayer(circuit: BuiltCircuit3D, uTime: { value: number }): THREE.Group {
  const zonesGroup = new THREE.Group();
  zonesGroup.name = "StraightModeZonesLayer";
  if (circuit.straightZones.length === 0) return zonesGroup;

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime, uCyan: { value: C("#06b6d4") }, uEmerald: { value: C("#10b981") } },
    vertexShader: /* glsl */ `
      attribute float aZoneMeters; varying vec2 vUv; varying float vMeters;
      void main() { vUv = uv; vMeters = aZoneMeters; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float; uniform float uTime; uniform vec3 uCyan, uEmerald; varying vec2 vUv; varying float vMeters;
      void main() {
        float endFade = smoothstep(0.0, 0.05, vUv.x) * (1.0 - smoothstep(0.95, 1.0, vUv.x));
        float lat = abs(vUv.y - 0.5) * 2.0, edgeSoft = 1.0 - smoothstep(0.84, 1.0, lat);
        float cCoord = (vMeters - uTime * 28.0) / 16.0 + lat * 0.52, fw = clamp(fwidth(cCoord), 0.015, 0.16);
        float chev = smoothstep(0.08 - fw, 0.08 + fw, fract(cCoord)) * (1.0 - smoothstep(0.32 - fw, 0.32 + fw, fract(cCoord)));
        float pin = smoothstep(0.84, 0.92, lat) * (1.0 - smoothstep(0.95, 1.0, lat));
        float alpha = (0.18 + max(chev * 0.92, pin * 0.72) * 0.82) * 0.42 * endFade * edgeSoft;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(mix(uCyan, uEmerald, clamp(vUv.x * 0.7 + lat * 0.3, 0.0, 1.0)), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  });

  const halfW = circuit.trackHalfWidthM * 0.56;
  for (const zone of circuit.straightZones) {
    const geo = createStraightZoneGeo(circuit, zone, halfW);
    if (geo) { const m = new THREE.Mesh(geo, mat); m.renderOrder = 3; zonesGroup.add(m); }
  }
  return zonesGroup;
}

function createStraightZoneGeo(circuit: BuiltCircuit3D, zone: StraightZone3D, halfW: number): THREE.BufferGeometry | null {
  const s = wrap01(zone.startProgress), e = wrap01(zone.endProgress), span = e >= s ? e - s : 1.0 - s + e;
  if (span < 0.005) return null;
  const steps = Math.max(14, Math.round(span * circuit.frames.length * 1.1)), cols = steps + 1;
  const pos = new Float32Array(cols * 6), uv = new Float32Array(cols * 4), meters = new Float32Array(cols * 2), idx: number[] = [];
  const lenM = Math.max(40, span * circuit.totalLengthM);
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps, f = sampleFrame(circuit.frames, wrap01(s + frac * span)), vL = i * 2, vR = vL + 1;
    for (let k = 0; k < 3; k++) {
      pos[vL * 3 + k] = f.pos[k] - f.right[k] * halfW + f.up[k] * 0.06;
      pos[vR * 3 + k] = f.pos[k] + f.right[k] * halfW + f.up[k] * 0.06;
    }
    uv[vL * 2] = frac; uv[vL * 2 + 1] = 0; uv[vR * 2] = frac; uv[vR * 2 + 1] = 1;
    meters[vL] = frac * lenM; meters[vR] = frac * lenM;
    if (i < steps) idx.push(vL, vR, vR + 2, vL, vR + 2, vL + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aZoneMeters", new THREE.BufferAttribute(meters, 1));
  geo.setIndex(idx);
  return geo;
}

function buildRacingLineMesh(circuit: BuiltCircuit3D, uTime: { value: number }): THREE.Mesh {
  const { frames, trackHalfWidthM: hw } = circuit, n = frames.length;
  let minSpd = Number.POSITIVE_INFINITY, maxSpd = Number.NEGATIVE_INFINITY;
  for (const f of frames) { if (f.speedHintKph < minSpd) minSpd = f.speedHintKph; if (f.speedHintKph > maxSpd) maxSpd = f.speedHintKph; }
  const range = Math.max(60, maxSpd - minSpd);
  const cFast = C("#10b981"), cMid = C("#f59e0b"), cBrake = C("#ef4444"), tmp = new THREE.Color();

  const geo = extrudeClosedRibbon(circuit, 0.08, (fi) => {
    const shift = clamp(-frames[fi].curvature * 120.0, -hw * 0.35, hw * 0.35);
    return [shift - 0.19, shift + 0.19];
  });
  const aCol = new Float32Array((n + 1) * 6);
  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], fNext = frames[(fi + 2) % n];
    const t = clamp((f.speedHintKph - minSpd) / range - clamp((f.speedHintKph - fNext.speedHintKph) / 55, 0, 0.55), 0, 1);
    if (t < 0.5) tmp.copy(cBrake).lerp(cMid, t * 2); else tmp.copy(cMid).lerp(cFast, (t - 0.5) * 2);
    aCol.set([tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b], i * 6);
  }
  geo.setAttribute("aColor", new THREE.BufferAttribute(aCol, 3));

  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: /* glsl */ `
      attribute vec3 aColor; attribute float aArcMeters; varying vec2 vUv; varying vec3 vColor; varying float vArc;
      void main() { vUv = uv; vColor = aColor; vArc = aArcMeters; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float; uniform float uTime; varying vec2 vUv; varying vec3 vColor; varying float vArc;
      void main() {
        float edge = 1.0 - smoothstep(0.68, 1.0, abs(vUv.y - 0.5) * 2.0);
        gl_FragColor = vec4(vColor * (0.88 + 0.12 * sin(vArc * 0.25 - uTime * 4.5)), 0.72 * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  }));
  mesh.name = "SpeedRacingLine";
  mesh.renderOrder = 4;
  return mesh;
}
