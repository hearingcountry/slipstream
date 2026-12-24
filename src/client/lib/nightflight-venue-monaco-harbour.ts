import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";
import type { Layout } from "./nightflight-venue-monaco";
import { C, clamp, GLSL_NOISE, makeBox, makeCanvasTex, mergeGeometries, surfaceMaterial, type SurfaceUniforms } from "./nightflight-scene-builders";
import { bake, type Part } from "./nightflight-boats";
import { fbm, mulberry, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type Person, type StandRow } from "./nightflight-people";

// ============================================================================
// Monaco by the water: the harbour front from the tunnel exit to the last corner, the pool, the Rascasse, the boats, and the rock with the old town.
// ============================================================================

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];
/** The headland on the hand-made map. */
export const ROCK: P2[] = [[-470, 640], [-400, 596], [-300, 578], [-200, 566], [-60, 552], [60, 546], [150, 543], [210, 550], [226, 582], [150, 650], [50, 700], [-100, 735], [-300, 755], [-460, 770], [-520, 720]];

/** What the venue lends to its harbour. */
export interface MonacoHarbour {
  kit: VenueKit; layout: Layout; quayTopY: number; uniforms: SurfaceUniforms;
  /** Plain vertex colours, rough masonry, paving, and walls with windows (needs instancing and vertex colours). */
  paint: THREE.Material; stone: THREE.Material; paving: THREE.Material; masonry: THREE.Material;
  /** The edge of the built-up waterfront, the direction away from the water at each point, and how high the quay is `s` metres from it. */
  quay: P2[]; inward: P2[]; quayY: (x: number, z: number, s: number) => number;
  beside: (u: number, side: 0 | 1, off: number) => { x: number; y: number; z: number; ox: number; oz: number };
  /** Reserve ground, ask for ground that is free, how high one may build there, and whether a spot is taken. */
  claim: (x: number, z: number, dx: number, dz: number, w: number, d: number) => void;
  free: (x: number, z: number, dx: number, dz: number, w: number, d: number, margin: number) => boolean;
  ceiling: (x: number, z: number, dx: number, dz: number, w: number, d: number) => number;
  taken: (x: number, z: number) => boolean;
  walls: (w: number, h: number, d: number) => THREE.BufferGeometry; pyramid: (w: number, h: number, d: number, y: number) => THREE.BufferGeometry; tag: (g: THREE.BufferGeometry, hex: string) => Part;
  lampMat: THREE.Material; nightLights: Array<[THREE.MeshStandardMaterial, number]>; nightOnly: THREE.Object3D[];
  /** Every lamp near the water; the reflections are laid once the whole venue has added its own. */
  glow: Array<[x: number, y: number, z: number]>;
  palm: (x: number, y: number, z: number, size: number) => void; tree: (x: number, y: number, z: number, size: number) => void;
}

// --- Shipyard ---------------------------------------------------------------

/** Kinds of surface; one material draws them all, so a whole boat (or terrace) is a single draw. */
const GEL = 0, HULL = 1, PANE = 2, TEAK = 3, CLOTH = 4, FLAG = 5, RAIL = 6, STEEL = 7, POOL = 8, AWNING = 9;
const WHITE = "#f3f2ec", CREAM = "#e8dfcc", SHADE = "#c9c8c2", WOOD = "#8a4a24", DECK = "#c09a6c", NAVY = "#1d2c48", GREY = "#7f868b", RED = "#c3262b";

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

/** One storey: from `a` to `b` along the ship (0 stern, 1 bow), share of the beam, height, how far the front leans back, how far the roof reaches aft. */
interface Storey { a: number; b: number; w: number; h: number; rake: number; aft: number; open?: boolean }
interface Ship { len: number; beam: number; stern: number; bow: number; stem: number; mast: number; storeys: Storey[]; pad?: boolean; tub?: boolean; tender?: boolean; sails?: number; hull?: string }
const SHIPS = {
  // A white four-decker, a grey expedition ship with its deck house well forward and a helipad aft, a low wedge, a flybridge cruiser, a two-master, a day cruiser
  queen: { len: 58, beam: 10.8, stern: 3.3, bow: 6.4, stem: 6.5, mast: 0.45, tub: true, tender: true, storeys: [{ a: 0.2, b: 0.76, w: 0.92, h: 2.7, rake: 1.8, aft: 0.15 }, { a: 0.27, b: 0.68, w: 0.8, h: 2.6, rake: 2.6, aft: 0.15 }, { a: 0.35, b: 0.6, w: 0.62, h: 2.4, rake: 2.4, aft: 0.13 }, { a: 0.4, b: 0.55, w: 0.5, h: 2.2, rake: 1, aft: 0.06, open: true }] },
  scout: { len: 62, beam: 11.6, stern: 3.4, bow: 7.6, stem: 4, mast: 0.6, pad: true, hull: "#39434c", storeys: [{ a: 0.36, b: 0.84, w: 0.94, h: 2.8, rake: 0.5, aft: 0.09 }, { a: 0.42, b: 0.81, w: 0.88, h: 2.7, rake: 0.3, aft: 0.09 }, { a: 0.5, b: 0.78, w: 0.76, h: 2.7, rake: -0.7, aft: 0.09 }, { a: 0.55, b: 0.7, w: 0.5, h: 2.2, rake: 0.6, aft: 0.05, open: true }] },
  arrow: { len: 41, beam: 8.4, stern: 2.4, bow: 4.2, stem: 6.2, mast: 0.34, storeys: [{ a: 0.2, b: 0.76, w: 0.86, h: 2.3, rake: 6.4, aft: 0.13 }, { a: 0.26, b: 0.54, w: 0.64, h: 1.9, rake: 4, aft: 0.12, open: true }] },
  coupe: { len: 27, beam: 6.6, stern: 2, bow: 3.6, stem: 3.6, mast: 0.36, storeys: [{ a: 0.2, b: 0.7, w: 0.84, h: 2.2, rake: 2.9, aft: 0.14 }, { a: 0.26, b: 0.54, w: 0.66, h: 2, rake: 1.4, aft: 0.11, open: true }] },
  ketch: { len: 33, beam: 7, stern: 1.7, bow: 2.5, stem: 4.6, mast: 0, sails: 2, hull: "#223150", storeys: [{ a: 0.3, b: 0.58, w: 0.52, h: 0.95, rake: 1.4, aft: 0.01 }] },
  cruiser: { len: 13, beam: 4.1, stern: 1.2, bow: 1.9, stem: 1.9, mast: 0.42, storeys: [{ a: 0.24, b: 0.68, w: 0.78, h: 1.45, rake: 1.9, aft: 0.1 }] },
  sloop: { len: 13.5, beam: 3.9, stern: 1, bow: 1.4, stem: 1.5, mast: 0, sails: 1, storeys: [{ a: 0.4, b: 0.68, w: 0.56, h: 0.5, rake: 0.8, aft: 0.01 }] },
} satisfies Record<string, Ship>;
type ShipName = keyof typeof SHIPS;

