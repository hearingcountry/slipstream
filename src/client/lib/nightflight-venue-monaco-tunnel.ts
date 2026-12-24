import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, makeBox, makeCanvasTex, sampleFrame, surfaceMaterial, TUNNEL_VERGE_M, type SurfaceUniforms } from "./nightflight-scene-builders";

// ============================================================================
// The tunnel under the seafront hotel. Shapes are given in road metres: [past the entry, right of the centre line, above the road].
// Inside, the light is painted: it is worked out from those metres, so the lining looks the same whatever the sun does.
// ============================================================================

type P3 = [s: number, l: number, h: number];
type Part = [geo: THREE.BufferGeometry, color: string];

export interface TunnelTools {
  fine: BuiltCircuit3D; uniforms: SurfaceUniforms;
  bake: (parts: Part[]) => THREE.BufferGeometry; tag: (g: THREE.BufferGeometry, hex: string) => Part;
  /** Storeys with full-width glazing (needs instancing and vertex colours), plain vertex colours, and rough masonry. */
  glazed: THREE.Material; paint: THREE.Material; stone: THREE.Material;
  palm: (x: number, y: number, z: number, size: number) => void; tree: (x: number, y: number, z: number, size: number) => void;
}

const CEIL = 5.7, ROOF = 7.4, STRIP = 2.9, STOREY = 3.4, BAY = 7;

const LIGHT = /* glsl */ `
uniform float uDay, uLamp, uLen; uniform vec2 uOpen;
float openAt(float s) { return smoothstep(uOpen.x - 2.0, uOpen.x + 5.0, s) * (1.0 - smoothstep(uOpen.y - 5.0, uOpen.y + 2.0, s)); }
/** Two endless tubes under the ceiling, the bounce off the walls, and daylight from the portals and the open side. */
vec3 paintedLight(float s, float l, float h, vec3 n) {
  float lamp = 0.0, sky = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 d = vec2((k == 0 ? -${STRIP} : ${STRIP}) - l, 5.05 - h); float r = max(length(d), 0.25);
    lamp += (max(dot(n.yz, d), 0.0) / r + 0.35 * abs(n.x)) / r * mix(0.3, 1.0, smoothstep(-0.3, 0.3, d.y / r));
  }
  for (int k = 0; k < 3; k++) {
    vec2 d = vec2(-7.2 - l, 1.6 + 1.05 * float(k) - h); float r = max(length(d), 0.5);
    sky += (max(dot(n.yz, d), 0.0) / r + 0.4 * abs(n.x)) * max(-d.x, 0.0) / (r * r);
  }
  // Pillars every 5.4 m: their shadows are sharp beside the parapet and gone at the far wall
  float bars = mix(1.0, smoothstep(0.2, 1.5, abs(fract((s - uOpen.x) / 5.4 + 0.5) - 0.5) * 5.4), exp(-0.45 * max(l + 6.6, 0.0)));
  float outside = step(l, -6.9) * max(-n.y, 0.0);
  float portal = 0.95 * exp(-max(s, 0.0) / 9.0) + 1.5 * exp(-max(uLen - s, 0.0) / 15.0);
  return vec3(1.0, 0.935, 0.79) * (0.13 + 1.15 * lamp) * uLamp + vec3(0.88, 0.96, 1.06) * uDay * (openAt(s) * (0.05 + 0.85 * sky * bars + 0.6 * outside) + portal);
}`;

