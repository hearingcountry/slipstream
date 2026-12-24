import * as THREE from "three";
import { makeCanvasTex } from "./nightflight-scene-builders";

// ============================================================================
// Trees grown in code: tubes for the wood, and leaf cards in loose clumps at the ends of the branches so the sky shows
// between them. Every tree is one mesh of height 1 standing on the origin, painted from one sheet of sprigs and bark.
// ============================================================================

const SHEET = 1024, CELL = 256; // 4 x 4 cells; the bottom row is one palm frond
const BROAD = [0, 1, 2], FINE = [3, 4], NEEDLE = [5, 6], BUSH = [7], SPRUCE = [8, 9], BARK = 10, RINGS = 11;
const TAU = Math.PI * 2, GOLDEN = 2.39996;

type Vec = THREE.Vector3;
type Rgb = [r: number, g: number, b: number];
type Rand = () => number;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Sprigs drawn leaf by leaf. Stored premultiplied, so no dark rim appears around the leaves in the smaller mip levels. */
export function paintSheet(rand: Rand): THREE.CanvasTexture | null {
  const tex = makeCanvasTex(SHEET, SHEET, (ctx) => {
    const inCell = (cell: number, draw: () => void) => {
      ctx.save(); ctx.translate((cell % 4) * CELL, Math.floor(cell / 4) * CELL);
      ctx.beginPath(); ctx.rect(5, 5, CELL - 10, CELL - 10); ctx.clip(); draw(); ctx.restore();
    };
    const line = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    };
    const leaf = (x: number, y: number, len: number, wid: number, a: number, hue: number, light: number) => {
      const c = Math.cos(a), s = Math.sin(a), at = (u: number, w: number): [number, number] => [x + c * u - s * w, y + s * u + c * w];
      ctx.fillStyle = `hsl(${hue} 28% ${light}%)`;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(...at(len * 0.45, wid), ...at(len, 0)); ctx.quadraticCurveTo(...at(len * 0.45, -wid), x, y); ctx.fill();
      ctx.fillStyle = `hsl(${hue - 5} 30% ${light + 6}% / .55)`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(...at(len * 0.45, wid), ...at(len, 0)); ctx.fill();
    };
    // Twigs fan out from the middle; later leaves lie on top and catch more light
    const sprig = (twigs: number, pairs: number, len: number, wid: number, hue: number, light: number) => {
      for (let t = 0; t < twigs; t++) {
        const a = (t / twigs) * TAU + rand() * 0.9, reach = 62 + rand() * 50, bend = (rand() - 0.5) * 0.9, lift = light + (t / twigs) * 9;
        let x = 128 + Math.cos(a) * 8 * rand(), y = 128 + Math.sin(a) * 8 * rand();
        for (let k = 0; k <= pairs; k++) {
          const dir = a + (bend * k) / pairs, step = reach / pairs, nx = x + Math.cos(dir) * step, ny = y + Math.sin(dir) * step;
          line(x, y, nx, ny, 2.4 - (1.6 * k) / pairs, "#5d5139");
          for (const s of k === pairs ? [0] : [-1, 1]) {
            if (s && rand() < 0.12) continue;
            const size = 0.7 + rand() * 0.5;
            leaf(nx, ny, len * size, wid * size, dir + s * (0.75 + rand() * 0.5), hue + (rand() - 0.5) * 20, lift + (rand() - 0.4) * 13);
          }
          x = nx; y = ny;
        }
      }
    };
    for (const c of BROAD) inCell(c, () => sprig(9, 5, 29, 9, 88, 25));
    for (const c of FINE) inCell(c, () => sprig(15, 8, 15, 4.6, 86, 27));
    for (const c of BUSH) inCell(c, () => sprig(12, 6, 21, 7, 88, 24));
    for (const c of NEEDLE) inCell(c, () => {
      for (let t = 0; t < 30; t++) {
        const f = (t + 0.5) / 30, a = t * GOLDEN, x = 128 + Math.cos(a) * Math.sqrt(f) * 84, y = 128 + Math.sin(a) * Math.sqrt(f) * 84;
        line(128 + (x - 128) * 0.45, 128 + (y - 128) * 0.45, x, y, 2.4, "#5b4b37");
        for (let k = 0; k < 30; k++) { const b = rand() * TAU, l = 15 + rand() * 13; line(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 2, `hsl(${84 + rand() * 18} 34% ${24 + f * 9 + rand() * 13}%)`); }
      }
    });
    // A bough along x: side twigs with short needles, and sky between them
    for (const c of SPRUCE) inCell(c, () => {
      const twig = (x0: number, y0: number, a: number, len: number) => {
        line(x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, 1.8, "#57493a");
        for (let d = 2; d < len + 4; d += 2.2) for (const s of [-1, 1]) {
          const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d, b = a + s * (0.5 + rand() * 0.45), l = 6 + rand() * 4;
          line(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, 1.8, `hsl(${84 + rand() * 22} ${14 + rand() * 9}% ${19 + rand() * 13 + (d / len) * 7}%)`);
        }
      };
      twig(4, 128, 0, 238);
      for (let k = 0; k < 11; k++) for (const s of [-1, 1]) {
        const f = (k + rand() * 0.8) / 11, l = (104 - 82 * f) * (0.55 + rand() * 0.55), a = s * (0.98 - f * 0.4 + (rand() - 0.5) * 0.3), x = 14 + f * 210;
        twig(x, 128, a, l);
        for (let q = 0.3; q < 0.95 && l > 26; q += 0.24) twig(x + Math.cos(a) * l * q, 128 + Math.sin(a) * l * q, a - s * (0.8 + rand() * 0.3), l * (0.42 - q * 0.22));
      }
    });
    inCell(BARK, () => {
      ctx.fillStyle = "#a18d74"; ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(${rand() > 0.5 ? "58,49,40" : "188,178,160"},${0.12 + rand() * 0.28})`; ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 6, 10 + rand() * 44); }
    });
    inCell(RINGS, () => {
      ctx.fillStyle = "#a3967f"; ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 16) { ctx.fillStyle = "rgba(48,38,28,.6)"; ctx.fillRect(0, y, 256, 4); ctx.fillStyle = "rgba(205,190,164,.4)"; ctx.fillRect(0, y + 5, 256, 4); }
      for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(48,38,28,${0.1 + rand() * 0.2})`; ctx.fillRect(rand() * 256, rand() * 256, 2, 6 + rand() * 12); }
    });
    // One pinnate frond along x: stem in the middle, narrow leaflets on both sides
    ctx.save(); ctx.translate(0, 3 * CELL);
    for (let k = 0; k < 78; k++) for (const s of [-1, 1]) {
      const f = (k + rand() * 0.6) / 78, x = 24 + f * 950, l = 118 * Math.sin(Math.min(1, f * 1.5 + 0.22) * 1.57) * Math.sqrt(1 - f * 0.86), a = s * (1.12 - f * 0.62 + (rand() - 0.5) * 0.14);
      if (rand() > 0.03) leaf(x, 128, l / Math.max(0.55, Math.abs(Math.sin(a))) * 0.94, 3.6, a, 80 + rand() * 12, 27 + rand() * 13);
    }
    line(0, 128, 1000, 128, 5, "#a39a5c"); ctx.restore();
  });
  if (tex) { tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.anisotropy = 4; }
  return tex;
}
/** Reads the sheet: leaf colour in linear light, coverage in `a`; `leafK` is 0 on bark. */
export const SHEET_GLSL = /* glsl */ `
  float leafK = 1.0;
  vec4 readSheet(sampler2D sheet, vec2 uv) {
    vec4 t = texture2D(sheet, uv);
    vec2 px = fwidth(uv) * ${SHEET}.0;
    leafK = 1.0 - step(0.5, uv.x) * step(0.25, uv.y) * step(uv.y, 0.5);
    return vec4(pow(t.rgb / max(t.a, 0.02), vec3(2.2)), min(1.0, t.a * (1.0 + 0.1 * leafK * max(0.0, log2(max(px.x, px.y)))))); // Smaller mip levels thin the leaves out; give that back
  }`;

