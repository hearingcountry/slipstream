import * as THREE from "three";
import {
  SECTOR_NEON_HEX,
  type BuiltCircuit3D,
  type NightFlightAtmosphere,
  type NightFlightLayers,
  type SplineFrame3D,
  type StraightZone3D,
} from "./nightflight-types";

// ============================================================================
// Public Return Interfaces
// ============================================================================

export interface BuiltTrackMeshes {
  group: THREE.Group;
  updateUniforms: (elapsedSec: number, atmosphere: NightFlightAtmosphere) => void;
  setLayers: (layers: NightFlightLayers) => void;
  dispose: () => void;
}

export interface BuiltNightEnvironment {
  group: THREE.Group;
  architectureGroup: THREE.Group;
  applyAtmosphere: (atmosphere: NightFlightAtmosphere) => void;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

// ============================================================================
// Atmosphere Palettes (THREE.Color converts sRGB hex -> Linear working space)
// ============================================================================

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const C = (hex: string) => new THREE.Color(hex);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

const SECTOR_COLORS: Record<1 | 2 | 3, THREE.Color> = {
  1: C(SECTOR_NEON_HEX[1]),
  2: C(SECTOR_NEON_HEX[2]),
  3: C(SECTOR_NEON_HEX[3]),
};

const TRACK_PALETTES = {
  midnight: {
    apron: C("#0c0f15"), apronStripe: C("#182030"), apronOuter: C("#07090e"),
    asphalt: C("#212734"), groove: C("#141821"), lineWhite: C("#d4d8e2"),
    kerbRed: C("#dc2626"), kerbWhite: C("#f1f5f9"),
    sunDir: V(240, 460, 200), sunColor: C("#dde8fc"), skyFill: C("#6b82ab"), gndFill: C("#101520"),
    wetSheen: 0.24, barrierHex: 0x222833, skirtHex: 0x0a0d13, gantryHex: 0x171c25, ledGain: 1.08,
  },
  dusk: {
    apron: C("#14171f"), apronStripe: C("#282430"), apronOuter: C("#0b0b12"),
    asphalt: C("#262933"), groove: C("#171921"), lineWhite: C("#dcd8d2"),
    kerbRed: C("#dc2626"), kerbWhite: C("#f1f5f9"),
    sunDir: V(360, 220, 260), sunColor: C("#ffc994"), skyFill: C("#735e86"), gndFill: C("#1c1722"),
    wetSheen: 0.2, barrierHex: 0x2a2e38, skirtHex: 0x11121a, gantryHex: 0x1d202b, ledGain: 1.04,
  },
  daylight: {
    apron: C("#242a35"), apronStripe: C("#364050"), apronOuter: C("#2f3744"),
    asphalt: C("#191e27"), groove: C("#11151c"), lineWhite: C("#dce1ea"),
    kerbRed: C("#dc2626"), kerbWhite: C("#eef2f6"),
    sunDir: V(260, 520, 220), sunColor: C("#fff5e6"), skyFill: C("#95bce3"), gndFill: C("#2a323e"),
    wetSheen: 0.09, barrierHex: 0x485261, skirtHex: 0x1e2530, gantryHex: 0x252d38, ledGain: 0.96,
  },
} satisfies Record<NightFlightAtmosphere, Record<string, THREE.Color | THREE.Vector3 | number>>;

const ENV_PALETTES = {
  midnight: {
    floorCenter: C("#12151c"), floorMid: C("#080a0f"), floorEdge: C("#030407"), floorHaze: C("#070b14"),
    ringColor: C("#94a3b8"), ringOpacity: 0.025, gridOpacity: 0.015,
    skyZenith: C("#02040a"), skyMid: C("#050914"), skyHorizon: C("#0a101d"), skyBelow: C("#030407"),
    sunDir: V(240, 460, 200), sunGlow: C("#1e293b"), sunStrength: 0.0, starStrength: 0.78,
    standHex: 0x1a1f29, canopyEmissive: 0xfde68a, canopyInt: 0.92,
    mastHex: 0x222834, lampHex: 0xfff7e6, lampEmissive: 0xfff3d6, lampInt: 1.0, gantryHex: 0x181d27,
  },
  dusk: {
    floorCenter: C("#1a171c"), floorMid: C("#0d0c12"), floorEdge: C("#050509"), floorHaze: C("#1b131d"),
    ringColor: C("#e0b27c"), ringOpacity: 0.025, gridOpacity: 0.015,
    skyZenith: C("#0a1228"), skyMid: C("#331d38"), skyHorizon: C("#b85d38"), skyBelow: C("#050509"),
    sunDir: V(360, 58, 260), sunGlow: C("#f59e56"), sunStrength: 0.62, starStrength: 0.32,
    standHex: 0x23242f, canopyEmissive: 0xfed7aa, canopyInt: 0.88,
    mastHex: 0x292b36, lampHex: 0xffe8c8, lampEmissive: 0xffdeb0, lampInt: 1.0, gantryHex: 0x1e202b,
  },
  daylight: {
    floorCenter: C("#252c36"), floorMid: C("#1d242e"), floorEdge: C("#171d26"), floorHaze: C("#6892bc"),
    ringColor: C("#cbd5e1"), ringOpacity: 0.022, gridOpacity: 0.015,
    skyZenith: C("#2252a3"), skyMid: C("#5689ce"), skyHorizon: C("#8db8e2"), skyBelow: C("#171d26"),
    sunDir: V(260, 340, 220), sunGlow: C("#fff6e3"), sunStrength: 0.42, starStrength: 0.0,
    standHex: 0x363e4c, canopyEmissive: 0xdbeafe, canopyInt: 0.14,
    mastHex: 0x4b5563, lampHex: 0x94a3b8, lampEmissive: 0x000000, lampInt: 0.0, gantryHex: 0x2a323f,
  },
} satisfies Record<NightFlightAtmosphere, Record<string, THREE.Color | THREE.Vector3 | number>>;

// ============================================================================
// Shared Math, Procedural Textures, Geometry Extruders & Disposal Helpers
// ============================================================================

const wrap01 = (u: number): number => ((u % 1) + 1) % 1;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const GLSL_NOISE = /* glsl */ `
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

function computeCircuitMetrics(circuit: BuiltCircuit3D) {
  const cx = (circuit.bounds.minX + circuit.bounds.maxX) * 0.5;
  const cz = (circuit.bounds.minZ + circuit.bounds.maxZ) * 0.5;
  let minY = Number.POSITIVE_INFINITY;
  for (const f of circuit.frames) if (f.pos[1] < minY) minY = f.pos[1];
  return { cx, cz, minY: Number.isFinite(minY) ? minY : 0, radius: Math.max(120, circuit.bounds.radius || 320) };
}

function sampleFrame(frames: SplineFrame3D[], progress: number): SplineFrame3D {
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
  };
}

function computeSmoothSectorColors(frames: SplineFrame3D[]): THREE.Color[] {
  const n = frames.length;
  return frames.map((_, i) => {
    const a = SECTOR_COLORS[frames[(i - 1 + n) % n].sector];
    const b = SECTOR_COLORS[frames[i].sector];
    const c = SECTOR_COLORS[frames[(i + 1) % n].sector];
    return new THREE.Color(a.r * 0.18 + b.r * 0.64 + c.r * 0.18, a.g * 0.18 + b.g * 0.64 + c.g * 0.18, a.b * 0.18 + b.b * 0.64 + c.b * 0.18);
  });
}

function computeSafeSideOffsets(frames: SplineFrame3D[], hw: number, extra: number, minExtra: number) {
  const n = frames.length, rawL = new Float32Array(n), rawR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = frames[i].curvature;
    rawL[i] = k > 0.018 ? clamp(0.84 / k, hw + minExtra, hw + extra) : hw + extra;
    rawR[i] = k < -0.018 ? clamp(0.84 / -k, hw + minExtra, hw + extra) : hw + extra;
  }
  const left = new Float32Array(n), right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let d = -2; d <= 2; d++) {
      const idx = (i + d + n) % n, w = d === 0 ? 0.36 : Math.abs(d) === 1 ? 0.22 : 0.1;
      left[i] += rawL[idx] * w;
      right[i] += rawR[idx] * w;
    }
  }
  return { left, right };
}

function extrudeClosedRibbon(
  circuit: BuiltCircuit3D,
  yOffset: number,
  getSpan: (fi: number) => [number, number],
): THREE.BufferGeometry {
  const { frames, totalLengthM } = circuit, n = frames.length, cols = n + 1;
  const pos = new Float32Array(cols * 6), norm = new Float32Array(cols * 6), uv = new Float32Array(cols * 4);
  const aLat = new Float32Array(cols * 2), aCurv = new Float32Array(cols * 2), aArc = new Float32Array(cols * 2);
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], [latL, latR] = getSpan(fi), arcM = i === n ? totalLengthM : f.sMeters;
    const vL = i * 2, vR = vL + 1;
    for (let k = 0; k < 3; k++) {
      pos[vL * 3 + k] = f.pos[k] + f.right[k] * latL + f.up[k] * yOffset;
      pos[vR * 3 + k] = f.pos[k] + f.right[k] * latR + f.up[k] * yOffset;
      norm[vL * 3 + k] = f.up[k]; norm[vR * 3 + k] = f.up[k];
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
function extrudeDualWallProfile(
  circuit: BuiltCircuit3D,
  offsets: { left: Float32Array; right: Float32Array },
  profilePts: Array<[number, number, number]>,
  opts: { sectorColors?: THREE.Color[]; uvScaleM?: number; anchorFloorY?: number } = {},
): THREE.BufferGeometry {
  const { frames, totalLengthM } = circuit, n = frames.length, cols = n + 1;
  const pLen = profilePts.length, stride = pLen * 2;
  const pos = new Float32Array(cols * stride * 3), uv = new Float32Array(cols * stride * 2);
  const aArc = new Float32Array(cols * stride);
  const aCol = opts.sectorColors ? new Float32Array(cols * stride * 3) : null;
  const idx: number[] = [];

  for (let i = 0; i <= n; i++) {
    const fi = i % n, f = frames[fi], arcM = i === n ? totalLengthM : f.sMeters;
    const uVal = opts.uvScaleM ? arcM / opts.uvScaleM : i / n, col = opts.sectorColors?.[fi];
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1, baseOff = side === 0 ? offsets.left[fi] : offsets.right[fi];
      const vBase = i * stride + side * pLen;
      for (let p = 0; p < pLen; p++) {
        const [dOut, h, vCoord] = profilePts[p], lat = sign * (baseOff + dOut), vIdx = vBase + p;
        const py = opts.anchorFloorY != null && p === pLen - 1
          ? Math.min(f.pos[1] + h, opts.anchorFloorY) : f.pos[1] + f.right[1] * lat + f.up[1] * h;
        pos[vIdx * 3] = f.pos[0] + f.right[0] * lat + f.up[0] * h;
        pos[vIdx * 3 + 1] = py;
        pos[vIdx * 3 + 2] = f.pos[2] + f.right[2] * lat + f.up[2] * h;
        uv[vIdx * 2] = uVal; uv[vIdx * 2 + 1] = vCoord; aArc[vIdx] = arcM;
        if (aCol && col) aCol.set([col.r, col.g, col.b], vIdx * 3);
      }
      if (i < n) {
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
  if (aCol) geo.setAttribute("aSectorColor", new THREE.BufferAttribute(aCol, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

function makeBox(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0) g.rotateX(rx);
  return g.translate(x, y, z);
}

function makeCanvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createDisposer(root: THREE.Object3D, extraTextures: THREE.Texture[]): () => void {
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
// 1. Track Meshes Builder (Studio-Grade PBR Motorsport Circuit)
// ============================================================================

export function buildTrackMeshes(circuit: BuiltCircuit3D): BuiltTrackMeshes {
  const group = new THREE.Group();
  group.name = "SlipstreamTrackGroup";
  if (circuit.frames.length < 3) {
    return { group, updateUniforms: () => {}, setLayers: () => {}, dispose: () => {} };
  }

  const { frames, trackHalfWidthM: hw } = circuit;
  const metrics = computeCircuitMetrics(circuit);
  const sectorColors = computeSmoothSectorColors(frames);
  const apronOff = computeSafeSideOffsets(frames, hw, 11.0, 2.2);
  const wallOff = computeSafeSideOffsets(frames, hw, 4.5, 1.4);
  const extraTextures: THREE.Texture[] = [];
  const p0 = TRACK_PALETTES.midnight;

  const uTime = { value: 0 }, uSunDir = { value: p0.sunDir.clone() };
  const uSunColor = { value: p0.sunColor.clone() }, uSkyFill = { value: p0.skyFill.clone() }, uGndFill = { value: p0.gndFill.clone() };

  // A. Run-Off Tarmac & Gravel Apron Skirt + Architectural Embankment
  const apronUniforms = {
    uSunDir, uSunColor, uSkyFill, uGndFill,
    uApron: { value: p0.apron.clone() }, uStripe: { value: p0.apronStripe.clone() },
    uOuter: { value: p0.apronOuter.clone() }, uTrackHalfW: { value: hw },
  };
  const apronMesh = new THREE.Mesh(
    extrudeClosedRibbon(circuit, -0.04, (fi) => [-apronOff.left[fi], apronOff.right[fi]]),
    new THREE.ShaderMaterial({
      uniforms: apronUniforms,
      vertexShader: /* glsl */ `
        attribute float aLatMeters, aCurvature, aArcMeters;
        varying float vLat, vCurv, vArc, vEdge; varying vec3 vNormalW;
        void main() {
          vLat = aLatMeters; vCurv = aCurvature; vArc = aArcMeters; vEdge = abs(uv.y * 2.0 - 1.0);
          vNormalW = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uSunDir, uSunColor, uSkyFill, uGndFill, uApron, uStripe, uOuter;
        uniform float uTrackHalfW;
        varying float vLat, vCurv, vArc, vEdge; varying vec3 vNormalW;
        ${GLSL_NOISE}
        void main() {
          vec2 coord = vec2(vArc, vLat);
          float dEdge = max(0.0, abs(vLat) - uTrackHalfW);
          float grain = mix(0.88, 1.14, vnoise(coord * 2.3) * 0.55 + fbm2(coord * 0.16) * 0.45);
          vec3 albedo = mix(uApron, uOuter, smoothstep(5.0, 9.8, dEdge) * 0.85) * grain;

          // Subtle diagonal FIA run-off striping near corners (outside of bend)
          float corner = smoothstep(0.0040, 0.0072, abs(vCurv));
          float outside = mix(step(0.0, -vLat), step(0.0, vLat), step(0.0, vCurv));
          float zone = smoothstep(0.4, 1.2, dEdge) * (1.0 - smoothstep(6.2, 8.8, dEdge));
          float diag = vArc * 0.24 + abs(vLat) * 0.34;
          float fw = max(fwidth(diag), 0.02);
          float stripe = smoothstep(0.48 - fw, 0.48 + fw, fract(diag)) * (1.0 - smoothstep(0.76 - fw, 0.76 + fw, fract(diag)));
          albedo = mix(albedo, uStripe, stripe * corner * outside * zone * 0.68);
          albedo *= (1.0 - exp(-pow((dEdge - 4.5) * 0.9, 2.0)) * 0.28) * mix(1.0, 0.76, smoothstep(0.88, 1.0, vEdge));

          vec3 N = normalize(vNormalW);
          float ndl = max(dot(N, normalize(uSunDir)), 0.0);
          vec3 light = mix(uGndFill, uSkyFill, N.y * 0.5 + 0.5) * 0.48 + uSunColor * (0.36 + 0.64 * ndl);
          gl_FragColor = vec4(albedo * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    }),
  );
  apronMesh.name = "RunOffApron";
  const skirtMat = new THREE.MeshStandardMaterial({ color: p0.skirtHex, roughness: 0.92, metalness: 0.08, side: THREE.DoubleSide });
  const skirtMesh = new THREE.Mesh(
    extrudeDualWallProfile(circuit, apronOff, [[0.0, -0.04, 0], [1.2, -0.35, 1]], { anchorFloorY: metrics.minY - 0.18 }),
    skirtMat,
  );
  skirtMesh.name = "ApronEmbankmentSkirt";
  group.add(apronMesh, skirtMesh);

