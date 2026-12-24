import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, makeBox, makeCanvasTex, sampleFrame, surfaceMaterial, TUNNEL_VERGE_M, type SurfaceUniforms } from "./nightflight-scene-builders";
import { mulberry } from "./nightflight-noise";
import { buildPeople, type Person } from "./nightflight-people";
import { ASHLAR, CREAM, GRASS, landmarkMaterial, LEAF, Mason, RUSTIC, shrub, STONE, umbrellaPine } from "./nightflight-venue-monaco-landmarks";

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

const CEIL = 5.7, ROOF = 7.4, STOREY = 3.4, BAY = 7;
const LAMP_L = 0.3, LAMP_H = 4.72, PITCH = 1.35; // lamps: metres behind the barrier line, height, and from one to the next
const SMOOTH = 0, CONCRETE = 1, TILES = 2, SHUTTER = 3, RAIL = 4;

const LIGHT = /* glsl */ `
uniform float uDay, uLamp, uLen, uW, uPillarPitch, uLampPitch; uniform vec2 uOpen;
float openAt(float s) { return smoothstep(uOpen.x - 2.0, uOpen.x + 4.0, s) * (1.0 - smoothstep(uOpen.y - 4.0, uOpen.y + 2.0, s)); }
/** One long row of lamps over the land side, a second one where the sea side is closed. Exponents instead of physics: this is a painting. */
vec3 lampLight(float s, float l, float h, vec3 n) {
  float sum = 0.1;
  for (int k = 0; k < 2; k++) {
    vec2 d = vec2((k == 0 ? 1.0 : -1.0) * (uW + ${LAMP_L}) - l, ${LAMP_H} - h); float r = length(d) + 0.05, on = k == 0 ? 1.0 : 1.0 - openAt(s);
    sum += on * (0.42 + 0.58 * dot(n.yz, d) / r) * (1.05 * exp(-r / 2.4) + 0.12) * (1.0 - 0.9 * exp(-r * 1.1) * cos(6.2832 * s / uLampPitch));
  }
  return mix(vec3(1.0, 0.8, 0.6), vec3(1.0, 0.86, 0.68), smoothstep(0.1, 0.9, sum)) * sum * uLamp;
}
/** Pillar shadows follow the spacing of the openings on this lap. */
float gaps(float s, float blur) { return smoothstep(0.42 - blur, 0.5 + blur, abs(fract((s - uOpen.x) / uPillarPitch + 0.5) - 0.5) * uPillarPitch); }
/** Daylight from the portals and from the open side. */
vec3 dayLight(float s, float l, float h, vec3 n) {
  float sky = 0.0, off = max(l + uW + 0.7, 0.0);
  for (int k = 0; k < 3; k++) { vec2 d = vec2(-uW - 0.8 - l, 1.6 + 1.05 * float(k) - h); float r = max(length(d), 0.5); sky += (max(dot(n.yz, d), 0.0) / r + 0.4 * abs(n.x)) * max(-d.x, 0.0) / (r * r); }
  float outside = step(l, -uW - 0.4) * max(-n.y, 0.0), ends = 0.5 * exp(-max(s, 0.0) / 6.0) + 0.75 * exp(-max(uLen - s, 0.0) / 10.0);
  return vec3(0.9, 0.97, 1.05) * uDay * (openAt(s) * (0.03 + 0.62 * sky * mix(1.0, gaps(s, 0.3), exp(-0.5 * off)) + 0.7 * outside) + ends);
}
/** How much of the lamps a surface mirrors towards the eye; blur is the width of its highlight in radians. All in road metres. */
float mirrored(float s, float l, float h, vec3 n, vec3 eye, float blur) {
  vec3 R = reflect(-eye, n); float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 q = vec2((k == 0 ? 1.0 : -1.0) * (uW + ${LAMP_L}) - l, ${LAMP_H} - h); float t = dot(q, R.yz) / max(dot(R.yz, R.yz), 1e-4);
    if (t <= 0.0) continue;
    float at = s + R.x * t, wide = 0.16 + blur * t, miss = length(q - R.yz * t) / wide;
    sum += exp(-miss * miss) * (0.16 / wide) * (k == 0 ? 1.0 : 1.0 - openAt(at)) * smoothstep(-6.0, 4.0, at) * (1.0 - smoothstep(uLen - 6.0, uLen + 2.0, at)) * (1.0 - 0.8 * cos(6.2832 * at / uLampPitch) * exp(-3.0 * blur * t));
  }
  return sum * (0.05 + 0.95 * pow(1.0 - max(dot(n, eye), 0.0), 5.0)) * uLamp;
}`;