/** Collects one tree. Cards carry the normal of the crown around them, so a clump is lit as one soft volume. */
function plot() {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const put = (p: Vec, n: Vec, s: number, t: number, c: Rgb) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(s, t); col.push(...c); };
  const QUAD = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  const card = (o: Vec, a: Vec, b: Vec, n: Vec, cell: number, tone: Rgb) => {
    for (const [i, j] of QUAD) {
      const d = a.clone().multiplyScalar(i * 2 - 1).addScaledVector(b, j * 2 - 1);
      put(d.clone().add(o), d.multiplyScalar(0.35 / a.length()).add(n).normalize(), ((cell % 4) + i) / 4, (3 - Math.floor(cell / 4) + j) / 4, tone);
    }
  };
  const tube = (path: Array<[p: Vec, r: number]>, sides: number, cell: number, tone: number) => {
    const ring = path.map(([p, r], k) => {
      const dir = path[Math.min(k + 1, path.length - 1)][0].clone().sub(path[Math.max(k - 1, 0)][0]).normalize();
      const x = v(1, 0, 0).addScaledVector(dir, -dir.x).normalize(), z = v().crossVectors(x, dir);
      return Array.from({ length: sides + 1 }, (_, i) => { const n = x.clone().multiplyScalar(Math.cos((i / sides) * TAU)).addScaledVector(z, Math.sin((i / sides) * TAU)); return { p: n.clone().multiplyScalar(r).add(p), n }; });
    });
    for (let k = 0; k + 1 < path.length; k++) for (let i = 0; i < sides; i++) for (const [a, b] of QUAD) {
      const q = ring[k + b][i + a];
      put(q.p, q.n, ((cell % 4) + 0.04 + 0.92 * ((i + a) / sides)) / 4, (3 - Math.floor(cell / 4) + ((k + b) % 2 ? 0.96 : 0.04)) / 4, [tone, tone, tone]);
    }
  };
  const done = (): THREE.BufferGeometry => {
    const geo = new THREE.BufferGeometry();
    for (const [name, data, size] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2], ["color", col, 3]] as const) geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    return geo;
  };
  return { card, tube, put, done };
}
type Plot = ReturnType<typeof plot>;

