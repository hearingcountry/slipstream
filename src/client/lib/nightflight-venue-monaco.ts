import * as THREE from "three";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, computeTrackside, densifyCircuit, groundUniforms, makeBox, makeCanvasTex, mergeGeometries, sampleFrame, surfaceMaterial } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { sightCeiling } from "./nightflight-heli";
import { loadMap } from "./nightflight-map";
import { mulberry, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type Person, type StandRow } from "./nightflight-people";
import { SUN_DIR } from "./nightflight-sky";
import { buildMapTown, landShape, mapSeaLevel } from "./nightflight-town";
import { buildForest } from "./nightflight-vegetation";
import { buildWater } from "./nightflight-water";
import { buildTunnel } from "./nightflight-venue-monaco-tunnel";
import { buildPool } from "./nightflight-venue-monaco-pool";
import { monacoTown } from "../vendor/riviera/monaco";

// ============================================================================
// Monte Carlo. The town, the mountains and the harbour are the real ones, from public/3d/monaco.bin. What belongs to the
// race is built here: tunnel, pit building, stands, pool, pavements, walls and lamps. It claims its ground first.
// ============================================================================

type P2 = [x: number, z: number];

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
const BAY = [3.3, 5, 3.3, 3.1]; // width of one bay in each style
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
  return { site, flush };
}
const WHITE = C("#f6f2e8"), IRON = C("#2b2d2f"), SHADE = C("#26343d"), SMOKE = C("#8ea6ad");
const GREENS = ["#4e6b2f", "#5c7a37", "#3f5a2b", "#6b7f40"].map(C), CLAYS = ["#b8694a", "#a95b3f", "#c27a55"].map(C), CANVAS = ["#2f5d8a", "#c25a26", "#3d6b52", "#a8322f", "#c9a14e", "#1f3a5f"].map(C);
// --- The venue --------------------------------------------------------------