  // B. Realistic Textured Asphalt Surface (NO White Centerline, Crisp FIA Kerbs & Edge Lines)
  const asphaltUniforms = {
    uSunDir, uSunColor, uSkyFill, uGndFill,
    uAsphalt: { value: p0.asphalt.clone() }, uGroove: { value: p0.groove.clone() },
    uLineWhite: { value: p0.lineWhite.clone() }, uKerbRed: { value: p0.kerbRed.clone() },
    uKerbWhite: { value: p0.kerbWhite.clone() }, uWetSheen: { value: p0.wetSheen }, uTrackHalfW: { value: hw },
  };
  const asphaltMesh = new THREE.Mesh(
    extrudeClosedRibbon(circuit, 0.0, () => [-hw, hw]),
    new THREE.ShaderMaterial({
      uniforms: asphaltUniforms,
      vertexShader: /* glsl */ `
        attribute float aLatMeters, aCurvature, aArcMeters;
        varying float vLat, vCurv, vArc; varying vec3 vWorldPos, vNormalW;
        void main() {
          vLat = aLatMeters; vCurv = aCurvature; vArc = aArcMeters;
          vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz;
          vNormalW = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uSunDir, uSunColor, uSkyFill, uGndFill, uAsphalt, uGroove, uLineWhite, uKerbRed, uKerbWhite;
        uniform float uWetSheen, uTrackHalfW;
        varying float vLat, vCurv, vArc; varying vec3 vWorldPos, vNormalW;
        ${GLSL_NOISE}
        void main() {
          vec3 N = normalize(vNormalW), V = normalize(cameraPosition - vWorldPos), L = normalize(uSunDir);
          float camDist = length(cameraPosition - vWorldPos);
          vec2 rc = vec2(vArc, vLat);
          float macro = fbm2(rc * 0.14);
          float grain = mix(0.86, 1.15, vnoise(rc * 5.2) * 0.45 + vnoise(rc * 1.45 + vec2(4.7, 9.2)) * 0.35 + macro * 0.2);

          // Darker rubbered-in racing line groove (dual tire tracks subtly hugging apexes)
          float gd = vLat - clamp(-vCurv * 135.0, -uTrackHalfW * 0.34, uTrackHalfW * 0.34);
          float rubber = clamp(exp(-pow(gd / (uTrackHalfW * 0.44), 2.0)) * 0.55 + exp(-pow((abs(gd) - 0.92) / 0.52, 2.0)) * 0.45, 0.0, 1.0);
          vec3 albedo = mix(uAsphalt, uGroove, rubber * 0.62) * grain;

          // Crisp 0.18m painted FIA track-limit lines (zero white centerline)
          float fwLat = max(fwidth(vLat), 0.015), linePos = uTrackHalfW - 0.42;
          float lineHalfW = max(0.09, clamp(camDist * 0.00055, 0.09, 0.26));
          float edgeLines = max(
            1.0 - smoothstep(lineHalfW - fwLat, lineHalfW + fwLat, abs(vLat + linePos)),
            1.0 - smoothstep(lineHalfW - fwLat, lineHalfW + fwLat, abs(vLat - linePos))
          );
          albedo = mix(albedo, uLineWhite, edgeLines * 0.88);

          // Crisp alternating red/white FIA apex kerbs wherever |curvature| > 0.0045
          float absK = abs(vCurv), kerbOn = smoothstep(0.0042, 0.0056, absK), kerbMask = 0.0;
          if (kerbOn > 0.01) {
            float isLeft = step(0.0, vCurv), kerbW = max(0.88, clamp(camDist * 0.0014, 0.88, 1.5));
            float bL = 1.0 - smoothstep(kerbW - fwLat, kerbW + fwLat, vLat + uTrackHalfW);
            float bR = 1.0 - smoothstep(kerbW - fwLat, kerbW + fwLat, uTrackHalfW - vLat);
            kerbMask = max(mix(bR, bL, isLeft), mix(bL, bR, isLeft) * smoothstep(0.0068, 0.0115, absK) * 0.85) * kerbOn;
            float phase = fract(vArc / 2.7), fwA = clamp(fwidth(vArc / 2.7), 0.01, 0.24);
            vec3 kCol = mix(uKerbWhite, uKerbRed, smoothstep(0.5 - fwA, 0.5 + fwA, phase)) * (0.93 + 0.07 * sin(phase * 6.2831853));
            albedo = mix(albedo, kCol, kerbMask * 0.96);
          }

          // Crisp directional lighting + restrained wet-asphalt sheen (zero blinding glare)
          float ndl = max(dot(N, L), 0.0), ndv = clamp(dot(N, V), 0.0, 1.0), ndh = max(dot(N, normalize(L + V)), 0.0);
          float sheen = smoothstep(0.32, 0.72, macro) * (1.0 - kerbMask * 0.72);
          float spec = pow(ndh, mix(26.0, 58.0, rubber * 0.5 + sheen * 0.5)) * mix(0.10, 0.24, sheen);
          float fresnel = pow(1.0 - ndv, 4.0) * uWetSheen * mix(0.4, 1.0, sheen);
          vec3 light = mix(uGndFill, uSkyFill, N.y * 0.5 + 0.5) * 0.45 + uSunColor * (0.35 + 0.66 * ndl);
          vec3 col = min(albedo * light, vec3(0.90)) + uSunColor * spec * 0.42 + uSkyFill * fresnel * 0.48;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.FrontSide,
    }),
  );
  asphaltMesh.name = "AsphaltSurface";
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // C. Low Matte Safety Walls (1.15m) + Razor-Thin Sector LED Strip (0.22m, restrained 1.08)
  const barrierTex = makeCanvasTex(256, 64, (ctx) => {
    ctx.fillStyle = "#c8ced8"; ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = "#9da5b4"; ctx.fillRect(0, 14, 256, 6); ctx.fillRect(0, 38, 256, 7);
    ctx.fillStyle = "#e2e6ee"; ctx.fillRect(0, 11, 256, 3); ctx.fillRect(0, 35, 256, 3);
    ctx.fillStyle = "#7a8394"; ctx.fillRect(0, 0, 3, 64); ctx.fillRect(128, 0, 2, 64);
  }, true);
  if (barrierTex) extraTextures.push(barrierTex);
  const barrierMat = new THREE.MeshStandardMaterial({ color: p0.barrierHex, map: barrierTex ?? undefined, roughness: 0.78, metalness: 0.26 });
  const barrierMesh = new THREE.Mesh(
    extrudeDualWallProfile(circuit, wallOff, [[-0.22, -0.04, 0], [-0.22, 1.11, 1], [0.22, 1.11, 1], [0.22, -0.04, 0]], { uvScaleM: 6.0 }),
    barrierMat,
  );
  barrierMesh.name = "TracksideSafetyWalls";

  const uLedGain = { value: p0.ledGain };
  const sectorLedMesh = new THREE.Mesh(
    extrudeDualWallProfile(circuit, wallOff, [[-0.19, 1.11, 0.2], [-0.19, 1.33, 1], [0.19, 1.33, 1], [0.19, 1.11, 0.2]], { sectorColors }),
    new THREE.ShaderMaterial({
      uniforms: { uTime, uLedGain },
      vertexShader: /* glsl */ `
        attribute vec3 aSectorColor; attribute float aArcMeters;
        varying vec3 vCol; varying float vArc, vTop;
        void main() { vCol = aSectorColor; vArc = aArcMeters; vTop = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float; uniform float uTime, uLedGain; varying vec3 vCol; varying float vArc, vTop;
        void main() {
          gl_FragColor = vec4(vCol * uLedGain * mix(0.88, 1.04, vTop) * (0.96 + 0.04 * sin(vArc * 0.03 - uTime * 1.3)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  sectorLedMesh.name = "SectorLedStrip";
  group.add(barrierMesh, sectorLedMesh);

  // D-G. Start/Finish Assembly + Toggleable Pit Lane, Straight Mode Zones & Speed Racing Line
  const gantryMat = new THREE.MeshStandardMaterial({ color: p0.gantryHex, roughness: 0.55, metalness: 0.52 });
  const pitLaneGroup = buildPitLaneLayer(circuit);
  const straightZonesGroup = buildStraightZonesLayer(circuit, uTime);
  const racingLineMesh = buildRacingLineMesh(circuit, uTime);
  racingLineMesh.visible = false;
  group.add(
    buildStartFinishAssembly(circuit, gantryMat, metrics.minY - 0.25, extraTextures),
    pitLaneGroup, straightZonesGroup, racingLineMesh,
  );

  const disposeAll = createDisposer(group, extraTextures);
  let activeAtmo: NightFlightAtmosphere | null = null;

  return {
    group,
    updateUniforms: (elapsedSec, atmosphere) => {
      uTime.value = elapsedSec;
      if (atmosphere !== activeAtmo) {
        activeAtmo = atmosphere;
        const pal = TRACK_PALETTES[atmosphere];
        uSunDir.value.copy(pal.sunDir); uSunColor.value.copy(pal.sunColor);
        uSkyFill.value.copy(pal.skyFill); uGndFill.value.copy(pal.gndFill);
        apronUniforms.uApron.value.copy(pal.apron); apronUniforms.uStripe.value.copy(pal.apronStripe); apronUniforms.uOuter.value.copy(pal.apronOuter);
        asphaltUniforms.uAsphalt.value.copy(pal.asphalt); asphaltUniforms.uGroove.value.copy(pal.groove);
        asphaltUniforms.uLineWhite.value.copy(pal.lineWhite); asphaltUniforms.uKerbRed.value.copy(pal.kerbRed);
        asphaltUniforms.uKerbWhite.value.copy(pal.kerbWhite); asphaltUniforms.uWetSheen.value = pal.wetSheen;
        barrierMat.color.setHex(pal.barrierHex); skirtMat.color.setHex(pal.skirtHex);
        gantryMat.color.setHex(pal.gantryHex); uLedGain.value = pal.ledGain;
      }
    },
    setLayers: (layers) => {
      pitLaneGroup.visible = layers.pitLane;
      straightZonesGroup.visible = layers.straightModeZones;
      racingLineMesh.visible = layers.racingLine;
    },
    dispose: disposeAll,
  };
}

// ============================================================================
// Track Assembly Helpers (Start/Finish, Pit Lane, Straight Zones, Racing Line)
// ============================================================================

function buildStartFinishAssembly(
  circuit: BuiltCircuit3D,
  gantryMat: THREE.MeshStandardMaterial,
  floorY: number,
  extraTextures: THREE.Texture[],
): THREE.Group {
  const sf = new THREE.Group();
  sf.name = "StartFinishAssembly";
  const f0 = circuit.frames[0], hw = circuit.trackHalfWidthM;
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...f0.right), new THREE.Vector3(...f0.up), new THREE.Vector3(...f0.tangent),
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
      color: 0xffffff, map: checkerTex ?? undefined, roughness: 0.74, metalness: 0.04,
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
    const sr = new THREE.Vector3(...fs.right), su = new THREE.Vector3(...fs.up), fwd = new THREE.Vector3(...fs.tangent);
    const m = new THREE.Matrix4().makeBasis(sr, su, fwd).setPosition(
      fs.pos[0] + sr.x * lat + su.x * 0.022, fs.pos[1] + sr.y * lat + su.y * 0.022, fs.pos[2] + sr.z * lat + su.z * 0.022,
    );
    for (const part of [makeBox(2.25, 0.012, 0.14, 0, 0, 1.6), makeBox(0.14, 0.012, 2.1, -1.055, 0, 0.56), makeBox(0.14, 0.012, 2.1, 1.055, 0, 0.56)]) {
      part.applyMatrix4(m); gridParts.push(part);
    }
  }
  sf.add(new THREE.Mesh(mergeGeometries(gridParts), new THREE.MeshStandardMaterial({
    color: 0xd0d6e0, roughness: 0.78, transparent: true, opacity: 0.82,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })));

  // FIA Start/Finish Gantry Bridge (9.2m clearance + 5 crisp red starting light pods)
  const gantry = new THREE.Group();
  const spanHalf = hw + 5.2, clearH = 9.2, beamH = 1.45, legDrop = Math.max(0.5, f0.pos[1] - floorY);
  const legH = clearH + beamH + legDrop, legY = (clearH + beamH - legDrop) * 0.5;
  gantry.add(
    new THREE.Mesh(mergeGeometries([
      makeBox(0.95, legH, 1.35, -spanHalf, legY, 0), makeBox(0.95, legH, 1.35, spanHalf, legY, 0),
      makeBox(spanHalf * 2 + 1.2, beamH, 1.65, 0, clearH + beamH * 0.5, 0),
      makeBox(spanHalf * 1.45, 0.42, 2.05, 0, clearH + beamH + 0.21, 0),
    ]), gantryMat),
    new THREE.Mesh(makeBox(spanHalf * 2 + 0.6, 0.14, 1.72, 0, clearH + 0.08, 0), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.7 })),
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
  const flatFwd = new THREE.Vector3(f0.tangent[0], 0, f0.tangent[2]).normalize();
  const flatRight = new THREE.Vector3().crossVectors(flatFwd, WORLD_UP).normalize();
  gantry.position.set(f0.pos[0], f0.pos[1], f0.pos[2]);
  gantry.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(flatRight, WORLD_UP, flatFwd));
  sf.add(gantry);
  return sf;
}

function buildPitLaneLayer(circuit: BuiltCircuit3D): THREE.Group {
  const pit = new THREE.Group();
  pit.name = "PitLaneLayer";
  const pts = circuit.pitLanePoints;
  if (pts.length < 3) return pit;

  const n = pts.length, halfW = 2.7, railW = 0.16;
  const roadPos = new Float32Array(n * 6), roadNorm = new Float32Array(n * 6), roadIdx: number[] = [];
  const railPos = new Float32Array(n * 12), railIdx: number[] = [];
  const vTan = new THREE.Vector3(), vRight = new THREE.Vector3();

  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], curr = pts[i], next = pts[Math.min(n - 1, i + 1)];
    vTan.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]);
    if (vTan.lengthSq() < 1e-6) vTan.set(1, 0, 0); else vTan.normalize();
    vRight.crossVectors(vTan, WORLD_UP);
    if (vRight.lengthSq() < 1e-6) vRight.set(0, 0, 1); else vRight.normalize();