/** A loose ball or pad of sprigs: bright on top, darker and bluer underneath and inside. */
function clump(t: Plot, rand: Rand, o: Vec, rx: number, ry: number, count: number, size: number, cells: number[], heart: Vec, glow = 1) {
  const out = o.clone().sub(heart).normalize();
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * GOLDEN + rand(), r = Math.sqrt(1 - y * y), d = v(Math.cos(a) * r, y, Math.sin(a) * r);
    const f = Math.cbrt(0.2 + 0.8 * rand()), p = v(d.x * rx * f, d.y * ry * f, d.z * rx * f).add(o);
    const face = d.clone().multiplyScalar(0.7).add(v((rand() - 0.5) * 1.5, 0.55 + (rand() - 0.5), (rand() - 0.5) * 1.5)).normalize();
    const u = v(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(face).normalize(), s = size * (0.75 + rand() * 0.55);
    const n = d.clone().multiplyScalar(0.75).addScaledVector(out, 0.5).add(v(0, 0.4, 0)).normalize();
    const lit = glow * mix(0.42, 1.12, Math.max(0, Math.min(1, 0.5 + 0.42 * d.y * f + 0.2 * out.y))) * (0.86 + rand() * 0.28);
    t.card(p, u.clone().multiplyScalar(s), v().crossVectors(face, u).multiplyScalar(s), n, cells[Math.floor(rand() * cells.length)], [lit * mix(0.86, 1.06, d.y * 0.5 + 0.5), lit, lit * mix(1.12, 0.9, d.y * 0.5 + 0.5)]);
  }
}

/** Flat wide crown on a few big limbs: rain trees and stone pines. */
function umbrella(rand: Rand, wide: number, cells: number[], fork: number, limbs: number): THREE.BufferGeometry {
  const R = (wide - 0.18) / 0.84, t = plot(), foot = v(0, -0.03, 0), knee = v((rand() - 0.5) * 0.05, fork, (rand() - 0.5) * 0.05), heart = v(0, 0.45, 0), dome = (q: number) => 0.925 - 0.2 * q * q;
  t.tube([[foot, 0.036], [v(knee.x * 0.3, fork * 0.25, knee.z * 0.3), 0.026], [knee, 0.022]], 8, BARK, 1);
  const pad = (from: Vec, a: number, q: number, r: number) => {
    const o = v(Math.cos(a) * R * q, dome(q) + (rand() - 0.5) * 0.04, Math.sin(a) * R * q), arm = r * 0.55;
    t.tube([[from, 0.011], [from.clone().lerp(o, 0.55).add(v(0, -0.02, 0)), 0.007], [o, 0.003]], 5, BARK, 0.7);
    for (const s of [-1, 1]) t.tube([[from.clone().lerp(o, 0.6), 0.006], [o.clone().add(v(Math.cos(a + s) * arm, 0.01, Math.sin(a + s) * arm)), 0.002]], 3, BARK, 0.65);
    clump(t, rand, o, r, r * 0.46, 32, 0.054, cells, heart);
  };
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * TAU + (rand() - 0.5) * 0.5, q = 0.46 + rand() * 0.12, end = v(Math.cos(a) * R * q, 0.7 + rand() * 0.06, Math.sin(a) * R * q);
    t.tube([[knee.clone().add(v(0, -0.02, 0)), 0.017], [v(end.x * 0.42, mix(fork, end.y, 0.55), end.z * 0.42), 0.012], [end, 0.008]], 6, BARK, 0.85);
    for (const s of [-0.42, 0.05, 0.5]) pad(end, a + s + (rand() - 0.5) * 0.2, 0.66 + rand() * 0.18, 0.15 + rand() * 0.05);
    pad(end, a + 0.5, 0.36 + rand() * 0.1, 0.17);
  }
  pad(knee.clone().add(v(0, 0.12, 0)), rand() * TAU, 0.05, 0.16);
  return t.done();
}

