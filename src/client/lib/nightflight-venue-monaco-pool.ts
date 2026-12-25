import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, makeCanvasTex, mergeGeometries } from "./nightflight-scene-builders";
import { fbm, mulberry, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type Person, type StandRow } from "./nightflight-people";

// ============================================================================
// Monaco's swimming pool with its stand, everyone at the fence along the harbour, and the lamps on the water.
// The harbour itself and the boats come from the map.
// ============================================================================

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];

/** What the venue lends to its pool. */
export interface MonacoPool {
  kit: VenueKit; seaY: number;
  beside: (u: number, side: 0 | 1, off: number) => { x: number; y: number; z: number; ox: number; oz: number };
  /** Reserve ground, ask for ground that is free, and whether a spot is taken. */
  claim: (x: number, z: number, dx: number, dz: number, w: number, d: number) => void;
  free: (x: number, z: number, dx: number, dz: number, w: number, d: number, margin: number) => boolean;
  taken: (x: number, z: number) => boolean;
  nightLights: Array<[THREE.MeshStandardMaterial, number]>; nightOnly: THREE.Object3D[];
  /** Every lamp near the water; the reflections are laid once the whole venue has added its own. */
  glow: Array<[x: number, y: number, z: number]>;
  palm: (x: number, y: number, z: number, size: number) => void;
}
// --- Shipyard ---------------------------------------------------------------

/** Kinds of surface; one material draws them all, so a whole boat (or terrace) is a single draw. */
const GEL = 0, PANE = 2, CLOTH = 4, RAIL = 6, STEEL = 7, POOL = 8, AWNING = 9;
const WHITE = "#f3f2ec", NAVY = "#1d2c48", GREY = "#7f868b", RED = "#c3262b";

/** Collects faces. A patch is smooth inside and has a sharp edge; UVs are metres where the surface needs them (panes, rails, flags). */
class Yard {
  p: number[] = []; c: number[] = []; uv: number[] = []; k: number[] = []; i: number[] = [];
  patch(nu: number, nv: number, at: (u: number, v: number, i: number, j: number) => P3, hex: string, kind = GEL, light: number | ((u: number, v: number) => number) = 1, size?: (i: number, j: number) => P2) {
    const base = this.p.length / 3, { r, g, b } = C(hex);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = typeof light === "number" ? light : light(i / nu, j / nv);
      this.p.push(...at(i / nu, j / nv, i, j)); this.c.push(r * l, g * l, b * l); this.uv.push(...(size?.(i, j) ?? [i / nu, j / nv])); this.k.push(kind);
      if (i < nu && j < nv) { const a = base + j * (nu + 1) + i; this.i.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
    }
  }
  /** Four corners; w and h are the size in metres for surfaces with a pattern. */
  face(a: P3, b: P3, c: P3, d: P3, hex: string, kind = GEL, light = 1, w = 1, h = 1) { this.patch(1, 1, (u, v) => (v ? (u ? c : d) : u ? b : a), hex, kind, light, (i, j) => [i * w, j * h]); }
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, kind = GEL, topHex = hex, topKind = kind) {
    const a = w / 2, b = h / 2, e = d / 2;
    this.face([x - a, y + b, z - e], [x + a, y + b, z - e], [x + a, y + b, z + e], [x - a, y + b, z + e], topHex, topKind);
    for (const s of [-1, 1]) {
      this.face([x - a, y - b, z + s * e], [x + a, y - b, z + s * e], [x + a, y + b, z + s * e], [x - a, y + b, z + s * e], hex, kind, 1, w, h);
      this.face([x + s * a, y - b, z - e], [x + s * a, y - b, z + e], [x + s * a, y + b, z + e], [x + s * a, y + b, z - e], hex, kind, 1, d, h);
    }
  }
  rod(a: P3, b: P3, r: number, hex: string, kind = STEEL, n = 4, r2 = r) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), y = x.clone().cross(d);
    this.patch(n, 1, (u, v) => { const o = v ? b : a, q = v ? r2 : r, c = Math.cos(u * 6.2832) * q, s = Math.sin(u * 6.2832) * q; return [o[0] + x.x * c + y.x * s, o[1] + x.y * c + y.y * s, o[2] + x.z * c + y.z * s]; }, hex, kind);
  }
  ball(r: number, x: number, y: number, z: number, hex: string, n = 8, squash = 1) {
    this.patch(n, Math.ceil(n * 0.6), (u, v) => { const a = u * 6.2832, b = (v - 0.5) * 3.1416; return [x + r * Math.cos(b) * Math.cos(a), y + r * squash * Math.sin(b), z + r * Math.cos(b) * Math.sin(a)]; }, hex);
  }
  /** Railing along a line of points: one strip, its posts and wires are drawn by the shader. */
  rail(line: P3[], h = 1) {
    let s = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), s0 = s;
      this.patch(1, 1, (u, v) => { const q = u ? b : a; return [q[0], q[1] + v * h, q[2]]; }, "#cfd4d6", RAIL, 1, (u, v) => [s0 + u * l, v * h]);
      s += l;
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("aKind", new THREE.Float32BufferAttribute(this.k, 1));
    g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}

