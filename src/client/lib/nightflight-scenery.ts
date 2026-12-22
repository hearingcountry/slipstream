import * as THREE from "three";
import type { BuiltCircuit3D, NightFlightAtmosphere } from "./nightflight-types";
import {
  C, WORLD_UP, clamp, computeCircuitMetrics, computeTrackside, createDisposer, groundUniforms, makeBox, makeCanvasTex,
  makeHoardingTex, mergeGeometries, surfaceMaterial,
} from "./nightflight-scene-builders";

// ============================================================================
// Trackside world: terrain, water, trees, buildings, grandstands, pit building.
// The track itself is real telemetry; everything around it is a stylised guess
// at the venue's landscape, not a survey of the actual buildings.
// ============================================================================

type TreeKind = "broadleaf" | "conifer" | "palm";
export interface Scenery {
  street: boolean; // concrete walls right at the track edge
  ground: "grass" | "desert" | "city";
  groundA: string; groundB: string;
  trees: TreeKind[]; treeCount: number;
  hillsM: number;
  city: number; // buildings along the track
  facade: "tower" | "riviera";
  waterDeg: number | null; // direction of the shoreline from the circuit centre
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
  melbourne: { base: PARK, waterDeg: 40, city: 60 },
  shanghai: { base: PARK, hillsM: 15, city: 90 },
  silverstone: { base: PARK, hillsM: 25, treeCount: 2200 },
  hockenheimring: { base: FOREST, hillsM: 40 },
  monza: { base: PARK, treeCount: 5200, hillsM: 120 },
  imola: { base: PARK, hillsM: 140, city: 50, facade: "riviera" },
  montreal: { base: PARK, street: true, waterDeg: 200, city: 60 },
  interlagos: { base: PARK, trees: ["broadleaf", "palm"], city: 160 },
  suzuka: { base: PARK, treeCount: 4800, hillsM: 200 },
  sepang: { base: PARK, trees: ["palm", "broadleaf"], treeCount: 3800, hillsM: 90 },
  zandvoort: { base: DRY, treeCount: 500, hillsM: 30, waterDeg: 270 },
  istanbul: { base: DRY }, catalunya: { base: DRY }, "paul-ricard": { base: DRY }, portimao: { base: DRY, treeCount: 900 },
  austin: { base: DRY, hillsM: 30 }, hungaroring: { base: DRY, treeCount: 3000 }, mugello: { base: PARK, hillsM: 240, treeCount: 4400 },
  spielberg: { base: FOREST, hillsM: 520, treeCount: 4200 }, "spa-francorchamps": { base: FOREST }, nurburgring: { base: FOREST },
  "mexico-city": { base: PARK, city: 120, hillsM: 220 },
  bahrain: { base: DESERT }, lusail: { base: DESERT, city: 30 },
  "yas-marina": { base: DESERT, city: 90, treeCount: 700, waterDeg: 300, hillsM: 10 },
  jeddah: { base: CITY, trees: ["palm"], groundA: "#a3937a", groundB: "#b8a88b", waterDeg: 260, hillsM: 10, city: 220 },
  miami: { base: CITY, trees: ["palm"], ground: "grass", groundA: "#5d7a34", groundB: "#7d8f48", hillsM: 0, city: 150 },
  "las-vegas": { base: CITY, trees: ["palm"], hillsM: 420, treeCount: 500 },
  "marina-bay": { base: CITY, trees: ["palm", "broadleaf"], waterDeg: 130, hillsM: 10 },
  baku: { base: CITY, waterDeg: 90, hillsM: 120 },
  monaco: { base: CITY, facade: "riviera", waterDeg: 120, hillsM: 480, treeCount: 1500 },
  sirius: { base: CITY, waterDeg: 250, hillsM: 420, city: 120 },
  madring: { base: CITY, hillsM: 90, city: 260 },
};

export function sceneryFor(circuitId: string): Scenery {
  const { base, ...over } = SCENERY[circuitId] ?? { base: PARK };
  return { ...base, ...over };
}