/** Round, uneven crown on a stem that runs well up into it. */
function round(rand: Rand, R: number, low: number, cells: number[]): THREE.BufferGeometry {
  const t = plot(), mid = (low + 1) / 2, ry = (1 - low) / 2 - 0.06, heart = v(0, mid - 0.05, 0), stem = (y: number) => v(Math.sin(y * 5) * 0.02, y, Math.cos(y * 4) * 0.02 - 0.02);
  t.tube([[stem(-0.03), 0.034], [stem(0.12), 0.024], [stem(low + 0.1), 0.019], [stem(mid), 0.012], [stem(0.86), 0.004]], 7, BARK, 0.9);
  const N = 25;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, a = i * GOLDEN + rand() * 0.7, r = 0.095 + rand() * 0.075, w = Math.sqrt(1 - y * y) * (0.62 + rand() * 0.42) * (1 + 0.14 * Math.sin(a * 2 + 1));
    const o = v(Math.cos(a) * w * (R - r), mid + y * ry * (0.78 + rand() * 0.24), Math.sin(a) * w * (R - r)), from = stem(Math.max(low * 0.8, o.y - 0.12 - w * R * 0.5));
    t.tube([[from, 0.011], [from.clone().lerp(o, 0.5).add(v(0, 0.02, 0)), 0.007], [o, 0.003]], 5, BARK, 0.62);
    clump(t, rand, o, r, r * 0.78, 20, 0.052, cells, heart, mix(0.86, 1.04, y * 0.5 + 0.5));
  }
  return t.done();
}

/** Tiers of boughs, each a flat spray with a second one hanging below it. */
function spruce(rand: Rand, R: number, low: number): THREE.BufferGeometry {
  const t = plot();
  t.tube([[v(0, -0.03, 0), 0.015], [v(0, 0.3, 0), 0.011], [v(0, 0.98, 0), 0.003]], 6, BARK, 0.6);
  const tiers = Math.round(27 * (1 - low));
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y0 = mix(low, 0.95, f ** 0.95), len = R * (low > 0.2 ? Math.sin(Math.min(1, f * 3 + 0.45) * 1.57) : 1) * (1 - f) ** 0.85 + 0.025, arms = f > 0.8 ? 5 : 8;
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU + k * 1.3 + rand() * 0.6, l = len * (0.62 + rand() * 0.52), droop = mix(-0.38, 0.6, f) + (rand() - 0.5) * 0.3, y = y0 + (rand() - 0.5) * 0.035;
      const dir = v(Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop)), side = v(-Math.sin(a), 0, Math.cos(a)), o = v(0, y, 0).addScaledVector(dir, l * 0.5);
      const lit = mix(0.72, 1.08, f) * (0.78 + rand() * 0.44), n = v(Math.cos(a), 0.5, Math.sin(a)).normalize();
      t.card(o, dir.clone().multiplyScalar(l * 0.52), side.clone().applyAxisAngle(dir, (rand() - 0.5) * 1.2).multiplyScalar(l * 0.4 + 0.006), n, SPRUCE[i % 2], [lit, lit, lit * 0.95]);
      t.card(o.clone().add(v(0, -l * 0.08, 0)), dir.clone().multiplyScalar(l * 0.5), v().crossVectors(side, dir).applyAxisAngle(dir, (rand() - 0.5) * 1.2).multiplyScalar(l * 0.3 + 0.006), n, SPRUCE[1 - (i % 2)], [lit * 0.68, lit * 0.7, lit * 0.72]);
    }
  }
  return t.done();
}