    const rL = i * 2, rR = rL + 1, y = curr[1] + 0.018, b = i * 4;
    roadPos.set([curr[0] - vRight.x * halfW, y, curr[2] - vRight.z * halfW], rL * 3);
    roadPos.set([curr[0] + vRight.x * halfW, y, curr[2] + vRight.z * halfW], rR * 3);
    roadNorm[rL * 3 + 1] = 1; roadNorm[rR * 3 + 1] = 1;
    const ro = [-halfW - railW, -halfW, halfW, halfW + railW];
    for (let k = 0; k < 4; k++) railPos.set([curr[0] + vRight.x * ro[k], y + 0.03, curr[2] + vRight.z * ro[k]], (b + k) * 3);
    if (i < n - 1) {
      roadIdx.push(rL, rR, rR + 2, rL, rR + 2, rL + 2);
      railIdx.push(b, b + 1, b + 5, b, b + 5, b + 4, b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.BufferAttribute(roadPos, 3));
  roadGeo.setAttribute("normal", new THREE.BufferAttribute(roadNorm, 3));
  roadGeo.setIndex(roadIdx);
  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute("position", new THREE.BufferAttribute(railPos, 3));
  railGeo.setIndex(railIdx);
  railGeo.computeVertexNormals();
  pit.add(
    new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({ color: 0x1a1e2a, roughness: 0.85, metalness: 0.08, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })),
    new THREE.Mesh(railGeo, new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0xa855f7, emissiveIntensity: 0.95, roughness: 0.35, side: THREE.DoubleSide })),
  );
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