/** Gelcoat, glass, teak, canvas, flags, rails and pool water. Emissive strength is the night: lit rooms, lamps under the decks, pools. */
function yardMaterial(uTime: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 0.9 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aKind; uniform float uTime; varying float vKind; varying vec2 vSize; varying vec3 vOwn; varying vec2 vSeed;")
      .replace("#include <color_vertex>", `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          if (abs(aKind - 1.0) > 0.5 && aKind < 8.5) vColor.rgb = color; // only hulls and awnings take the colour of the instance
        #endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vKind = aKind; vSize = uv; vOwn = position; vSeed = instanceMatrix[3].xz;
        if (abs(aKind - 5.0) < 0.5) { float s = sin(uTime * 5.3 - uv.x * 3.4 + instanceMatrix[3].x) * 0.11 * uv.x; transformed.x += s; transformed.z += s * 0.4; }`);
    // Faces are drawn from both sides, so a normal may point inwards: the shadow lookup has to move towards the sun either way
    sh.vertexShader = sh.vertexShader.replace("#include <shadowmap_vertex>", `
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          if (dot(transformedNormal, (viewMatrix * vec4(directionalShadowMatrix[0][0][2], directionalShadowMatrix[0][1][2], directionalShadowMatrix[0][2][2], 0.0)).xyz) > 0.0) transformedNormal = -transformedNormal;
        #endif
        #include <shadowmap_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        ${GLSL_NOISE}
        uniform float uTime; varying float vKind; varying vec2 vSize; varying vec3 vOwn; varying vec2 vSeed;
        /** Share of a pixel covered by a bar of half width w at distance d. */
        float bar(float d, float w, float px) { return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px + 0.15); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float kind = floor(vKind + 0.5), rough = 0.3, metal = 0.0; vec3 lamp = vec3(0.0), own = normalize(cross(dFdx(vOwn), dFdy(vOwn)));
        vec2 px = fwidth(vSize); float fw = 0.7 * length(fwidth(vOwn));
        if (kind < 0.5) {
          // Lamps under every overhang wash the walls below them
          lamp = diffuseColor.rgb * vec3(1.0, 0.66, 0.36) * (abs(own.y) > 0.7 ? 0.05 : 0.16) * step(2.5, vOwn.y);
        } else if (kind < 1.5) {
          rough = 0.16; diffuseColor.rgb = mix(vec3(0.015, 0.02, 0.045), diffuseColor.rgb, smoothstep(0.42 - fw, 0.42 + fw, vOwn.y));
          diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(1.6, 0.4, vOwn.y) * vnoise(vec2(vOwn.z * 1.7, vOwn.y * 0.6));
        } else if (kind < 2.5) {
          // Tinted panes between slanted pillars; behind them a curtain here and there
          float across = (vSize.x + vSize.y * 0.45) / 2.3 + 0.5, pillar = bar(abs(fract(across) - 0.5) - 0.5, 0.045, max(px.x / 2.3, 1e-4));
          float luck = hash21(floor(vec2(across, vOwn.y / 2.2)) + floor(vSeed * 0.37));
          diffuseColor.rgb = mix(vec3(0.012, 0.016, 0.021) * (0.7 + 1.1 * luck) + vec3(0.05, 0.043, 0.034) * step(0.74, luck), vec3(0.5), pillar * 0.85);
          rough = mix(0.07, 0.4, pillar); lamp = (1.0 - pillar) * step(0.3, luck) * (0.25 + 0.7 * fract(luck * 7.0)) * mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.84, 0.62), fract(luck * 13.0));
        } else if (kind < 3.5) {
          float n = vOwn.x / 0.14; rough = 0.62;
          diffuseColor.rgb *= mix((0.84 + 0.3 * hash21(vec2(floor(n), floor(vOwn.z * 0.4 + floor(n) * 0.37)))) * (1.0 - 0.5 * bar(abs(fract(n) - 0.5) - 0.5, 0.06, max(fwidth(n), 1e-4))), 0.93, smoothstep(0.15, 0.6, fwidth(n)));
          lamp = diffuseColor.rgb * vec3(1.0, 0.7, 0.42) * 0.22;
        } else if (kind < 5.5 || kind > 8.5) { rough = 0.88; lamp = diffuseColor.rgb * 0.05;
        } else if (kind < 6.5) {
          float a = bar(vSize.y - 0.97, 0.03, px.y);
          for (int i = 1; i < 4; i++) a = max(a, 0.8 * bar(vSize.y - 0.24 * float(i), 0.009, px.y));
          a = max(a, bar(abs(fract(vSize.x / 1.5) - 0.5) - 0.5, 0.016, max(px.x / 1.5, 1e-4)));
          diffuseColor.a = a; rough = 0.3; metal = 0.6;
        } else if (kind < 7.5) { rough = 0.28; metal = 0.75;
        } else {
          vec2 q = vOwn.xz * 1.6 + 0.35 * sin(vOwn.zx * 2.1 + uTime * 1.3); float web = abs(vnoise(q + uTime * 0.35) - vnoise(q * 1.3 - uTime * 0.28));
          // Lane lines on the floor of a real pool, bent by the waves
          float lane = vSize.x > 1.5 || vSize.y > 1.5 ? bar(fract((vSize.y + (q.x - vOwn.x * 1.6) * 0.3) / 2.133) - 0.5, 0.055, max(px.y / 2.133, 1e-4)) : 0.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.09, 0.2), lane * 0.75) * (0.86 + 0.75 * smoothstep(0.14, 0.0, web)); rough = 0.06; lamp = diffuseColor.rgb * 1.1;
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= lamp;");
  };
  mat.customProgramCacheKey = () => "monaco-yard";
  return mat;
}
/** Shadows of the same shapes; a railing would throw a solid one, so it throws none. */
function yardShadow() {
  const mat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aKind;").replace("#include <begin_vertex>", "#include <begin_vertex>\nif (abs(aKind - 6.0) < 0.5) transformed = vec3(0.0);");
  };
  mat.customProgramCacheKey = () => "monaco-yard-shadow";
  return mat;
}

export function buildPool(town: MonacoPool) {
  const { kit, seaY, beside, claim, taken, nightLights, nightOnly, glow } = town, { arch, uTime, facing, ground } = kit;
  // Its own dice, so that a change down here does not reshuffle the town
  const rand = mulberry(20260525), any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)], len = kit.circuit.totalLengthM;
  const yard = yardMaterial(uTime), yardShade = yardShadow(), people: Person[] = [];
  nightLights.push([yard, 1]);
  /** One draw for all copies of a shape; `near` ones throw shadows. */
  const many = (geo: THREE.BufferGeometry, mats: THREE.Matrix4[], near: boolean, cols?: THREE.Color[]) => {
    if (!mats.length) { geo.dispose(); return; }
    const m = new THREE.InstancedMesh(geo, yard, mats.length);
    mats.forEach((x, i) => { m.setMatrixAt(i, x); if (cols) m.setColorAt(i, cols[i]); });
    m.castShadow = near; m.receiveShadow = true; m.customDepthMaterial = yardShade;
    arch.add(m);
  };

  // --- Helpers for what stands here ---
  const signs: THREE.BufferGeometry[] = [], SIGNS = ["LE VIRAGE", "PISCINE DU PORT", "SLIPSTREAM CLUB", "NIGHT FLIGHT", "PIT WALL TERRACE", "CAFÉ DU QUAI"], seats: StandRow[] = [], spot = new THREE.Vector3();
  /** A lettered board, w metres wide and a sixth as high, its middle at (x, y, z) of a plot and turned by `yaw`. */
  const sign = (plot: THREE.Matrix4, name: string, w: number, x: number, y: number, z: number, yaw = 0) => {
    const g = new THREE.PlaneGeometry(w, w / 6), uv = g.attributes.uv, row = SIGNS.indexOf(name);
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / SIGNS.length);
    signs.push(g.rotateY(yaw).translate(x, y, z).applyMatrix4(plot));
  };
  /** Someone on a plot; `look` 0 faces its front. */
  const stander = (plot: THREE.Matrix4, x: number, y: number, z: number, look: number, kind: Person["kind"], sit = false) => { spot.set(x, y, z).applyMatrix4(plot); people.push({ x: spot.x, y: spot.y, z: spot.z, look: look + Math.atan2(plot.elements[8], plot.elements[10]), kind, sit }); };
  const parasols: THREE.Matrix4[] = [], parasolCols: THREE.Color[] = [], cloth = ["#f4f1ea", "#f4f1ea", "#c8342b", "#2f5d8a", "#e2b23c"].map(C);
  const parasol = (plot: THREE.Matrix4, x: number, y: number, z: number, color = any(cloth)) => { spot.set(x, y, z).applyMatrix4(plot); parasols.push(new THREE.Matrix4().makeRotationY(rand() * 6).setPosition(spot)); parasolCols.push(color); };

  // --- The swimming pool, inside the road: +x runs along the lap, +z away from it ---
  {
    const p = beside(0.7885, 1, 1.5), plot = facing(p.x, p.y, p.z, p.ox, p.oz), g = new Yard(), stone = "#e4dccb", top = 0.4, [x0, x1, z0, z1] = [-22, 18, 6.2, 19], blue = "#2a5f98";
    claim(p.x + p.ox * 14, p.z + p.oz * 14, p.ox, p.oz, 57, 27);
    g.box(57, 3, z0, 0, top - 1.5, z0 / 2, stone); g.box(57, 3, 27.5 - z1, 0, top - 1.5, (27.5 + z1) / 2, stone); g.box(28.5 + x0, 3, z1 - z0, (x0 - 28.5) / 2, top - 1.5, (z0 + z1) / 2, stone); g.box(28.5 - x1, 3, z1 - z0, (x1 + 28.5) / 2, top - 1.5, (z0 + z1) / 2, stone);
    // Basin: water 25 cm below a white kerb, deeper blue under the diving tower; the lanes are painted by the shader
    g.patch(8, 1, (u, v) => [x0 + (x1 - x0) * u, top - 0.2, z0 + (z1 - z0) * v], "#23aecb", POOL, (u) => 1.1 - 0.55 * smooth(0.6, 1, u), (i, j) => [(i / 8) * (x1 - x0), j * (z1 - z0)]);
    for (const [w, d, x, z] of [[x1 - x0 + 0.8, 0.4, (x0 + x1) / 2, z0], [x1 - x0 + 0.8, 0.4, (x0 + x1) / 2, z1], [0.4, z1 - z0, x0, (z0 + z1) / 2], [0.4, z1 - z0, x1, (z0 + z1) / 2]]) g.box(w, 0.42, d, x, top - 0.06, z, "#fbfaf5");
    for (let k = 1; k < 6; k++) for (let i = 0; i < 10; i++) g.rod([x0 + 0.3 + i * 2.7, top - 0.14, z0 + (k * (z1 - z0)) / 6], [x0 + 3 + i * 2.7, top - 0.14, z0 + (k * (z1 - z0)) / 6], 0.07, i === 0 || i === 9 ? RED : i % 2 ? WHITE : blue, CLOTH, 4);
    for (let k = 0; k < 6; k++) g.box(0.6, 0.5, 0.6, x0 - 0.6, top + 0.25, z0 + ((k + 0.5) * (z1 - z0)) / 6, WHITE, GEL, blue, CLOTH);
    // Diving tower: a slab with four boards over the deep end
    g.box(1, 10.6, 3.4, 23.6, top + 5.3, 12.6, "#f6f3ec"); for (const [h, l, w] of [[1, 3.4, 0.6], [3, 4.4, 0.8], [5, 5.4, 1.8], [7.5, 5.2, 2], [10, 6, 2.6]]) { const z = h < 4 ? (h < 2 ? 9.6 : 15.8) : 12.6; g.box(l, 0.22, w, 23.2 - l / 2, top + h, z, "#f6f3ec", GEL, "#5fb7cb", CLOTH); if (h < 4) g.box(0.5, h, w, 22.6, top + h / 2, z, "#f6f3ec"); else for (const e of [-1, 1]) g.rail([[23, top + h + 0.1, z + (e * w) / 2], [24.4 - l, top + h + 0.1, z + (e * w) / 2]]); }
    for (let i = 0; i < 24; i++) g.box(0.34, 0.06, 1.1, 24.6 + ((i % 8) - 3.5) * 0.36 * (Math.floor(i / 8) % 2 ? -1 : 1), top + 0.4 + i * 0.41, 11.8 + (Math.floor(i / 8) % 2) * 1.4, "#e9e5db"); for (const x of [23.2, 26.2]) for (const z of [11.2, 14]) g.rod([x, top, z], [x, top + 10.8, z], 0.09, "#f6f3ec", GEL, 4);
    // Paddling pool, bath house with a roof terrace and a striped awning, planters
    g.patch(14, 1, (u, v) => [-25.4 + Math.cos(u * 6.2832) * v * 2.1, top + 0.06, 3.2 + Math.sin(u * 6.2832) * v * 2.1], "#46c6da", POOL); g.patch(14, 2, (u, v) => { const r = v < 0.4 ? 2.1 : 2.5; return [-25.4 + Math.cos(u * 6.2832) * r, top + (v > 0.9 ? 0 : 0.28), 3.2 + Math.sin(u * 6.2832) * r]; }, "#fbfaf5");
    const [b0, b1, h, zf] = [-27.5, 16, 3.5, 22.6];
    g.box(b1 - b0, h, 4.9, (b0 + b1) / 2, top + h / 2, zf + 2.45, "#f4efe4"); g.box(b1 - b0 + 0.8, 0.3, 5.7, (b0 + b1) / 2, top + h + 0.1, zf + 2.35, "#fbf8f0", GEL, stone); g.rail([[b0, top + h + 0.25, zf + 4.8], [b0, top + h + 0.25, zf - 0.3], [b1, top + h + 0.25, zf - 0.3], [b1, top + h + 0.25, zf + 4.8]]);
    for (let k = 0; k < 8; k++) {
      const x = b0 + 2.9 + k * 5.4; g.face([x - 1.9, top + 0.1, zf - 0.04], [x + 1.9, top + 0.1, zf - 0.04], [x + 1.9, top + 2.7, zf - 0.04], [x - 1.9, top + 2.7, zf - 0.04], NAVY, PANE, 1, 4.6, 0);
      for (let i = 0; i < 9; i++) g.face([x - 2.25 + i * 0.5, top + 3, zf], [x - 1.75 + i * 0.5, top + 3, zf], [x - 1.75 + i * 0.5, top + 2.35, zf - 2], [x - 2.25 + i * 0.5, top + 2.35, zf - 2], i % 2 ? blue : WHITE, CLOTH);
      if (k < 7) g.box(0.3, h, 0.5, x + 2.7, top + h / 2, zf - 0.2, "#fbf8f0");
    }
    for (let k = 0; k < 11; k++) g.box(3.4, 0.55, 0.7, -26 + k * 5.2, top + 0.27, 0.7, "#d9cfba", GEL, "#4d7a35", CLOTH);
    // Loungers in rows, parasols between them
    for (const z of [2.2, 4.3, 20.6]) for (let x = z < 20 ? -21 : -20; x < 21; x += 1.45) { if (rand() < 0.12) continue; g.box(0.65, 0.08, 1.3, x, top + 0.32, z, x % 3 > 1.5 ? "#f7f4ec" : "#3c7fa8", CLOTH); g.face([x - 0.32, top + 0.32, z + 0.65], [x + 0.32, top + 0.32, z + 0.65], [x + 0.32, top + 0.75, z + 1.15], [x - 0.32, top + 0.75, z + 1.15], x % 3 > 1.5 ? "#f7f4ec" : "#3c7fa8", CLOTH); }
    many(g.build(), [plot], true);
    for (let k = 0; k < 9; k++) { parasol(plot, -19 + k * 4.6, top, 3.3, cloth[k % 2 ? 0 : 3]); if (k < 8) parasol(plot, b0 + 4 + k * 5, top + h + 0.25, zf + 3, cloth[k % 3 ? 0 : 3]); }
    sign(plot, "PISCINE DU PORT", 9, -5, top + h + 1.35, zf - 0.35, Math.PI);
    for (let i = 0; i < 46; i++) stander(plot, b0 + 1 + rand() * 42, top + h + 0.25, zf + 0.3 + rand() * 2.2, Math.PI + (rand() - 0.5) * 1.2, "guest"); for (let i = 0; i < 60; i++) stander(plot, -26 + rand() * 48, top, rand() < 0.65 ? 1.5 + rand() * 4 : 19.6 + rand() * 2.4, (rand() - 0.5) * 6, rand() < 0.4 ? "fan" : "guest");
    for (const [x, z] of [[-24.5, 7.5], [-24.5, 17.5], [21.5, 3.4], [27, 20], [20.5, 21.5]]) { spot.set(x, top, z).applyMatrix4(plot); town.palm(spot.x, spot.y, spot.z, 0.95); }
    for (const z of [12.6]) glow.push([p.x + p.ox * z, p.y + 6, p.z + p.oz * z]);
  }
  // Stand beside the pool, in blocks of 12 m
  {
    const g = new Yard(), rows = 9, blocks: THREE.Matrix4[] = [], floorAt = (r: number) => 1.2 + r * 0.45, zAt = (r: number) => 3.2 - r * 0.8, back = zAt(rows - 1) - 0.5;
    for (let r = 0; r < rows; r++) { g.box(11.9, 0.1, 0.8, 0, floorAt(r) - 0.05, zAt(r), "#a9b0b4", STEEL); g.box(11.9, 0.45, 0.05, 0, floorAt(r) - 0.28, zAt(r) + 0.4, "#c8cdd0"); for (const x of [-3.05, 3.05]) { g.box(5, 0.08, 0.4, x, floorAt(r) + 0.42, zAt(r) - 0.12, "#2256a0", CLOTH); g.box(5, 0.36, 0.05, x, floorAt(r) + 0.66, zAt(r) - 0.33, "#2256a0", CLOTH); } }
    const peak = floorAt(rows - 1) + 1.1; g.box(12, 1.15, 0.06, 0, peak - 0.45, back, WHITE, CLOTH); g.box(12, 1.7, 0.08, 0, 0.45, 3.66, "#3a4046", CLOTH);
    for (const x of [-5.98, 5.98]) g.patch(1, 1, (u, v) => { const z = u ? back : 3.6; return [x, v ? (u ? peak : 2.1) : 0.1, z]; }, "#eef0ef", CLOTH);
    for (const x of [-5.9, -2, 2, 5.9]) { g.rod([x, -1, back], [x, peak, back], 0.05, GREY, STEEL, 4); if (x < 5) { g.rod([x, 0, back], [x + 3.95, peak - 1.2, back], 0.035, GREY, STEEL, 3); g.rod([x + 3.95, 0, back], [x, peak - 1.2, back], 0.035, GREY, STEEL, 3); } }
    for (let u = 0.7575, last: P2 = [Infinity, 0]; u < 0.7785; u += 0.5 / len) {
      const p = beside(u, 1, 6.2);
      if (Math.hypot(p.x - last[0], p.z - last[1]) < 12.05 || !town.free(p.x, p.z, -p.ox, -p.oz, 12, 7.5, 1.6)) continue;
      const m = facing(p.x, p.y, p.z, -p.ox, -p.oz); last = [p.x, p.z]; blocks.push(m); claim(p.x, p.z, -p.ox, -p.oz, 12, 8.4); sign(m, SIGNS[2 + (blocks.length % 3)], 7, 0, 0.45, 3.72);
      for (let r = 0; r < rows; r++) for (const [a, b] of [[-5.5, -0.6], [0.6, 5.5]]) seats.push({ from: new THREE.Vector3(a, floorAt(r) + 0.45, zAt(r) - 0.1).applyMatrix4(m), to: new THREE.Vector3(b, floorAt(r) + 0.45, zAt(r) - 0.1).applyMatrix4(m), look: Math.atan2(-p.ox, -p.oz) });
    }
    many(g.build(), blocks, true);
  }

  // --- Everyone who stands at the fence: thick where the cars brake, thin on the straights ---
  for (const [from, to, side] of [[0.574, 0.711, 0], [0.7495, 0.8215, 0], [0.848, 0.899, 0], [0.777, 0.799, 1], [0.842, 0.898, 1]] as Array<[number, number, 0 | 1]>) for (let u = from; u < to; u += 0.62 / len) {
    const dense = 0.16 + 0.75 * smooth(0.45, 0.62, fbm(u * 330 + side * 9, 3.3));
    for (let row = 0; row < 3; row++) {
      if (rand() > dense * (1 - row * 0.28)) continue;
      const off = 1.05 + row * 0.75 + rand() * 0.4, p = beside(u, side, off);
      if ((taken(p.x, p.z) && off > 1.8) || ground(p.x, p.z).h < p.y - 1.5) continue;
      people.push({ x: p.x, y: p.y + 0.14, z: p.z, look: Math.atan2(-p.ox, -p.oz) + (rand() - 0.5) * 0.8, kind: rand() < 0.03 ? "photographer" : "fan" });
    }
  }
  {
    // One pole, eight panels, a valance; the canvas has the colour of the instance
    const g = new Yard(); g.rod([0, 0, 0], [0, 2.9, 0], 0.035, "#d9d5ca", GEL, 4); g.patch(8, 1, (u, v) => { const a = u * 6.2832, r = v * 1.75; return [Math.cos(a) * r, 2.95 - v * 0.6, Math.sin(a) * r]; }, WHITE, AWNING, (_, v) => 1 - 0.12 * v); g.patch(8, 1, (u, v) => [Math.cos(u * 6.2832) * 1.75, 2.35 - v * 0.16, Math.sin(u * 6.2832) * 1.75], WHITE, AWNING, 0.85);
    many(g.build(), parasols, false, parasolCols);
    const tex = kit.keep(makeCanvasTex(768, 128 * SIGNS.length, (ctx) => SIGNS.forEach((name, i) => {
      const [bg, ink] = [["#7c1f22", "#f5e7c6"], ["#1f5c94", "#ffffff"], ["#b8262c", "#ffffff"], ["#15233f", "#ffffff"], ["#f2efe6", "#1d2a44"], ["#24513d", "#f3e6c4"]][i];
      ctx.fillStyle = bg; ctx.fillRect(0, i * 128, 768, 128); ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.strokeRect(9, i * 128 + 9, 750, 110);
      ctx.fillStyle = ink; ctx.font = "700 66px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(name, 384, i * 128 + 68, 690);
    })));
    const lit = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 }); nightLights.push([lit, 0.8]);
    const lettering = new THREE.Mesh(mergeGeometries(signs), lit); lettering.receiveShadow = true; arch.add(lettering);
  }

  const crew = { ...kit, rand }; // the same dice for the people
  buildPeople(crew, people, arch); buildStandCrowd(crew, seats, arch);

  return {
    /** Harbour lights on the water: one stretched, rippling streak per lamp, laid where the reflection would be. */
    reflections: () => {
      const near = glow.filter(([x, , z]) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => ground(x + Math.cos(k * 0.785) * 36, z + Math.sin(k * 0.785) * 36).h < seaY)), g = new THREE.InstancedBufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute("aLamp", new THREE.InstancedBufferAttribute(new Float32Array(near.flat()), 3));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime, uSea: { value: seaY + 0.08 }, uPower: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
        vertexShader: /* glsl */ `
          attribute vec3 aLamp; uniform float uSea; varying vec2 vP; varying vec2 vW; varying float vFade;
          void main() {
            vec2 away = cameraPosition.xz - aLamp.xz; float range = length(away); away /= max(range, 0.01);
            float up = aLamp.y - uSea, eye = max(cameraPosition.y - uSea, 0.5);
            // The mirror point, smeared towards and away from the eye by the waves
            float mid = range * up / (up + eye), reach = (0.35 + 0.14 * range / (eye + 6.0)) * up + 1.0;
            float t = mix(max(mid - reach, 0.0), min(mid + reach * 1.8, range - 1.0), position.y);
            vec2 p = aLamp.xz + away * t + vec2(-away.y, away.x) * position.x * (0.55 + range * 0.0022);
            vP = vec2(position.x, position.y); vW = p; vFade = 1.0 - smoothstep(500.0, 1500.0, range);
            gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uSea, p.y, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uPower; varying vec2 vP; varying vec2 vW; varying float vFade;
          void main() {
            // Each wavelet shows its own sliver of the lamp, a little to one side
            float wob = 0.3 * sin(vW.x * 4.3 + vW.y * 2.9 + uTime * 2.6) + 0.22 * sin(vW.y * 7.1 - vW.x * 5.3 - uTime * 3.7), gap = 0.55 + 0.45 * sin(vW.x * 6.7 + vW.y * 8.9 + uTime * 1.9);
            float across = exp(-pow((vP.x + wob * 0.6) * 2.2, 2.0)), along = smoothstep(0.0, 0.25, vP.y) * (1.0 - smoothstep(0.4, 1.0, vP.y));
            gl_FragColor = vec4(vec3(1.0, 0.66, 0.34) * across * along * gap * uPower * vFade, 1.0);
            #include <colorspace_fragment>
          }`,
      });
      const streaks = new THREE.Mesh(g, mat);
      streaks.frustumCulled = false; streaks.renderOrder = 1;
      arch.add(streaks);
      nightOnly.push(streaks);
      return (night: number) => { mat.uniforms.uPower.value = night * 0.85; };
    },
  };
}