/** Slim ringed trunk and a round head of long fronds: young ones upright, old ones hanging. */
function palm(rand: Rand, lean: number, fronds: number, len: number): THREE.BufferGeometry {
  const t = plot(), top = 1 - len * 0.52, at = (f: number) => v(lean * f * f, f * top, 0);
  t.tube(Array.from({ length: 13 }, (_, i): [Vec, number] => { const f = i / 12; return [f ? at(f) : v(0, -0.03, 0), 0.0155 + 0.009 * (1 - f) ** 6 + (f > 0.93 ? 0.006 : 0)]; }), 9, RINGS, 0.95);
  const head = at(1).add(v(0, 0.008, 0));
  for (let i = 0; i < fronds; i++) {
    const age = (i + 0.5) / fronds, a = i * GOLDEN + rand() * 0.3, l = len * (0.86 + rand() * 0.24) * (age < 0.15 ? 0.75 : 1), side = v(-Math.sin(a), 0, Math.cos(a));
    let pitch = mix(1.38, -0.42, age ** 0.85) + (rand() - 0.5) * 0.12, p = head.clone();
    const segs = 6, bend = (mix(0.9, 1.35, age) + rand() * 0.3) / segs, lit = mix(1.1, 0.62, age) * (0.9 + rand() * 0.2), tone: Rgb = [lit * mix(1, 1.25, age ** 4), lit, lit * 0.85];
    const row = () => { const up = v(-Math.cos(a) * Math.sin(pitch), Math.cos(pitch), -Math.sin(a) * Math.sin(pitch)); return { p, up }; };
    let last = row();
    for (let k = 1; k <= segs; k++) {
      p = p.clone().add(v(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)).multiplyScalar(l / segs)); pitch = Math.max(-1.45, pitch - bend * (0.5 + k / segs));
      const next = row(), wide = len * 0.24;
      // Leaflets hang from the stem, so the two halves make a roof
      for (const s of [-1, 1]) for (const [i2, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const q = i2 ? next : last, n = q.up.clone().multiplyScalar(0.8).addScaledVector(side, s * 0.45).add(v(Math.cos(a) * 0.35, 0.25, Math.sin(a) * 0.35)).normalize();
        t.put(q.p.clone().addScaledVector(side, s * j * wide * 0.86).addScaledVector(q.up, -j * wide * 0.5), n, (k - 1 + i2) / segs, 0.125 + s * j * 0.123, tone);
      }
      last = next;
    }
  }
  return t.done();
}

function bush(rand: Rand, R: number): THREE.BufferGeometry {
  const t = plot();
  for (let i = 0; i < 5; i++) { const a = i * GOLDEN + rand(), q = i ? 0.5 : 0, r = 0.42 + rand() * 0.12; clump(t, rand, v(Math.cos(a) * q * R, r * 0.8 + (i ? 0 : 0.18), Math.sin(a) * q * R), r * R * 0.95, r * 0.86, 17, 0.2, [...BUSH, BROAD[0]], v(0, 0.1, 0)); }
  return t.done();
}

/** Every shape a circuit can plant. `open`: branches down low; `warm`: where palms grow, trees spread out flat. */
export const TREE_SHAPES: Array<{ kind: "conifer" | "broadleaf" | "palm" | "shrub"; open?: boolean; warm?: boolean; grow: (rand: Rand) => THREE.BufferGeometry }> = [
  { kind: "conifer", open: true, grow: (r) => spruce(r, 0.24, 0.05) },
  { kind: "conifer", open: true, grow: (r) => spruce(r, 0.2, 0.09) },
  { kind: "conifer", open: false, grow: (r) => spruce(r, 0.18, 0.3) },
  { kind: "conifer", open: false, grow: (r) => spruce(r, 0.2, 0.36) },
  { kind: "broadleaf", open: true, warm: false, grow: (r) => round(r, 0.47, 0.14, BROAD) },
  { kind: "broadleaf", open: true, warm: false, grow: (r) => round(r, 0.42, 0.18, [...BROAD, ...FINE]) },
  { kind: "broadleaf", open: false, warm: false, grow: (r) => round(r, 0.38, 0.32, BROAD) },
  { kind: "broadleaf", open: true, warm: true, grow: (r) => umbrella(r, 0.64, FINE, 0.3, 5) },
  { kind: "broadleaf", open: true, warm: true, grow: (r) => umbrella(r, 0.56, [...FINE, BROAD[0]], 0.36, 4) },
  { kind: "broadleaf", open: true, warm: true, grow: (r) => round(r, 0.46, 0.24, [...BROAD, ...FINE]) },
  { kind: "palm", grow: (r) => palm(r, 0.07, 34, 0.38) },
  { kind: "palm", grow: (r) => palm(r, -0.02, 40, 0.34) },
  { kind: "shrub", grow: (r) => bush(r, 1) },
  { kind: "shrub", grow: (r) => bush(r, 0.8) },
];
