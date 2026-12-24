import * as THREE from "three";
import type { BuiltCircuit3D, NightFlightLayers, SplineFrame3D, StraightZone3D } from "./nightflight-types";
import type { Scenery } from "./nightflight-scenery";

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
  kerb: Float32Array; // 0..1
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
    const outward = new Float32Array(n), inward = new Float32Array(n);
    frames.forEach((f, i) => {
      outward[i] = clamp((f.curvature * side) / 0.011, 0, 1);
      inward[i] = clamp((-f.curvature * side - 0.0035) / 0.002, 0, 1);
    });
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
    for (let i = 0; i < n; i++) if (w[i] < hw + 0.95) { gap[i] = 1; w[i] = Math.max(w[i], hw + 0.2); }
    dropShortRuns(gap.map((g) => 1 - g), 18 / step).forEach((v, i) => { gap[i] = 1 - v; });
    const e = smooth(smooth(edge, 2, "min"), 2);
    for (let i = 0; i < n; i++) e[i] = Math.max(Math.min(e[i], foldLimit(frames, i, side < 0 ? 0 : 1)), hw + 0.3);
    const trackside: TracksideSide = {
      wall: w, edge: e, gap, runoff: smooth(runoff, 3),
      kerb: smooth(smooth(inward.map((v, i) => Math.max(v, runoff[i] > 0.8 ? 1 : 0)), 2, "max"), 2),
      pit: smooth(pitNear.map((v) => (v > 0 ? 1 : 0)), 3),
    };
    // A tunnel brings its own walls at one steady width; the barriers outside close in on it over the last 20 m
    const tunnel = circuit.tunnel;
    if (tunnel) for (let i = 0; i < n; i++) {
      const m = Math.min(frames[i].progress - tunnel[0], tunnel[1] - frames[i].progress) * len, t = clamp(1 + m / 20, 0, 1), k = t * t * (3 - 2 * t);
      w[i] += (hw + TUNNEL_VERGE_M - w[i]) * k; e[i] += (hw + TUNNEL_VERGE_M + 0.3 - e[i]) * k;
      if (m > 0) gap[i] = 1;
      trackside.runoff[i] *= 1 - k; trackside.kerb[i] *= 1 - k;
    }
    return trackside;
  };
  return [build(-1), build(1)];
}

// Ground colours are world-space so the verge ribbon and the terrain mesh meet without a seam.
export const GLSL_GROUND = /* glsl */ `
uniform sampler2D tGround, tAsphalt, tGravel;
uniform vec3 uGroundA, uGroundB, uGravelCol, uKerbB;
vec3 groundAlbedo(vec2 p, float dist, out float bump) {
  float near = texture2D(tGround, p / 3.1).r, far = texture2D(tGround, p.yx / 19.0 + 0.37).r;
  float d = mix(near * 0.65 + far * 0.35, far, smoothstep(30.0, 260.0, dist));
  float m = fbm2(p * 0.016) * 0.6 + fbm2(p * 0.12 + 7.0) * 0.4;
  bump = near * 0.05 * (1.0 - smoothstep(20.0, 90.0, dist));
  return mix(uGroundA, uGroundB, smoothstep(0.3, 0.7, m)) * (0.45 + 1.1 * d);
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
      .replace("#include <common>", `#include <common>\n${vary}\nvarying vec3 vWPos;\n${floats.map((f) => `uniform float ${f};`).join("\n")}\n${GLSL_NOISE}\n${GLSL_GROUND}`)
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
function foldLimit(frames: SplineFrame3D[], i: number, side: 0 | 1): number {
  const n = frames.length;
  let limit = Infinity;
  for (let k = i + n - 5; k <= i + n + 5; k++) {
    const a = frames[(k + n - 2) % n], b = frames[(k + 2) % n], right = a.tangent[0] * b.tangent[2] - a.tangent[2] * b.tangent[0];
    if (right * (side ? 1 : -1) > 0.01) limit = Math.min(limit, (0.92 * Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2])) / Math.abs(right));
  }
  return limit;
}