export interface BuiltNightEnvironment {
  group: THREE.Group;
  architectureGroup: THREE.Group;
  applyAtmosphere: (atmosphere: NightFlightAtmosphere) => void;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

// Deterministic so a circuit looks the same on every visit
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function noise2(x: number, z: number): number {
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
const fbm = (x: number, z: number) => noise2(x, z) * 0.55 + noise2(x * 2.1 + 9, z * 2.1 + 3) * 0.3 + noise2(x * 4.3 + 21, z * 4.3 + 17) * 0.15;

/** Leaf cards sit on the crown surface with outward normals, which reads as volume without real foliage geometry. */
function buildTree(kind: TreeKind, rand: () => number): { crown: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const quad = (p: THREE.Vector3[], n: THREE.Vector3, shade: number, v0 = 0, v1 = 1) => {
    const uvs = [[0, v0], [1, v0], [1, v1], [0, v1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(p[k].x, p[k].y, p[k].z); nor.push(n.x, n.y, n.z); uv.push(...uvs[k]); col.push(shade, shade, shade); }
  };
  if (kind === "palm") {
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rand() * 0.3, droop = i % 3 === 0 ? 0.2 : 0.75 + rand() * 0.35;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-out.z, 0, out.x);
      const n = new THREE.Vector3(out.x * 0.5, 0.85, out.z * 0.5).normalize();
      let prev = new THREE.Vector3(0, 8, 0);
      for (let s = 0; s < 4; s++) {
        const t = (s + 1) / 4, next = new THREE.Vector3(out.x * t * 3.5, 8 + 1.1 * Math.sin(t * 2.2) - droop * t * t * 3.4, out.z * t * 3.5);
        quad([
          prev.clone().addScaledVector(side, -0.55), prev.clone().addScaledVector(side, 0.55),
          next.clone().addScaledVector(side, 0.55), next.clone().addScaledVector(side, -0.55),
        ], n, 0.85 + 0.15 * t, s / 4, t);
        prev = next;
      }
    }
  } else if (kind === "conifer") {
    // One painted fir silhouette does both jobs: whole-tree cross planes and the drooping branches around them
    const up = new THREE.Vector3(0, 0.75, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI, x = Math.cos(a) * 2.3, z = Math.sin(a) * 2.3;
      quad([new THREE.Vector3(-x, 0.7, -z), new THREE.Vector3(x, 0.7, z), new THREE.Vector3(x, 11.6, z), new THREE.Vector3(-x, 11.6, -z)], new THREE.Vector3(-z / 4, 0.8, x / 4).normalize(), 0.72);
    }
    for (let i = 0; i < 26; i++) {
      const g = i / 26, a = i * 2.39996 + rand() * 0.4, reach = 2.5 * (1 - g) + 0.35, y = 2.2 + g * 8.4, w = reach * 0.42;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-out.z, 0, out.x);
      const root = new THREE.Vector3(0, y, 0), tip = out.clone().multiplyScalar(reach).add(new THREE.Vector3(0, y - reach * 0.42, 0));
      quad([root.clone().addScaledVector(side, -w), root.clone().addScaledVector(side, w), tip.clone().addScaledVector(side, w), tip.clone().addScaledVector(side, -w)], out.clone().add(up).normalize(), 0.7 + g * 0.3);
    }
  } else {
    // Overlapping lobes instead of one ball
    const lobes = Array.from({ length: 5 }, (_, i) => new THREE.Vector4(Math.cos(i * 2.4) * (i ? 1.35 : 0), i ? 4.4 + rand() * 1.6 : 6.4, Math.sin(i * 2.4) * (i ? 1.35 : 0), 1.25 + rand() * 0.45));
    const count = 45;
    for (let i = 0; i < count; i++) {
      const lobe = lobes[i % 5], a = i * 2.39996, y = 1 - (2 * (Math.floor(i / 5) + 0.5)) / (count / 5), ring = Math.sqrt(1 - y * y);
      const dir = new THREE.Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
      const c = new THREE.Vector3(lobe.x, lobe.y, lobe.z).addScaledVector(dir, lobe.w);
      const n = new THREE.Vector3(c.x * 0.4, (c.y - 4.6) * 0.45, c.z * 0.4).add(dir).normalize();
      const size = 0.95 + rand() * 0.4;
      const face = n.clone().add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.9)).normalize();
      const t = new THREE.Vector3().crossVectors(Math.abs(face.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : WORLD_UP, face).normalize();
      const b = new THREE.Vector3().crossVectors(face, t);
      const corner = (u: number, v: number) => c.clone().addScaledVector(t, u * size).addScaledVector(b, v * size);
      quad([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], n, 0.5 + 0.5 * smooth(2.8, 7.2, c.y));
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  crown.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  crown.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const h = kind === "palm" ? 8 : kind === "conifer" ? 3 : 4.6;
  return { crown, trunk: new THREE.CylinderGeometry(0.13, kind === "palm" ? 0.2 : 0.24, h + 1, 6, 1, true).translate(0, h / 2 - 0.5, 0) };
}

function leafTexture(kind: TreeKind, rand: () => number) {
  return makeCanvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    if (kind === "palm") {
      ctx.fillStyle = "#7c8a45"; ctx.fillRect(125, 0, 6, 250);
      for (let y = 6; y < 250; y += 7) {
        const w = 118 * Math.sin(Math.min(1, (y + 24) / 130) * 1.45);
        for (const s of [-1, 1]) {
          ctx.strokeStyle = `hsl(${78 + rand() * 18} ${38 + rand() * 14}% ${26 + rand() * 16}%)`; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(128, y); ctx.quadraticCurveTo(128 + s * w * 0.6, y - 4, 128 + s * w, y + 20); ctx.stroke();
        }
      }
      return;
    }
    if (kind === "conifer") {
      ctx.lineCap = "round";
      for (let i = 0; i < 1500; i++) {
        // y=0 is the tip; branches widen in steps towards the base and sweep down
        const t = rand(), y = 6 + t * 246, tier = 0.72 + 0.28 * ((t * 9) % 1), half = t * 112 * tier + 3, x = (rand() * 2 - 1) * half, lit = i / 1500;
        ctx.strokeStyle = `hsl(${100 + rand() * 30} ${22 + rand() * 12}% ${9 + lit * 15 + rand() * 5}%)`; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(128 + x, y); ctx.lineTo(128 + x + Math.sign(x) * (4 + rand() * 7), y + 6 + rand() * 6); ctx.stroke();
      }
      return;
    }
    for (let i = 0; i < 460; i++) {
      const r = Math.sqrt(rand()) * (94 + 22 * Math.sin(rand() * 40)), a = rand() * 7, lit = i / 460;
      ctx.save();
      ctx.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); ctx.rotate(rand() * 7);
      ctx.fillStyle = `hsl(${76 + rand() * 26} ${28 + rand() * 14}% ${15 + lit * 19 + rand() * 6}%)`;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 4.2, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  });
}