const build: Venue["build"] = (kit: VenueKit) => {
  const seaY = mapSeaLevel(kit.circuit, "monaco", kit.sc.street);
  if (seaY === null) return {}; // No map: the generic city takes over
  const { circuit, sides, group, arch, rand, uTime, ground, clear, facing, instance, keep, sc } = kit, { frames } = circuit, n = frames.length;
  const len = circuit.totalLengthM, any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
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
  // --- Whatever is built here claims its ground: the houses of the map keep off it ---
  const CELL = 4, key = (x: number, z: number) => Math.round(x / CELL) * 65536 + Math.round(z / CELL), used = new Set<number>();
  const footprint = (x: number, z: number, dx: number, dz: number, w: number, d: number, visit: (px: number, pz: number) => boolean) => {
    const nw = Math.ceil(w / 2.7), nd = Math.ceil(d / 2.7);
    for (let i = 0; i <= nw; i++) for (let j = 0; j <= nd; j++) {
      const a = (i / nw - 0.5) * w, b = (j / nd - 0.5) * d;
      if (!visit(x + dz * a + dx * b, z - dx * a + dz * b)) return false;
    }
    return true;
  };
  const claim = (x: number, z: number, dx: number, dz: number, w: number, d: number) => { footprint(x, z, dx, dz, w, d, (px, pz) => { used.add(key(px, pz)); return true; }); };
  /** Room up to the nearest barrier or pit lane, none on the water. Asked for thousands of times, so it is worked out once per 2 m cell. */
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
    if (best > 0 && ground(px, pz).h < seaY + 0.4) best = -1; // in the harbour
    rooms.set(k, best);
    return best;
  };  const free = (x: number, z: number, dx: number, dz: number, w: number, d: number, margin: number) =>
    footprint(x, z, dx, dz, w, d, (px, pz) => room(px, pz) > margin) && footprint(x, z, dx, dz, w - 3, d - 3, (px, pz) => !used.has(key(px, pz)));
  // Its own dice, so that a change elsewhere does not reshuffle the stands
  const crowd: Person[] = [], town = createTown(mulberry(1929), crowd);
  const glazed = facadeMaterial(modernTextures());
  keep(glazed.map); keep(glazed.emissiveMap); nightLights.push([glazed, 1.25]);
  const palms: THREE.Matrix4[] = [], trees: THREE.Matrix4[] = [];
  const plant = (list: THREE.Matrix4[], x: number, y: number, z: number, size: number) => { const a = rand() * 6.28; list.push(facing(x, y - 0.1, z, Math.sin(a), Math.cos(a), size, size * (0.9 + rand() * 0.25), size)); };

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
    fine, uniforms, bake, tag, glazed, paint, stone,
    palm: (x, y, z, size) => plant(palms, x, y, z, size), tree: (x, y, z, size) => plant(trees, x, y, z, size),
  });
  for (let u = tIn - 0.011; u < tOut + 0.009; u += 0.0025) { const p = sampleFrame(fine.frames, u), l = u < tIn || u > tOut ? 15 : 1; claim(p.pos[0] + p.right[0] * l, p.pos[2] + p.right[2] * l, p.right[0], p.right[2], 9, u < tIn || u > tOut ? 14 : 46); }

  const inTunnel = (u: number, slack = 0) => { const v = ((u % 1) + 1) % 1; return v > tIn - slack && v < tOut + slack; };  // --- The pool and the crowd along the harbour ---
  const pool = buildPool({ kit, seaY, beside, claim, free, taken: (x, z) => used.has(key(x, z)), nightLights, nightOnly, glow, palm: (x, y, z, size) => plant(palms, x, y, z, size) });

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
      if (i % 3) {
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
  // --- The town itself ---
  const map = buildMapTown(kit, { ...monacoTown, id: "monaco", boats: true, taken: (x, z) => used.has(key(x, z)) });
  crowd.push(...(map?.people ?? []));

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
      const walk = (u: number) => { const p = beside(u, side, 4.6); return open(u) && clear(p.x, p.z, 2.8, 5); };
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
        tents.push(facing(p.x, Math.min(p.y, ground(p.x, p.z).h + 0.2), p.z, -p.ox, -p.oz)); claim(p.x, p.z, -p.ox, -p.oz, 7, 7);
      }
    }
    const parts: Part[] = [tag(pyramid(7.4, 1.9, 7.4, 3.1), "#fbfbf9"), tag(makeBox(7, 0.5, 7, 0, 2.9, 0), "#fbfbf9"), tag(makeBox(6.6, 2.8, 5, 0, 1.3, -0.9), "#dfe2e4"), tag(makeBox(2.8, 2.3, 0.1, 0, 1.2, 1.65), "#3b4a55")];
    for (const x of [-3.4, 3.4]) for (const z of [-3.4, 3.4]) parts.push(tag(makeBox(0.12, 4, 0.12, x, 1, z), "#c9cdd0"));
    instance(bake(parts), paint, tents, arch);
  }
  // --- Planting: gardens on the bare slopes beside the road; the map brings the trees of the streets ---
  {
    const ceiling = sightCeiling(circuit), bushes: Array<{ kind: "shrub" | "broadleaf"; x: number; y: number; z: number; height: number; open: boolean }> = [];
    for (let tries = 0; tries < 26000 && bushes.length < 2600; tries++) {
      const u = rand(), side = rand() < 0.5 ? 0 : 1, p = beside(u, side, 6 + rand() ** 1.5 * 62), g = ground(p.x, p.z), slope = Math.abs(ground(p.x + 3, p.z).h - g.h) + Math.abs(ground(p.x, p.z + 3).h - g.h);
      if (g.h < seaY + 1 || slope < 0.5 || slope > 4.5 || used.has(key(p.x, p.z)) || inTunnel(u, 0.01) && side === 0 || !map?.empty(p.x, p.z)) continue;
      const tall = rand() < 0.1 && ceiling(p.x, p.z) > g.h + 10;
      bushes.push({ kind: tall ? "broadleaf" : "shrub", x: p.x, y: g.h - 0.2, z: p.z, height: tall ? 5 + rand() * 4 : 0.9 + rand() * 1.8, open: true });
    }
    const spots = ([["broadleaf", trees], ["palm", palms]] as const).flatMap(([kind, mats]) => mats.map(({ elements: e }) =>
      ({ kind, x: e[12], y: e[13], z: e[14], height: Math.hypot(e[4], e[5], e[6]) * 8.2, open: true })));
    group.add(buildForest([...spots, ...bushes], rand, keep, 70));
  }
  // --- People ---
  {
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

  const lightWater = pool.reflections();
  return {
    skip: ["terrain", "pit", "stands", "masts", "bridges", "city", "trees"],
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.5 : 0;
      for (const [m, full] of nightLights) m.emissiveIntensity = full * night;
      glazed.color.setScalar(1 - 0.5 * smooth(0.5, 1, night)); // Unlit walls sink back behind their windows
      map?.setNight(night);
      for (const o of nightOnly) o.visible = night > 0;
      lightTunnel(night);
      lightWater(night);
    },
    update: map?.update, planHeli: true,
  };
};
export const monaco: Venue = { load: () => loadMap("monaco"), shape: landShape("monaco", true), build };