/** Motor and sailing yachts, bow towards +z, waterline at y = 0. `fine` adds what only shows beside the road; `aboard` collects places for guests. */
function ship(s: Ship, fine: boolean, aboard?: P3[]): THREE.BufferGeometry {
  const g = new Yard(), { len: L, stern, bow } = s, H = s.beam / 2, big = L > 30, nu = fine ? 20 : 9, z = (u: number) => (u - 0.5) * L;
  const sheer = (u: number) => stern + (bow - stern) * (s.sails ? u * u : 0.72 * smooth(0.42, 0.84, u) + 0.28 * u * u);
  const deckHalf = (u: number) => H * (u < 0.5 ? 0.9 + 0.1 * smooth(0, 0.4, u) : Math.max(0, 1 - ((u - 0.5) / 0.5) ** 2.4) ** 0.76), waterHalf = (u: number) => H * (u < 0.4 ? 0.83 + 0.09 * smooth(0, 0.3, u) : 0.92 * Math.max(0, 1 - ((u - 0.4) / 0.6) ** 1.75) ** 0.95);
  /** The skin: u from stern to stem, v from the waterline to the deck edge; negative v is under water. */
  const skin = (u: number, v: number, side: number, off = 0): P3 => {
    const w = Math.max(v, 0), x = waterHalf(u) + (deckHalf(u) - waterHalf(u)) * w ** (1 + 1.3 * smooth(0.45, 0.95, u)), y = v * sheer(u);
    return [side * (Math.max(x, 0.03) + off), y, -L / 2 + u * (L - s.stem * (1 - Math.min(1, w * sheer(u) / bow)))];
  };
  const well = big ? 0.9 : 0.35, floor = (u: number) => sheer(u) - well;
  for (const side of [-1, 1]) {
    g.patch(nu, fine ? 5 : 2, (u, v) => skin(u ** 0.92, v * 1.14 - 0.14, side), WHITE, HULL);
    if (fine) g.patch(nu, 1, (u, v) => { const [x, y, q] = skin(u ** 0.92, 1, side, -0.12); return [x, y - v * well, q]; }, WHITE, GEL, (_, v) => 1 - 0.35 * v);
    if (fine) g.patch(nu, 1, (u, v) => { const [x, y, q] = skin(u ** 0.92, 1, side, -0.14 * v); return [x, y + 0.02, q]; }, s.sails ? WOOD : WHITE);
    // Long windows in the topsides
    if (big && !s.sails) for (const [a, b] of [[0.16, 0.36], [0.39, 0.58], [0.62, 0.7]]) g.patch(fine ? 5 : 2, 1, (u, v) => skin(a + (b - a) * u, 0.42 + 0.24 * v, side, 0.04), NAVY, PANE, 1, (i, j) => [(i / (fine ? 5 : 2)) * (b - a) * L, j * 0.8]);
  }
  g.patch(nu, 1, (u, v) => { const [x, , q] = skin(u ** 0.92, 1, 1, -0.1), y = fine ? floor(u ** 0.92) : sheer(u ** 0.92) - 0.05; return [x * (1 - 2 * v), y, q]; }, s.sails || L < 30 ? DECK : "#c9b591", TEAK);
  // Transom, bathing platform, stairs
  const w0 = deckHalf(0), zt = -L / 2, step = big ? 2.4 : 1;
  g.face([w0, stern, zt], [-w0, stern, zt], [-waterHalf(0), 0, zt], [waterHalf(0), 0, zt], WHITE, HULL);
  if (!s.sails) g.box(w0 * 1.86, 0.3, step, 0, 0.45, zt - step / 2, WHITE, GEL, DECK, TEAK);
  if (fine && big && !s.sails) {
    g.box(w0 * 1.02, stern * 0.55, 0.05, 0, stern * 0.52, zt - 0.03, SHADE); g.box(w0 * 0.7, 0.26, 0.04, 0, stern * 0.8, zt - 0.08, NAVY, CLOTH);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) g.box(w0 * 0.27, (stern - 0.6) / 5, 0.3 * (5 - i), side * w0 * 0.78, 0.6 + ((stern - 0.6) * (i + 0.5)) / 5, zt - 0.15 * (5 - i), WHITE, GEL, DECK, TEAK);
  }

  /** Half-oval outline from the port aft corner round the nose to the starboard one; `cut` puts a corner where the teak ends. */
  const nn = fine ? (big ? 5 : 4) : 2;
  const wrap = (a: number, b: number, w: number, nose: number, cut = (a + b - nose) / 2): P2[] => {
    const half: P2[] = [[w, a], [w, clamp(cut, a + 0.1, b - nose - 0.1)], [w, b - nose]];
    for (let k = 1; k <= nn; k++) { const t = (k / nn) * 1.5708; half.push([w * Math.max(0, Math.cos(t)) ** 0.7, b - nose + nose * Math.sin(t)]); }
    // Never wider than the ship itself
    for (const p of half) p[0] = Math.min(p[0], Math.max(0.02, deckHalf(clamp(p[1] / L + 0.5, 0, 0.995)) - 0.04));
    return [...half.map(([x, q]): P2 => [-x, q]), ...half.slice(0, -1).reverse()];
  };
  const band = (lo: P2[], y0: number, hi: P2[], y1: number, hex: string, kind = GEL, light: [low: number, high: number] = [1, 1]) => {
    const run = [0]; for (let i = 1; i < lo.length; i++) run.push(run[i - 1] + Math.hypot(lo[i][0] - lo[i - 1][0], lo[i][1] - lo[i - 1][1]));
    const mid = run[run.length - 1] / 2;
    g.patch(lo.length - 1, 1, (_, v, i) => { const q = v ? hi[i] : lo[i]; return [q[0], v ? y1 : y0, q[1]]; }, hex, kind, (_, v) => light[v], (i, j) => [Math.abs(run[i] - mid), j * (y1 - y0)]);
  };
  const lid = (ring: P2[], y: number, from: number, to: number, hex: string, kind = GEL, light = 1) => g.patch(to - from, 1, (_, v, i) => { const q = ring[v ? ring.length - 1 - from - i : from + i]; return [q[0], y, q[1]]; }, hex, kind, light);
  const guests = (n: number, w: number, y: number, a: number, b: number) => { for (let i = 0; aboard && i < n; i++) aboard.push([((i * 0.618 + 0.13) % 1 - 0.5) * 2 * w, y, a + (b - a) * ((i * 0.755 + 0.31) % 1)]); };

  let y = floor(0.25);
  guests(Math.round(L * 0.14), H * 0.7, floor(0.08), z(0.03), z(s.storeys[0].a) - 0.6);
  s.storeys.forEach((t, k) => {
    const a = z(t.a), b = z(t.b), w = H * t.w, nose = Math.min(w * 1.5, (b - a) * 0.4), next = s.storeys[k + 1], top = y + t.h, slab = big ? 0.32 : 0.18, at = (q: number) => wrap(a, b - t.rake * q, w * (1 - 0.05 * q), nose);
    if (t.open) {
      // Open bridge: a windscreen, seats, and a hard top on slanted legs
      const low = at(0), mid = low.length, front = low.slice(1, mid - 1), back = at(0.5).slice(1, mid - 1);
      band(front, y, front, y + 0.55, WHITE); band(front, y + 0.55, back, y + 1.15, NAVY, PANE);
      const h0 = a - L * t.aft, h1 = b - t.rake * 0.7, hard = wrap(h0, h1, w * 0.96, nose * 0.8), last = hard.length - 1;
      band(hard, top, hard, top + slab * 0.7, WHITE); lid(hard, top + slab * 0.7, 0, nn + 2, WHITE); lid(hard, top, 0, nn + 2, SHADE, GEL, 0.55); g.face([hard[0][0], top, h0], [hard[last][0], top, h0], [hard[last][0], top + slab * 0.7, h0], [hard[0][0], top + slab * 0.7, h0], WHITE);
      for (const side of [-1, 1]) for (const [p, q] of [[a + (b - a) * 0.12, h0 + (h1 - h0) * 0.18], [b - t.rake - (b - a) * 0.12, h1 - (h1 - h0) * 0.3]]) g.patch(1, 1, (u, v) => [side * w * 0.88, v ? top : y, (v ? q : p) + (u - 0.5) * (big ? 1.1 : 0.6)], WHITE, GEL, 0.9);
      if (fine) { g.box(w * 1.2, 0.5, 0.9, 0, y + 0.25, a + 0.4, CREAM, CLOTH); g.box(w * 0.5, 0.9, 0.6, 0, y + 0.45, b - t.rake - nose * 0.4, WHITE); }
      guests(Math.round(L * 0.08), w * 0.7, y, a, b - t.rake - 1); y = top + slab * 0.7;
      return;
    }
    const r0 = at(0), r1 = at(0.36), r2 = at(0.83), r3 = at(1), sill = y + t.h * 0.36, lintel = y + t.h * 0.83;
    band(r0, y, r1, sill, WHITE, GEL, [0.6, 0.95]); band(r1, sill, r2, lintel, NAVY, PANE); band(r2, lintel, r3, top, WHITE, GEL, [0.8, 0.55]);
    // Sliding doors across the back of every saloon
    g.face([-w, y, a], [w, y, a], [w * 0.95, top, a], [-w * 0.95, top, a], WHITE, GEL, 0.7); g.face([-w * 0.8, y + 0.08, a - 0.05], [w * 0.8, y + 0.08, a - 0.05], [w * 0.8, top - 0.4, a - 0.05], [-w * 0.8, top - 0.4, a - 0.05], NAVY, PANE, 1, w * 1.6, t.h);
    // The deck on top reaches out over the terrace behind the house
    const zs = Math.max(a - L * t.aft, zt + 0.4), zf = b - t.rake + (big ? 0.5 : 0.25), ws = Math.min(H * 0.98, k ? w + 0.7 : H * 0.98), cut = next ? z(next.a) + 0.5 : zs + 0.6, ring = wrap(zs, zf, ws, nose, cut), last = ring.length - 1;
    band(ring, top, ring, top + slab, WHITE); g.face([ring[0][0], top, zs], [ring[last][0], top, zs], [ring[last][0], top + slab, zs], [ring[0][0], top + slab, zs], WHITE);
    lid(ring, top, 0, nn + 2, SHADE, GEL, 0.5); lid(ring, top + slab, 0, 1, DECK, TEAK); lid(ring, top + slab, 1, nn + 2, WHITE, GEL, 0.95);
    const u0 = zs + 0.2, u1 = cut, up = top + slab, open = u1 - u0, side = ws - 0.12;
    if (fine) {
      // Wings that carry the deck, slanting forward
      for (const e of [-1, 1]) { const x = e * (ws - 0.1), q = zs + (a - zs) * 0.45, l = Math.min(3, t.h); g.face([x, y, q], [x, y, q + l], [x, top, q + l * 1.7], [x, top, q + l * 0.5], WHITE, GEL, 0.92); }
      if (next || big) {
        g.rail([[side, up, u1], [side, up, u0], [-side, up, u0], [-side, up, u1]]);
        if (next && !next.open) for (const e of [-1, 1]) g.rail([[e * side, up, u1], [e * side, up, zf - nose - 0.5]]);
      }
      if (open > 3) {
        if (s.tub && k === 1) { g.box(3.4, 0.65, 3, 0, up + 0.32, u0 + 2.2, WHITE); g.face([-1.4, up + 0.67, u0 + 1], [1.4, up + 0.67, u0 + 1], [1.4, up + 0.67, u0 + 3.4], [-1.4, up + 0.67, u0 + 3.4], "#3fc2d6", POOL); }
        else g.box(side * 1.3, 0.45, 1, 0, up + 0.23, u0 + 0.8, k % 2 ? CREAM : "#ffffff", CLOTH);
        for (const e of [-1, 1]) g.box(side * 0.3, 0.45, Math.min(3.2, open * 0.35), e * side * 0.7, up + 0.23, u0 + open * 0.62, k % 2 ? NAVY : CREAM, CLOTH);
        if (open > 5.5) g.box(1.3, 0.08, 2.4, 0, up + 0.72, u0 + open * 0.62, WOOD);
      }
    }
    if (next || big) guests(Math.round(open * ws * 0.3), side * 0.85, up, u0 + 0.6, u1 - 0.4);
    y = up;
  });

  if (s.sails) {
    for (let m = 0; m < s.sails; m++) {
      const q = z(m ? 0.24 : 0.6), base = sheer(0.5) + 0.4, high = L * (m ? 0.78 : 1.08), boom = L * (m ? 0.16 : 0.28), tip: P3 = [0, base + high, q - high * 0.015];
      g.rod([0, base - 0.5, q], tip, big ? 0.17 : 0.1, "#e6e8e8", GEL, 5, 0.06); g.rod([0, base + 1.6, q], [0, base + 1.5, q - boom], 0.1, "#e6e8e8", GEL, 4); g.rod([0, base + 1.95, q - 0.2], [0, base + 1.75, q - boom], big ? 0.3 : 0.18, NAVY, CLOTH, 6, 0.12);
      for (const f of [0.36, 0.66]) g.box(s.beam * (0.62 - f * 0.4), 0.06, 0.12, 0, base + high * f, q, "#e6e8e8");
      if (fine || m === 0) for (const e of [-1, 1]) g.rod([e * H * 0.94, sheer(0.6), q - 0.3], [0, tip[1] - 0.4, tip[2]], 0.02, GREY, STEEL, 3);
      if (!m) g.rod([0, bow, L / 2 - 0.3], [0, tip[1] - 0.6, tip[2]], big ? 0.09 : 0.06, WHITE, CLOTH, 4);
    }
  } else {
    // Mast: two raked legs, a cross arm with domes, radar bars and whips
    const q = z(s.mast), h = big ? 2.2 + L * 0.035 : 1, w = big ? 1.4 : 0.6, r = big ? 0.3 + L * 0.008 : 0.2, arm = y + h * 0.5;
    for (const e of [-1, 1]) g.rod([e * w, y - 0.1, q + 0.6], [e * w * 0.3, y + h * 0.75, q - 0.5], big ? 0.24 : 0.09, WHITE, GEL, fine ? 6 : 4, big ? 0.14 : 0.06);
    g.box(w * 2.6, 0.16, 0.7, 0, arm, q - 0.1, WHITE); g.rod([0, arm, q - 0.3], [0, y + h, q - 0.6], 0.1, WHITE, GEL, 4, 0.05);
    for (const e of [-1, 1]) g.ball(r, e * w * 1.2, arm + r, q - 0.1, WHITE, fine ? 9 : 6);
    if (big) { g.ball(r * 1.3, 0, y + r * 1.2, q - 3.4, WHITE, fine ? 9 : 6); if (fine) { g.box(2.4, 0.13, 0.18, 0, arm + 0.45, q + 0.4, WHITE); g.box(1.5, 0.1, 0.14, 0, y + h * 0.85, q - 0.4, WHITE); for (const e of [-1, 1]) g.rod([e * w * 1.5, y - 0.1, q - 1.4], [e * w * 1.6, y + h * 1.7, q - 2], 0.025, WHITE, GEL, 3); } }
    if (s.pad) {
      const c = z(0.18), d = floor(0.18) + 2.6, disc = (r1: number, r2: number, dy: number, hex: string) => g.patch(fine ? 20 : 10, 1, (u, v) => { const a = u * 6.2832, l = v ? r2 : r1; return [Math.sin(a) * l, d + dy, c + Math.cos(a) * l]; }, hex, CLOTH);
      disc(0, H * 0.94, 0, "#4d5558"); disc(H * 0.94, H * 0.94 - 0.2, -0.3, "#3a4144"); disc(H * 0.62, H * 0.7, 0.03, WHITE); for (const e of [-1, 1]) { g.box(0.34, 0.02, 2.8, e * 0.85, d + 0.03, c, WHITE, CLOTH); for (const f of [-1, 1]) g.rod([e * H * 0.6, d - 2.6, c + f * H * 0.6], [e * H * 0.6, d, c + f * H * 0.6], 0.16, WHITE, GEL, 5); }
      g.box(1.6, 0.02, 0.34, 0, d + 0.03, c, WHITE, CLOTH);
    }
    // Foredeck: sun pad, tender, windlass
    if (big || fine) g.box(deckHalf(0.79) * 0.9, 0.45, L * 0.05, 0, floor(0.79) + (big ? 0.3 : 0.4), z(0.79), CREAM, CLOTH);
    if (s.tender) g.patch(6, 4, (u, v) => { const a = v * 3.1416, w1 = 0.95 * Math.max(0, 1 - u ** 3) ** 0.6; return [Math.cos(a) * w1, floor(0.88) + 0.35 + Math.sin(a) * 0.6, z(0.85) + u * 5]; }, "#dfe3e4");
  }
  if (fine) {
    for (const e of [-1, 1]) g.rail(Array.from({ length: 7 }, (_, i): P3 => { const [x, h, q] = skin(0.62 + 0.36 * (i / 6), 1, e, -0.07); return [x, h, q]; }), 0.75);
    // Dressed overall: signal flags from the bow over the mast to the stern
    const flags = [RED, WHITE, "#23518e", "#e7b32a", NAVY, WHITE, "#2f7d55"], tip: P3 = s.sails ? [0, sheer(0.5) + L * 1.05, z(0.6)] : [0, y + 2.6 + L * 0.035, z(s.mast) - 0.7];
    for (const [a, b] of [[[0, bow + 0.4, L / 2 - 0.4], tip], [tip, [0, stern + 1.8, zt]]] as Array<[P3, P3]>) {
      const l = Math.hypot(b[1] - a[1], b[2] - a[2]), n = Math.floor(l / 1.35), on = (t: number): P3 => [0, a[1] + (b[1] - a[1]) * t - Math.sin(t * 3.1416) * l * 0.04, a[2] + (b[2] - a[2]) * t];
      for (let i = 1; i < n; i++) { const p = on(i / n), q = on((i + 0.62) / n), d = big ? 0.62 : 0.45; g.face(p, q, [q[0], q[1] - d, q[2]], [p[0], p[1] - d, p[2]], flags[(i * 5) % 7], CLOTH); }
    }
    // Ensign, gangway, stern lines, fenders
    const f = big ? 1.5 : 0.9; g.rod([0, stern - 0.1, zt + 0.1], [0, stern + f * 1.7, zt - 0.8], 0.035, WOOD, GEL, 4);
    for (const [k, hex] of [[0, RED], [1, WHITE]] as const) g.patch(4, 1, (u, v) => [0, stern + f * 1.65 - (k + v) * f * 0.48 - u * f * 0.35, zt - 0.8 - u * f * 1.25], hex, FLAG, 1, (i, j) => [i / 4, j]);
    const quay = 4.15, gap = 3.4 + step;
    g.face([-0.5 - w0 * 0.4, stern, zt], [0.3 - w0 * 0.4, stern, zt], [0.3 - w0 * 0.4, quay, zt - gap], [-0.5 - w0 * 0.4, quay, zt - gap], DECK, TEAK); for (const x of [-0.5, 0.3]) g.rail([[x - w0 * 0.4, stern, zt], [x - w0 * 0.4, quay, zt - gap]], 0.9);
    for (const e of [-1, 1]) { g.rod([e * w0 * 0.85, stern - 0.2, zt], [e * w0 * 0.55, quay, zt - gap - 0.4], 0.035, "#cfc6ad", CLOTH, 3); for (let i = 0; i < 4; i++) { const [x, , q] = skin(0.1 + 0.15 * i, 0.4, e, 0.22); g.rod([x, 0.35, q], [x, big ? 1.8 : 1.2, q], big ? 0.24 : 0.17, NAVY, CLOTH, 6); } }
  }
  return g.build();
}
/** Small open boats: a grey rubber tender or a mahogany runabout. */
function launch(wood: boolean): THREE.BufferGeometry {
  const g = new Yard(), L = wood ? 8.6 : 6.6, H = wood ? 1.25 : 1.2, w = (u: number) => H * (u < 0.45 ? 0.9 : Math.max(0, 1 - ((u - 0.45) / 0.55) ** 2.2) ** 0.75 * 0.9 + 0.02), top = (u: number) => 0.6 + 0.35 * u * u;
  for (const e of [-1, 1]) { g.patch(8, 2, (u, v) => [e * w(u) * (0.72 + 0.28 * v), top(u) * (v * 1.25 - 0.25), (u - 0.5) * L - (1 - v) * u * 0.7], wood ? WOOD : "#5c656b", wood ? STEEL : CLOTH); if (!wood) for (let i = 0; i < 7; i++) g.rod([e * w(i / 7), top(i / 7), (i / 7 - 0.5) * L], [e * w((i + 1) / 7), top((i + 1) / 7), ((i + 1) / 7 - 0.5) * L], 0.22, "#6b757b", CLOTH, 6); }
  g.patch(8, 1, (u, v) => [w(u) * (1 - 2 * v), top(u) - (wood ? 0.02 : 0.2), (u - 0.5) * L], wood ? "#7a3f1d" : "#b9bdbf", wood ? TEAK : CLOTH);
  g.box(H * 1.5, 0.4, 0.8, 0, 0.85, -L * 0.24, CREAM, CLOTH); g.box(H * 1.1, 0.5, 0.6, 0, 0.9, L * 0.02, wood ? CREAM : WHITE, CLOTH); g.face([-H * 0.8, 0.95, L * 0.1], [H * 0.8, 0.95, L * 0.1], [H * 0.7, 1.35, L * 0.04], [-H * 0.7, 1.35, L * 0.04], NAVY, PANE);
  return g.build();
}