/** Faces in road metres, gathered into one geometry. */
function batch(at: (s: number, l: number, h: number) => THREE.Vector3) {
  const pos: number[] = [], col: number[] = [], road: number[] = [], nrm: number[] = [];
  const face = (corners: [P3, P3, P3, P3], n: P3 | [P3, P3, P3, P3], hex: string, grain = 1) => {
    const { r, g, b } = C(hex), each = (Array.isArray(n[0]) ? n : [n, n, n, n]) as P3[];
    for (const i of [0, 1, 2, 0, 2, 3]) { const [s, l, h] = corners[i], p = at(s, l, h); pos.push(p.x, p.y, p.z); col.push(r, g, b); road.push(s, l, h, grain); nrm.push(...each[i]); }
  };
  /** A strip along the road between two points of its cross-section; it faces the middle of the tunnel, or away from it. */
  const band = (from: number, to: number, a: [l: number, h: number], b: [l: number, h: number], hex: string, { grain = 1, away = false, step = 2.6 } = {}) => {
    const dl = b[0] - a[0], dh = b[1] - a[1], len = Math.hypot(dl, dh), k = (dh * (a[0] + b[0]) - dl * (a[1] + b[1] - 5.6) > 0) === away ? 1 : -1, n: P3 = [0, (dh / len) * k, (-dl / len) * k], m = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i < m; i++) { const s0 = from + ((to - from) * i) / m, s1 = from + ((to - from) * (i + 1)) / m; face([[s0, ...a], [s1, ...a], [s1, ...b], [s0, ...b]], n, hex, grain); }
  };
  const box = (s0: number, s1: number, l0: number, l1: number, h0: number, h1: number, hex: string, grain = 1) => {
    face([[s0, l0, h0], [s0, l1, h0], [s0, l1, h1], [s0, l0, h1]], [-1, 0, 0], hex, grain); face([[s1, l0, h0], [s1, l1, h0], [s1, l1, h1], [s1, l0, h1]], [1, 0, 0], hex, grain);
    face([[s0, l0, h0], [s1, l0, h0], [s1, l0, h1], [s0, l0, h1]], [0, -1, 0], hex, grain); face([[s0, l1, h0], [s1, l1, h0], [s1, l1, h1], [s0, l1, h1]], [0, 1, 0], hex, grain);
    face([[s0, l0, h0], [s1, l0, h0], [s1, l1, h0], [s0, l1, h0]], [0, 0, -1], hex, grain); face([[s0, l0, h1], [s1, l0, h1], [s1, l1, h1], [s0, l1, h1]], [0, 0, 1], hex, grain);
  };
  /** A round bar along the road. */
  const pipe = (from: number, to: number, l: number, h: number, r: number, hex: string, sides: number, step: number) => {
    const m = Math.max(1, Math.round((to - from) / step)), ring = Array.from({ length: sides }, (_, i) => [Math.cos((i / sides) * 6.2832), Math.sin((i / sides) * 6.2832)]);
    for (let i = 0; i < m; i++) for (let k = 0; k < sides; k++) {
      const s0 = from + ((to - from) * i) / m, s1 = from + ((to - from) * (i + 1)) / m, a = ring[k], b = ring[(k + 1) % sides], na: P3 = [0, a[0], a[1]], nb: P3 = [0, b[0], b[1]];
      face([[s0, l + a[0] * r, h + a[1] * r], [s1, l + a[0] * r, h + a[1] * r], [s1, l + b[0] * r, h + b[1] * r], [s0, l + b[0] * r, h + b[1] * r]], [na, na, nb, nb], hex, 0);
    }
  };
  const geo = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aRoad", new THREE.Float32BufferAttribute(road, 4)); g.setAttribute("aFace", new THREE.Float32BufferAttribute(nrm, 3));
    return g;
  };
  return { face, band, box, pipe, geo };
}