// ============================================================================
// 2. Boxlane Studio Stage Floor, Clip-Free Sky Dome & Architectural Props
// ============================================================================

export function buildNightEnvironment(circuit: BuiltCircuit3D): BuiltNightEnvironment {
  const group = new THREE.Group();
  group.name = "SlipstreamStudioEnvironment";
  const metrics = computeCircuitMetrics(circuit), p0 = ENV_PALETTES.midnight, uTime = { value: 0 };

  // A. Boxlane-Style Architectural Studio Stage Floor (Seamless Horizon Dissolve)
  const floorRadius = Math.max(4500, metrics.radius * 5.5);
  const floorUniforms = {
    uCenter: { value: new THREE.Vector2(metrics.cx, metrics.cz) },
    uCircuitRadius: { value: metrics.radius }, uFloorRadius: { value: floorRadius },
    uColorCenter: { value: p0.floorCenter.clone() }, uColorMid: { value: p0.floorMid.clone() },
    uColorEdge: { value: p0.floorEdge.clone() }, uColorHaze: { value: p0.floorHaze.clone() },
    uRingColor: { value: p0.ringColor.clone() },
    uRingOpacity: { value: p0.ringOpacity }, uGridOpacity: { value: p0.gridOpacity },
  };
  const floorMesh = new THREE.Mesh(
    new THREE.CircleGeometry(floorRadius, 96).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: floorUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec2 uCenter; uniform float uCircuitRadius, uFloorRadius, uRingOpacity, uGridOpacity;
        uniform vec3 uColorCenter, uColorMid, uColorEdge, uColorHaze, uRingColor;
        varying vec3 vWorldPos;
        ${GLSL_NOISE}
        void main() {
          vec2 rel = vWorldPos.xz - uCenter;
          float dist = length(rel);
          vec3 col = mix(uColorCenter, uColorMid, smoothstep(uCircuitRadius * 0.35, uCircuitRadius * 1.45, dist));
          col = mix(col, uColorEdge, smoothstep(uCircuitRadius * 1.35, uFloorRadius * 0.65, dist));
          col = mix(col, uColorHaze, smoothstep(uFloorRadius * 0.62, uFloorRadius * 0.98, dist));
          col = max(col + vec3((hash21(floor(vWorldPos.xz * 0.5)) - 0.5) * 0.002), vec3(0.0));

          // Whisper-subtle concentric telemetry rings (2.5%) & fine architectural grid (1.5%)
          float ringStep = max(100.0, floor(uCircuitRadius * 0.28 / 25.0) * 25.0);
          float rCoord = dist / ringStep, rFw = max(fwidth(rCoord), 0.004);
          float ring = 1.0 - smoothstep(rFw * 0.6, rFw * 1.75, abs(fract(rCoord + 0.5) - 0.5));
          float rFade = smoothstep(25.0, 80.0, dist) * (1.0 - smoothstep(uCircuitRadius * 1.5, uCircuitRadius * 2.8, dist));

          vec2 gCoord = rel / 40.0, gFw = max(fwidth(gCoord), vec2(0.004));
          vec2 gLine = vec2(1.0) - smoothstep(gFw * 0.55, gFw * 1.6, abs(fract(gCoord + vec2(0.5)) - vec2(0.5)));
          float gFade = 1.0 - smoothstep(uCircuitRadius * 0.9, uCircuitRadius * 1.9, dist);

          col = mix(col, uRingColor, max(gLine.x, gLine.y) * gFade * uGridOpacity);
          col = mix(col, uRingColor, ring * rFade * uRingOpacity);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthWrite: true, fog: false,
    }),
  );
  floorMesh.name = "StudioStageFloor";
  floorMesh.position.set(metrics.cx, metrics.minY - 0.15, metrics.cz);
  group.add(floorMesh);

  // B. Clip-Free Atmospheric Sky Dome (BackSide, depthWrite: false, fog: false)
  const skyRadius = Math.max(9000, metrics.radius * 9);
  const skyUniforms = {
    uTime,
    uZenith: { value: p0.skyZenith.clone() }, uMid: { value: p0.skyMid.clone() },
    uHorizon: { value: p0.skyHorizon.clone() }, uBelow: { value: p0.skyBelow.clone() },
    uSunDir: { value: p0.sunDir.clone() }, uSunGlow: { value: p0.sunGlow.clone() },
    uSunStrength: { value: p0.sunStrength }, uStarStrength: { value: p0.starStrength },
  };
  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(skyRadius, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * (vDir * 100.0), 1.0);
          gl_Position = vec4(clip.xy, clip.w * 0.99998, clip.w);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime, uSunStrength, uStarStrength;
        uniform vec3 uZenith, uMid, uHorizon, uBelow, uSunDir, uSunGlow;
        varying vec3 vDir;
        ${GLSL_NOISE}
        void main() {
          vec3 dir = normalize(vDir); float elev = dir.y;
          vec3 col = elev >= 0.0
            ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.24, elev)), uZenith, smoothstep(0.18, 0.85, elev))
            : mix(uHorizon, uBelow, smoothstep(0.0, -0.14, elev));

          if (uSunStrength > 0.005) {
            float sd = max(dot(dir, normalize(uSunDir)), 0.0);
            float glow = pow(sd, 5.0) * 0.35 + pow(sd, 42.0) * 0.65 + smoothstep(0.9988, 0.9997, sd) * 0.85;
            col += uSunGlow * glow * uSunStrength * smoothstep(-0.04, 0.06, elev);
          }
          if (uStarStrength > 0.01 && elev > 0.04) {
            vec2 suv = vec2(atan(dir.z, dir.x) * 46.0, asin(clamp(elev, -1.0, 1.0)) * 92.0);
            vec2 cell = floor(suv), f = fract(suv) - vec2(0.5);
            float rnd = hash21(cell);
            if (rnd > 0.978) {
              vec2 j = vec2(hash21(cell + vec2(17.3, 5.1)), hash21(cell + vec2(43.1, 19.7))) - vec2(0.5);
              float pin = smoothstep(0.13, 0.015, length(f - j * 0.48));
              float tw = 0.78 + 0.22 * sin(uTime * (1.2 + rnd * 2.4) + rnd * 60.0);
              vec3 tint = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.95, 0.88), fract(rnd * 91.7));
              col += tint * pin * tw * smoothstep(0.04, 0.28, elev) * uStarStrength * 0.65;
            }
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide, depthWrite: false, fog: false,
    }),
  );
  skyMesh.name = "AtmosphericSkyDome";
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;
  group.add(skyMesh);

  // C. Clean Architectural Diorama Props (InstancedMesh, Zero Track Clipping)
  const standMat = new THREE.MeshStandardMaterial({ color: p0.standHex, roughness: 0.82, metalness: 0.16 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: p0.canopyEmissive, emissiveIntensity: p0.canopyInt, roughness: 0.35 });
  const mastMat = new THREE.MeshStandardMaterial({ color: p0.mastHex, roughness: 0.56, metalness: 0.54 });
  const lampMat = new THREE.MeshStandardMaterial({ color: p0.lampHex, emissive: p0.lampEmissive, emissiveIntensity: p0.lampInt, roughness: 0.28 });
  const gantryMat = new THREE.MeshStandardMaterial({ color: p0.gantryHex, roughness: 0.55, metalness: 0.5 });

  const architectureGroup = buildArchitecturalProps(circuit, metrics.minY - 0.25, { standMat, canopyMat, mastMat, lampMat, gantryMat });
  group.add(architectureGroup);

  const disposeAll = createDisposer(group, []);
  return {
    group,
    architectureGroup,
    applyAtmosphere: (atmosphere) => {
      const pal = ENV_PALETTES[atmosphere];
      floorUniforms.uColorCenter.value.copy(pal.floorCenter); floorUniforms.uColorMid.value.copy(pal.floorMid);
      floorUniforms.uColorEdge.value.copy(pal.floorEdge); floorUniforms.uColorHaze.value.copy(pal.floorHaze);
      floorUniforms.uRingColor.value.copy(pal.ringColor);
      floorUniforms.uRingOpacity.value = pal.ringOpacity; floorUniforms.uGridOpacity.value = pal.gridOpacity;

      skyUniforms.uZenith.value.copy(pal.skyZenith); skyUniforms.uMid.value.copy(pal.skyMid);
      skyUniforms.uHorizon.value.copy(pal.skyHorizon); skyUniforms.uBelow.value.copy(pal.skyBelow);
      skyUniforms.uSunDir.value.copy(pal.sunDir); skyUniforms.uSunGlow.value.copy(pal.sunGlow);
      skyUniforms.uSunStrength.value = pal.sunStrength; skyUniforms.uStarStrength.value = pal.starStrength;

      standMat.color.setHex(pal.standHex); canopyMat.emissive.setHex(pal.canopyEmissive); canopyMat.emissiveIntensity = pal.canopyInt;
      mastMat.color.setHex(pal.mastHex); lampMat.color.setHex(pal.lampHex);
      lampMat.emissive.setHex(pal.lampEmissive); lampMat.emissiveIntensity = pal.lampInt;
      gantryMat.color.setHex(pal.gantryHex);
    },
    update: (elapsedSec) => { uTime.value = elapsedSec; },
    dispose: disposeAll,
  };
}