function extrudeClosedRibbon(
  circuit: BuiltCircuit3D,
  yOffset: number,
  getSpan: (fi: number) => [number, number],
  fall = 0,
): THREE.BufferGeometry {
  const { frames, totalLengthM } = circuit, n = frames.length, cols = n + 1;
  const pos = new Float32Array(cols * 6), norm = new Float32Array(cols * 6), uv = new Float32Array(cols * 4);
  const aLat = new Float32Array(cols * 2), aCurv = new Float32Array(cols * 2), aArc = new Float32Array(cols * 2);
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], [latL, latR] = getSpan(fi), arcM = i === n ? totalLengthM : f.sMeters;
    const vL = i * 2, vR = vL + 1;
    const rL = bankRise(f.bank, latL, circuit.trackHalfWidthM, fall), rR = bankRise(f.bank, latR, circuit.trackHalfWidthM, fall), tilt = f.bank ? Math.tan(f.bank) : 0, nl = 1 / Math.hypot(1, tilt);
    for (let k = 0; k < 3; k++) {
      pos[vL * 3 + k] = f.pos[k] + f.right[k] * latL + f.up[k] * (yOffset + rL);
      pos[vR * 3 + k] = f.pos[k] + f.right[k] * latR + f.up[k] * (yOffset + rR);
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
  opts: { uvScaleM?: number; mask?: (fi: number, side: 0 | 1) => boolean; verge?: [left: TracksideSide, right: TracksideSide] } = {},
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
      const vBase = i * stride + side * pLen, limit = foldLimit(frames, fi, side);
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

export function groundUniforms(sc: Scenery, textures: THREE.Texture[]): SurfaceUniforms {
  const asphalt = detailTex("asphalt", textures), gravel = detailTex("gravel", textures);
  const ground = sc.ground === "grass" ? detailTex("grass", textures) : sc.ground === "desert" ? gravel : asphalt;
  return {
    tGround: { value: ground }, tAsphalt: { value: asphalt }, tGravel: { value: gravel },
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
  const metrics = computeCircuitMetrics(circuit);
  const extraTextures: THREE.Texture[] = [], uTime = { value: 0 };
  const uniforms: SurfaceUniforms = {
    ...groundUniforms(sc, extraTextures), uHalf: { value: hw },
    uStreet: { value: sc.street ? 1 : 0 }, uMow: { value: sc.ground === "grass" ? 1 : 0 },
    uKerbB: { value: sc.kerb ? C(sc.kerb) : new THREE.Color(0.72, 0.72, 0.72) },
  };

  // A. Verge: kerbs, run-off tarmac, gravel traps and mown grass, one ribbon per side
  const vergeMat = surfaceMaterial("verge", uniforms, ["aLatMeters", "aArcMeters", "aRunoff", "aKerb", "aPit"], /* glsl */ `
    float e = abs(v_aLatMeters) - uHalf, fw = max(fwidth(e), 0.01);
    vec2 p = vWPos.xz;
    col = groundAlbedo(p, dist, bump);
    float mow = smoothstep(-0.12, 0.12, sin(v_aArcMeters * 0.42)) * 2.0 - 1.0;
    col *= 1.0 + mow * 0.07 * uMow;

    float asph = texture2D(tAsphalt, p / 2.7).r;
    vec3 tarmac = vec3(0.105, 0.108, 0.115) * (0.6 + 0.8 * asph) * mix(0.86, 1.12, fbm2(p * 0.09));
    float wob = (fbm2(p * 0.22) - 0.5) * 1.6;
    float isTarmac = max(uStreet, 1.0 - smoothstep(0.5, 0.75 + fw, e + wob * 0.12));
    float runTarmac = smoothstep(0.22, 0.34, v_aRunoff) * (1.0 - smoothstep(6.0 - fw, 6.2 + fw, e));
    isTarmac = max(isTarmac, max(runTarmac, smoothstep(0.4, 0.6, v_aPit) * smoothstep(5.0, 5.6, e)));
    col = mix(col, tarmac, isTarmac);
    bump = mix(bump, asph * 0.006, isTarmac);

    float grav = (1.0 - uStreet) * smoothstep(0.34, 0.42, v_aRunoff) * smoothstep(6.1 - fw, 6.3 + fw, e + wob * 0.15) * (1.0 - smoothstep(0.3, 0.6, v_aPit));
    float gt = texture2D(tGravel, p / 2.2).r;
    col = mix(col, uGravelCol * (0.45 + 1.1 * mix(gt, texture2D(tGravel, p / 13.0).r, smoothstep(25.0, 160.0, dist))), grav);
    bump = mix(bump, gt * 0.05 * (1.0 - smoothstep(20.0, 90.0, dist)), grav);

    // Kerb: 1.25 m red/white sawtooth, astroturf strip behind it
    float kerbOn = smoothstep(0.45, 0.5, v_aKerb);
    float turf = kerbOn * smoothstep(1.2, 1.25 + fw, e) * (1.0 - smoothstep(2.5, 2.55 + fw, e)) * (1.0 - uStreet);
    col = mix(col, vec3(0.03, 0.17, 0.06) * (0.6 + 0.8 * asph), turf);
    float kerb = kerbOn * (1.0 - smoothstep(1.22 - fw, 1.22 + fw, e));
    float ph = fract(v_aArcMeters / 2.6), kw = clamp(fwidth(v_aArcMeters / 2.6), 0.005, 0.5);
    float red = smoothstep(0.0, kw, ph) * (1.0 - smoothstep(0.5 - kw, 0.5, ph));
    vec3 kerbCol = mix(uKerbB, vec3(0.56, 0.018, 0.02), mix(red, 0.5, smoothstep(0.35, 0.5, kw)));
    col = mix(col, kerbCol * (0.8 + 0.4 * asph), kerb);
    bump = mix(bump, abs(fract(v_aArcMeters / 0.65) - 0.5) * 0.05 * (1.0 - smoothstep(20.0, 60.0, dist)), kerb);
    rough = mix(0.97, 0.7, kerb);
  `, ["uHalf", "uStreet", "uMow"], { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  sides.forEach((s, k) => {
    const geo = extrudeClosedRibbon(fine, -0.02, (fi) => (k === 0 ? [-s.edge[fi], -hw + 0.05] : [hw - 0.05, s.edge[fi]]), 6);
    for (const [name, src] of [["aRunoff", s.runoff], ["aKerb", s.kerb], ["aPit", s.pit]] as const) {
      const a = new Float32Array((n + 1) * 2);
      for (let i = 0; i <= n; i++) a[i * 2] = a[i * 2 + 1] = src[i % n];
      geo.setAttribute(name, new THREE.BufferAttribute(a, 1));
    }
    const mesh = new THREE.Mesh(geo, vergeMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  // Raised kerbs on the inside of corners: a 5 cm wedge with the same red/white sawtooth (the verge paints it flat beneath)
  const kerbRun = ([0, 1] as const).map((side) => dropShortRuns(Uint8Array.from(sides[side].kerb, (v) => +(v > 0.5)), 16 / (fine.totalLengthM / n)));
  const flatHw = new Float32Array(n).fill(hw);
  const kerbMesh = new THREE.Mesh(
    extrudeDualWallProfile(fine, { left: flatHw, right: flatHw }, [[-0.02, 0.01, 0], [0.14, 0.048, 0.2], [1.08, 0.056, 0.8], [1.25, 0.01, 1]], { uvScaleM: 4, verge: sides, mask: (fi, side) => kerbRun[side][fi] === 1 }),
    surfaceMaterial("kerb", uniforms, ["aArcMeters"], /* glsl */ `
      float ph = fract(v_aArcMeters / 2.6), kw = clamp(fwidth(v_aArcMeters / 2.6), 0.005, 0.5);
      float red = smoothstep(0.0, kw, ph) * (1.0 - smoothstep(0.5 - kw, 0.5, ph));
      float asph = texture2D(tAsphalt, vWPos.xz / 2.7).r;
      col = mix(uKerbB, vec3(0.56, 0.018, 0.02), mix(red, 0.5, smoothstep(0.35, 0.5, kw))) * (0.72 + 0.4 * asph) * mix(0.82, 1.0, fbm2(vWPos.xz * 0.4));
      rough = 0.72;
    `, [], { side: THREE.DoubleSide }),
  );
  kerbMesh.receiveShadow = true;
  group.add(kerbMesh);

  // B. Racing surface: aggregate, rubbered line, repairs and skid marks, white track limits
  const asphaltGeo = extrudeClosedRibbon(fine, 0, () => [-hw, hw]);
  // Heavy braking zones from the lap's speed: where it sheds 25 to 60+ km/h over the next ~40 m
  const brakeAt = Float32Array.from(frames, (f, i) => {
    const ahead = Math.max(2, Math.round(40 / (fine.totalLengthM / n)));
    return clamp((f.speedHintKph - frames[(i + ahead) % n].speedHintKph - 25) / 35, 0, 1);
  });
  const brakeSmooth = Float32Array.from(brakeAt, (_, i) => { let a = 0; for (let d = -3; d <= 3; d++) a += brakeAt[(i + d + n) % n]; return a / 7; });
  const aBrake = new Float32Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) aBrake[i * 2] = aBrake[i * 2 + 1] = brakeSmooth[i % n];
  asphaltGeo.setAttribute("aBrake", new THREE.BufferAttribute(aBrake, 1));
  const asphaltMesh = new THREE.Mesh(
    asphaltGeo,
    surfaceMaterial("asphalt", uniforms, ["aLatMeters", "aArcMeters", "aCurvature", "aBrake"], /* glsl */ `
      vec2 rc = vec2(v_aArcMeters, v_aLatMeters);
      float a1 = texture2D(tAsphalt, rc / 2.3).r, a2 = texture2D(tAsphalt, rc.yx / 11.0 + 0.21).r;
      float grain = mix(a1 * 0.6 + a2 * 0.4, a2 * 0.5 + 0.25, smoothstep(20.0, 160.0, dist));
      float macro = fbm2(rc * vec2(0.02, 0.35));
      float gd = v_aLatMeters - clamp(-v_aCurvature * 200.0, -uHalf * 0.55, uHalf * 0.55);
      float tyres = exp(-pow((abs(gd) - 0.85) / 0.5, 2.0));
      float rubber = clamp(exp(-pow(gd / 2.7, 2.0)) * 0.5 + tyres * 0.5 * (0.7 + 0.3 * macro), 0.0, 1.0);
      col = mix(vec3(0.118, 0.12, 0.125), vec3(0.042, 0.043, 0.047), rubber * 0.72) * (0.62 + 0.76 * grain) * mix(0.88, 1.12, macro);

      // Years of repairs: resurfaced lengths, sealed joints between them and rubber from locked wheels
      float bay = floor(v_aArcMeters / 47.0), inBay = v_aArcMeters - bay * 47.0, h1 = hash21(vec2(bay, 3.1)), h2 = hash21(vec2(bay, 8.7));
      float fa = max(fwidth(v_aArcMeters), 0.01), fl = max(fwidth(v_aLatMeters), 0.01);
      col *= mix(0.9, 1.08, h1);
      float joint = (1.0 - smoothstep(0.03, 0.06 + fa, inBay)) * step(0.4, h2) * 0.06 / (0.06 + fa);
      float pw = uHalf * (0.35 + 0.4 * h2), pl = 9.0 + 24.0 * h1, pc = (h1 - 0.5) * uHalf;
      vec2 pd = vec2(abs(inBay - 24.0) - pl * 0.5, abs(v_aLatMeters - pc) - pw * 0.5);
      float patchOn = step(0.62, hash21(vec2(bay, 5.3)));
      float inPatch = patchOn * (1.0 - smoothstep(-fa, fa, pd.x)) * (1.0 - smoothstep(-fl, fl, pd.y));
      float rim = patchOn * (1.0 - smoothstep(0.03, 0.05 + max(fa, fl), abs(max(pd.x, pd.y)))) * 0.05 / (0.05 + max(fa, fl));
      col *= 1.0 - 0.15 * inPatch;
      col *= 1.0 - max(0.5 * joint, 0.26 * rim);
      float skidAt = (h2 - 0.5) * uHalf * 0.9 + (inBay - 20.0) * (h1 - 0.5) * 0.03;
      float skid = step(0.45, hash21(vec2(bay, 1.9))) * smoothstep(3.0, 14.0, inBay) * (1.0 - smoothstep(22.0, 40.0, inBay))
        * (1.0 - smoothstep(0.1, 0.17 + fl, abs(abs(v_aLatMeters - skidAt) - 0.8))) * 0.16 / (0.16 + fl);
      col *= 1.0 - 0.38 * skid * (0.6 + 0.4 * a2);
      bump = a1 * 0.008 * (1.0 - smoothstep(10.0, 50.0, dist));
      rough = mix(0.93, 0.68, rubber);

      // Dusty, paler tarmac off the racing line; loose rubber marbles in a band near each edge; braking zones follow
      float off = smoothstep(2.5, 6.0, abs(gd)) * (1.0 - rubber);
      col = mix(col, col * 1.0 + vec3(0.03, 0.028, 0.024), off * 0.8);
      // Heavy braking: locked wheels and hot brakes polish the racing line and leave it darker
      float bz = smoothstep(0.25, 0.8, v_aBrake) * exp(-pow(gd / 3.2, 2.0));
      col *= 1.0 - 0.32 * bz * (0.7 + 0.3 * macro);
      rough = mix(rough, 0.58, bz * 0.6);
      float marble = smoothstep(uHalf - 3.2, uHalf - 1.6, abs(v_aLatMeters)) * (1.0 - smoothstep(uHalf - 0.6, uHalf - 0.3, abs(v_aLatMeters)));
      float speck = smoothstep(0.72, 0.9, a1) * (1.0 - smoothstep(25.0, 90.0, dist));
      col = mix(col, vec3(0.05, 0.05, 0.055), marble * (0.35 + 0.4 * macro) * (0.4 + speck));
      // Longitudinal paving seam between the laid lanes (fades with distance so it cannot shimmer)
      float lane = abs(fract((v_aLatMeters + uHalf) / 4.4 + 0.5) - 0.5) * 4.4;
      col *= 1.0 - 0.1 * (1.0 - smoothstep(0.02, 0.05 + fl, lane)) * (1.0 - smoothstep(30.0, 120.0, dist)) * step(0.5, h1 + 0.2);

      float fw = max(fwidth(v_aLatMeters), 0.01), lw = max(0.09, min(dist * 0.0005, 0.24));
      float line = 1.0 - smoothstep(lw - fw * 0.5, lw + fw, abs(abs(v_aLatMeters) - (uHalf - 0.22)));
      float worn = 0.62 + 0.38 * smoothstep(0.25, 0.75, fbm2(rc * vec2(0.5, 3.0) + 11.0)); // paint scuffed by tyres
      col = mix(col, vec3(0.74) * (0.75 + 0.5 * a1), line * 0.92 * worn);
    `, ["uHalf"]),
  );
  asphaltMesh.name = "AsphaltSurface";
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // C. Barriers: concrete on most street circuits, Armco elsewhere; catch fence, tyre walls and hoardings on top
  const wallOff = { left: sides[0].wall, right: sides[1].wall };
  const open = (fi: number, side: 0 | 1) => sides[side].gap[fi] === 0;
  const addWall = (
    profile: Array<[number, number, number]>, uvScaleM: number, mask: (fi: number, side: 0 | 1) => boolean,
    params: THREE.MeshStandardMaterialParameters, tex: THREE.Texture | null, shadow = true,
  ) => {
    if (tex) extraTextures.push(tex);
    const runs = ([0, 1] as const).map((side) => dropShortRuns(Uint8Array.from(frames, (_, fi) => +mask(fi, side)), 18 / (fine.totalLengthM / n)));
    const mesh = new THREE.Mesh(
      extrudeDualWallProfile(fine, wallOff, profile, { uvScaleM, verge: sides, mask: (fi, side) => runs[side][fi] === 1 }),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, flatShading: true, side: THREE.DoubleSide, ...params }),
    );
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const wallH = sc.street ? 1.05 : 0.95;
  if (sc.street && !sc.armco) {
    addWall([[0, -0.1, 0], [0.12, 0.3, 0.3], [0.2, wallH, 1], [0.5, wallH, 1], [0.6, -0.1, 0]], 4, open, {}, makeCanvasTex(256, 64, (ctx) => {
      ctx.fillStyle = "#c9c6bf"; ctx.fillRect(0, 0, 256, 64);
      for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(${i % 2 ? "70,66,60" : "240,238,232"},.07)`; ctx.fillRect(Math.random() * 256, Math.random() * 64, 3 + Math.random() * 26, 1 + Math.random() * 5); }
      ctx.fillStyle = "rgba(60,58,54,.55)"; ctx.fillRect(0, 0, 3, 64);
      ctx.fillStyle = "rgba(40,38,36,.25)"; ctx.fillRect(0, 52, 256, 12);
    }, true));
  } else {
    addWall([[0, 0.12, 0], [0, wallH, 1]], 4, open, { metalness: 0.55, roughness: 0.45 }, makeCanvasTex(256, 64, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      for (let b = 0; b < 3; b++) {
        g.addColorStop(b / 3, "#7d858d"); g.addColorStop(b / 3 + 0.08, "#eef1f4"); g.addColorStop(b / 3 + 0.17, "#8b939b");
        g.addColorStop(b / 3 + 0.25, "#dfe4e8"); g.addColorStop(b / 3 + 0.325, "#4d545b");
      }
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = "rgba(50,56,62,.7)"; ctx.fillRect(0, 0, 4, 64); ctx.fillRect(128, 0, 3, 64);
    }, true));
  }

  const fenceTex = makeCanvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(120,128,136,.55)"; ctx.lineWidth = 1.4;
    for (let i = -256; i < 512; i += 14) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.moveTo(i + 256, 0); ctx.lineTo(i, 256); ctx.stroke();
    }
    ctx.fillStyle = "rgba(150,157,164,.9)"; for (let y = 4; y < 256; y += 50) ctx.fillRect(0, y, 256, 2.5);
    ctx.fillStyle = "#6d757d"; ctx.fillRect(0, 0, 7, 256);
  }, true);
  const fence = addWall([[0.3, wallH - 0.1, 0], [0.3, 3.7, 0.86], [-0.15, 4.3, 1]], 4, open, { transparent: true, depthWrite: false, metalness: 0.3 }, fenceTex, false);
  fence.renderOrder = 2;

  const tyreMask = (fi: number, side: 0 | 1) => open(fi, side) && sides[side].runoff[fi] > (sc.street ? 0.97 : 0.8);
  addWall([[-1.15, -0.1, 0], [-1.15, 1.0, 1], [-0.12, 1.0, 1], [-0.12, -0.1, 0]], 3.2, tyreMask, {}, makeCanvasTex(256, 96, (ctx) => {
    ctx.fillStyle = "#17181a"; ctx.fillRect(0, 0, 256, 96);
    for (let x = 0; x < 256; x += 32) {
      for (let y = 0; y < 96; y += 16) {
        ctx.fillStyle = "#26282b"; ctx.beginPath(); ctx.ellipse(x + 16, y + 8, 15, 6.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = "#3a3d41"; ctx.fillRect(x + 5, y + 4, 22, 1.5);
      }
    }
    // Conveyor belt that holds the stacks together
    ctx.fillStyle = "#b9bcbd"; ctx.fillRect(0, 34, 256, 26); ctx.fillStyle = "rgba(20,22,24,.5)"; ctx.fillRect(0, 34, 3, 26); ctx.fillRect(0, 57, 256, 3);
  }, true));

  // Hoardings in 48 m blocks along the faster parts
  const boardMask = (fi: number, side: 0 | 1) => open(fi, side) && !tyreMask(fi, side) && sides[side].pit[fi] < 0.1
    && Math.floor(frames[fi].sMeters / 48 + side * 2) % (sc.street ? 2 : 3) === 0;
  addWall([[-0.08, 0.08, 0], [-0.08, 1.12, 1]], 40, boardMask, { roughness: 0.55 }, makeHoardingTex());

  // D. Start/finish, pit lane and the toggleable data layers
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.5, metalness: 0.35 });
  const pitLaneGroup = buildPitLaneLayer(fine, sides);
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

/** Eight 5 m boards. Our own names only: no real sponsor marks. */
export function makeHoardingTex(): THREE.CanvasTexture | null {
  return makeCanvasTex(4096, 128, (ctx) => {
    const boards: Array<[string, string, string]> = [
      ["SLIPSTREAM", "#e10600", "#fff"], ["TELEMETRY LAB", "#f4f5f6", "#101214"], ["NIGHT FLIGHT", "#0b1e4a", "#fff"], ["SLIPSTREAM", "#f4f5f6", "#e10600"],
      ["PIT WALL", "#00665e", "#fff"], ["WORLD ATLAS", "#ffc906", "#101214"], ["SLIPSTREAM", "#101214", "#fff"], ["ERA COMPARE", "#e9eef4", "#0b1e4a"],
    ];
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "italic 800 74px 'Chakra Petch', Arial, sans-serif";
    boards.forEach(([text, bg, fg], i) => {
      ctx.fillStyle = bg; ctx.fillRect(i * 512, 0, 512, 128);
      ctx.fillStyle = fg; ctx.fillText(text, i * 512 + 256, 68, 460);
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(i * 512, 0, 3, 128);
    });
  }, true);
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
  const f0 = circuit.frames[0], hw = circuit.trackHalfWidthM;
  // frame.right is the driver's right (tangent x up), so a proper rotation needs its negative as +X
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...f0.right).negate(), new THREE.Vector3(...f0.up), new THREE.Vector3(...f0.tangent),
  );

  const checkerTex = makeCanvasTex(256, 64, (ctx) => {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 16; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#dde2ea" : "#11151d";
        ctx.fillRect(c * 16, r * 16, 16, 16);
      }
    }
  });
  if (checkerTex) extraTextures.push(checkerTex);
  const stripMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(hw * 1.92, 2.6).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0xb4b4b4, map: checkerTex ?? undefined, roughness: 0.85, // worn road paint: a purer white sets off the bloom under floodlights
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  stripMesh.position.set(f0.pos[0] + f0.up[0] * 0.024, f0.pos[1] + f0.up[1] * 0.024, f0.pos[2] + f0.up[2] * 0.024);
  stripMesh.quaternion.setFromRotationMatrix(basis);
  sf.add(stripMesh);

  // Staggered white starting grid boxes behind S/F line
  const gridParts: THREE.BufferGeometry[] = [], totalLen = Math.max(200, circuit.totalLengthM);
  for (let slot = 0; slot < 10; slot++) {
    const fs = sampleFrame(circuit.frames, wrap01(1.0 - (11.0 + slot * 4.4) / totalLen));
    const lat = (slot % 2 === 0 ? -1 : 1) * Math.min(2.75, hw * 0.42);
    const fwd = new THREE.Vector3(...fs.tangent), sr = new THREE.Vector3(...fs.right).addScaledVector(new THREE.Vector3(...fs.up), Math.tan(fs.bank ?? 0)), at = new THREE.Vector3(...fs.pos).addScaledVector(sr, lat);
    const su = new THREE.Vector3().crossVectors(sr.normalize(), fwd), m = new THREE.Matrix4().makeBasis(sr.clone().negate(), su, fwd).setPosition(at.addScaledVector(su, 0.022));
    for (const part of [makeBox(2.25, 0.012, 0.14, 0, 0, 1.6), makeBox(0.14, 0.012, 2.1, -1.055, 0, 0.56), makeBox(0.14, 0.012, 2.1, 1.055, 0, 0.56)]) {
      part.applyMatrix4(m); gridParts.push(part);
    }
  }
  sf.add(new THREE.Mesh(mergeGeometries(gridParts), new THREE.MeshStandardMaterial({
    color: 0xb4b8be, roughness: 0.85, transparent: true, opacity: 0.82,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })));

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

function buildPitLaneLayer(fine: BuiltCircuit3D, sides: [left: TracksideSide, right: TracksideSide]): THREE.Group {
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
  for (const [pos, idx, color, offset] of [[lanePos, laneIdx, 0x4c4f54, -1], [railPos, railIdx, 0xe8eaec, -2]] as const) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex([...idx]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset }));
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
