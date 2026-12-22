import * as THREE from "three";
import { GLSL_NOISE, makeCanvasTex } from "./nightflight-scene-builders";
import type { Scenery } from "./nightflight-scenery";

export function facadeTextures(kind: Scenery["facade"], rand: () => number) {
  if (kind === "riviera") return rivieraTextures(rand);
  // One 4-bay x 4-floor tile; night windows live in a separate emissive map
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = night ? "#000" : "#f1eee8"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const w = 54, h = 42;
      const x = (i % 4) * 64, y = Math.floor(i / 4) * 64, wx = x + (64 - w) / 2, wy = y + 12;
      if (night) {
        if (lit[i]) { ctx.fillStyle = i % 3 ? "#ffd9a0" : "#cfe2ff"; ctx.fillRect(wx, wy, w, h); }
        continue;
      }
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#7f98ab"); g.addColorStop(1, "#33424f");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h);
      ctx.fillStyle = "rgba(40,44,50,.35)"; ctx.fillRect(x, y, 64, 3);
    }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

/** French windows with shutters, awnings and iron balconies: 4 x 4 bays of 3.5 m. Pass a constant 1 as `rand` to light every window. */
function rivieraTextures(rand: () => number) {
  const lit = Array.from({ length: 16 }, () => rand() > 0.45);
  const draw = (night: boolean) => makeCanvasTex(1024, 1024, (ctx) => {
    ctx.scale(2, 2);
    ctx.fillStyle = night ? "#000" : "#f3efe8"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const col = i % 4, row = Math.floor(i / 4), x = col * 128, y = row * 128, wx = x + 40, wy = y + 30, w = 48, h = 86;
      if (night) {
        // Curtains and lamps keep a lit window from being one flat rectangle
        if (lit[i]) {
          const g = ctx.createLinearGradient(0, wy, 0, wy + h); g.addColorStop(0, "#ffe2b0"); g.addColorStop(1, "#a87f4e");
          ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
          ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(wx, wy, 9 + (i % 3) * 4, h); ctx.fillRect(wx + w - 8, wy, 8, h);
          ctx.fillStyle = "#000"; ctx.fillRect(wx + w / 2 - 1.5, wy, 3, h); ctx.fillRect(wx, wy + 24, w, 2);
          ctx.fillRect(wx - 30, wy + h - 30, w + 60, 2); for (let k = 0; k < 14; k++) ctx.fillRect(wx - 30 + k * 8.2, wy + h - 30, 1.4, 30);
        }
        continue;
      }
      // Stone surround and a soft shadow from the balcony above
      ctx.fillStyle = "rgba(90,78,66,.16)"; ctx.fillRect(x, y, 128, 15);
      ctx.fillStyle = "#fffdf8"; ctx.fillRect(wx - 6, wy - 8, w + 12, h + 8);
      ctx.fillStyle = "rgba(80,70,60,.35)"; ctx.fillRect(wx - 6, wy - 2, w + 12, 2);
      const g = ctx.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, "#1f2a33"); g.addColorStop(0.5, "#4c5f6c"); g.addColorStop(1, "#2c3740");
      ctx.fillStyle = g; ctx.fillRect(wx, wy, w, h);
      ctx.fillStyle = "rgba(233,226,212,.55)"; ctx.fillRect(wx, wy, 6 + (i * 7) % 13, h);
      ctx.fillStyle = "#f4f1ea"; ctx.fillRect(wx + w / 2 - 2, wy, 4, h); ctx.fillRect(wx, wy + 24, w, 3);
      // Louvred shutters, some closed
      const paint = ["#6f8b7c", "#8f9f9a", "#a89c86", "#6f8b7c"][col], half = (i * 5) % 16 === 5;
      for (const sx of half ? [wx, wx + w / 2] : [wx - 27, wx + w + 3]) {
        ctx.fillStyle = paint; ctx.fillRect(sx, wy, 24, h);
        ctx.fillStyle = "rgba(20,26,24,.28)"; for (let k = 3; k < h; k += 5) ctx.fillRect(sx + 3, wy + k, 18, 1.6);
        ctx.fillStyle = "rgba(20,26,24,.3)"; ctx.fillRect(sx + 23, wy, 1.5, h);
      }
      if ((i * 7) % 16 < 5) {
        const stripe = i % 2 ? "#d9702f" : "#c9a14e";
        for (let k = 0; k < 9; k++) { ctx.fillStyle = k % 2 ? "#f6efdf" : stripe; ctx.fillRect(wx - 12 + k * 8, wy - 6, 8, 26 + (k % 2)); }
        ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(wx - 12, wy + 20, 72, 5);
      }
      // Iron balcony with its slab
      ctx.fillStyle = "rgba(35,36,38,.9)"; ctx.fillRect(wx - 32, wy + h - 31, w + 64, 2.4);
      for (let k = 0; k <= 22; k++) ctx.fillRect(wx - 32 + k * 5.02, wy + h - 30, 1.2, 30);
      ctx.fillStyle = "#e7e0d3"; ctx.fillRect(wx - 34, wy + h, w + 68, 5);
      ctx.fillStyle = "rgba(60,52,44,.4)"; ctx.fillRect(wx - 34, wy + h + 5, w + 68, 4);
    }
    if (!night) for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(110,92,72,${0.02 + (i % 5) * 0.008})`; ctx.fillRect((i * 97) % 512, (i * 53) % 512, 2 + (i % 4), 30 + (i * 13) % 90); }
  }, true);
  const map = draw(false), emissiveMap = draw(true);
  for (const t of [map, emissiveMap]) if (t) t.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

// ============================================================================
// Towers: every wall is drawn by one shader in real metres, so floors, bays and lit rooms differ per building
// and never tile. All volumes of a city block land in one mesh.
// ============================================================================

/** curtain-wall glass, concrete window grid, balcony bands, plain surface, stone with tall windows, light source */
const LOOKS = { glass: 0, grid: 1, bands: 2, plain: 3, stone: 4, glow: 5 } as const;
export type TowerLook = keyof typeof LOOKS;
export type Plan = Array<[x: number, z: number]>;
interface VolumeOptions { top?: Plan; tint?: string; seed?: number; crown?: number; lit?: number; base?: number }

export const planBox = (x: number, z: number, w: number, d: number, rot = 0): Plan => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + (a * c + b * s) / 2, z + (b * c - a * s) / 2]);
};
/** Rounded or many-sided plan; `turn` in radians. */
export const planRound = (x: number, z: number, rx: number, rz: number, sides: number, turn = 0, rot = 0): Plan => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + turn, u = Math.cos(a) * rx, v = Math.sin(a) * rz;
    return [x + u * c + v * s, z + v * c - u * s];
  });
};
/** Cut corners: the difference between a cardboard box and most real towers. */
const planChamfer = (plan: Plan, cut: number): Plan => plan.flatMap((p, i): Plan => {
  const a = plan[(i + plan.length - 1) % plan.length], b = plan[(i + 1) % plan.length];
  return [a, b].map((q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + ((q[0] - p[0]) * cut) / l, p[1] + ((q[1] - p[1]) * cut) / l]; });
});

const FACADE_GLSL = /* glsl */ `
  float st = vLook.x, seed = vLook.y, crown = vLook.z, litAmount = vLook.w;
  vec2 m = vFace; vec3 tone = vColor.rgb, wall = tone, glow = vec3(0.0); float rough = 0.85, metal = 0.0, pane = 0.0;
  float h1 = hash21(vec2(seed, 1.7)), h2 = hash21(vec2(seed, 9.1)), h3 = hash21(vec2(seed, 4.3));
  float grime = fbm2(vec2(vWPos.x + vWPos.z, vWPos.y) * vec2(0.35, 0.05));
  if (st > 4.5) { glow = tone * litAmount * (0.25 + 0.75 * uNight); wall = tone * 0.7; }
  else if (vUpN > 0.5) {
    // Roofs: bitumen, gravel and stains
    wall = (st > 2.5 && st < 3.5) ? tone * (0.82 + 0.3 * fbm2(vWPos.xz * 0.12)) : mix(vec3(0.2), vec3(0.36), h1) * (0.7 + 0.5 * fbm2(vWPos.xz * 0.35)) * (0.85 + 0.3 * vnoise(vWPos.xz * 2.0));
  } else if (st > 2.5 && st < 3.5) wall *= 0.82 + 0.3 * grime;
  else {
    float glassy = 1.0 - step(0.5, st), bands = step(1.5, st) * step(st, 2.5), stone = step(3.5, st);
    vec2 size = mix(mix(vec2(1.5 + 0.9 * h1, 3.9 + 0.4 * h2), vec2(2.4 + 1.8 * h1, 3.5 + 0.5 * h2), 1.0 - glassy), vec2(3.4, 5.4), stone);
    bool shop = m.y < 5.0 && stone < 0.5;
    if (shop) size = vec2(5.0 + 2.0 * h3, 5.0);
    vec2 g = m / size, cell = floor(g), p = g - cell, w = fwidth(g);
    vec2 gap = shop ? vec2(0.05, 0.12) : mix(mix(vec2(0.035, 0.045), vec2(0.1 + 0.14 * h3, 0.17), 1.0 - glassy), vec2(0.32, 0.17), stone);
    if (bands > 0.5 && !shop) gap = vec2(0.03, 0.2);
    vec2 aa = clamp(w, 0.002, 0.5);
    vec2 inb = smoothstep(gap - aa, gap + aa, p) * (1.0 - smoothstep(1.0 - gap - aa, 1.0 - gap + aa, p));
    vec2 far = smoothstep(vec2(0.35), vec2(0.8), w);
    inb = mix(inb, 1.0 - 2.0 * gap, far);
    pane = inb.x * inb.y;
    // Mechanical floors break up the tall shafts
    float mech = shop ? 0.0 : step(0.955, hash21(vec2(cell.y, seed + 3.0))) * (1.0 - stone);
    pane *= 1.0 - mech * 0.85;

    float paneRnd = hash21(cell + seed * 7.0);
    vec3 glassCol = mix(mix(vec3(0.05, 0.09, 0.12), tone * 0.7, glassy), vec3(0.03, 0.04, 0.05), stone * 0.7);
    // Neighbouring blocks show up as a dark, uneven skyline in the lower part of the reflection
    vec3 rd = reflect(normalize(vWPos - cameraPosition), normalize(vWN));
    float az = atan(rd.z, rd.x), skyline = 0.05 + 0.3 * floor(hash21(vec2(floor(az * 9.0), seed)) * 5.0) / 5.0;
    float skyRef = smoothstep(skyline - 0.03, skyline + 0.03, rd.y + (paneRnd - 0.5) * 0.02);
    glassCol *= mix(0.55, 1.35, skyRef) * mix(0.9 + 0.2 * paneRnd, 1.0, max(far.x, far.y));
    // Blinds half way down in some rooms
    float blind = (1.0 - glassy) * step(0.6, hash21(cell * 1.7 + seed)) * step(0.45, p.y) * (1.0 - far.y);
    glassCol = mix(glassCol, vec3(0.36, 0.35, 0.32), blind * 0.6);
    vec3 frame = mix(tone * (0.72 + 0.4 * grime), tone * 0.6 + 0.1, glassy);
    if (bands > 0.5) frame *= 1.0 - 0.35 * smoothstep(0.82, 0.9, p.y) * (1.0 - far.y);
    // Classical fronts: string courses, pilaster shadows, glazing bars
    float close = 1.0 - max(far.x, far.y);
    frame *= 1.0 - stone * close * (0.22 * smoothstep(0.07, 0.03, p.y) + 0.14 * smoothstep(0.05, 0.02, abs(abs(p.x - 0.5) - 0.42)));
    glassCol = mix(glassCol, tone * 0.8, stone * close * max(smoothstep(0.02, 0.012, abs(p.x - 0.5)), smoothstep(0.014, 0.008, abs(p.y - 0.62))));
    frame *= 1.0 - 0.35 * mech;
    wall = mix(frame, glassCol, pane);
    rough = mix(0.8, 0.1 + 0.08 * paneRnd, pane); metal = mix(0.05 + 0.4 * glassy, 0.75, pane * (1.0 - blind));

    // Lights: whole office floors, single rooms, dark floors; warm homes and cool offices
    float room = floor(cell.x / (1.0 + floor(h3 * 4.0) * glassy + glassy));
    float floorOn = hash21(vec2(cell.y * 1.3, seed)), roomOn = hash21(vec2(room, cell.y) + seed * 3.0);
    float chance = litAmount * mix(1.0, 0.25 + 1.5 * step(0.45, floorOn), 0.45 + 0.4 * glassy);
    float on = mix(step(1.0 - chance, roomOn), chance, smoothstep(0.5, 1.6, max(w.x / 3.0, w.y)));
    vec3 lamp = mix(vec3(1.0, 0.62, 0.3), vec3(0.88, 0.94, 1.0), step(0.72 - 0.3 * glassy, hash21(vec2(floorOn, seed + 1.0))));
    lamp = mix(lamp, vec3(1.0, 0.82, 0.58), 0.6 * fract(roomOn * 31.0));
    float level = 0.1 + 0.9 * pow(fract(roomOn * 17.0), 2.0);
    if (shop) { on = step(0.2, hash21(vec2(cell.x, seed))); lamp = mix(vec3(1.0, 0.78, 0.5), vec3(0.95, 0.97, 1.0), step(0.6, paneRnd)); level = 0.8; }
    // Up close a lit room has ceiling fittings, a back wall and furniture along the bottom
    float inside = 1.0 + (1.0 - max(far.x, far.y)) * (0.9 * smoothstep(0.03, 0.0, abs(p.y - 0.78) - 0.015) * step(0.35, fract(p.x * 3.0 + paneRnd)) - 0.45 * step(p.y, 0.2 + 0.22 * hash21(vec2(floor(p.x * 5.0) + cell.x * 5.0, cell.y + seed))) - 0.12);
    glow = lamp * on * level * inside * pane * (1.0 - mech) * mix(0.55 + 0.6 * p.y, 0.85, far.y) * uNight * 0.9;
    glow += vec3(0.012, 0.016, 0.024) * pane * uNight;
    // Floodlit stone and lit tower crowns
    glow += tone * vec3(1.0, 0.78, 0.5) * stone * (1.0 - pane) * (0.1 + 0.5 * exp(-m.y / 9.0)) * uNight;
    glow += (tone * 0.4 + vec3(0.3, 0.33, 0.4)) * crown * smoothstep(-crown * 7.0, 0.0, m.y - vTop) * uNight;
  }
  diffuseColor.rgb = wall * mix(1.0, 0.3, smoothstep(0.55, 1.0, uNight));
`;

export function createTowers() {
  const uNight = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    const vary = "varying vec2 vFace; varying vec4 vLook; varying float vTop, vUpN; varying vec3 vWPos, vWN;";
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 aLook; attribute float aTop; ${vary}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFace = uv; vLook = aLook; vTop = aTop; vUpN = normal.y; vWPos = position; vWN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uNight; ${vary}\n${GLSL_NOISE}`)
      .replace("#include <color_fragment>", FACADE_GLSL)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = glow;");
  };
  material.customProgramCacheKey = () => "towers";

  type Bucket = { pos: number[]; nor: number[]; uv: number[]; col: number[]; look: number[]; top: number[] };
  const buckets = new Map<string, Bucket>(), tint = new THREE.Color();
  let serial = 0;

  /** A straight or tapering volume on any plan. Heights are world y; `base` is street level for the floor count. */
  const volume = (plan: Plan, y0: number, y1: number, look: TowerLook, o: VolumeOptions = {}) => {
    let area = 0;
    plan.forEach((p, i) => { const q = plan[(i + 1) % plan.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const lo = area < 0 ? [...plan].reverse() : plan, hi = o.top ? (area < 0 ? [...o.top].reverse() : o.top) : lo;
    const key = `${Math.floor(lo[0][0] / 420)},${Math.floor(lo[0][1] / 420)}`, seed = o.seed ?? ++serial * 1.37 % 97, base = o.base ?? y0;
    const b = buckets.get(key) ?? { pos: [], nor: [], uv: [], col: [], look: [], top: [] };
    buckets.set(key, b);
    tint.set(o.tint ?? "#c9cdd1");
    const put = (x: number, y: number, z: number, n: [number, number, number], u: number) => {
      b.pos.push(x, y, z); b.nor.push(...n); b.uv.push(u, y - base); b.col.push(tint.r, tint.g, tint.b);
      b.look.push(LOOKS[look], seed, o.crown ?? 0, o.lit ?? 0.4); b.top.push(y1 - base);
    };
    let u = 0;
    lo.forEach((p, i) => {
      const j = (i + 1) % lo.length, q = lo[j], P = hi[i], Q = hi[j], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 0.01) return;
      const nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
      const lean = ((p[0] - P[0]) * nx + (p[1] - P[1]) * nz) / Math.max(0.1, y1 - y0), l = Math.hypot(1, lean), n: [number, number, number] = [nx / l, lean / l, nz / l];
      put(p[0], y0, p[1], n, u); put(P[0], y1, P[1], n, u); put(Q[0], y1, Q[1], n, u + len);
      put(p[0], y0, p[1], n, u); put(Q[0], y1, Q[1], n, u + len); put(q[0], y0, q[1], n, u + len);
      u += len;
    });
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(hi.map(([x, z]) => new THREE.Vector2(x, z)), []))
      for (const v of [i, k, j]) put(hi[v][0], y1, hi[v][1], [0, 1, 0], 0);
  };

  /** A whole building: podium, shaft, crown, roof plant and aircraft beacons. `kind` 0..5, omitted picks by seed. */
  const tower = (x: number, y: number, z: number, w: number, d: number, h: number, rot: number, rand: () => number, kind = Math.floor(rand() * 6), tintHex?: string, podium = h > 45) => {
    const seed = rand() * 97, at = (k: number, e = 0) => planBox(x, z, w * k + e, d * k + e, rot), base = y;
    const glassTints = ["#7fa3b8", "#6f8fa8", "#93a9b0", "#86a08f", "#9a8f80", "#5f7b94"], wallTints = ["#d8d4ca", "#c2bcb0", "#e4e3df", "#b8a58e", "#a9b0b5", "#cdbfa9"];
    const c = tintHex ?? (kind === 0 || kind === 2 || kind === 4 ? glassTints : wallTints)[Math.floor(rand() * 6)];
    const lit = 0.25 + rand() * 0.35, o = { seed, tint: c, base, lit };
    if (podium) {
      volume(at(1, 3.4), y - 4, y + 10, "grid", { ...o, tint: "#cfcac0", seed: seed + 5, lit: 0.55 });
      volume(at(1, 4.6), y + 9.6, y + 10.4, "plain", { tint: "#8d9092" });
    }
    let roofY = y + h, roofK = 1;
    const from = podium ? y + 10.4 : y - 4;
    if (h < 34) {
      volume(at(1), from, roofY, kind % 2 ? "grid" : "bands", { ...o, tint: tintHex ?? wallTints[Math.floor(rand() * 6)] });
    } else if (kind === 0) {
      // Curtain wall with cut corners and a glowing screen around the plant
      volume(planChamfer(at(1), Math.min(w, d) * 0.14), from, roofY, "glass", { ...o, crown: rand() > 0.5 ? 1 : 0 });
    } else if (kind === 1) {
      volume(at(1), from, roofY, "grid", o);
      volume(planBox(x, z, w * 0.34, d + 1.6, rot), from, roofY + 5, "plain", { tint: c });
    } else if (kind === 2) {
      // Stepped crown
      const a = y + h * 0.72, b = y + h * 0.88;
      volume(planChamfer(at(1), 2.5), from, a, "glass", o); volume(planChamfer(at(0.82), 2.5), a, b, "glass", o); volume(planChamfer(at(0.6), 2), b, roofY, "glass", { ...o, crown: 1 });
      roofK = 0.6;
    } else if (kind === 3) {
      volume(at(1), from, roofY, "bands", { ...o, lit: lit * 0.8 });
      volume(planBox(x, z, w + 1.4, d * 0.28, rot), from, roofY + 4, "plain", { tint: "#b9b4aa" });
    } else if (kind === 4) {
      // Two slipped slabs of different height
      const s = Math.sin(rot), k = Math.cos(rot), dx = (s * d) / 4, dz = (k * d) / 4;
      volume(planBox(x + dx, z + dz, w, d / 2, rot), from, y + h * 0.86, "glass", o);
      volume(planBox(x - dx, z - dz, w * 0.9, d / 2, rot), from, roofY, "glass", { ...o, crown: 1, seed: seed + 11 });
      roofK = 0.45;
    } else {
      volume(planRound(x, z, w * 0.54, d * 0.54, 16, 0, rot), from, roofY, "grid", o);
      volume(planRound(x, z, w * 0.45, d * 0.45, 16, 0, rot), roofY, roofY + 4, "plain", { tint: "#9b9d9e" });
      roofK = 0.7;
    }
    // Parapet, lift housing, chillers
    const off = (a: number, b: number): [number, number] => [x + a * Math.cos(rot) + b * Math.sin(rot), z + b * Math.cos(rot) - a * Math.sin(rot)];
    if (kind !== 5 && kind !== 4) for (const [a, b, ww, dd] of [[0, d / 2 - 0.2, w, 0.4], [0, 0.2 - d / 2, w, 0.4], [w / 2 - 0.2, 0, 0.4, d], [0.2 - w / 2, 0, 0.4, d]])
      if (kind === 1 || kind === 3 || h < 34) volume(planBox(...off(a, b), ww, dd, rot), roofY, roofY + 1.2, "plain", { tint: c });
    const pw = w * roofK, pd = d * roofK;
    volume(planBox(...off(pw * 0.12, 0), pw * 0.42, pd * 0.4, rot), roofY, roofY + 3.6 + rand() * 2.5, "plain", { tint: "#a3a6a8" });
    for (let i = 0; i < 3; i++) volume(planBox(...off((rand() - 0.5) * pw * 0.75, (rand() > 0.5 ? 0.33 : -0.33) * pd), 2.4 + rand() * 2.5, 2.2, rot), roofY, roofY + 1.4 + rand(), "plain", { tint: "#7f8487" });
    if (h > 70) {
      volume(planBox(...off(pw * 0.12, 0), 0.35, 0.35, rot), roofY + 3, roofY + 13, "plain", { tint: "#8c9094" });
      volume(planBox(...off(pw * 0.12, 0), 1.1, 1.1, rot), roofY + 13, roofY + 14.1, "glow", { tint: "#ff1a0d", lit: 4 });
    }
  };

  const flush = (parent: THREE.Group) => {
    buckets.forEach((b) => {
      const geo = new THREE.BufferGeometry();
      for (const [name, data, size] of [["position", b.pos, 3], ["normal", b.nor, 3], ["uv", b.uv, 2], ["color", b.col, 3], ["aLook", b.look, 4], ["aTop", b.top, 1]] as const)
        geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    });
    buckets.clear();
  };
  return { volume, tower, flush, setNight: (night: number) => { uNight.value = night; } };
}