export function buildTunnel(kit: VenueKit, tools: TunnelTools): (night: number) => void {
  const { circuit, arch, facing, instance, keep } = kit, { fine, uniforms, bake, tag } = tools, [tIn, tOut] = circuit.tunnel!, len = circuit.totalLengthM;
  const L = (tOut - tIn) * len, hw = circuit.trackHalfWidthM, W = hw + TUNNEL_VERGE_M, open: [number, number] = [L * 0.2, L * 0.8];
  const frames = new Map<number, ReturnType<typeof sampleFrame>>();
  const frame = (s: number) => { const k = Math.round(s * 100); let f = frames.get(k); if (!f) frames.set(k, (f = sampleFrame(fine.frames, tIn + s / len))); return f; };
  const at = (s: number, l: number, h: number) => { const f = frame(s); return new THREE.Vector3(f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l); };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = shadow; arch.add(m); return m; };
  const light = { uDay: { value: 1 }, uLamp: { value: 1 }, uLen: { value: L }, uOpen: { value: new THREE.Vector2(...open) } };

  // --- Lining and everything fixed to it ---
  const inner = batch(at), WALL = "#c0b9a9", FOOT = "#a39c8e", BEAM = "#8f8878";
  const bays = Math.round(L / 6), bay = L / bays;
  inner.band(0, L, [-W + 1, CEIL], [W - 1, CEIL], "#938c7c");
  for (const side of [-1, 1]) {
    inner.band(0, L, [side * W, -0.04], [side * (W + 0.05), 0.93], FOOT);
    inner.band(0, L, [side * (W + 0.5), 4.75], [side * (W - 1), CEIL], "#a69f8e");
    for (const [a, b] of side > 0 ? [[0, L]] : [[0, open[0]], [open[1], L]]) {
      inner.band(a, b, [side * (W + 0.05), 0.93], [side * (W + 0.42), 0.95], FOOT);
      inner.band(a, b, [side * (W + 0.42), 0.95], [side * (W + 0.42), 3.05], "#d2ccbe");
      inner.band(a, b, [side * (W + 0.42), 3.05], [side * (W + 0.5), 3.13], "#3b3934", { grain: 0 });
      inner.band(a, b, [side * (W + 0.5), 3.13], [side * (W + 0.5), 4.75], WALL);
    }
  }
  inner.band(...open, [-W - 0.05, 0.93], [-W - 1.2, 0.95], FOOT); inner.band(...open, [-W - 0.5, 4.3], [-W - 0.5, 4.75], WALL); inner.band(...open, [-W - 0.5, 4.3], [-W - 1.3, 4.3], WALL);
  const pillars = Math.round((open[1] - open[0]) / 5.4);
  for (let i = 0; i <= pillars; i++) { const s = open[0] + ((open[1] - open[0]) * i) / pillars; inner.box(s - 0.42, s + 0.42, -W - 1.15, -W - 0.42, 0.93, 4.32, "#cfc8b8"); }
  for (let i = 0; i < bays; i++) inner.box((i + 0.5) * bay - 0.24, (i + 0.5) * bay + 0.24, 1.25 - W, W - 1.25, CEIL - 0.42, CEIL, BEAM);
  inner.pipe(0.4, L - 0.4, W + 0.35, 4.2, 0.09, "#2b2d30", 6, 2.6); inner.pipe(0.4, L - 0.4, W + 0.38, 3.72, 0.065, "#8e2f28", 6, 2.6);
  for (let i = 0; i < bays; i++) inner.box(i * bay + 0.3, i * bay + 0.36, W + 0.24, W + 0.5, 3.6, 4.34, "#55565a", 0);
  // The jambs and lintels of both portals catch the same light
  for (const [a, b, e, dir] of [[-1.3, 0, 0, 1], [L, L + 1.2, L, -1]]) {
    const low = CEIL - 0.26;
    for (const side of [-1, 1]) { const w = side * (W - 0.01), out = side * (W + 0.55); inner.face([[e, w, -0.1], [e, out, -0.1], [e, out, CEIL], [e, w, CEIL]], [dir, 0, 0], WALL); inner.face([[a, w, -0.1], [b, w, -0.1], [b, w, low], [a, w, low]], [0, -side, 0], WALL); }
    inner.face([[a, -W, low], [b, -W, low], [b, W, low], [a, W, low]], [0, 0, -1], WALL); inner.face([[e, -W, low], [e, W, low], [e, W, CEIL], [e, -W, CEIL]], [dir, 0, 0], WALL);
  }
  // The glowing strips hang in shallow trays below the beams
  const strips = batch(at);
  for (const side of [-1, 1]) {
    const l = side * STRIP;
    inner.band(0.6, L - 0.6, [l - 0.25, 5.28], [l - 0.25, 5.12], "#7d7a72", { grain: 0, away: side > 0 }); inner.band(0.6, L - 0.6, [l + 0.25, 5.28], [l + 0.25, 5.12], "#7d7a72", { grain: 0, away: side < 0 });
    inner.band(0.6, L - 0.6, [l - 0.25, 5.12], [l + 0.25, 5.12], "#8d8a82", { grain: 0 });
    strips.band(0.6, L - 0.6, [l - 0.17, 5.1], [l + 0.17, 5.1], "#ffffff");
  }
  // Jet fans in pairs
  for (let s = 34; s < L - 20; s += 70) for (const l of [-0.6, 0.6]) {
    const c = (Math.round(s / bay - 0.5) + 1) * bay;
    inner.pipe(c - 1.55, c + 1.55, l, 5.04, 0.34, "#a4a7a8", 12, 4); inner.box(c - 0.9, c - 0.8, l - 0.05, l + 0.05, 5.3, CEIL, "#6a6c6e", 0); inner.box(c + 0.8, c + 0.9, l - 0.05, l + 0.05, 5.3, CEIL, "#6a6c6e", 0);
    for (const e of [-1, 1]) for (const [r, hex, d] of [[0.34, "#8f9294", 1.55], [0.27, "#121314", 1.56]] as const) for (let k = 0; k < 6; k++) {
      const p = (q: number): P3 => [c + e * d, l + Math.cos((q * Math.PI) / 6) * r, 5.04 + Math.sin((q * Math.PI) / 6) * r];
      inner.face([[c + e * d, l, 5.04], p(k * 2), p(k * 2 + 1), p(k * 2 + 2)], [e, 0, 0], hex, 0);
    }
  }
  // Emergency points on the land side: hose cabinet, switch box, phone and way-out signs
  const signs = batch(at), cells: number[] = [], sign = (s: number, w: number, h: number, tall: number, cell: number, l = W + 0.38) => { signs.face([[s - w / 2, l, h], [s + w / 2, l, h], [s + w / 2, l, h + tall], [s - w / 2, l, h + tall]], [0, -1, 0], "#ffffff", 0); cells.push(cell); };
  for (let s = 26, k = 0; s < L - 12; s += 30, k++) {
    sign(s + 3.2, 1.25, 2.3, 0.6, k % 2 ? 3 : 2);
    if (k % 2) continue;
    inner.box(s - 0.55, s + 0.55, W + 0.14, W + 0.43, 1.0, 2.5, "#a3221c", 0); sign(s, 1.02, 1.05, 1.4, 0, W + 0.135);
    inner.box(s + 1.3, s + 1.85, W + 0.2, W + 0.43, 1.1, 2.1, "#a9aaa6", 0); sign(s + 1.55, 0.46, 2.3, 0.7, 1);
  }
  const lining = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  lining.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, light, { tAsphalt: uniforms.tAsphalt });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRoad; attribute vec3 aFace; varying vec4 vRoad; varying vec3 vFace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = aRoad; vFace = aFace;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vRoad; varying vec3 vFace; uniform sampler2D tAsphalt;\n${GLSL_NOISE}\n${LIGHT}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec3 n = normalize(vFace); float s = vRoad.x, l = vRoad.y, h = vRoad.z, up = step(0.5, abs(n.z)), end = step(0.5, abs(n.x)), wall = (1.0 - up) * (1.0 - end);
        vec2 p = mix(vec2(mix(s, l, end), h), vec2(s, l), up);
        float fw = max(fwidth(p.x), fwidth(p.y)), grain = texture2D(tAsphalt, p / 1.9).r - 0.5, blot = fbm2(p * vec2(0.4, 0.75) + 3.0);
        // Water marks: thin runs that start and stop, washed out where a stripe gets smaller than a pixel
        float run = vnoise(vec2(p.x * 9.0, p.y * 0.3)) * 0.6 + vnoise(vec2(p.x * 21.0, p.y * 0.5 + 9.0)) * 0.4, clear = 1.0 - smoothstep(0.03, 0.12, fw);
        float tone = 0.78 + 0.36 * blot + 0.4 * grain * (1.0 - smoothstep(0.02, 0.12, fw));
        tone *= 1.0 - 0.17 * smoothstep(0.5, 0.82, run) * smoothstep(0.35, 0.65, vnoise(p * vec2(0.5, 0.9) + 21.0)) * clear * mix(1.0, 0.4, up);
        // Splashed dirt along the base, panel joints, and board marks on the ceiling
        tone *= 1.0 - 0.5 * (1.0 - up) * exp(-1.7 * max(h, 0.0)) * (0.5 + blot);
        float lines = 1.0 - smoothstep(0.06, 0.5, fw), joint = (1.0 - smoothstep(0.012, 0.03 + fw, abs(fract(s / 4.0 + 0.5) - 0.5) * 4.0)) * (1.0 - end);
        joint = max(joint, up * 0.35 * (1.0 - smoothstep(0.01, 0.025 + fw, abs(fract(l / 1.2 + 0.5) - 0.5) * 1.2)));
        tone *= 1.0 - 0.45 * joint * lines;
        // Corners stay darker: under the ledge of the ceiling and beside each beam
        float beam = (0.5 - abs(fract(s / ${bay.toFixed(4)}) - 0.5)) * ${bay.toFixed(4)};
        tone *= mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 1.1, ${(bay / 2).toFixed(4)} - beam - 0.24)), step(n.z, -0.5) * step(5.6, h));
        diffuseColor.rgb *= mix(1.0, tone, vRoad.w) * paintedLight(s, l, h, n);`);
  };
  lining.customProgramCacheKey = () => "monaco-tunnel-lining";
  add(inner.geo(), lining);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
  add(strips.geo(), glow).geometry.deleteAttribute("color");
  const signGeo = signs.geo(), signUv = new Float32Array(cells.length * 12);
  cells.forEach((cell, i) => [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(([u, v], k) => signUv.set([(cell + 0.02 + u * 0.96) / 4, v], i * 12 + k * 2)));
  signGeo.setAttribute("uv", new THREE.BufferAttribute(signUv, 2));
  const signMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: keep(makeCanvasTex(1024, 256, (ctx) => {
    const tile = (k: number, bg: string) => { ctx.fillStyle = bg; ctx.fillRect(k * 256, 0, 256, 256); ctx.fillStyle = ctx.strokeStyle = "#f4f2ea"; };
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = 12;
    tile(0, "#a3221c"); ctx.font = "700 62px Arial, sans-serif"; ctx.fillText("HOSE", 128, 56); for (const r of [62, 36]) { ctx.beginPath(); ctx.arc(128, 162, r, 0, 7); ctx.stroke(); } ctx.beginPath(); ctx.arc(128, 162, 10, 0, 7); ctx.fill();
    tile(1, "#c9502a"); ctx.font = "700 84px Arial, sans-serif"; ctx.fillText("SOS", 384, 62); ctx.lineWidth = 20; ctx.beginPath(); ctx.arc(384, 178, 48, Math.PI, 0); ctx.stroke(); ctx.fillRect(322, 170, 32, 54); ctx.fillRect(414, 170, 32, 54);
    // A running figure and the distance to the nearer end; mirrored cells point either way
    for (const k of [2, 3]) {
      tile(k, "#1b7a4c"); ctx.save(); ctx.translate(k * 256 + 128, 0); ctx.scale(k === 2 ? 1 : -1, 1);
      ctx.beginPath(); ctx.arc(-52, 52, 20, 0, 7); ctx.fill(); ctx.lineWidth = 22; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(-60, 88); ctx.lineTo(-76, 146); ctx.lineTo(-44, 176); ctx.lineTo(-62, 222); ctx.moveTo(-76, 146); ctx.lineTo(-112, 186); ctx.moveTo(-60, 92); ctx.lineTo(-22, 122); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, 128); ctx.lineTo(96, 128); ctx.moveTo(64, 88); ctx.lineTo(104, 128); ctx.lineTo(64, 168); ctx.stroke(); ctx.restore(); ctx.lineCap = "butt";
    }
  })) });
  add(signGeo, signMat).geometry.deleteAttribute("color");

  // --- The road: a multiplying layer over the asphalt, so it keeps its texture under the lamps ---
  const floor = batch(at);
  for (const [a, b] of [[[-W, -0.012], [-hw, 0.03]], [[-hw, 0.03], [hw, 0.03]], [[hw, 0.03], [W, -0.012]]] as Array<[[number, number], [number, number]]>) floor.band(0, L, a, b, "#ffffff");
  const gain = { value: new THREE.Color() }, floorMat = new THREE.ShaderMaterial({
    uniforms: { ...light, uGain: gain }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendEquation: THREE.AddEquation,
    vertexShader: "attribute vec4 aRoad; varying vec2 vP; void main() { vP = aRoad.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vP; uniform vec3 uGain;\n${LIGHT}
      void main() {
        float inside = smoothstep(0.0, 4.0, vP.x) * smoothstep(0.0, 4.0, uLen - vP.x), pool = exp(-pow((abs(vP.y) - ${STRIP}) / 0.7, 2.0));
        gl_FragColor = vec4(mix(vec3(1.0), (paintedLight(vP.x, vP.y, 0.0, vec3(0.0, 0.0, 1.0)) + vec3(0.16, 0.15, 0.13) * pool * uLamp) * uGain, inside), 1.0);
      }`,
  });
  add(floor.geo(), floorMat).renderOrder = 1;

  // --- Shell: sea wall, portals, roof terrace ---
  const shell = batch(at), SHELL = "#c9c2b3", hotelBays = 28, hotelEnd = hotelBays * BAY, DEEP = -8;
  // Below the hotel's bow the wall bulges out over the sea
  const sea: Array<[s: number, l: number]> = [[-0.6, -W - 1.6], [5, -W - 5], [44, -W - 5], [50, -W - 1.35]];
  for (let i = 1; i < sea.length; i++) { const [s0, l0] = sea[i - 1], [s1, l1] = sea[i], m = Math.ceil((s1 - s0) / 6); for (let k = 0; k < m; k++) { const a = k / m, b = (k + 1) / m, sa = s0 + (s1 - s0) * a, sb = s0 + (s1 - s0) * b, la = l0 + (l1 - l0) * a, lb = l0 + (l1 - l0) * b; shell.face([[sa, la, DEEP], [sb, lb, DEEP], [sb, lb, ROOF], [sa, la, ROOF]], [0, -1, 0], SHELL); } }
  shell.band(50, open[0], [-W - 1.35, DEEP], [-W - 1.35, ROOF], SHELL, { away: true }); shell.band(open[1], L, [-W - 1.35, DEEP], [-W - 1.35, ROOF], SHELL, { away: true });
  shell.band(...open, [-W - 1.35, DEEP], [-W - 1.35, 0.95], SHELL, { away: true }); shell.band(...open, [-W - 1.35, 4.3], [-W - 1.35, ROOF], SHELL, { away: true });
  shell.band(...open, [-W - 1.2, 0.96], [-W - 1.45, 0.96], SHELL); shell.band(...open, [-W - 1.3, 4.29], [-W - 1.4, 4.29], SHELL, { away: true });
  const EDGE = 25;
  shell.band(0, L, [-W - 1.35, ROOF - 0.03], [EDGE, ROOF - 0.03], "#bdb5a4", { step: 5.2 }); shell.band(0, L, [EDGE, ROOF - 0.03], [EDGE, -4], SHELL, { away: true, step: 5.2 });
  for (const [l0, l1, h0, h1] of [[-W - 2, -W - 1.7, ROOF - 0.75, ROOF + 0.95]]) for (const [a, b] of [[[l0, h0], [l0, h1]], [[l0, h1], [l1, h1]], [[l1, h1], [l1, h0]], [[l0, h0], [-W - 1.35, h0]], [[l1, ROOF - 0.03], [-W - 1.35, ROOF - 0.03]]] as Array<[[number, number], [number, number]]>) shell.band(hotelEnd - 4, L, a, b, "#dcd6c9", { away: true, step: 5.2 });
  for (const [s0, s1, top] of [[-1.3, -0.01, ROOF], [L + 0.01, L + 1.2, ROOF + 0.95]]) {
    shell.box(s0, s1, -W - 1.75, W + 1.75, CEIL - 0.25, top, "#d5cebf"); shell.box(s0, s1, -W - 1.75, -W, DEEP, CEIL, "#d5cebf"); shell.box(s0, s1, W, W + 1.75, DEEP, CEIL, "#d5cebf");
    shell.box(s0 + 0.2, s1 - 0.2, W + 1.7, EDGE, DEEP, top, SHELL);
  }
  // The wing wall sweeps down from the hotel to the approach
  const wing = (s: number) => 1.1 + 7.4 * ((s + 36) / 35) ** 2.3, bankSide = batch(at), LAWN = "#5f7a3d";
  for (let k = 0; k < 14; k++) {
    const s0 = -36 + 2.5 * k, s1 = s0 + 2.5, a = wing(s0), b = wing(s1), l0 = W + 2.3, l1 = l0 + 0.55;
    shell.face([[s0, l0, -2], [s1, l0, -2], [s1, l0, b], [s0, l0, a]], [0, -1, 0], "#cfc7b5"); shell.face([[s0, l0, a], [s1, l0, b], [s1, l1, b], [s0, l1, a]], [0, 0, 1], "#e4decf");
    bankSide.face([[s0, l1, a - 0.15], [s1, l1, b - 0.15], [s1, l1 + 2 + b * 1.25, -1], [s0, l1 + 2 + a * 1.25, -1]], [0, 0, 1], LAWN);
  }
  shell.face([[-36, W + 2.3, -2], [-36, W + 2.85, -2], [-36, W + 2.85, wing(-36)], [-36, W + 2.3, wing(-36)]], [-1, 0, 0], "#cfc7b5");
  shell.box(-1.1, -0.1, W + 1.7, W + 13, -2, ROOF, SHELL);
  // Planted slope between the promenade and the sea wall
  bankSide.band(4, L - 2, [-W - 1.3, -1.35], [-W - 9.2, -5.1], LAWN, { away: true, step: 5.2 });
  for (const [a, b, hex] of [[-W + 0.2, 1.6, LAWN], [4.2, 13, "#6b8745"], [15.4, EDGE - 0.6, LAWN]] as const) bankSide.band(hotelEnd + 5, L - 3, [a, ROOF + 0.05], [b, ROOF + 0.05], hex, { away: true, step: 5.2 });
  const concrete = surfaceMaterial("monaco-concrete", uniforms, ["aS", "aH"], /* glsl */ `
    float fw = max(fwidth(v_aS), fwidth(v_aH)), lines = 1.0 - smoothstep(0.08, 0.5, fw), lift = fract(v_aH / 2.4);
    float run = vnoise(vec2(v_aS * 1.7, v_aH * 0.12)) * 0.6 + vnoise(vec2(v_aS * 6.0, v_aH * 0.3)) * 0.4;
    col = vColor.rgb * (0.72 + 0.35 * fbm2(vec2(v_aS, v_aH) * 0.5) + 0.25 * (texture2D(tAsphalt, vec2(v_aS, v_aH) / 2.1).r - 0.5)) * (1.0 - 0.28 * smoothstep(0.5, 0.85, run));
    float joint = max(1.0 - smoothstep(0.015, 0.035 + fw, abs(fract(v_aS / 4.0) - 0.5) * 4.0), 1.0 - smoothstep(0.015, 0.035 + fw, min(lift, 1.0 - lift) * 2.4));
    col *= 1.0 - 0.3 * joint * lines; rough = 0.9;
  `, [], { side: THREE.DoubleSide, vertexColors: true });
  const lit = (b: ReturnType<typeof batch>) => {
    const g = b.geo(), road = g.attributes.aRoad, pick = (axis: 0 | 2) => new THREE.BufferAttribute(Float32Array.from({ length: road.count }, (_, i) => road.getComponent(i, axis)), 1);
    g.setAttribute("aS", pick(0)); g.setAttribute("aH", pick(2)); g.deleteAttribute("aRoad"); g.deleteAttribute("aFace"); g.computeVertexNormals();
    return g;
  };
  add(lit(shell), concrete, true);
  add(lit(bankSide), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), true);
  // Cut stone holds the hill back beside the exit
  const rock = batch(at), slope = (s: number) => ROOF + 0.9 - 5.6 * ((s - L) / 28) ** 0.8;
  for (let k = 0; k < 10; k++) { const s0 = L + 2.8 * k, s1 = s0 + 2.8, a = slope(s0), b = slope(s1), l0 = W + 1.72 + k * 0.09, l1 = l0 + 0.09; rock.face([[s0, l0, -2], [s1, l1, -2], [s1, l1, b], [s0, l0, a]], [0, -1, 0], LAWN); rock.face([[s0, l0, a], [s1, l1, b], [s1, l1 + 0.6, b], [s0, l0 + 0.6, a]], [0, 0, 1], LAWN); rock.face([[s0, l0 + 0.6, a - 0.1], [s1, l1 + 0.6, b - 0.1], [s1, EDGE, 7.6], [s0, EDGE, 7.6]], [0, 0, 1], LAWN); }
  add(lit(rock), tools.stone, true);

  // --- Hotel: terraced storeys that follow the bend over the tunnel, stepping back as they climb ---
  const hotel: Part[] = [], WHITE = "#f6f2e9";
  /** Quads between two lines of equal length, seen from the side where line b lies "up" while the lines run to the left. */
  const sheet = (a: P3[], b: P3[], hex: string, storey = -1) => {
    const p: number[] = [], uv: number[] = [];
    for (let i = 1; i < a.length; i++) {
      const [q0, q1, r0, r1] = [a[i - 1], a[i], b[i - 1], b[i]].map((v) => at(...v).toArray());
      p.push(...q0, ...r0, ...r1, ...q0, ...r1, ...q1);
      if (storey < 0) for (let k = 0; k < 6; k++) uv.push(0.01, 0.98);
      else { const u0 = (i * 2) / 4 + storey, u1 = u0 + 0.5, v0 = storey / 4 + 0.004, v1 = v0 + 0.22; uv.push(u0, v0, u0, v1, u1, v1, u0, v0, u1, v1, u1, v0); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    hotel.push([g, hex]);
  };
  const plan = (k: number) => ({ from: [2.6, 0, 1, 2.2, 3.6, 5.2, 7, 9][k], bays: hotelBays - k, sea: W + [5.2, 5.6, 5.3, 4.8, 4.1, 3.2, 2.1, 0.8][k], land: 15.5 - Math.max(0, k - 3) });
  /** Outline of a storey, pulled in by `inset`: along the front, down the sea side, across the far end and back up the land side. */
  const outline = (k: number, inset: number, h: number) => {
    const { from, bays: n, sea: out, land } = plan(k), long = n * BAY, lo: P3[] = [], hi: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const s = from + inset + (i / n) * (long - 2 * inset), cut = i === 0 || i === n ? 1 : 0;
      lo.push([s, -out + inset + cut * 5.5, h]); hi.push([s, land - Math.min(inset, 0.4) - cut * 4, h]);
    }
    return { lo, hi, ring: [hi[0], ...lo, ...[...hi].reverse()] };
  };
  const boxAt = (s: number, l: number, h: number, ds: number, dl: number, dh: number, hex: string) => { const p = at(s, l, h), f = frame(s); hotel.push(tag(makeBox(dl, dh, ds).applyMatrix4(facing(p.x, p.y, p.z, f.tangent[0], f.tangent[2])), hex)); };
  for (let k = 0; k <= 7; k++) {
    const h = ROOF + 0.02 + k * STOREY, slab = outline(k, 0, h), under = outline(k, 0, h - 0.4), rim = k < 7 ? 0.62 : 0.9;
    sheet(slab.lo, slab.hi, k < 7 ? "#d6ccba" : "#b9b2a4"); sheet(under.hi, under.lo, "#d3ccbf");
    sheet(under.ring, outline(k, 0, h + rim).ring, WHITE); sheet(outline(k, 0, h + rim).ring, outline(k, 0.18, h + rim).ring, WHITE); sheet(outline(k, 0.18, h + rim).ring, outline(k, 0.18, h).ring, "#e4ded1");
    if (k === 7) break;
    sheet(outline(k, 1.9, h).ring, outline(k, 1.9, h + STOREY - 0.4).ring, "#ffffff", k);
    const { from, bays: n, sea: out, land } = plan(k);
    // Glass above the parapet, party walls between the terraces, awnings and planters here and there
    sheet(outline(k, 0.08, h + rim).lo, outline(k, 0.08, h + 1.05).lo, "#9fb0b6");
    for (let i = 1; i < n; i++) {
      const s = from + i * BAY, luck = (i * 7 + k * 5) % 11;
      boxAt(s, -out + 1.05, h + 1.4, 0.16, 1.7, 2.8, WHITE);
      if (luck < 3 || (k === 2 && i < 4)) { const q = (inset: number, y: number): P3[] => [[s + 0.4, -out + inset, y], [s + BAY - 0.4, -out + inset, y]]; if (i < n - 1) { sheet(q(0.7, h + 2.35), q(1.88, h + 2.85), "#84382c"); sheet(q(1.88, h + 2.84), q(0.7, h + 2.34), "#6d2d24"); } }
      else if (luck > 7) boxAt(s + BAY / 2, -out + 0.5, h + 0.75, BAY - 1.6, 0.5, 0.45, "#5d7d3c");
    }
    for (let l = 5.5 - out; l < land - 4; l += 4.4) boxAt(from + 1.05, l, h + 1.4, 1.7, 0.16, 2.8, WHITE);
  }
  const deck = ROOF + 7 * STOREY;
  for (const [s, l, ds, dl, dh, hex] of [[52, 4, 26, 8, 3, "#e9e4da"], [52, 4, 27, 9, 0.3, "#f6f2e9"], [84, 1.5, 18, 7, 0.55, "#efe9dc"], [84, 1.5, 16.6, 5.6, 0.62, "#3fa8c4"], [104, 4, 12, 6, 2.6, "#e9e4da"], [30, 2, 12, 9, 0.4, "#5d7d3c"], [122, 1, 12, 9, 0.4, "#5d7d3c"]] as Array<[number, number, number, number, number, string]>) boxAt(s, l, deck + (dh === 0.3 ? 3.1 : dh / 2), ds, dl, dh, hex);

  // --- Garden terrace over the rest: the hall with the painted hexagon roof, hedges and trees ---
  const hall = at((0.525 - tIn) * len, 8.5, ROOF), face = frame((0.525 - tIn) * len).tangent, m = facing(hall.x, hall.y, hall.z, face[0], face[2]), hue = ["#d8572f", "#e9a13b", "#3f79b8", "#5c4fa0", "#79b6d8", "#efe6d0"];
  const ring = new THREE.CylinderGeometry(14, 14, 3.5, 6, 1, true).toNonIndexed(), ringUv = ring.attributes.uv;
  for (let i = 0; i < ringUv.count; i++) ringUv.setXY(i, ringUv.getX(i) * 6, 0.004 + ringUv.getY(i) * 0.245);
  ring.computeVertexNormals();
  hotel.push([ring.translate(0, 1.75, 0).applyMatrix4(m), "#ffffff"], tag(new THREE.CylinderGeometry(15.2, 15.2, 0.5, 6).translate(0, 3.7, 0).applyMatrix4(m), "#f4eee2"));
  for (let k = 5; k > 0; k--) for (let q = 0; q < 6; q++) hotel.push(tag(new THREE.CylinderGeometry(k * 2.9, k * 2.9, 0.3, 1, 1, false, (q * Math.PI) / 3, Math.PI / 3).translate(0, 4.05 + (5 - k) * 0.12, 0).applyMatrix4(m), hue[(q + k * 2) % 6]));
  for (let s = hotelEnd + 8; s < L - 8; s += 5.6) for (const l of [-W + 0.6, 14.2]) if (l < 0 || Math.abs(s - (0.525 - tIn) * len) > 19) boxAt(s, l, ROOF + 0.45, 4.6, 0.8, 0.8, "#4d6b30");
  instance(bake(hotel), tools.glazed, [new THREE.Matrix4()], arch, [C("#ffffff")]);
  for (const [s, l, size] of [[30, 0, 0.75], [30, 5, 0.8], [122, -1, 0.75], [122, 4, 0.8]]) { const p = at(s, l, deck + 0.3); tools.palm(p.x, p.y, p.z, size); }
  for (let s = hotelEnd + 12; s < L - 44; s += 11) { const p = at(s, 19.5, ROOF); tools.tree(p.x, p.y, p.z, 0.62); }
  // A few palms along the promenade: enough to frame the sea, not to hide it
  for (let s = 20; s < L - 10; s += 47) { const p = at(s, -W - 13, -5.3); tools.palm(p.x, p.y, p.z, 0.85); }

  return (night) => {
    light.uDay.value = 1 - night; light.uLamp.value = 1 + 0.3 * night;
    // Only sky light gets in here, and it is blue: the layer turns it into lamp light
    gain.value.setRGB(...((night === 1 ? [27, 18.5, 12] : night ? [3.1, 2.7, 2] : [3.5, 2.3, 1.55]) as [number, number, number]));
    glow.color.setScalar(2.6 - 0.8 * night); signMat.color.setScalar(0.62);
  };
}