type Frame = ReturnType<typeof sampleFrame>;
/** Faces in road metres, gathered into one geometry. */
function batch(frame: (s: number) => Frame) {
  const pos: number[] = [], col: number[] = [], road: number[] = [], nrm: number[] = [], dir: number[] = [];
  const face = (corners: [P3, P3, P3, P3], n: P3 | [P3, P3, P3, P3], hex: string, kind = CONCRETE) => {
    const { r, g, b } = C(hex), each = (Array.isArray(n[0]) ? n : [n, n, n, n]) as P3[];
    for (const i of [0, 1, 2, 0, 2, 3]) { const [s, l, h] = corners[i], { pos: p, right, tangent: t } = frame(s); pos.push(p[0] + right[0] * l, p[1] + h, p[2] + right[2] * l); dir.push(t[0], t[2]); col.push(r, g, b); road.push(s, l, h, kind); nrm.push(...each[i]); }
  };
  /** A strip along the road between two points of its cross-section; it faces the middle of the tunnel, or away from it. */
  const band = (from: number, to: number, a: [l: number, h: number], b: [l: number, h: number], hex: string, { kind = CONCRETE, away = false, step = 2.6 } = {}) => {
    const dl = b[0] - a[0], dh = b[1] - a[1], len = Math.hypot(dl, dh), k = (dh * (a[0] + b[0]) - dl * (a[1] + b[1] - 5.6) > 0) === away ? 1 : -1, n: P3 = [0, (dh / len) * k, (-dl / len) * k], m = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i < m; i++) { const s0 = from + ((to - from) * i) / m, s1 = from + ((to - from) * (i + 1)) / m; face([[s0, ...a], [s1, ...a], [s1, ...b], [s0, ...b]], n, hex, kind); }
  };
  const box = (s0: number, s1: number, l0: number, l1: number, h0: number, h1: number, hex: string, kind = CONCRETE) => {
    face([[s0, l0, h0], [s0, l1, h0], [s0, l1, h1], [s0, l0, h1]], [-1, 0, 0], hex, kind); face([[s1, l0, h0], [s1, l1, h0], [s1, l1, h1], [s1, l0, h1]], [1, 0, 0], hex, kind);
    face([[s0, l0, h0], [s1, l0, h0], [s1, l0, h1], [s0, l0, h1]], [0, -1, 0], hex, kind); face([[s0, l1, h0], [s1, l1, h0], [s1, l1, h1], [s0, l1, h1]], [0, 1, 0], hex, kind);
    face([[s0, l0, h0], [s1, l0, h0], [s1, l1, h0], [s0, l1, h0]], [0, 0, -1], hex, kind); face([[s0, l0, h1], [s1, l0, h1], [s1, l1, h1], [s0, l1, h1]], [0, 0, 1], hex, kind);
  };
  /** A square bar that follows the bends. */
  const bar = (from: number, to: number, l0: number, l1: number, h0: number, h1: number, hex: string, kind = SMOOTH, step = 2.6) => {
    const m = Math.max(1, Math.round((to - from) / step));
    for (let i = 0; i < m; i++) {
      const a = from + ((to - from) * i) / m, b = from + ((to - from) * (i + 1)) / m, side = (l: number, h: number, l2: number, h2: number, n: P3) => face([[a, l, h], [b, l, h], [b, l2, h2], [a, l2, h2]], n, hex, kind);
      side(l0, h0, l0, h1, [0, -1, 0]); side(l1, h0, l1, h1, [0, 1, 0]); side(l0, h0, l1, h0, [0, 0, -1]); side(l0, h1, l1, h1, [0, 0, 1]);
    }
  };
  /** A smooth profile pulled along the road, its normals to the left of the line as it is drawn (l to the right, h up). */
  const loft = (from: number, to: number, line: Array<[l: number, h: number]>, hex: string, kind: number, step: number, closed = false) => {
    const N = line.length, pt = (i: number) => (closed ? line[(i + N) % N] : line[Math.min(N - 1, Math.max(0, i))]), m = Math.max(1, Math.round((to - from) / step));
    const normals = line.map((_, i): P3 => { const [a, b] = pt(i - 1), [c, d] = pt(i + 1), l = Math.hypot(c - a, d - b); return [0, -(d - b) / l, (c - a) / l]; });
    for (let i = 0; i < m; i++) for (let k = 0; k < (closed ? N : N - 1); k++) {
      const s0 = from + ((to - from) * i) / m, s1 = from + ((to - from) * (i + 1)) / m, j = (k + 1) % N;
      face([[s0, ...line[k]], [s1, ...line[k]], [s1, ...line[j]], [s0, ...line[j]]], [normals[k], normals[k], normals[j], normals[j]], hex, kind);
    }
  };
  /** A round bar along the road. */
  const pipe = (from: number, to: number, l: number, h: number, r: number, hex: string, sides: number, step: number) => loft(from, to, Array.from({ length: sides }, (_, i) => [l + Math.cos((-i / sides) * 6.2832) * r, h + Math.sin((-i / sides) * 6.2832) * r]), hex, SMOOTH, step, true);
  const geo = () => {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [["position", pos, 3], ["color", col, 3], ["aRoad", road, 4], ["aFace", nrm, 3], ["aDir", dir, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    return g;
  };
  return { face, band, box, bar, loft, pipe, geo };
}

export function buildTunnel(kit: VenueKit, tools: TunnelTools): (night: number) => void {
  const { circuit, arch, facing, instance, keep } = kit, { fine, uniforms, bake, tag } = tools, [tIn, tOut] = circuit.tunnel!, len = circuit.totalLengthM;
  const L = (tOut - tIn) * len, hw = circuit.trackHalfWidthM, W = hw + TUNNEL_VERGE_M, open: [number, number] = [L * 0.2, L * 0.8];
  const openings = open[1] - open[0], pillars = Math.max(1, Math.round(openings / 5.4)), pillarPitch = openings / pillars;
  const mods = Math.max(1, Math.round(L / (PITCH * 4))), mod = L / mods, lampPitch = mod / 4;
  const frames = new Map<number, Frame>();
  const frame = (s: number) => { const k = Math.round(s * 100); let f = frames.get(k); if (!f) frames.set(k, (f = sampleFrame(fine.frames, tIn + s / len))); return f; };
  const at = (s: number, l: number, h: number) => { const f = frame(s); return new THREE.Vector3(f.pos[0] + f.right[0] * l, f.pos[1] + h, f.pos[2] + f.right[2] * l); };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = shadow; arch.add(m); return m; };
  const light = { uDay: { value: 1 }, uLamp: { value: 1 }, uLen: { value: L }, uW: { value: W }, uOpen: { value: new THREE.Vector2(...open) }, uPillarPitch: { value: pillarPitch }, uLampPitch: { value: lampPitch } };

  // --- Lining and everything fixed to it ---
  const inner = batch(frame), RAW = "#8f897c", DARK = "#77726a", T = W + 0.62; // T: the tiled wall behind the barrier
  const bays = Math.round(L / 6), bay = L / bays, doors = [7, 8, 25, 26, 45, 46];
  inner.band(0, L, [-W - 0.62, CEIL], [T, CEIL], "#8a867b");
  for (let i = 0; i < bays; i++) inner.box((i + 0.5) * bay - 0.2, (i + 0.5) * bay + 0.2, 0.2 - W, W - 0.9, CEIL - 0.3, CEIL, "#837e72");
  for (const side of [-1, 1]) inner.band(0, L, [side * (W - 0.02), -0.03], [side * (W + 0.3), 0.02], DARK);
  // Land side: tiles between dark steel strips, now and then a pair of roller shutters set back between concrete piers
  inner.band(0, L, [W + 0.3, 0.02], [W + 0.34, 0.32], DARK); inner.band(0, L, [T, 4.2], [T, CEIL], RAW);
  for (let i = 0; i < mods; i++) {
    const a = i * mod, b = a + mod;
    for (const s of doors.includes(i) ? [a] : [a, a + mod / 2]) inner.box(s - 0.05, s + 0.05, T - 0.05, T, 0.3, 4.2, "#24221f", SMOOTH);
    if (!doors.includes(i)) { inner.band(a, b, [W + 0.34, 0.32], [T, 0.34], DARK); inner.band(a, b, [T, 0.32], [T, 4.2], "#d6cdb8", { kind: TILES }); continue; }
    inner.band(a, b, [T + 0.6, 0.02], [T + 0.6, 4.2], "#74706a", { kind: SHUTTER }); inner.band(a, b, [T, 4.2], [T + 0.6, 4.2], DARK); inner.band(a, b, [W + 0.34, 0.02], [T + 0.6, 0.02], DARK);
    for (const s of [a + 0.45, b - 0.45]) inner.box(s - 0.42, s + 0.42, T - 0.12, T + 0.6, 0, 4.2, "#a39c8d");
  }
  // Sea side: concrete where it is closed, a parapet with pillars where it is open
  for (const [a, b] of [[0, open[0]], [open[1], L]]) {
    inner.band(a, b, [-T, 0.02], [-T, CEIL], "#a29b8c"); for (let k = 0, m = Math.round((b - a) / (mod * 2)); k <= m; k++) { const s = a + ((b - a) * k) / m; inner.box(s - 0.3, s + 0.3, -T, -T + 0.16, 0.02, CEIL, RAW); }
  }
  inner.band(...open, [-W - 0.3, 0.02], [-W - 0.36, 0.93], RAW); inner.band(...open, [-W - 0.36, 0.93], [-W - 1.2, 0.95], RAW); inner.band(...open, [-W - 0.3, 4.3], [-W - 0.3, CEIL], RAW); inner.band(...open, [-W - 0.3, 4.3], [-W - 1.3, 4.3], DARK);
  for (let i = 0; i <= pillars; i++) { const s = open[0] + pillarPitch * i; inner.box(s - 0.42, s + 0.42, -W - 1.15, -W - 0.4, 0.93, 4.32, "#b3ac9d"); }
  inner.bar(0.3, L - 0.3, -W - 0.24, -W + 0.12, 4.98, 5.3, "#7b7f80"); // air duct
  for (let i = 0; i < bays * 2; i++) inner.box(i * bay * 0.5 + 0.8, i * bay * 0.5 + 0.86, -W - 0.26, -W + 0.14, 4.95, 5.34, "#4c4f51", SMOOTH);
  // White steel barriers with their posts; an orange gate stands in front of the shutters
  const beam = (side: number, h: number): Array<[number, number]> => ([[0, -0.15], [0.05, -0.135], [0.08, -0.1], [0.08, -0.07], [0.02, -0.015], [0.02, 0.015], [0.08, 0.07], [0.08, 0.1], [0.05, 0.135], [0, 0.15]] as const).map(([d, y]): [number, number] => [side * (W + 0.1 - d), h + y]);
  const rails = (from: number, to: number, side: number, hex: string) => { for (const h of [0.27, 0.61, 0.95]) { const line = beam(side, h); inner.loft(from, to, side > 0 ? line : line.reverse(), hex, RAIL, 2.6); } };
  const gates = [7, 25, 45].map((i): [number, number] => [(i + 0.2) * mod, (i + 1.1) * mod]);
  rails(0, L, -1, "#efece4"); [0, ...gates.map((g) => g[1])].forEach((s, i) => rails(s, gates[i]?.[0] ?? L, 1, "#efece4"));
  for (const [a, b] of gates) { rails(a, b, 1, "#cf3a16"); for (const s of [a, b]) for (let k = 0; k < 5; k++) inner.box(s - 0.3 + k * 0.12, s - 0.18 + k * 0.12, W - 0.03, W + 0.24, 0.02, 1.2, k % 2 ? "#e9e4da" : "#cf3a16", SMOOTH); }
  for (let s = 1; s < L; s += 2) for (const side of [-1, 1]) inner.box(s - 0.06, s + 0.06, Math.min(side * (W + 0.11), side * (W + 0.25)), Math.max(side * (W + 0.11), side * (W + 0.25)), 0, 1.16, "#6d6c69", SMOOTH);
  // Cables and pipes over the tiles, and the tray that carries the lamps
  inner.bar(0.3, L - 0.3, W + 0.18, T, 4.22, 4.27, "#5d6163"); inner.pipe(0.4, L - 0.4, W + 0.52, 4.34, 0.05, "#2b2d30", 5, 2.6); inner.pipe(0.4, L - 0.4, W + 0.5, 5.2, 0.09, "#6f716f", 6, 2.6); inner.pipe(0.4, L - 0.4, W + 0.52, 4.98, 0.045, "#6b332c", 5, 2.6);
  // The jambs and lintels of both portals catch the same light
  for (const [a, b, e, d] of [[-1.3, 0, 0, 1], [L, L + 1.2, L, -1]]) {
    const low = CEIL - 0.26;
    for (const side of [-1, 1]) { const w = side * (W - 0.01), out = side * (T + 0.7); inner.face([[e, w, -0.1], [e, out, -0.1], [e, out, CEIL], [e, w, CEIL]], [d, 0, 0], RAW); inner.face([[a, w, -0.1], [b, w, -0.1], [b, w, low], [a, w, low]], [0, -side, 0], RAW); }
    inner.face([[a, -W, low], [b, -W, low], [b, W, low], [a, W, low]], [0, 0, -1], RAW); inner.face([[e, -W, low], [e, W, low], [e, W, CEIL], [e, -W, CEIL]], [d, 0, 0], RAW);
  }
  // Lamps: every other one is cooler
  const lamps = batch(frame), halo: number[] = [], haloHue: number[] = [], hues = ["#ff9d3c", "#ffe2b8"];
  for (let i = 0; i < mods * 4; i++) for (const side of [1, -1]) {
    const s = (i + 0.5) * lampPitch; if (s < 1 || s > L - 1 || (side < 0 && s > open[0] - 1 && s < open[1] + 1)) continue;
    const l = side * (W + LAMP_L), hex = hues[i % 2], dl = 0.13, dh = 0.1; // the face leans into the tunnel
    lamps.face([[s - 0.27, l + side * dl, LAMP_H - dh], [s + 0.27, l + side * dl, LAMP_H - dh], [s + 0.27, l - side * dl, LAMP_H + dh], [s - 0.27, l - side * dl, LAMP_H + dh]], [0, -side, -1], hex, SMOOTH);
    inner.box(s - 0.3, s + 0.3, Math.min(l, l + side * 0.24), Math.max(l, l + side * 0.24), LAMP_H + 0.02, LAMP_H + 0.16, "#3a3b3c", SMOOTH);
    const p = at(s, l - side * 0.08, LAMP_H - 0.04), c = C(hex); halo.push(p.x, p.y, p.z); haloHue.push(c.r, c.g, c.b);
  }
  // Jet fans in pairs
  for (let s = 34; s < L - 20; s += 70) for (const l of [-0.9, 0.3]) {
    const c = (Math.round(s / bay - 0.5) + 1) * bay;
    inner.pipe(c - 1.55, c + 1.55, l, 5.06, 0.32, "#8f9293", 12, 4); for (const e of [-0.85, 0.85]) inner.box(c + e - 0.05, c + e + 0.05, l - 0.05, l + 0.05, 5.3, CEIL, "#4a4c4e", SMOOTH);
    for (const e of [-1, 1]) for (const [r, hex, d] of [[0.32, "#8f9294", 1.55], [0.26, "#0c0d0e", 1.56]] as const) for (let k = 0; k < 6; k++) {
      const p = (q: number): P3 => [c + e * d, l + Math.cos((q * Math.PI) / 6) * r, 5.06 + Math.sin((q * Math.PI) / 6) * r];
      inner.face([[c + e * d, l, 5.06], p(k * 2), p(k * 2 + 1), p(k * 2 + 2)], [e, 0, 0], hex, SMOOTH);
    }
  }
  // Emergency points on the land side: hose cabinet, switch box, phone and way-out signs
  const signs = batch(frame), cells: number[] = [], sign = (s: number, w: number, h: number, tall: number, cell: number, l = T - 0.03) => { signs.face([[s - w / 2, l, h], [s + w / 2, l, h], [s + w / 2, l, h + tall], [s - w / 2, l, h + tall]], [0, -1, 0], "#ffffff", SMOOTH); cells.push(cell); };
  for (let s = 22, k = 0; s < L - 12; s += 30, k++) {
    let i = Math.floor(s / mod); while (doors.includes(i) || doors.includes(i + 1)) i++; const c = (i + 0.25) * mod;
    sign(c + mod / 2, 1.25, 2.5, 0.6, k % 2 ? 3 : 2);
    if (k % 2) continue;
    inner.box(c - 0.55, c + 0.55, T - 0.28, T, 1.2, 2.7, "#a3221c", SMOOTH); sign(c, 1.02, 1.25, 1.4, 0, T - 0.285);
    inner.box(c + mod / 2 - 0.3, c + mod / 2 + 0.25, T - 0.2, T, 1.3, 2.2, "#a9aaa6", SMOOTH); sign(c + 0.95, 0.46, 1.9, 0.7, 1);
  }
  const lining = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  lining.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, light, { tAsphalt: uniforms.tAsphalt });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRoad; attribute vec3 aFace; attribute vec2 aDir; varying vec4 vRoad; varying vec3 vFace, vEye;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = aRoad; vFace = aFace; vec3 toEye = cameraPosition - position; vEye = vec3(dot(toEye.xz, aDir), dot(toEye.xz, vec2(-aDir.y, aDir.x)), toEye.y);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec4 vRoad; varying vec3 vFace, vEye; uniform sampler2D tAsphalt;\n${GLSL_NOISE}\n${LIGHT}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec3 n = normalize(vFace), eye = normalize(vEye); float s = vRoad.x, l = vRoad.y, h = vRoad.z, up = step(0.5, abs(n.z)), end = step(0.5, abs(n.x)), kind = floor(vRoad.w + 0.5);
        vec2 p = mix(vec2(mix(s, l, end), h), vec2(s, l), up);
        float fw = max(fwidth(p.x), fwidth(p.y)), fine = 1.0 - smoothstep(0.02, 0.14, fw), blot = fbm2(p * vec2(0.4, 0.75) + 3.0), tone = 1.0, gloss = 0.05, blur = 0.3;
        if (kind > 0.5 && kind < 1.5) {
          // Raw concrete: clouds drawn out along the shuttering boards, grit, a few water runs, dirt splashed up from the road
          float run = vnoise(vec2(p.x * 5.0, p.y * 0.4)) * 0.6 + vnoise(vec2(p.x * 13.0, p.y * 0.6 + 9.0)) * 0.4, lines = 1.0 - smoothstep(0.06, 0.5, fw);
          tone = 0.4 + 0.75 * fbm2(p * vec2(0.22, 1.1) + 9.0) + 0.4 * fbm2(p * vec2(0.9, 2.6) + 40.0) + 0.45 * (texture2D(tAsphalt, p / 1.9).r - 0.5) * fine;
          tone *= 1.0 - 0.3 * smoothstep(0.62, 0.9, run) * smoothstep(0.5, 0.8, vnoise(p * vec2(0.35, 0.5) + 21.0)) * fine * (1.0 - up);
          tone *= 1.0 - 0.5 * (1.0 - up) * exp(-1.7 * max(h, 0.0)) * (0.5 + blot);
          float joint = (1.0 - smoothstep(0.012, 0.03 + fw, abs(fract(s / 4.0 + 0.5) - 0.5) * 4.0)) * (1.0 - end) * mix(1.0, 0.5, up), boards = (1.0 - up) * 0.35 * (1.0 - smoothstep(0.008, 0.02 + fw, abs(fract(h / 1.4) - 0.5) * 1.4));
          tone *= 1.0 - 0.45 * max(joint, boards) * lines;
          float beam = (0.5 - abs(fract(s / ${bay.toFixed(4)}) - 0.5)) * ${bay.toFixed(4)};
          tone *= mix(1.0, mix(0.6, 1.0, smoothstep(0.0, 1.1, ${(bay / 2).toFixed(4)} - beam - 0.2)), step(n.z, -0.5) * step(5.6, h));
        } else if (kind > 1.5 && kind < 2.5) {
          vec2 q = vec2(s / ${(mod / 12).toFixed(4)}, h / 0.42), f = 0.5 - abs(fract(q) - 0.5); float id = hash21(floor(q));
          float grout = 1.0 - smoothstep(0.02, 0.035 + fw * 2.0, min(f.x, f.y * 0.95)), run = vnoise(vec2(s * 5.0, h * 0.16)) * 0.6 + vnoise(vec2(s * 17.0, h * 0.3 + 4.0)) * 0.4;
          tone = (0.86 + 0.14 * id * (1.0 - smoothstep(0.1, 0.4, fw)) + 0.16 * (blot - 0.5)) * (1.0 - 0.34 * grout * (1.0 - smoothstep(0.05, 0.22, fw))) * (1.0 - 0.3 * smoothstep(0.48, 0.8, run) * smoothstep(0.2, 3.4, h) * fine);
          gloss = 0.5; blur = 0.11 + 0.05 * id;
        } else if (kind > 2.5 && kind < 3.5) {
          float slat = fract(h / 0.115); tone = mix(0.62, mix(0.4, 1.0, smoothstep(0.0, 0.25, slat) * (1.0 - 0.45 * slat)), 1.0 - smoothstep(0.02, 0.07, fw)) * (0.8 + 0.4 * blot); gloss = 0.15;
        } else if (kind > 3.5) {
          // Worn paint: long scrapes down to the steel, a bolt at every post and a lap joint every fourth metre
          float wear = smoothstep(0.6, 0.8, vnoise(vec2(s * 0.7, h * 26.0)) * 0.6 + vnoise(vec2(s * 3.1, h * 70.0)) * 0.3 + blot * 0.12) * fine, grime = vnoise(vec2(s * 2.0, h * 7.0));
          float lap = 1.0 - smoothstep(0.015, 0.03 + fw, abs(fract(s / 4.0) - 0.25) * 4.0), bolt = 1.0 - smoothstep(0.028, 0.04 + fw, length(vec2((abs(fract(s / 2.0) - 0.5) - 0.02) * 2.0, abs(mod(h - 0.1, 0.34) - 0.17))));
          tone = (0.8 + 0.25 * grime) * (1.0 - 0.38 * wear) * (1.0 - 0.45 * lap * fine) * (1.0 - 0.75 * bolt * fine) * mix(0.72, 1.0, smoothstep(0.05, 0.5, h)); gloss = 0.5 - 0.2 * wear; blur = 0.16;
        }
        // The barrier keeps the lamps off the foot of the wall behind it
        float behind = smoothstep(uW + 0.26, uW + 0.3, l) * (1.0 - smoothstep(0.7, 1.5, h));
        vec3 lit = lampLight(s, l, h, n) * (1.0 - 0.55 * behind) + dayLight(s, l, h, n);
        diffuseColor.rgb = diffuseColor.rgb * tone * lit + vec3(1.0, 0.78, 0.5) * 4.0 * gloss * mirrored(s, l, h, n, eye, blur) * (0.6 + 0.4 * tone);`);
  };
  lining.customProgramCacheKey = () => "monaco-tunnel-lining";
  add(inner.geo(), lining);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  add(lamps.geo(), glow);
  // What the lamps do to the eye: a soft halo each, which melt into one streak down the curve
  const haloGeo = new THREE.InstancedBufferGeometry(), haloPower = { value: 1 };
  haloGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); haloGeo.setIndex([0, 1, 2, 0, 2, 3]);
  haloGeo.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(halo), 3)); haloGeo.setAttribute("aHue", new THREE.InstancedBufferAttribute(new Float32Array(haloHue), 3));
  const halos = add(haloGeo, new THREE.ShaderMaterial({
    uniforms: { uPower: haloPower }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "attribute vec3 aAt, aHue; varying vec2 vP; varying vec3 vHue; void main() { vec4 v = viewMatrix * vec4(aAt, 1.0); vP = position.xy; vHue = aHue * smoothstep(0.4, 4.0, -v.z); v.xyz += vec3(position.xy * 1.15, 0.0) - normalize(v.xyz) * 0.35; gl_Position = projectionMatrix * v; }",
    fragmentShader: "varying vec2 vP; varying vec3 vHue; uniform float uPower; void main() { float r = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(vHue * uPower * (0.3 * r * r + 1.1 * pow(r, 8.0)), 1.0); }",
  }));
  halos.frustumCulled = false; halos.renderOrder = 3;

  // --- The road: a multiplying layer over the asphalt, so it keeps its texture under the lamps ---
  const floor = batch(frame);
  for (const [a, b] of [[[-W, -0.012], [-hw, 0.03]], [[-hw, 0.03], [hw, 0.03]], [[hw, 0.03], [W, -0.012]]] as Array<[[number, number], [number, number]]>) floor.band(0, L, a, b, "#ffffff");
  const gain = { value: new THREE.Color() }, floorMat = new THREE.ShaderMaterial({
    uniforms: { ...light, uGain: gain }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendEquation: THREE.AddEquation,
    vertexShader: "attribute vec4 aRoad; attribute vec2 aDir; varying vec2 vP; varying vec3 vEye; void main() { vP = aRoad.xy; vec3 e = cameraPosition - position; vEye = vec3(dot(e.xz, aDir), dot(e.xz, vec2(-aDir.y, aDir.x)), e.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vP; varying vec3 vEye; uniform vec3 uGain;\n${GLSL_NOISE}\n${LIGHT}
      void main() {
        float s = vP.x, l = vP.y, polish = 0.75 + 0.5 * vnoise(vec2(s * 0.35, l * 1.7)), inside = smoothstep(2.5, 9.0, s) * smoothstep(0.0, 5.0, uLen - s);
        vec3 up = vec3(0.0, 0.0, 1.0), eye = normalize(vEye), lit = lampLight(s, l, 0.0, up) + dayLight(s, l, 0.0, up) + vec3(1.0, 0.74, 0.46) * 11.0 * polish * mirrored(s, l, 0.0, up, eye, 0.06);
        // The bright mouth of the tunnel shines on the road in front of it
        vec3 R = reflect(-eye, up); float run = (uLen - s) / max(R.x, 0.01), soft = 0.5 + 0.07 * run;
        lit += vec3(0.85, 0.95, 1.05) * 1.1 * polish * uDay * smoothstep(0.0, 0.1, R.x) * (1.0 - smoothstep(uW - soft, uW + soft, abs(l + R.y * run))) * (1.0 - smoothstep(5.4 - soft, 5.4 + soft, R.z * run)) * pow(1.0 - eye.z, 5.0);
        // Daylight falls in through the openings and lies on the road in slanting patches
        float off = l + uW + 0.8, high = off * 0.86, blur = 0.04 + 0.05 * off;
        lit += vec3(1.0, 0.97, 0.9) * 1.7 * uDay * openAt(s - high * 0.8) * gaps(s - high * 0.8, blur) * smoothstep(1.2 - blur * 3.0, 1.2 + blur * 3.0, high) * (1.0 - smoothstep(4.2 - blur * 5.0, 4.2 + blur * 3.0, high));
        gl_FragColor = vec4(mix(vec3(1.0), lit * uGain, inside), 1.0);
      }`,
  });
  add(floor.geo(), floorMat).renderOrder = 1;

  // --- Shell: sea wall, portals, roof terrace ---
  const shell = batch(frame), SHELL = "#c9c2b3", hotelBays = 28, hotelEnd = hotelBays * BAY, DEEP = -8;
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
    shell.box(s0, s1, -W - 1.75, W + 1.75, CEIL - 0.25, top, "#c4bcab"); shell.box(s0, s1, -W - 1.75, -W, DEEP, CEIL, "#c4bcab"); shell.box(s0, s1, W, W + 1.75, DEEP, CEIL, "#c4bcab");
  }
  const bankSide = batch(frame), LAWN = "#5f7a3d";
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
    g.setAttribute("aS", pick(0)); g.setAttribute("aH", pick(2)); g.deleteAttribute("aRoad"); g.deleteAttribute("aFace"); g.deleteAttribute("aDir"); g.computeVertexNormals();
    return g;
  };
  add(lit(shell), concrete, true);
  add(lit(bankSide), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), true);

  // --- Both mouths from outside: cut stone, a name over the road, and the hill held back beside them ---
  const cut = new Mason(), leaf = new Mason(), rand = mulberry(77), shrubs: THREE.Matrix4[] = [], tints: THREE.Color[] = [], pines: THREE.Matrix4[] = [], people: Person[] = [];
  const greens = ["#4f6f2c", "#5e7d34", "#476427", "#6b8a3c", "#c43a78", "#d85f9a"].map(C), world = (s: number, l: number, h: number) => at(s, l, h).toArray() as P3;
  const bush = (s: number, l: number, h: number, size: number, flower = false) => { const p = at(s, l, h), a = rand() * 6.28; shrubs.push(facing(p.x, p.y, p.z, Math.sin(a), Math.cos(a), size, size * (0.75 + rand() * 0.4), size)); tints.push(greens[flower ? 4 + Math.floor(rand() * 2) : Math.floor(rand() * 4)]); };
  const pine = (s: number, l: number, h: number, size: number) => { const p = at(s, l, h), a = rand() * 6.28; pines.push(facing(p.x, p.y, p.z, Math.sin(a), Math.cos(a), size, size, size)); };
  for (const [s, dir, top] of [[-1.3, -1, ROOF], [L + 1.2, 1, ROOF + 0.95]]) {
    const p = at(s, 0, 0), f = frame(s), low = CEIL - 0.25, side = -dir; // side: which way the land lies for someone who faces the mouth
    cut.at.copy(facing(p.x, p.y, p.z, f.tangent[0] * dir, f.tangent[2] * dir)); cut.foot = p.y;
    for (const x of [-1, 1]) { cut.box(STONE, 1.9, top + 8, 0.35, x * (W + 0.95), (top - 8) / 2, 0.12, ASHLAR, "b"); cut.box(CREAM, 2.2, 0.5, 0.6, x * (W + 0.95), low + 0.1, 0.2, 0, "b"); }
    cut.box(CREAM, 2 * W + 4.4, 0.35, 0.75, 0, top + 0.12, 0, 0, "b"); cut.box(STONE, 2 * W, 0.45, 0.25, 0, low + 0.22, 0.05, RUSTIC, "b"); cut.box("#1d3a30", 12.6, 0.95, 0.16, 0, low + 1.05, 0.1, 0, "b");
    cut.box(STONE, EDGE - W - 1.8, top + 8, 0.9, side * (EDGE + W + 1.8) / 2, (top - 8) / 2, -0.6, ASHLAR); cut.box(CREAM, EDGE - W - 1.8, 0.35, 1.3, side * (EDGE + W + 1.8) / 2, top + 0.12, -0.6);
    signs.face([[s + dir * 0.2, -6.2 * dir, low + 0.6], [s + dir * 0.2, 6.2 * dir, low + 0.6], [s + dir * 0.2, 6.2 * dir, low + 1.5], [s + dir * 0.2, -6.2 * dir, low + 1.5]], [0, 0, 0], "#ffffff", SMOOTH); cells.push(-1);
  }
  cut.at.identity();
  /** Wall beside the road with a coping, buttresses, and a planted bed that runs back level with its top. */
  const holdBack = (from: number, to: number, l0: number, l1: number, high: (s: number) => number, back: (s: number) => number, step: number) => {
    const n = Math.round((to - from) / step), ss = Array.from({ length: n + 1 }, (_, i) => to - ((to - from) * i) / n), top = ss.map((s) => world(s, l0, high(s))), rear = ss.map((s) => world(s, l1, back(s)));
    for (let i = 0; i < n; i++) {
      cut.quad(world(ss[i], l0, -2), world(ss[i + 1], l0, -2), top[i + 1], top[i], "#d3b98f", ASHLAR); cut.quad(top[i], top[i + 1], rear[i + 1], rear[i], "#66733f", GRASS);
      cut.quad(world(ss[i + 1], l1, -4), world(ss[i], l1, -4), rear[i], rear[i + 1], "#cbb58c", ASHLAR);
      if (i % 2) { const p = at(ss[i], l0 - 0.12, 0), f = frame(ss[i]); cut.at.copy(facing(p.x, p.y, p.z, -f.right[0], -f.right[2])); cut.box("#c8ad82", 0.9, high(ss[i]) + 1.9, 0.5, 0, (high(ss[i]) - 2.1) / 2, 0, ASHLAR, "b"); cut.at.identity(); }
    }
    for (const [i, a, b] of [[0, 1, 0], [n, 0, 1]]) { const f = [world(ss[i], l0, -2), world(ss[i], l1, -4)], h = [top[i], rear[i]]; cut.quad(f[a], f[b], h[b], h[a], "#cbb58c", ASHLAR); }
    const rim = Mason.shift(top, 0.14), inner = Mason.shift(top, -0.45); cut.band(rim, -0.1, 0.26, CREAM); cut.shelf(rim, inner, 0.26, CREAM); cut.band([...inner].reverse(), -0.1, 0.26, CREAM);
  };
  const ramp = (s: number) => 1.1 + 6.2 * ((s + 36) / 34.5) ** 1.7, fall = (s: number) => ROOF + 0.9 - 5.6 * ((s - L) / 28) ** 0.8;
  holdBack(-36, -1.5, W + 2.3, W + 13, ramp, (s) => ramp(s) + 0.5, 2.9); holdBack(L + 1.2, L + 28, W + 1.75, EDGE, fall, () => 7.6, 2.7);
  const hedge = (list: number[], l: number, high: (s: number) => number) => { const a = list.map((s) => world(s, l, high(s))), b = Mason.shift(a, -0.8); leaf.band(a, 0, 1, "#54752f", LEAF); leaf.shelf(a, b, 1, "#5f8236", LEAF); leaf.band([...b].reverse(), 0, 1, "#54752f", LEAF); };
  hedge([-1.6, -4, -7, -10, -13], W + 3.2, ramp); hedge(Array.from({ length: 10 }, (_, i) => L + 27 - i * 2.8), W + 2.7, fall);
  for (let i = 0; i < 46; i++) { const s = -34 + rand() * 32, t = 0.45 + rand() * 0.5; bush(s, W + 2.3 + 10.7 * t, ramp(s) + 0.5 * t - 0.1, 0.7 + rand() * 0.9, rand() < 0.25); }
  for (let i = 0; i < 60; i++) { const s = L + 2 + rand() * 25, t = 0.12 + rand() * 0.84; bush(s, W + 1.75 + (EDGE - W - 1.75) * t, fall(s) + (7.6 - fall(s)) * t - 0.1, 0.7 + rand() * 1.1, rand() < 0.2); }
  pine(-8, W + 8.5, ramp(-8), 0.8); pine(-20, W + 9.5, ramp(-20), 0.95); pine(L + 9, W + 8, 7, 0.9); pine(L + 19, W + 16, 7.2, 0.85);
  // Spectators behind the coping before the entrance, marshals at both mouths
  for (let s = -35; s < -14; s += 0.62) for (const row of [0, 1]) { if (rand() < 0.2 + row * 0.25) continue; const p = at(s + rand() * 0.4, W + 3.1 + row * 0.85 + rand() * 0.3, ramp(s) + 0.02), f = frame(s); people.push({ x: p.x, y: p.y, z: p.z, look: Math.atan2(-f.right[0], -f.right[2]) + rand() * 0.7 - 0.35, kind: rand() < 0.12 ? "photographer" : "fan" }); }
  for (const [s, l] of [[-2.6, -W - 1.4], [-4.2, -W - 1.7], [L + 2.6, -W - 1.6]]) { const p = at(s, l, 0.14), f = frame(s); people.push({ x: p.x, y: p.y, z: p.z, look: Math.atan2(-f.tangent[0], -f.tangent[2]), kind: "marshal" }); }
  const signGeo = signs.geo(), signUv = new Float32Array(cells.length * 12);
  cells.forEach((cell, i) => [[1, 0], [0, 0], [0, 1], [1, 0], [0, 1], [1, 1]].forEach(([u, v], k) => signUv.set(cell < 0 ? [u, v * 0.24] : [(cell + 0.02 + u * 0.96) / 4, 0.25 + v * 0.75], i * 12 + k * 2)));
  signGeo.setAttribute("uv", new THREE.BufferAttribute(signUv, 2));
  const signMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: keep(makeCanvasTex(1024, 340, (ctx) => {
    const tile = (k: number, bg: string) => { ctx.fillStyle = bg; ctx.fillRect(k * 256, 0, 256, 256); ctx.fillStyle = ctx.strokeStyle = "#f4f2ea"; };
    ctx.fillStyle = "#16332a"; ctx.fillRect(0, 256, 1024, 84); ctx.fillStyle = "#e8cf8e"; ctx.font = "700 50px Georgia, 'Times New Roman', serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ["NIGHT FLIGHT", "SLIPSTREAM"].forEach((word, i) => ctx.fillText(word, 256 + i * 512, 301, 440));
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
  const one = [new THREE.Matrix4()], masonry = landmarkMaterial(kit.uTime), leaves = landmarkMaterial(kit.uTime, true);
  instance(cut.mesh(), masonry, one, arch); instance(leaf.mesh(), leaves, one, arch); instance(shrub(), leaves, shrubs, arch, tints); instance(umbrellaPine(), leaves, pines, arch); buildPeople({ ...kit, rand }, people, arch);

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
    masonry.emissiveIntensity = 1.1 * night; light.uDay.value = 1 - night; light.uLamp.value = 1 + 0.3 * night; haloPower.value = 1 - 0.35 * night;
    // Only sky light gets in here, and it is blue: the layer turns it into lamp light
    gain.value.setRGB(...((night === 1 ? [9, 6.2, 4.2] : night ? [1.2, 1, 0.75] : [1.9, 1.42, 1.05]) as [number, number, number]));
    glow.color.setScalar(5 - 2 * night); signMat.color.setScalar(0.42);
  };
}