// --- The harbour --------------------------------------------------------------

export function buildHarbour(town: MonacoHarbour) {
  const { kit, layout: L, uniforms, paint, quay, inward, quayY, beside, claim, taken, walls, pyramid, tag, lampMat, nightLights, nightOnly, glow } = town, { group, arch, uTime, clear, facing, instance, seaY } = kit;
  // Its own dice, so that a change down here does not reshuffle the town
  const rand = mulberry(20260525), any = <T,>(list: T[]) => list[Math.floor(rand() * list.length)], len = kit.circuit.totalLengthM;
  const flat = (color: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...more });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent = arch, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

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

  // --- Headland with the old town ---
  const rockY = (x: number, z: number) => -9 + 67 * smooth(-3, 17, L.rock(x, z) + (fbm(x / 26, z / 26) - 0.5) * 16);
  {
    const step = 5, xs = ROCK.map((p) => p[0]), zs = ROCK.map((p) => p[1]), x0 = Math.min(...xs) - 24, z0 = Math.min(...zs) - 24;
    const nx = Math.ceil((Math.max(...xs) + 24 - x0) / step), nz = Math.ceil((Math.max(...zs) + 24 - z0) / step), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [x, z] = L.to(x0 + i * step, z0 + j * step), h = rockY(x, z), face = smooth(2, 12, h) * smooth(54, 44, h);
      pos.push(x + (fbm(z / 9, h / 11) - 0.5) * 7 * face, h, z + (fbm(x / 9 + 5, h / 11) - 0.5) * 9 * face);
      if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute("aUp", new THREE.BufferAttribute(Float32Array.from({ length: pos.length / 3 }, (_, i) => g.attributes.normal.getY(i)), 1));
    mesh(g, surfaceMaterial("monaco-rock", uniforms, ["aUp"], /* glsl */ `
      float strata = fbm2(vec2(vWPos.y * 0.42 + fbm2(vWPos.xz * 0.05) * 5.0, (vWPos.x + vWPos.z) * 0.035)), grit = texture2D(tGravel, vec2(vWPos.x + vWPos.z, vWPos.y) / 5.0).r;
      float across = vWPos.x + vWPos.z, crack = abs(vnoise(vec2(across * 0.16, vWPos.y * 0.045 + 3.0)) - 0.5) * 2.0, chip = vnoise(vec2(across * 0.55, vWPos.y * 0.8));
      col = mix(vec3(0.27, 0.235, 0.19), vec3(0.54, 0.49, 0.41), strata * 0.6 + chip * 0.4) * (0.5 + 0.9 * grit) * mix(0.45, 1.0, smoothstep(0.0, 0.22, crack));
      float shrub = smoothstep(0.35, 0.75, v_aUp + (fbm2(vWPos.xz * 0.16 + vWPos.y * 0.1) - 0.5) * 1.3), top = smoothstep(56.0, 57.5, vWPos.y);
      col = mix(col, vec3(0.045, 0.075, 0.025) * (0.5 + 1.2 * vnoise(vWPos.xz * 0.7)), shrub * (1.0 - top));
      col = mix(col, vec3(0.33, 0.29, 0.24) * (0.7 + 0.5 * grit), top);
      bump = (grit * 0.12 + chip * 0.25 + smoothstep(0.0, 0.3, crack) * 0.4) * (1.0 - smoothstep(60.0, 200.0, dist));
    `), group);
  }

  // --- What stands on the quays ---
  const signs: THREE.BufferGeometry[] = [], SIGNS = ["LE VIRAGE", "PISCINE DU PORT", "SLIPSTREAM CLUB", "NIGHT FLIGHT", "PIT WALL TERRACE", "CAFÉ DU QUAI"], seats: StandRow[] = [], spot = new THREE.Vector3();
  /** A lettered board, w metres wide and a sixth as high, its middle at (x, y, z) of a plot and turned by `yaw`. */
  const sign = (plot: THREE.Matrix4, name: string, w: number, x: number, y: number, z: number, yaw = 0) => {
    const g = new THREE.PlaneGeometry(w, w / 6), uv = g.attributes.uv, row = SIGNS.indexOf(name);
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / SIGNS.length);
    signs.push(g.rotateY(yaw).translate(x, y, z).applyMatrix4(plot));
  };
  /** Someone on a plot; `look` 0 faces its front. */
  const stander = (plot: THREE.Matrix4, x: number, y: number, z: number, look: number, kind: Person["kind"], sit = false) => { spot.set(x, y, z).applyMatrix4(plot); people.push({ x: spot.x, y: spot.y, z: spot.z, look: look + Math.atan2(plot.elements[8], plot.elements[10]), kind, sit }); };
  /** Height of the quay at `off` metres behind the barrier: first the pavement, then the paving. */
  const footing = (x: number, z: number, road: number, off: number) => (off < 4.5 ? road + 0.14 : quayY(x, z, L.shore(x, z).s));
  const parasols: THREE.Matrix4[] = [], parasolCols: THREE.Color[] = [], cloth = ["#f4f1ea", "#f4f1ea", "#c8342b", "#2f5d8a", "#e2b23c"].map(C);
  const parasol = (plot: THREE.Matrix4, x: number, y: number, z: number, color = any(cloth)) => { spot.set(x, y, z).applyMatrix4(plot); parasols.push(new THREE.Matrix4().makeRotationY(rand() * 6).setPosition(spot)); parasolCols.push(color); };

  // Bollards, rubber fenders, and here and there a ladder with a lifebuoy and a power post
  {
    const kits = [new Yard(), new Yard()], mats: THREE.Matrix4[][] = [[], []];
    kits.forEach((g, k) => {
      g.rod([0, 0, 0.35], [0, 0.4, 0.35], 0.14, "#2b2e31", GEL, 6, 0.2); g.box(0.5, 0.07, 0.3, 0, 0.42, 0.35, "#2b2e31");
      for (const x of [-1.8, 1.8]) g.rod([x, -0.4, -0.2], [x, -2.9, -0.2], 0.2, "#15171a", CLOTH, 6);
      if (!k) return;
      for (const x of [2.9, 3.35]) g.rod([x, 0.7, -0.08], [x, -4.4, -0.08], 0.03, "#b9bfc2", STEEL, 3); for (let i = 0; i < 9; i++) g.rod([2.9, 0.1 - i * 0.45, -0.08], [3.35, 0.1 - i * 0.45, -0.08], 0.02, "#b9bfc2", STEEL, 3);
      g.box(0.3, 1.15, 0.24, -3, 0.45, 1.1, WHITE, GEL, "#3f7fb5"); g.rod([3.1, -0.3, 1.1], [3.1, 1.3, 1.1], 0.04, WHITE, GEL, 4); g.patch(10, 4, (u, v) => { const a = u * 6.2832, b = v * 6.2832, r = 0.3 + 0.08 * Math.cos(b); return [3.1 + Math.cos(a) * r, 1.1 + Math.sin(a) * r, 1.18 + 0.08 * Math.sin(b)]; }, "#e4541c", CLOTH);
    });
    for (let i = 2; i < quay.length - 2; i++) { const [x, z] = quay[i], [ix, iz] = inward[i]; if (x < L.to(180, 0)[0]) mats[i % 4 ? 0 : 1].push(facing(x, quayY(x, z, 0) + 0.25, z, ix, iz)); }
    kits.forEach((g, k) => many(g.build(), mats[k], false));
  }

  /** Two glazed storeys and a roof terrace, front towards +z; bands and awning take the colour of the instance. */
  const pavilion = (() => {
    const g = new Yard(), w = 15, d = 8, h = 3.3;
    for (let k = 0; k < 3; k++) { g.box(w, 0.3, d, 0, k * h, 0, WHITE, GEL, k === 2 ? DECK : WHITE, k === 2 ? TEAK : GEL); g.box(w + 0.04, 0.34, 0.12, 0, k * h + 0.02, d / 2, WHITE, AWNING); }
    for (let k = 0; k < 2; k++) {
      const y = k * h + 0.15, q = d / 2 - 1.3;
      g.face([-w / 2 + 0.3, y, q], [w / 2 - 0.3, y, q], [w / 2 - 0.3, y + h - 0.3, q], [-w / 2 + 0.3, y + h - 0.3, q], NAVY, PANE, 1, w * 1.1, 0); g.box(w - 0.4, h - 0.3, 0.1, 0, y + (h - 0.3) / 2, -d / 2 + 0.2, WHITE);
      for (const e of [-1, 1]) g.box(0.16, h - 0.3, d - 1.4, e * (w / 2 - 0.2), y + (h - 0.3) / 2, -0.6, WHITE, k ? AWNING : GEL);
      for (let i = 0; i < 5; i++) g.box(0.18, h - 0.3, 0.18, (i / 4 - 0.5) * (w - 0.5), y + (h - 0.3) / 2, d / 2 - 0.2, WHITE);
      if (k) g.rail([[-w / 2, y, d / 2 - 0.1], [w / 2, y, d / 2 - 0.1]], 1);
    }
    const top = 2 * h + 0.15; g.rail([[-w / 2, top, d / 2 - 0.1], [w / 2, top, d / 2 - 0.1], [w / 2, top, -d / 2 + 0.1], [-w / 2, top, -d / 2 + 0.1], [-w / 2, top, d / 2 - 0.1]]);
    g.box(w * 0.42, 0.14, d * 0.6, -w * 0.24, top + 2.6, -0.6, WHITE, AWNING); for (const x of [-w * 0.43, -w * 0.05]) for (const z of [-2.8, 1.6]) g.box(0.1, 2.6, 0.1, x, top + 1.3, z, WHITE); g.box(3.6, 1.05, 0.7, -w * 0.24, top + 0.52, -2, NAVY, CLOTH, WHITE, GEL);
    // Outside stair
    for (let i = 0; i < 12; i++) g.box(0.95, 0.06, 0.34, w / 2 + 0.6, 0.3 + i * 0.275, d / 2 - 0.6 - i * 0.32, GREY, STEEL); g.rail([[w / 2 + 1.05, 0.3, d / 2 - 0.5], [w / 2 + 1.05, h + 0.2, d / 2 - 4.3]]);
    for (const x of [-w * 0.4, w * 0.4]) { g.rod([x, top, d / 2 - 0.2], [x, top + 4.4, d / 2 - 0.2], 0.04, WHITE, GEL, 4); g.patch(4, 1, (u, v) => [x + u * 1.7, top + 4.3 - v * 1.05 - u * 0.15, d / 2 - 0.2], x > 0 ? RED : NAVY, FLAG, 1, (i, j) => [i / 4, j]); }
    return g.build();
  })();
  {
    const mats: THREE.Matrix4[] = [], cols: THREE.Color[] = [], colors = ["#c4342c", "#1f4f8f", "#f0eee6", "#2c7a5b", "#e08a2a", "#23272d"].map(C);
    for (const [u, side, back] of [[0.599, 0, 7.5], [0.6055, 0, 8.5], [0.612, 0, 9], [0.6185, 0, 9], [0.8495, 0, 5.2]] as Array<[number, 0 | 1, number]>) {
      const p = beside(u, side, back + 4);
      if (!town.free(p.x, p.z, -p.ox, -p.oz, 16.5, 8, 1.6)) continue;
      const m = facing(p.x, quayY(p.x, p.z, L.shore(p.x, p.z).s) + 0.1, p.z, -p.ox, -p.oz);
      mats.push(m); cols.push(colors[mats.length % colors.length]); claim(p.x, p.z, -p.ox, -p.oz, 17, 9); sign(m, SIGNS[2 + (mats.length % 3)], 7, 2, 3.75, 4.1);
      for (let i = 0; i < 26; i++) stander(m, (rand() - 0.5) * 13.5, i < 18 ? 6.75 : i < 23 ? 3.45 : 0.15, i < 18 ? (rand() - 0.2) * 5 : 3.1 + rand() * 0.6, (rand() - 0.5) * 1.6, "guest");
      parasol(m, 3.5, 6.75, -1); parasol(m, 5.8, 6.75, 1);
    }
    many(pavilion, mats, true, cols);
  }

  // A mobile crane with its jib out, ready to lift a car, and scaffold towers for the cameras
  {
    const g = new Yard(), yellow = "#e8a51c", dark = "#23262a";
    g.box(2.7, 0.8, 11.4, 0, 1.15, 0, yellow); g.box(2.6, 1.5, 2, 0, 2, 5, yellow); g.face([-1.1, 2, 6.02], [1.1, 2, 6.02], [1.05, 2.65, 5.95], [-1.05, 2.65, 5.95], NAVY, PANE);
    for (const z of [-4, -2.5, 2.2, 3.7]) for (const e of [-1, 1]) { g.rod([e * 0.95, 0.6, z], [e * 1.36, 0.6, z], 0.6, dark, CLOTH, 10); g.patch(10, 1, (u, v) => [e * 1.37, 0.6 + v * 0.6 * Math.sin(u * 6.2832), z + v * 0.6 * Math.cos(u * 6.2832)], "#3b3f44"); }
    for (const z of [-5.2, 1]) for (const e of [-1, 1]) { g.box(2.4, 0.3, 0.35, e * 2, 0.95, z, dark); g.box(0.25, 0.9, 0.25, e * 3, 0.5, z, GREY, STEEL); g.box(0.9, 0.08, 0.9, e * 3, 0.05, z, dark); }
    g.box(2.5, 1.5, 4.6, 0, 2.5, -2.6, yellow); g.box(1, 1.7, 1.8, 0.75, 2.8, 0.6, yellow); g.box(1.02, 0.8, 1.6, 0.75, 3.1, 0.62, NAVY, PANE); g.box(2.5, 1, 1.1, 0, 2.4, -5.3, dark);
    const foot: P3 = [-0.4, 3.2, -3.4], along = (t: number): P3 => [foot[0], foot[1] + t * 0.87, foot[2] + t * 0.49];
    for (let k = 0; k < 4; k++) g.rod(along(k * 8.2), along(k * 8.2 + 9), 0.62 - k * 0.1, k ? "#f2c14a" : yellow, GEL, 4);
    g.rod(along(5), [-0.4, 2.6, -0.4], 0.14, GREY, STEEL, 5); const tip = along(33.6), hook: P3 = [tip[0], 9, tip[2] + 0.5]; g.rod([tip[0], tip[1], tip[2] + 0.5], hook, 0.04, dark, GEL, 3); g.box(0.5, 0.9, 0.4, hook[0], hook[1], hook[2], yellow);
    const t = new Yard(), W = 1.3, H = 13, bar = (a: P3, b: P3, r = 0.045) => t.rod(a, b, r, "#d5d9db", GEL, 4);
    for (const x of [-W, W]) for (const z of [-W, W]) bar([x, 0, z], [x, H, z], 0.08);
    for (let k = 0; k < 6; k++) { const a = (k * H) / 6, b = ((k + 1) * H) / 6, s = k % 2 ? 1 : -1; for (const e of [-W, W]) { bar([-W, b, e], [W, b, e]); bar([e, b, -W], [e, b, W]); bar([-W * s, a, e], [W * s, b, e]); bar([e, a, -W * s], [e, b, W * s]); } if (k < 5) t.patch(1, 1, (u, v) => [(u - 0.5) * 0.9, a + v * (b - a), (v - 0.5) * 2.2 * s], GREY, STEEL); }
    t.box(3.4, 0.14, 3.4, 0, H, 0, GREY, STEEL); t.rail([[-1.7, H, -1.7], [1.7, H, -1.7], [1.7, H, 1.7], [-1.7, H, 1.7], [-1.7, H, -1.7]], 1.1); t.box(3.6, 0.1, 3.6, 0, H + 2.7, 0, WHITE, CLOTH); for (const x of [-1.6, 1.6]) for (const z of [-1.6, 1.6]) bar([x, H, z], [x, H + 2.7, z]); t.box(0.5, 0.5, 1, 0.3, H + 1.5, 0.9, dark, CLOTH);
    const cranes: THREE.Matrix4[] = [], towers: THREE.Matrix4[] = [];
    for (const [u, off, list, turn] of [[0.8135, 3.4, cranes, 1], [0.5905, 6, cranes, -1], [0.7535, 3.2, towers, 0], [0.8565, 3.1, towers, 0], [0.6265, 4, towers, 0]] as Array<[number, number, THREE.Matrix4[], number]>) {
      const p = beside(u, 0, off), dx = turn ? p.oz * turn : -p.ox, dz = turn ? -p.ox * turn : -p.oz, w = turn ? 7 : 3.4;
      if (!town.free(p.x, p.z, dx, dz, turn ? 3.4 : w, turn ? 12 : w, 0.8)) continue;
      claim(p.x, p.z, dx, dz, w, turn ? 12 : w); list.push(facing(p.x, footing(p.x, p.z, p.y, 9), p.z, dx, dz)); if (!turn) stander(list[list.length - 1], 0.3, H + 0.1, 0.1, 0, "crew");
    }
    many(g.build(), cranes, true); many(t.build(), towers, true);
  }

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

  // --- The round restaurant on the inside of the Rascasse, with a wing behind it: +z points away from the corner ---
  {
    const p = beside(0.8705, 1, 10.4), plot = facing(p.x, p.y, p.z, p.ox, p.oz), g = new Yard(), cream = "#f1e4cb", trim = "#fdfaf2", brick = "#b8603c", ring = (r0: number, y0: number, r1: number, y1: number, hex: string, kind = GEL, n = 28, light = 1) => g.patch(n, 1, (u, v) => { const a = u * 6.2832, r = v ? r1 : r0; return [Math.sin(a) * r, v ? y1 : y0, Math.cos(a) * r]; }, hex, kind, light, (i, j) => [(i / n) * 6.2832 * r0, j * Math.abs(y1 - y0)]);
    claim(p.x + p.ox * 9, p.z + p.oz * 9, p.ox, p.oz, 17, 40);
    ring(8.6, 0.25, 0, 0.25, "#d8cdb8"); ring(8.6, -1.5, 8.6, 0.25, "#cfc3ab"); ring(7, 0, 7, 4.2, cream); ring(7.06, 0.5, 7.06, 3, NAVY, PANE); for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.2832; g.rod([Math.sin(a) * 7.15, 0, Math.cos(a) * 7.15], [Math.sin(a) * 7.15, 4.1, Math.cos(a) * 7.15], 0.22, trim, GEL, 6); }
    for (let k = 0; k < 42; k++) { const a = (k / 42) * 6.2832, b = ((k + 1) / 42) * 6.2832, q = (t: number, r: number, y: number): P3 => [Math.sin(t) * r, y, Math.cos(t) * r]; g.face(q(a, 7.2, 3.5), q(b, 7.2, 3.5), q(b, 8.5, 2.75), q(a, 8.5, 2.75), k % 2 ? "#b32a2a" : "#f7f2e6", CLOTH); }
    ring(7, 4.2, 7.7, 4.2, trim, GEL, 28, 0.6); ring(7.7, 4.2, 7.7, 4.55, trim); ring(7.7, 4.55, 0, 4.55, DECK, TEAK); for (let k = 0; k < 28; k++) { const a = (k / 28) * 6.2832, b = ((k + 1) / 28) * 6.2832; g.rail([[Math.sin(a) * 7.55, 4.55, Math.cos(a) * 7.55], [Math.sin(b) * 7.55, 4.55, Math.cos(b) * 7.55]], 1); }
    ring(4, 4.5, 4, 7.6, cream); ring(4.05, 4.9, 4.05, 7, NAVY, PANE); ring(4, 7.6, 4.9, 7.5, trim, GEL, 28, 0.6); ring(4.9, 7.5, 0, 9.9, brick, CLOTH); ring(0.5, 9.6, 0.5, 10.6, trim); g.rod([0, 10.4, 0], [0, 14.6, 0], 0.05, WHITE, GEL, 4); for (const [k, hex] of [[0, RED], [1, WHITE]] as const) g.patch(4, 1, (u, v) => [u * 2, 14.5 - (k + v) * 0.7 - u * 0.2, 0], hex, FLAG, 1, (i, j) => [i / 4, j]);
    // Wing: shuttered windows below, terrace on top
    const [w, z0, z1, h] = [8.6, 6, 28, 4]; g.box(w, h + 1, z1 - z0, 0, h / 2 - 0.5, (z0 + z1) / 2, cream, GEL, DECK, TEAK); g.box(w + 0.5, 0.35, z1 - z0 + 0.3, 0, h - 0.05, (z0 + z1) / 2, trim); g.face([-w / 2, h + 0.14, z0], [w / 2, h + 0.14, z0], [w / 2, h + 0.14, z1], [-w / 2, h + 0.14, z1], DECK, TEAK);
    for (const e of [-1, 1]) { for (let k = 0; k < 6; k++) { const z = z0 + 3 + k * 3.5; g.box(0.08, 2.2, 1.3, e * (w / 2 + 0.02), 1.5, z, NAVY, PANE); for (const q of [-1, 1]) g.box(0.1, 2.2, 0.55, e * (w / 2 + 0.06), 1.5, z + q * 0.98, "#3f6f55", CLOTH); g.box(0.5, 0.14, 2.7, e * (w / 2 + 0.1), 0.34, z, trim); } g.rail([[e * w * 0.5, h + 0.14, z0], [e * w * 0.5, h + 0.14, z1]]); } g.rail([[-w / 2, h + 0.14, z1], [w / 2, h + 0.14, z1]]);
    g.box(3, 2.6, 4, 0, h + 1.4, z1 - 3, cream, GEL, brick, CLOTH);
    // Tables on the terrace at street level
    for (let k = 0; k < 9; k++) { const a = 1.2 + k * 0.49, x = Math.sin(a) * 8, z = Math.cos(a) * 8; if (Math.abs(x) > 4.6 || z < 0) g.rod([x, 0.25, z], [x, 0.98, z], 0.35, WHITE, CLOTH, 6); }
    many(g.build(), [plot], true);
    sign(plot, "LE VIRAGE", 5.4, 0, 5, -7.75, Math.PI); sign(plot, "CAFÉ DU QUAI", 5, w / 2 + 0.2, 3.2, 12, Math.PI / 2); sign(plot, "CAFÉ DU QUAI", 5, -w / 2 - 0.2, 3.2, 12, -Math.PI / 2);
    for (let i = 0; i < 40; i++) { const a = rand() * 6.28, r = 5 + rand() * 2.2; stander(plot, Math.sin(a) * r, 4.55, Math.cos(a) * r, a + (rand() - 0.5) * 1.4, "guest"); } for (let i = 0; i < 44; i++) stander(plot, (rand() - 0.5) * 7.6, h + 0.14, 8.6 + rand() * 13, (rand() - 0.5) * 6, rand() < 0.6 ? "guest" : "fan");
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.4; if (k < 6) parasol(plot, Math.sin(a) * 6, 4.55, Math.cos(a) * 6, cloth[k % 2 ? 0 : 2]); parasol(plot, k % 2 ? 2.2 : -2.2, h + 0.14, 9 + k * 2.1, cloth[k % 2 ? 0 : 2]); }
    glow.push([p.x, p.y + 4, p.z]);
    for (const [u, off] of [[0.8655, 6], [0.8605, 5.5], [0.8545, 5.5], [0.8495, 5.5], [0.882, 6.5], [0.888, 6]]) { const q = beside(u, 1, off); if (clear(q.x, q.z, 3, 5) && !taken(q.x, q.z)) { town.tree(q.x, q.y, q.z, 0.85); claim(q.x, q.z, 1, 0, 4, 4); } }
  }

  // --- Promenade: tables under parasols, planters, benches, and everyone who stands at the fence ---
  {
    const sets: THREE.Matrix4[] = [], tubs: THREE.Matrix4[] = [], benches: THREE.Matrix4[] = [];
    for (let u = 0.576, k = 0; u < 0.866; u += 5.6 / len, k++) {
      const p = beside(u, 0, 5.4 + (k % 2) * 2.6), s = L.shore(p.x, p.z).s;
      if (!clear(p.x, p.z, 1.6, 4) || taken(p.x, p.z) || s < 2.6) continue;
      const m = facing(p.x, quayY(p.x, p.z, s), p.z, -p.ox, -p.oz);
      if (u > 0.735 || (u > 0.6 && u < 0.645)) { if (rand() < 0.75) { sets.push(m); parasol(m, 0, 0, 0); for (let i = 0; i < 3; i++) if (rand() < 0.7) stander(m, Math.sin(i * 2.1) * 1.1, 0, Math.cos(i * 2.1) * 1.1, i * 2.1 + 3.14, "guest", true); } } else (k % 3 ? tubs : benches).push(m);
    }
    const table = new Yard(); table.rod([0, 0.72, 0], [0, 0.76, 0], 0.55, WHITE, GEL, 8, 0.55); table.patch(8, 1, (u, v) => [Math.cos(u * 6.2832) * 0.55 * v, 0.77, Math.sin(u * 6.2832) * 0.55 * v], WHITE); for (let i = 0; i < 3; i++) { const x = Math.sin(i * 2.1) * 1.1, z = Math.cos(i * 2.1) * 1.1; table.box(0.45, 0.45, 0.45, x, 0.23, z, "#c9a56e", CLOTH, "#f1ead9"); table.box(0.42, 0.5, 0.06, x * 1.2, 0.65, z * 1.2, "#c9a56e", CLOTH); }
    const tub = new Yard(); tub.box(1.9, 0.6, 0.7, 0, 0.3, 0, "#cdbf9f"); tub.patch(8, 3, (u, v) => { const a = u * 6.2832, r = Math.sin(Math.min(1, v * 0.9 + 0.25) * 3.1416); return [Math.cos(a) * (0.35 + r * 0.7), 0.55 + v * 0.95, Math.sin(a) * (0.15 + r * 0.42)]; }, "#46702f", CLOTH, (_, v) => 0.6 + 0.5 * v); for (let i = 0; i < 6; i++) tub.box(0.22, 0.2, 0.2, (i - 2.5) * 0.3, 0.95 + (i % 2) * 0.32, 0.42, i % 2 ? "#cf4b7c" : "#e8e2d6", CLOTH);
    const bench = new Yard(); bench.box(2.2, 0.07, 0.5, 0, 0.46, 0, DECK, TEAK); bench.box(2.2, 0.45, 0.06, 0, 0.8, -0.26, DECK, TEAK); for (const x of [-0.9, 0.9]) bench.box(0.08, 0.46, 0.5, x, 0.23, 0, "#33383b");
    many(table.build(), sets, false); many(tub.build(), tubs, false); many(bench.build(), benches, false);

    // Thick where the cars brake, thin on the straights; nobody stands in front of a grandstand
    for (const [from, to, side] of [[0.574, 0.711, 0], [0.7495, 0.8215, 0], [0.848, 0.899, 0], [0.777, 0.799, 1], [0.842, 0.898, 1]] as Array<[number, number, 0 | 1]>) for (let u = from; u < to; u += 0.62 / len) {
      const dense = 0.16 + 0.75 * smooth(0.45, 0.62, fbm(u * 330 + side * 9, 3.3));
      for (let row = 0; row < 3; row++) {
        if (rand() > dense * (1 - row * 0.28)) continue;
        const off = 1.05 + row * 0.75 + rand() * 0.4, p = beside(u, side, off);
        if (taken(p.x, p.z) && off > 1.8) continue;
        people.push({ x: p.x, y: p.y + 0.14, z: p.z, look: Math.atan2(-p.ox, -p.oz) + (rand() - 0.5) * 0.8, kind: rand() < 0.03 ? "photographer" : "fan" });
      }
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
    mesh(mergeGeometries(signs), lit, arch, false);
  }

  // --- Moles, pontoons and the boats on them ---
  /** The part of the lap that runs along the water, by the nearest point of the road. */
  const wet = kit.circuit.frames.filter((f) => f.progress > 0.56 && f.progress < 0.89);
  const roadAt = (x: number, z: number) => { let best = Infinity, u = 0; for (const f of wet) { const d = (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2; if (d < best) { best = d; u = f.progress; } } return { u, d: Math.sqrt(best) }; };
  {
    type Name = ShipName | "tender" | "runabout";
    const size = (k: Name) => (k === "tender" ? { len: 6.6, beam: 2.8 } : k === "runabout" ? { len: 8.6, beam: 2.6 } : SHIPS[k]);
    const boats: Array<{ x: number; z: number; dx: number; dz: number; l: number; w: number }> = [], fleet = new Map<string, { name: Name; near: boolean; mats: THREE.Matrix4[]; cols: THREE.Color[] }>();
    const paints: Partial<Record<Name, string[]>> = { queen: ["#ffffff", "#ffffff", "#f6f1e4", "#24344f"], scout: ["#434d57", "#ffffff", "#23344e"], arrow: ["#ffffff", "#2a3038", "#ffffff", "#8d979e", "#f4efe2"], coupe: ["#ffffff", "#ffffff", "#24344f", "#ece7da"], ketch: ["#22314f", "#ffffff", "#5b2027"], sloop: ["#ffffff", "#ffffff", "#24344f", "#7a2a2c"] };
    const apart = (a: typeof boats[number], b: typeof boats[number]) => {
      const x = b.x - a.x, z = b.z - a.z, c = Math.abs(a.dx * b.dx + a.dz * b.dz), s = Math.abs(a.dx * b.dz - a.dz * b.dx);
      return Math.abs(x * a.dx + z * a.dz) > a.l + b.l * c + b.w * s || Math.abs(x * a.dz - z * a.dx) > a.w + b.l * s + b.w * c || Math.abs(x * b.dx + z * b.dz) > b.l + a.l * c + a.w * s || Math.abs(x * b.dz - z * b.dx) > b.w + a.l * s + a.w * c;
    };
    /** Puts a boat down, bow towards (dx, dz), if there is open water for all of it. `row` 0..2 are the berths beside the road, in full detail. */
    const moor = (name: Name, x: number, z: number, dx: number, dz: number, row = -1) => {
      const { len: l, beam } = size(name), s = 0.94 + rand() * 0.12, box = { x, z, dx, dz, l: (l * s) / 2 + 0.8, w: (beam * s) / 2 + 0.45 };
      const halfLength = l * s / 2, halfBeam = beam * s / 2, steps = Math.ceil(l * s / 4);
      for (let i = 0; i <= steps; i++) {
        const along = (2 * i / steps - 1) * halfLength;
        for (const across of [-halfBeam, 0, halfBeam]) {
          const px = x + dx * along + dz * across, pz = z + dz * along - dx * across;
          if (taken(px, pz) || L.shore(px, pz).s > -1.2) return false;
        }
      }
      if (boats.some((o) => !apart(o, box))) return false;
      boats.push(box);
      const key = `${name}${row}`, list = fleet.get(key) ?? { name, near: row >= 0, mats: [], cols: [] };
      fleet.set(key, list); list.mats.push(facing(x, seaY, z, dx, dz, s, s, s)); list.cols.push(C(any(paints[name] ?? ["#ffffff"])));
      if (l > 18) for (const e of [-1, 1]) glow.push([x + dz * beam * 0.4 * e - dx * l * 0.3, seaY + 3 + l * 0.06, z - dx * beam * 0.4 * e - dz * l * 0.3]);
      return true;
    };
    const planks: Part[] = [], posts: THREE.Matrix4[] = [];
    /** A pier from a to b with boats stern-to on its left and right. */
    const pier = (a: P2, b: P2, w: number, left: Name[], right: Name[], hex = "#a79c8b", top = 0.9) => {
      const [ax, az] = L.to(...a), [bx, bz] = L.to(...b), l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, h = top + (w > 8 ? 6 : 0.7);
      planks.push(tag(makeBox(w, h, l, 0, top - h / 2, 0).applyMatrix4(facing((ax + bx) / 2, seaY, (az + bz) / 2, dx, dz)), hex));
      claim((ax + bx) / 2, (az + bz) / 2, dx, dz, w, l);
      for (let t = 9; t < l; t += 22) { posts.push(facing(ax + dx * t, seaY + top, az + dz * t, dx, dz)); glow.push([ax + dx * t, seaY + top + 4.4, az + dz * t]); }
      return () => {
        for (const [names, s] of [[left, 1], [right, -1]] as const) for (let t = 3; names.length && t < l;) {
          const name = any(names as Name[]), f = size(name), off = w / 2 + 2.6 + f.len * 0.53;
          t += f.beam / 2 + 0.6;
          if (t > l) break;
          if (rand() > 0.05) moor(name, ax + dx * t + dz * s * off, az + dz * t - dx * s * off, dz * s, -dx * s);
          t += f.beam / 2 + 0.6;
        }
      };
    };
    const rows = [
      pier([-128, 498], [-138, 392], 5, ["cruiser", "sloop"], ["coupe", "sloop"]), pier([-138, 392], [-206, 76], 6, ["coupe", "coupe", "cruiser", "sloop"], ["arrow", "coupe", "ketch", "coupe"]),
      pier([-72, 498], [-108, 150], 4, ["sloop", "sloop", "cruiser"], ["sloop", "cruiser", "sloop"]), pier([-20, 498], [-52, 250], 4, ["coupe", "sloop", "cruiser"], ["coupe", "arrow", "ketch"]),
      pier([44, 500], [18, 330], 4, ["coupe", "arrow"], ["coupe", "ketch"]), pier([190, 512], [214, 222], 22, ["queen", "arrow"], ["queen", "scout", "arrow"], "#b9ae9b", 2.2),
      pier([133, -28], [168, 128], 17, ["arrow", "coupe", "ketch"], ["coupe", "arrow"], "#b9ae9b", 2), pier([322, -90], [402, 66], 14, [], ["coupe", "arrow", "ketch"], "#b9ae9b", 2.6),
      pier([262, 548], [518, 92], 24, [], ["queen", "scout"], "#b3a894", 4.5), // Sea wall
    ];
    // Stern-to along the quays, the largest where the cars pass right behind them
    const parade: Name[] = ["queen", "arrow", "coupe", "scout", "arrow", "queen", "coupe", "arrow", "ketch", "queen", "arrow", "scout", "coupe"];
    const plain: Name = "coupe";
    let turn = 0;
    for (let i = 1, run = 0, edge = 3; i < quay.length; i++) {
      const [x0, z0] = quay[i - 1], [x1, z1] = quay[i], l = Math.hypot(x1 - x0, z1 - z0);
      for (let t = 0; t < l; t += 0.8, run += 0.8) {
        if (run < edge) continue;
        const k = t / l, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k, ix = inward[i - 1][0] + (inward[i][0] - inward[i - 1][0]) * k, iz = inward[i - 1][1] + (inward[i][1] - inward[i - 1][1]) * k, road = roadAt(x, z), n = Math.hypot(ix, iz);
        if (x > L.to(300, 0)[0]) continue;
        const near = road.d < 60 && road.u > 0.572 && road.u < 0.868, wish: Name[] = near ? [parade[turn % parade.length], "arrow", "coupe", "cruiser"] : [plain, "cruiser"];
        // The wanted ship first; a smaller one takes the berth once it has not fitted for some metres
        for (const [j, name] of wish.entries()) {
          const f = size(name), off = f.len * 0.53 + (f.len > 30 ? 5.6 : 4);
          if (run < edge + f.beam / 2 + (j && size(wish[0]).beam / 2 + j * 3) || !moor(name, x - (ix / n) * off, z - (iz / n) * off, -ix / n, -iz / n, near && name !== "cruiser" ? (road.u < 0.69 ? 0 : road.u < 0.785 ? 1 : 2) : -1)) continue;
          edge = run + f.beam / 2 + 1; if (near) turn++;
          break;
        }
      }
    }
    for (const row of rows) row();
    // At anchor, in the basin and outside, and tenders on their way between them
    for (const [x, z, k, a] of [[60, 230, "queen", 0.4], [90, 330, "arrow", 2.2], [-20, 110, "ketch", 1.1], [300, 262, "scout", 2.6], [640, -180, "scout", 0.9], [760, 120, "queen", 1.6], [620, -420, "queen", 2.4], [900, -330, "scout", 1.2], [560, 420, "ketch", 0.2], [840, 480, "queen", 2.7], [1150, 60, "scout", 1.9], [690, -40, "ketch", 0.6], [430, 330, "arrow", 0.9]] as Array<[number, number, Name, number]>) moor(k, ...L.to(x, z), Math.sin(a), Math.cos(a));
    for (let i = 0; i < 90; i++) { const a = rand() * 6.28; moor(rand() > 0.4 ? "tender" : "runabout", ...L.to(-300 + rand() * 480, 0 + rand() * 480), Math.sin(a), Math.cos(a)); }

    for (const { name, near, mats, cols } of fleet.values()) {
      const aboard: P3[] = [], at = new THREE.Vector3();
      many(name === "tender" || name === "runabout" ? launch(name === "runabout") : ship(SHIPS[name], near, near ? aboard : undefined), mats, near, cols);
      for (const m of mats) for (const p of aboard) if (rand() < 0.8) {
        at.set(...p).applyMatrix4(m);
        people.push({ x: at.x, y: at.y, z: at.z, look: Math.atan2(-m.elements[8], -m.elements[10]) + (rand() - 0.5) * 2.4, kind: rand() < 0.75 ? "guest" : "fan" });
      }
    }
    // Light tower on the end of the sea wall
    const [lx, lz] = L.to(511, 104);
    planks.push(tag(new THREE.CylinderGeometry(1.5, 2.1, 12, 12).translate(lx, seaY + 10, lz), "#f4f1ea"), tag(new THREE.CylinderGeometry(2.4, 2.4, 0.5, 12).translate(lx, seaY + 16.2, lz), "#b23a30"));
    mesh(new THREE.CylinderGeometry(1.1, 1.1, 2, 10).translate(lx, seaY + 17.4, lz), lampMat); glow.push([lx, seaY + 17, lz]);
    mesh(bake(planks), paint);
    for (let i = 3; i < quay.length; i += 3) {
      const [x, z] = quay[i], [ix, iz] = inward[i], px = x + ix * 1.6, pz = z + iz * 1.6, y = quayY(px, pz, 1.6);
      if (!clear(px, pz, 2)) continue;
      posts.push(facing(px, y, pz, ix, iz)); glow.push([px, y + 4.4, pz]);
    }
    instance(mergeGeometries([makeBox(0.14, 4.4, 0.14, 0, 2.2, 0), makeBox(0.7, 0.1, 0.7, 0, 4.75, 0)]), flat(0x2d3a3c, { metalness: 0.4 }), posts, arch);
    instance(new THREE.SphereGeometry(0.3, 8, 6).translate(0, 4.45, 0), lampMat, posts, arch);
  }

  const crew = { ...kit, rand }; // the same dice for the people
  buildPeople(crew, people, arch); buildStandCrowd(crew, seats, arch);

  return {
    /** Old town, palace, cathedral and the cliff-top museum on the headland; `put` is the town's own way to place a block. */
    oldTown: (put: (model: number, x: number, y: number, z: number, dx: number, dz: number, floors: number) => void) => {
      for (let gz = 575; gz < 750; gz += 21) for (let gx = -395 + (gz % 2) * 7; gx < 200; gx += 15.5 + rand() * 3) {
        const [x, z] = L.to(gx, gz + (rand() - 0.5) * 3);
        if (L.rock(x, z) < 20 || rand() < 0.13 || (gx < -330 && gz < 700) || (gx > 20 && gx < 100 && gz > 640)) continue;
        const k = rand() > 0.35 ? 5 : 4;
        put(k, x, 57.5, z, 0, rand() > 0.5 ? 1 : -1, 2 + Math.floor(rand() * 3));
      }
      // Port-side blocks at the foot of the cliff
      for (let gx = -158; gx < 196;) {
        const k = any([0, 1, 1]), w = k ? 21 : 14, [x, z] = L.to(gx + w / 2, 527);
        put(k, x, town.quayTopY, z, 0, -1, 3 + Math.floor(rand() * 3));
        gx += w + (rand() < 0.15 ? 7 : 0);
      }
      const pale2 = "#fff3dc", big: Part[] = [[walls(63, 14, 21), "#ffffff"], [walls(24.5, 17.5, 24.5).translate(-34, 0, -12), "#ffffff"]];
      for (let k = -15; k <= 15; k++) big.push(tag(makeBox(1.1, 1.3, 0.6, k * 2.1, 14.6, 10.3), pale2));
      for (const [x, z, h] of [[-31, 10, 22], [31, 10, 20], [31, -9, 26], [-2, -9, 21]]) { big.push([walls(7, h, 7).translate(x, 0, z), "#ffffff"]); for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) big.push(tag(makeBox(1.3, 1.4, 1.3, x + a * 2.8, h + 0.7, z + b * 2.8), pale2)); }
      const [px, pz] = L.to(-392, 660);
      instance(bake(big), town.masonry, [facing(px, 57.5, pz, 0.35, -0.94)], arch, [C("#f3d9b4")]);
      const [mx, mz] = L.to(58, 672), museum: Part[] = [[walls(84, 17.5, 17.5), "#ffffff"], [walls(24.5, 24.5, 21), "#ffffff"], tag(makeBox(85.5, 1.2, 19, 0, 17.8, 0), "#fff9ec"), tag(makeBox(26, 1.4, 22.5, 0, 24.8, 0), "#fff9ec"), tag(makeBox(84, 46, 15, 0, -24, 0), "#e9ddc6")];
      for (let k = -4; k <= 4; k++) museum.push(tag(new THREE.CylinderGeometry(0.75, 0.85, 17, 8).translate(k * 2.7, 8.5, 11.4), "#fff9ec"));
      instance(bake(museum), town.masonry, [facing(mx, 57.5, mz, 0.42, 0.9)], arch, [C("#f7efde")]);
    },
    /** Harbour lights on the water: one stretched, rippling streak per lamp, laid where the reflection would be. */
    reflections: () => {
      const near = glow.filter(([x, , z]) => L.shore(x, z).s < 42), g = new THREE.InstancedBufferGeometry();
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