function facadeTextures(kind: Scenery["facade"], rand: () => number) {
  // One 4-bay x 4-floor tile; night windows live in a separate emissive map
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f1eee8"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const w = kind === "tower" ? 54 : 26, h = kind === "tower" ? 42 : 40;
      const x = (i % 4) * 64, y = Math.floor(i / 4) * 64, wx = x + (64 - w) / 2, wy = y + 12;
      if (night) {
        if (lit[i]) { ctx.fillStyle = i % 3 ? "#ffd9a0" : "#cfe2ff"; ctx.fillRect(wx, wy, w, h); }
        continue;
      }
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#7f98ab"); g.addColorStop(1, "#33424f");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h);
      if (kind === "riviera") {
        ctx.fillStyle = "#5d7566"; ctx.fillRect(wx - 9, wy, 8, h); ctx.fillRect(wx + w + 1, wy, 8, h);
        ctx.fillStyle = "rgba(60,56,52,.8)"; ctx.fillRect(wx - 10, wy + h - 12, w + 20, 2); ctx.fillRect(wx - 10, wy + h, w + 20, 3);
      } else { ctx.fillStyle = "rgba(40,44,50,.35)"; ctx.fillRect(x, y, 64, 3); }
    }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

export function buildNightEnvironment(circuit: BuiltCircuit3D, sc: Scenery): BuiltNightEnvironment {
  const group = new THREE.Group(), arch = new THREE.Group();
  group.name = "SlipstreamScenery";
  arch.name = "CircuitArchitectureProps";
  group.add(arch);
  const { frames, pitLanePoints: pit, trackHalfWidthM: hw } = circuit, n = frames.length;
  const { cx, cz, minY, radius } = computeCircuitMetrics(circuit);
  const rand = mulberry(Math.round(circuit.totalLengthM * 10)), textures: THREE.Texture[] = [], uTime = { value: 0 };
  const sides = computeTrackside(circuit, sc.street);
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
    return { h, d };
  };

  const axis = (c: number) => {
    const out: number[] = [], half = radius + 140;
    for (let v = -half; v <= half; v += 14) out.push(v);
    for (let v = out[out.length - 1], s = 20; v < 8200; s *= 1.22) { v += s; out.push(v); }
    for (let v = -half, s = 20; v > -8200; s *= 1.22) { v -= s; out.unshift(v); }
    return out.map((v) => v + c);
  };
  const xs = axis(cx), zs = axis(cz), nx = xs.length, tIdx: number[] = [];
  const tPos = new Float32Array(nx * zs.length * 3), far = new Float32Array(nx * zs.length);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const v = j * nx + i, g = ground(x, z);
    tPos.set([x, g.h, z], v * 3); far[v] = g.d;
    if (i < nx - 1 && j < zs.length - 1) tIdx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
  }));
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute("aFar", new THREE.BufferAttribute(far, 1));
  terrainGeo.setIndex(tIdx);
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(terrainGeo, surfaceMaterial("terrain", {
    ...groundUniforms(sc, textures), uSeaY: { value: wdir ? seaY : -1e6 }, uCity: { value: sc.ground === "city" ? 1 : 0 },
    uWooded: { value: sc.ground === "desert" ? 0 : clamp(sc.treeCount / 4000, 0.25, 1) },
  }, ["aFar"], /* glsl */ `
    col = groundAlbedo(vWPos.xz, dist, bump);
    float wn = fbm2(vWPos.xz * 0.0062) * 0.7 + fbm2(vWPos.xz * 0.05) * 0.3;
    // Lawns between the blocks of a street circuit, woodland on the distant slopes
    col = mix(col, vec3(0.085, 0.15, 0.035) * (0.5 + texture2D(tGravel, vWPos.xz / 3.0).r), uCity * smoothstep(0.52, 0.56, wn) * smoothstep(34.0, 40.0, v_aFar));
    float woods = smoothstep(0.62 - uWooded * 0.3, 0.7 - uWooded * 0.25, wn) * smoothstep(220.0, 700.0, v_aFar);
    col = mix(col, vec3(0.03, 0.058, 0.02) * (0.55 + 0.9 * vnoise(vWPos.xz * 0.09)), woods * step(0.01, uWooded));
    // Beach at the waterline
    col = mix(col, vec3(0.45, 0.38, 0.27) * (0.6 + 0.7 * texture2D(tGravel, vWPos.xz / 2.4).r), 1.0 - smoothstep(uSeaY + 0.7, uSeaY + 1.7, vWPos.y));
  `, ["uSeaY", "uCity", "uWooded"]));
  terrain.receiveShadow = true;
  group.add(terrain);

  if (wdir) {
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x0d3f4d, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.5 });
    waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vWPos; uniform float uTime;
          vec2 wave(vec2 p, vec2 d, float f, float s) { return d * cos(dot(p, d) * f + uTime * s); }`)
        .replace("#include <normal_fragment_maps>", `
          vec2 wp = vWPos.xz + 6.0 * vec2(sin(vWPos.z * 0.021), cos(vWPos.x * 0.017));
          vec2 sl = wave(wp, vec2(0.8, 0.6), 0.22, 0.9) + wave(wp, vec2(-0.5, 0.86), 0.41, 1.3) + wave(wp, vec2(0.96, -0.28), 0.93, 1.9) + wave(wp, vec2(0.2, 0.98), 1.7, 2.6);
          sl *= 0.045 * (1.0 - 0.75 * smoothstep(80.0, 1200.0, length(cameraPosition - vWPos)));
          normal = normalize((viewMatrix * vec4(normalize(vec3(-sl.x, 1.0, -sl.y)), 0.0)).xyz);`);
    };
    const water = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), waterMat);
    water.position.set(cx, seaY, cz);
    group.add(water);
  }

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
  const claim = (x: number, z: number, r: number) => {
    for (let a = -r; a <= r; a += 8) for (let b = -r; b <= r; b += 8) if (a * a + b * b <= r * r) taken.add(`${cell(x + a)},${cell(z + b)}`);
  };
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
  for (let i = 1; i < pit.length; i++) {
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
  for (const side of [0, 1] as const) for (let m = -260; m <= 260; m += 12) tryStand(((Math.round(m / metre) % n) + n) % n, side);
  const cap = stands.length + (sc.city > 200 ? 14 : 26);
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
  for (let i = 3, k = 0; i < n; i += Math.max(4, Math.round(62 / metre)), k++) {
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
  for (let i = Math.floor(n * 0.14); i < n * 0.92 && bridges.length < 2; i += 4) {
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
  if (sc.city > 0) {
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
    slots.forEach(({ mats, cols }, k) => {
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

  // --- Trees: thick beside the track where they are seen, scattered beyond ---
  const phone = matchMedia("(pointer: coarse)").matches;
  const want = Math.round(sc.treeCount * (phone ? 0.45 : 1)), forest = new THREE.Group();
  const picks = new Map<TreeKind, { mats: THREE.Matrix4[]; cols: THREE.Color[] }>();
  for (let tries = 0, placed = 0; tries < want * 5 && placed < want; tries++) {
    let x: number, z: number;
    if (rand() < 0.72) {
      const i = Math.floor(rand() * n), f = frames[i], side = rand() > 0.5 ? 1 : 0, off = (sides[side].wall[i] + 9 + rand() ** 1.8 * 210) * (side ? 1 : -1);
      x = f.pos[0] + f.right[0] * off; z = f.pos[2] + f.right[2] * off;
    } else {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (radius + 900);
      x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r;
    }
    if (fbm(x / 130 + 40, z / 130) < (sc.treeCount > 3000 ? 0.4 : 0.47) && rand() > 0.12) continue;
    if (!clear(x, z, 7, 34)) continue;
    const kind = sc.trees[Math.floor(rand() * sc.trees.length)], size = (kind === "palm" ? 0.8 : 0.95) + rand() * 0.75, a = rand() * 6.28;
    const slot = picks.get(kind) ?? { mats: [], cols: [] };
    picks.set(kind, slot);
    slot.mats.push(facing(x, ground(x, z).h - 0.1, z, Math.sin(a), Math.cos(a), size, size * (0.88 + rand() * 0.3), size));
    slot.cols.push(new THREE.Color().setHSL(0.2 + rand() * 0.09, 0.25, 0.68 + rand() * 0.25));
    placed++;
  }
  const bark = new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 1 });
  picks.forEach(({ mats, cols }, kind) => {
    const { crown, trunk } = buildTree(kind, rand);
    const leaf = new THREE.MeshStandardMaterial({ map: keep(leafTexture(kind, rand)), alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
    // Keep crown normals outward on back faces too, otherwise half the cards go black
    leaf.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"));
    };
    instance(crown, leaf, mats, forest, cols);
    instance(trunk, bark, mats, forest);
  });
  group.add(forest);

  const disposeAll = createDisposer(group, textures);
  return {
    group,
    architectureGroup: arch,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      facadeMat.emissiveIntensity = night * 0.5;
      glass.emissiveIntensity = night * 0.4;
      lampMat.emissiveIntensity = night * 3;
    },
    update: (elapsedSec) => { uTime.value = elapsedSec; },
    dispose: disposeAll,
  };
}