// ============================================================================
// Architectural Diorama Props (Grandstands, Floodlights, Timing Gantries)
// ============================================================================

function isClearOfCircuit(x: number, z: number, minDist: number, frames: SplineFrame3D[], pitPts: Array<[number, number, number]>): boolean {
  const minSq = minDist * minDist, pitSq = Math.pow(Math.max(8, minDist * 0.55), 2);
  for (let i = 0; i < frames.length; i++) {
    const dx = frames[i].pos[0] - x, dz = frames[i].pos[2] - z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  for (let i = 0; i < pitPts.length; i++) {
    const dx = pitPts[i][0] - x, dz = pitPts[i][2] - z;
    if (dx * dx + dz * dz < pitSq) return false;
  }
  return true;
}

function buildArchitecturalProps(
  circuit: BuiltCircuit3D,
  floorY: number,
  mats: {
    standMat: THREE.MeshStandardMaterial; canopyMat: THREE.MeshStandardMaterial;
    mastMat: THREE.MeshStandardMaterial; lampMat: THREE.MeshStandardMaterial;
    gantryMat: THREE.MeshStandardMaterial;
  },
): THREE.Group {
  const arch = new THREE.Group();
  arch.name = "CircuitArchitectureProps";
  const { frames, trackHalfWidthM: hw, pitLanePoints: pit } = circuit, n = frames.length;
  if (n < 12) return arch;

  const dummy = new THREE.Object3D();

  // 1. Stepped Matte Grandstands with Thin Warm-Lit Canopies (>= hw + 18m from ALL spline frames)
  const standW = 34.0, standD = 12.0, standClear = hw + 18.0, standOff = standClear + standD * 0.52;
  const standMats: THREE.Matrix4[] = [], standXZ: Array<[number, number]> = [];
  const standStep = Math.max(10, Math.floor(n / 26));

  for (let i = 6; i < n - 4 && standMats.length < 16; i += standStep) {
    const f = frames[i];
    const fwd = new THREE.Vector3(f.tangent[0], 0, f.tangent[2]).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, WORLD_UP).normalize();
    for (const side of f.curvature >= 0 ? [1, -1] : [-1, 1]) {
      const cx = f.pos[0] + right.x * side * standOff, cz = f.pos[2] + right.z * side * standOff;
      if (standXZ.some(([px, pz]) => (px - cx) ** 2 + (pz - cz) ** 2 < 46 * 46)) continue;
      const pts: Array<[number, number]> = [
        [cx, cz],
        [cx - fwd.x * 17 - right.x * side * 5.8, cz - fwd.z * 17 - right.z * side * 5.8],
        [cx + fwd.x * 17 - right.x * side * 5.8, cz + fwd.z * 17 - right.z * side * 5.8],
        [cx - fwd.x * 17 + right.x * side * 5.8, cz - fwd.z * 17 + right.z * side * 5.8],
        [cx + fwd.x * 17 + right.x * side * 5.8, cz + fwd.z * 17 + right.z * side * 5.8],
      ];
      if (!pts.every(([px, pz]) => isClearOfCircuit(px, pz, standClear, frames, pit))) continue;

      const face = right.clone().multiplyScalar(-side);
      const along = new THREE.Vector3().crossVectors(WORLD_UP, face).normalize();
      dummy.position.set(cx, f.pos[1] - 0.1, cz);
      dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, WORLD_UP, face));
      dummy.updateMatrix();
      standMats.push(dummy.matrix.clone());
      standXZ.push([cx, cz]);
      break;
    }
  }

  if (standMats.length > 0) {
    const bodyGeo = mergeGeometries([
      makeBox(standW, 6.0, standD, 0, -3.0, 0),
      makeBox(standW, 1.6, 2.8, 0, 0.8, 4.2), makeBox(standW, 3.0, 2.8, 0, 1.5, 1.5),
      makeBox(standW, 4.6, 2.8, 0, 2.3, -1.2), makeBox(standW, 6.4, 2.8, 0, 3.2, -3.9),
      makeBox(standW, 9.5, 1.1, 0, 4.75, -5.5),
      makeBox(standW + 0.8, 0.46, standD + 0.8, 0, 9.65, 0.1, -0.06),
    ]);
    const canopyGeo = makeBox(standW + 0.6, 0.22, 0.32, 0, 9.82, standD * 0.5 + 0.25);
    const bodyInst = new THREE.InstancedMesh(bodyGeo, mats.standMat, standMats.length);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, mats.canopyMat, standMats.length);
    standMats.forEach((m, idx) => { bodyInst.setMatrixAt(idx, m); canopyInst.setMatrixAt(idx, m); });
    bodyInst.instanceMatrix.needsUpdate = true; canopyInst.instanceMatrix.needsUpdate = true;
    arch.add(bodyInst, canopyInst);
  }

  // 2. Sleek Stadium Floodlight Masts (restrained LED heads, zero bloom flares)
  const mastMats: THREE.Matrix4[] = [], mastStep = Math.max(8, Math.floor(n / 34));
  for (let i = 2; i < n && mastMats.length < 34; i += mastStep) {
    const f = frames[i];
    const fwd = new THREE.Vector3(f.tangent[0], 0, f.tangent[2]).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, WORLD_UP).normalize();
    const side = Math.floor(i / mastStep) % 2 === 0 ? 1 : -1;
    const cx = f.pos[0] + right.x * side * (hw + 14.5), cz = f.pos[2] + right.z * side * (hw + 14.5);
    if (!isClearOfCircuit(cx, cz, hw + 13.0, frames, pit)) continue;

    const face = right.clone().multiplyScalar(-side);
    const along = new THREE.Vector3().crossVectors(WORLD_UP, face).normalize();
    dummy.position.set(cx, f.pos[1] - 0.1, cz);
    dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, WORLD_UP, face));
    dummy.updateMatrix();
    mastMats.push(dummy.matrix.clone());
  }

  if (mastMats.length > 0) {
    const poleGeo = mergeGeometries([
      makeBox(0.55, 6.0, 0.55, 0, -3.0, 0), makeBox(0.42, 19.2, 0.42, 0, 9.6, 0),
      makeBox(0.36, 0.36, 3.2, 0, 19.2, 1.45, -0.12),
      makeBox(3.4, 0.62, 0.42, 0, 19.25, 2.95, 0.52),
    ]);
    const lampGeo = makeBox(3.1, 0.44, 0.12, 0, 19.13, 3.16, 0.52);
    const poleInst = new THREE.InstancedMesh(poleGeo, mats.mastMat, mastMats.length);
    const lampInst = new THREE.InstancedMesh(lampGeo, mats.lampMat, mastMats.length);
    mastMats.forEach((m, idx) => { poleInst.setMatrixAt(idx, m); lampInst.setMatrixAt(idx, m); });
    poleInst.instanceMatrix.needsUpdate = true; lampInst.instanceMatrix.needsUpdate = true;
    arch.add(poleInst, lampInst);
  }

  // 3. 2-3 Clean Overhead Sponsor / Timing Gantry Bridges (9.8m >= 9.5m clearance)
  const spanHalf = hw + 5.3, clearH = 9.8, beamH = 1.25, chosen: number[] = [];
  for (let i = Math.floor(n * 0.12); i < Math.floor(n * 0.9) && chosen.length < 3; i += 6) {
    const f = frames[i];
    if (Math.abs(f.curvature) > 0.0024 || chosen.some((p) => Math.abs(p - f.progress) < 0.22)) continue;
    chosen.push(f.progress);

    const flatFwd = new THREE.Vector3(f.tangent[0], 0, f.tangent[2]).normalize();
    const flatRight = new THREE.Vector3().crossVectors(flatFwd, WORLD_UP).normalize();
    const legDrop = Math.max(0.5, f.pos[1] - floorY), legH = clearH + beamH + legDrop, legY = (clearH + beamH - legDrop) * 0.5;

    const bridge = new THREE.Group();
    const accent = SECTOR_COLORS[f.sector];
    bridge.add(
      new THREE.Mesh(mergeGeometries([
        makeBox(0.78, legH, 1.05, -spanHalf, legY, 0), makeBox(0.78, legH, 1.05, spanHalf, legY, 0),
        makeBox(spanHalf * 2 + 0.9, beamH, 1.2, 0, clearH + beamH * 0.5, 0),
      ]), mats.gantryMat),
      new THREE.Mesh(
        makeBox(spanHalf * 1.85, 0.14, 1.26, 0, clearH + 0.14, 0),
        new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.92, roughness: 0.35 }),
      ),
    );
    bridge.position.set(f.pos[0], f.pos[1], f.pos[2]);
    bridge.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(flatRight, WORLD_UP, flatFwd));
    arch.add(bridge);
  }

  return arch;
}
