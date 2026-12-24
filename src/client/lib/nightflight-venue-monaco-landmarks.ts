import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";
import { C, GLSL_NOISE, makeCanvasTex, mergeGeometries } from "./nightflight-scene-builders";
import { mulberry } from "./nightflight-noise";
import { buildPeople, type Person } from "./nightflight-people";

// ============================================================================
// The places everybody knows from the Monaco lap: Casino square, Mirabeau, the hairpin hotel and Portier.
// Walls are cut open for their windows, so depth and shadow come from the shape and not from a picture.
// ============================================================================

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];

/** What the venue lends to its landmarks. */
export interface MonacoTown {
  kit: VenueKit; squareY: number; paving: THREE.Material;
  to: (x: number, z: number) => P2;
  beside: (u: number, side: 0 | 1, off: number) => { x: number; y: number; z: number; ox: number; oz: number };
  claim: (x: number, z: number, dx: number, dz: number, w: number, d: number) => void;
  nightLights: Array<[THREE.MeshStandardMaterial, number]>;
  palm: (x: number, y: number, z: number, size: number) => void;
}

// --- Stone, glass, copper and leaves in one shader ---------------------------

export const PLAIN = 0, ASHLAR = 1, RUSTIC = 2, CARVED = 3, GLASS = 4, COPPER = 5, LEAF = 6, GRID = 7, CLOTH = 8, PATIO = 9, GRASS = 10, TILED = 11, DOME = 12, RUBBLE = 13;

/** The UVs carry no picture: x is the kind of surface, y how much light it gets or gives after dark (for cloth: how far it waves). */
export function landmarkMaterial(uTime: { value: number }, leaves = false) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime; varying vec3 vWPos, vWN; varying vec2 vKind;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vKind = uv;
        if (abs(uv.x - 8.0) < 0.5) transformed.z += uv.y * 0.32 * sin(uTime * 4.2 - position.x * 2.4 + position.y * 0.8 + instanceMatrix[3].x);
        mat4 toWorld = modelMatrix * instanceMatrix;
        vWPos = (toWorld * vec4(transformed, 1.0)).xyz; vWN = mat3(toWorld) * normal;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${GLSL_NOISE}\nvarying vec3 vWPos, vWN; varying vec2 vKind;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 col = diffuseColor.rgb, wn = normalize(vWN), glow = vec3(0.0); float kind = floor(vKind.x + 0.5), rough = 0.86, metal = 0.0, bump = 0.0;
        vec2 dir = normalize(vec2(wn.z, -wn.x) + vec2(1e-4, 0.0)), wall = vec2(dot(vWPos.xz, dir), vWPos.y);
        float fw = 0.7 * length(fwidth(vWPos)), upright = 1.0 - smoothstep(0.5, 0.8, abs(wn.y)); vec2 skin = upright > 0.5 ? wall : vWPos.xz;
        ${leaves ? /* glsl */ `
        vec3 q = vWPos * 2.3; float n1 = vnoise(q.xz + q.y * 0.7), n2 = vnoise(q.xy * 1.9 + q.z);
        if (kind > 5.5) {
          // Single leaves up close, only clumps from afar; ragged where the crown turns away from the eye
          float leaf = mix(vnoise(vec2(q.x * 3.1 + q.y * 2.3, q.z * 3.3 - q.y * 1.9)) * 0.5 + vnoise(vec2(q.y * 5.3 + q.z * 2.0, q.x * 5.1 - q.z * 2.7)) * 0.5, 0.5, smoothstep(0.03, 0.14, fw));
          float clump = n1 * 0.35 + n2 * 0.25 + leaf * 0.4, facing = abs(dot(wn, normalize(cameraPosition - vWPos)));
          if (facing < 0.95 * clump - 0.05 || (leaf < 0.3 && facing < 0.75)) discard;
          if (col.r > col.g * 1.2) col = mix(vec3(0.07, 0.12, 0.03), col, smoothstep(0.4, 0.5, leaf * 0.6 + n2 * 0.4));
          col *= (0.25 + 1.45 * smoothstep(0.25, 0.75, clump)) * (0.6 + 0.4 * smoothstep(-0.6, 0.7, wn.y)); rough = 1.0; bump = clump * 0.3;
        } else col *= 0.6 + 0.8 * vnoise(vec2(wall.x * 14.0, wall.y * 2.0));` : /* glsl */ `
        if (kind < 2.5 || abs(kind - 8.0) < 0.5) {
          float rustic = step(1.5, kind) * step(kind, 2.5), cut = step(0.5, kind) * step(kind, 2.5) * upright;
          vec2 size = mix(vec2(1.15, 0.46), vec2(1.45, 0.64), rustic), b = wall / size; b.x += 0.5 * floor(b.y);
          vec2 e = (0.5 - abs(fract(b) - 0.5)) * size; float j = mix(0.008, 0.035, rustic);
          float joint = cut * (1.0 - smoothstep(j, j + 0.012 + fw, min(e.x, e.y))) * (1.0 - smoothstep(0.12, 0.42, fw / size.y));
          col *= 1.0 + cut * 0.3 * (hash21(floor(b)) - 0.5) * (1.0 - smoothstep(0.2, 0.7, fw / size.y));
          if (kind < 7.5) col *= mix(0.88 - 0.08 * cut, 1.06 + 0.04 * cut, fbm2(skin * vec2(0.22, 0.45))) * (0.94 + 0.1 * vnoise(skin * 3.0));
          col *= 1.0 - joint * mix(0.32, 0.6, rustic); bump = -joint * mix(0.012, 0.05, rustic);
        } else if (kind < 3.5) {
          // Rosettes with leaves curling away on both sides
          vec2 c = vec2(fract(wall.x / 0.92) - 0.5, fract(wall.y / 0.92) - 0.5) * 0.92; float d = length(c), a = atan(c.y, c.x), seen = 1.0 - smoothstep(0.03, 0.1, fw);
          float r = d < 0.17 ? 0.5 + 0.5 * cos(a * 8.0) * smoothstep(0.03, 0.09, d) : smoothstep(-0.5, 0.6, sin(d * 26.0 - a * sign(c.x) * 2.0));
          col *= mix(0.82, mix(0.62, 1.04, r) * smoothstep(0.62, 0.42, d) + 0.3 * smoothstep(0.42, 0.62, d), seen); bump = r * 0.03 * seen;
        } else if (kind < 4.5 || abs(kind - 9.0) < 0.5) {
          vec2 room = floor(vec2(wall.x / 3.7, vWPos.y / 3.3)); float luck = hash21(room * 1.37 + floor(wn.xz * 5.0));
          col = mix(col, vec3(0.42, 0.38, 0.31), step(0.72, luck) * 0.4) * (0.75 + 0.5 * vnoise(wall * vec2(0.9, 0.35)));
          rough = 0.1; metal = 0.25; glow = vKind.y * step(0.38, luck) * (0.35 + 0.9 * fract(luck * 7.0)) * mix(vec3(1.0, 0.6, 0.26), vec3(1.0, 0.82, 0.56), fract(luck * 13.0));
          if (kind > 8.5) {
            // Sliding doors: white frames, and a curtain drawn over every third pane
            float f = fract(wall.x / 1.3), frame = (1.0 - smoothstep(0.035, 0.035 + fw / 1.3, 0.5 - abs(f - 0.5))) * upright, cloth = step(0.66, hash21(vec2(floor(wall.x / 1.3), room.y) + 3.7));
            col = mix(col, vec3(0.5, 0.46, 0.38) * (0.8 + 0.2 * sin(wall.x * 40.0) * (1.0 - smoothstep(0.02, 0.06, fw))), cloth * 0.75); col = mix(col, vec3(0.62, 0.6, 0.55), frame);
            rough = mix(rough, 0.7, max(frame, cloth * 0.6)); metal *= 1.0 - max(frame, cloth); glow *= 1.0 - 0.6 * max(frame, cloth);
          }
        } else if (kind > 9.5 && kind < 10.5) {
          col *= mix(vec3(1.25, 1.02, 0.8), vec3(0.72, 0.86, 0.6), smoothstep(0.35, 0.65, fbm2(vWPos.xz * 0.5))) * (0.65 + 0.7 * mix(0.5, vnoise(vWPos.xz * 7.0), 1.0 - smoothstep(0.05, 0.3, fw))); rough = 1.0;
        } else if (kind > 10.5 && kind < 11.5) {
          // Round clay tiles: rows down the slope, each tile fired a little differently
          vec2 t = vec2(wall.x / 0.24, vWPos.y / max(0.05, sqrt(1.0 - wn.y * wn.y)) / 0.36); t.x += 0.5 * step(0.5, fract(t.y * 0.5)); float seen = 1.0 - smoothstep(0.06, 0.2, fw), round0 = sin(fract(t.x) * 3.1416);
          col *= (0.84 + 0.3 * fbm2(vWPos.xz * 0.6)) * mix(1.0, (0.72 + 0.5 * hash21(floor(t))) * (0.55 + 0.5 * round0) * mix(0.7, 1.0, smoothstep(0.0, 0.18, fract(t.y))), seen); bump = seen * 0.05 * round0;
        } else if (kind > 12.5) {
          // Rubble in rough courses: stones of every length, deep dark joints
          float row = wall.y / 0.42 + (vnoise(wall * vec2(0.5, 0.3)) - 0.5) * 1.1, id = floor(row), x = wall.x / (0.5 + 0.7 * hash21(vec2(id, 3.0))) + (vnoise(wall * 1.3 + 9.0) - 0.5) * 0.4 + id * 0.37;
          vec2 g = vec2(fract(x), fract(row)), e = (0.5 - abs(g - 0.5)) * vec2(0.8, 0.42); float seen = 1.0 - smoothstep(0.08, 0.3, fw), gap = (1.0 - smoothstep(0.015, 0.05 + fw, min(e.x, e.y))) * seen, luck = hash21(vec2(floor(x), id));
          col *= mix(1.0, 0.62 + 0.7 * luck, seen) * (0.72 + 0.5 * fbm2(wall * 0.35)) * (0.82 + 0.36 * vnoise(wall * 9.0)) * (1.0 - 0.62 * gap); col = mix(col, col * vec3(0.88, 0.94, 1.02), step(0.6, fract(luck * 7.0))); bump = (0.05 * luck + 0.03 * vnoise(wall * 5.0)) * seen - gap * 0.06;
        } else if (kind < 5.5 || kind > 11.5) {
          float turn = atan(wn.x, wn.z) / 6.2832 * 16.0, seam = kind > 11.5 ? (1.0 - smoothstep(0.02, 0.035 + fwidth(turn), 0.5 - abs(fract(turn) - 0.5))) * step(fwidth(turn), 0.4) * smoothstep(0.97, 0.9, wn.y) : (1.0 - smoothstep(0.03, 0.05 + fw, abs(fract(wall.x / 0.62) - 0.5) * 0.62)) * step(abs(wn.y), 0.95);
          col *= mix(0.72, 1.18, fbm2(vWPos.xz * 0.5 + vWPos.y * 0.3)) * (1.0 - 0.25 * seam * (1.0 - smoothstep(0.1, 0.4, fw))); rough = 0.6; bump = seam * 0.02;
        } else if (kind > 6.5 && kind < 7.5) {
          // Curtain wall: pale floor bands and slim mullions around dark panes
          vec2 g = wall / vec2(1.62, 3.4), f = fract(g), w = vec2(fw) / vec2(1.62, 3.4);
          float band = smoothstep(0.76 - w.y, 0.76 + w.y, f.y) * upright, rib = (1.0 - smoothstep(0.045, 0.045 + w.x, 0.5 - abs(f.x - 0.5))) * upright, luck = hash21(floor(g) * 0.73 + floor(wn.xz * 5.0)), pane = (1.0 - max(band, rib)) * upright;
          col = mix(col, vec3(0.045, 0.062, 0.072) * (0.7 + 0.9 * luck), pane); rough = mix(0.7, 0.09, pane); metal = 0.45 * pane;
          glow = vKind.y * pane * step(0.72, luck) * (0.12 + 0.5 * fract(luck * 7.0)) * vec3(1.0, 0.78, 0.5);
        }
        if (kind < 3.5 || abs(kind - 5.0) < 0.5 || abs(kind - 8.0) < 0.5 || kind > 9.5) glow = col * vKind.y * vec3(1.0, 0.68, 0.36);`}
        diffuseColor.rgb = col;`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = metal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= glow;")
      .replace("#include <normal_fragment_maps>", `
        vec3 bpx = dFdx(-vViewPosition), bpy = dFdy(-vViewPosition), bR1 = cross(bpy, normal), bR2 = cross(normal, bpx);
        float bDet = dot(bpx, bR1) * faceDirection;
        normal = normalize(abs(bDet) * normal - sign(bDet) * (dFdx(bump) * bR1 + dFdy(bump) * bR2));`);
  };
  mat.customProgramCacheKey = () => (leaves ? "monaco-leaves" : "monaco-landmark");
  return mat;
}

// --- The mason: collects coloured faces into one mesh -------------------------

interface Hole { x: number; y: number; w: number; h: number; arch?: boolean } // h is the straight part; an arch adds w / 2
/** Edge of an opening from its left foot over the top to its right foot. */
const rim = ({ x, y, w, h, arch }: Hole, grow = 0): P2[] => {
  const r = w / 2 + grow, top = y + h, N = 8;
  if (!arch) return [[x - r, y], [x - r, top + grow], [x + r, top + grow], [x + r, y]];
  return [[x - r, y], ...Array.from({ length: N + 1 }, (_, i): P2 => { const a = Math.PI * (1 - i / N); return [x + Math.cos(a) * r, top + Math.sin(a) * r]; }), [x + r, y]];
};
interface Glazing { trim?: number; hex?: string; bars?: [across: number, up: number]; frame?: string; glass?: string; depth?: number; sill?: boolean; key?: boolean }

export class Mason {
  at = new THREE.Matrix4();
  flood = 0; // floodlight at the foot of the walls, fading upwards from `foot`
  foot = 0;
  drop = ""; // faces that every box leaves out
  private shade = 1; // paint for corners the sky does not reach
  private pos: number[] = []; private nrm: number[] = []; private uv: number[] = []; private col: number[] = [];

  add(source: THREE.BufferGeometry, hex: string, kind = PLAIN, light = -1) {
    const g = source.index ? source.toNonIndexed() : source, p = g.attributes.position, c = C(hex), up = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(this.at);
    for (let i = 0; i < p.count; i++) {
      up.fromBufferAttribute(p, i).applyMatrix4(this.at); this.pos.push(up.x, up.y, up.z);
      this.uv.push(kind, light >= 0 ? light : this.flood * Math.exp(-Math.max(0, up.y - this.foot) / 9));
      up.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(turn).normalize(); this.nrm.push(up.x, up.y, up.z);
      this.col.push(c.r * this.shade, c.g * this.shade, c.b * this.shade);
    }
    g.dispose(); source.dispose();
  }
  /** Box without the faces named in `drop`: r(ight), l(eft), t(op), u(nderside), f(ront), b(ack). */
  box(hex: string, w: number, h: number, d: number, x: number, y: number, z: number, kind = PLAIN, drop = this.drop) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), index = g.index!.array;
    if (drop) g.setIndex([..."rltufb"].flatMap((side, i) => (drop.includes(side) ? [] : Array.from(index.slice(i * 6, i * 6 + 6)))));
    this.add(g, hex, kind);
  }
  /** Thin upright strip, front face only: glazing bars and railings. */
  strip(hex: string, w: number, h: number, x: number, y: number, z: number) { this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], hex); }
  /** Corners against the clock as seen from the front. */
  quad(a: P3, b: P3, c: P3, d: P3, hex: string, kind = PLAIN, light = -1) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals();
    this.add(g, hex, kind, light);
  }
  /** Many-sided drum with flat faces, so that the masonry runs straight on each of them. */
  drum(hex: string, r0: number, r1: number, h: number, x: number, y: number, z: number, kind = PLAIN, sides = 16) {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides).translate(x, y + h / 2, z).toNonIndexed(); g.computeVertexNormals(); this.add(g, hex, kind);
  }
  /** Four-sided roof; `top` is the share of its foot that stays flat. */
  hip(hex: string, w: number, h: number, d: number, x: number, y: number, z: number, kind = PLAIN, top = 0) {
    const g = new THREE.CylinderGeometry(0.7072 * top, 0.7072, 1, 4).rotateY(Math.PI / 4).scale(w, h, d).translate(x, y + h / 2, z).toNonIndexed(); g.computeVertexNormals(); this.add(g, hex, kind);
  }
  /** Wall panel in the plane z = 0 with its openings cut out, their sides, glass, bars and stone surrounds. */
  panel(w: number, y0: number, y1: number, hex: string, kind: number, holes: Array<Hole & Glazing>) {
    const shape = new THREE.Shape([[-w / 2, y0], [w / 2, y0], [w / 2, y1], [-w / 2, y1]].map(([x, y]) => new THREE.Vector2(x, y)));
    for (const o of holes) shape.holes.push(new THREE.Path(rim(o).map(([x, y]) => new THREE.Vector2(x, y))));
    this.add(new THREE.ShapeGeometry(shape), hex, kind);
    for (const o of holes) {
      const edge = rim(o), z = -(o.depth ?? 0.45);
      for (let i = 0; i < edge.length; i++) { const [ax, ay] = edge[i], [bx, by] = edge[(i + 1) % edge.length]; this.shade = by < ay - 0.01 || ay < by - 0.01 ? 0.8 : ay > o.y + 0.1 ? 0.5 : 1; this.quad([ax, ay, 0], [ax, ay, z], [bx, by, z], [bx, by, 0], hex); this.shade = 1; }
      this.window(o, z);
    }
  }
  /** Glass, bars and surround of an opening; the glass lies at `z`, the surround in front of the wall. */
  window(o: Hole & Glazing, z = 0.02) {
    const { trim = 0.22, hex = "#fff3dc", bars = [2, 3], frame = "#4a4238", glass = "#4b5a62", sill = true, key = false } = o, edge = rim(o), out = rim(o, trim), f = Math.max(0.12, z + 0.1), top = o.y + o.h + (o.arch ? o.w / 2 : 0);
    this.add(new THREE.ShapeGeometry(new THREE.Shape(edge.map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 0, z), glass, GLASS, 1);
    if (z < -0.3 && !o.arch) this.quad([o.x - o.w / 2, top + z * 0.6, z + 0.02], [o.x + o.w / 2, top + z * 0.6, z + 0.02], [o.x + o.w / 2, top, z + 0.02], [o.x - o.w / 2, top, z + 0.02], "#1d2327");
    for (let i = 0; i + 1 < edge.length && trim > 0; i++) {
      const [ax, ay] = edge[i], [bx, by] = edge[i + 1], [cx, cy] = out[i], [dx, dy] = out[i + 1];
      this.quad([cx, cy, f], [ax, ay, f], [bx, by, f], [dx, dy, f], hex); this.quad([cx, cy, -0.02], [cx, cy, f], [dx, dy, f], [dx, dy, -0.02], hex);
    }
    for (let k = 1; k < bars[0]; k++) { const x = (k / bars[0] - 0.5) * o.w, y = o.y + o.h + (o.arch ? Math.sqrt(Math.max(0, (o.w / 2) ** 2 - x * x)) : 0); this.strip(frame, 0.08, y - o.y, o.x + x, (o.y + y) / 2, z + 0.05); }
    for (let k = 1; k <= bars[1] - (o.arch ? 0 : 1); k++) this.strip(frame, o.w, 0.08, o.x, o.y + (o.h * k) / bars[1], z + 0.05);
    if (sill) this.box(hex, o.w + trim * 2 + 0.2, 0.18, 0.42, o.x, o.y - 0.09, 0.12, PLAIN, "b");
    if (key) this.box(hex, 0.4, trim + 0.35, 0.3, o.x, top + trim / 2 + 0.05, 0.12, PLAIN, "bt");
  }
  balustrade(hex: string, w: number, y: number, z: number, step = 0.62, h = 1) {
    this.box(hex, w, 0.16, 0.34, 0, y + 0.08, z, PLAIN, "rlu"); this.box(hex, w, 0.16, 0.4, 0, y + h - 0.08, z, PLAIN, "rl");
    for (let n = Math.floor(w / step), i = 0; i < n; i++) this.add(new THREE.CylinderGeometry(0.07, 0.14, h - 0.32, 4, 1, true).translate(((i + 0.5) / n - 0.5) * w, y + h / 2, z), hex);
  }
  mesh(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [["position", this.pos, 3], ["normal", this.nrm, 3], ["uv", this.uv, 2], ["color", this.col, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    return g;
  }

  // Everything below follows a street front: points from left to right as seen from the road.

  /** The front moved forwards (d > 0) or back, its corners mitred. */
  static shift(path: P3[], d: number): P3[] {
    const face = (i: number) => { const a = path[Math.max(0, i)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [-(b[2] - a[2]) / l, (b[0] - a[0]) / l]; };
    return path.map(([x, y, z], i) => {
      const a = face(Math.max(0, i - 1)), b = face(Math.min(path.length - 2, i)), k = d / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
      return [x + (a[0] + b[0]) * k, y, z + (a[1] + b[1]) * k];
    });
  }
  /** Upright band facing the road; heights count from each point's own y. */
  band(path: P3[], y0: number, y1: number, hex: string, kind = PLAIN, light = -1) {
    for (let i = 0; i + 1 < path.length; i++) { const [a, b, c] = path[i], [d, e, f] = path[i + 1]; this.quad([a, b + y0, c], [d, e + y0, f], [d, e + y1, f], [a, b + y1, c], hex, kind, light); }
  }
  /** Level strip between a front and a back line, seen from above, or from below with `under`. */
  shelf(front: P3[], back: P3[], y: number, hex: string, kind = PLAIN, under = false) {
    for (let i = 0; i + 1 < front.length; i++) { const p = ([a, b, c]: P3): P3 => [a, b + y, c], q = [p(front[i]), p(front[i + 1]), p(back[i + 1]), p(back[i])] as const; if (under) this.quad(q[3], q[2], q[1], q[0], hex, kind); else this.quad(...q, hex, kind); }
  }
  /** Body behind a front: back wall, both ends and the roof. */
  body(path: P3[], depth: number, y0: number, y1: number, hex: string, kind = PLAIN, roof = "#a79c8c") {
    const back = Mason.shift(path, -depth), n = path.length - 1;
    this.band([...back].reverse(), y0, y1, hex, kind); this.band([back[0], path[0]], y0, y1, hex, kind); this.band([path[n], back[n]], y0, y1, hex, kind);
    this.shelf(path, back, y1, roof);
  }
}

// --- Building parts that repeat ------------------------------------------------

export const SAND = "#ead1a8", CREAM = "#f8e8cb", STONE = "#d8bf98";
const GREEN = "#7fae98", GOLD = "#d9b45a", IRON = "#33363a";

const PALACE_W = 5.2, PALACE_H = 13.2;
/** One bay of the casino: a tall round-arched window over a balustrade, carving, an attic window and the cornice. */
function palaceBay() {
  const m = new Mason(), w = PALACE_W, S = "rlb"; m.flood = 1; m.drop = "b"; // S: runs on into the next bay
  m.panel(w, 1.2, 12, SAND, ASHLAR, [{ x: 0, y: 1.75, w: 2.7, h: 4.7, arch: true, bars: [4, 4], trim: 0.36, depth: 0.7, key: true, hex: CREAM, glass: "#6a7780", frame: "#5d4a34" }, { x: 0, y: 10, w: 1.3, h: 1.1, trim: 0.2, bars: [2, 1], hex: CREAM }]);
  m.box(STONE, w, 7.2, 0.7, 0, -2.4, 0, RUSTIC, S + "tu"); m.box(CREAM, w, 0.28, 0.95, 0, 1.18, 0, PLAIN, S);
  m.box(CREAM, 3.6, 0.95, 0.24, 0, 9.05, 0.04, CARVED);
  m.balustrade(CREAM, 3.4, 1.3, 0.42, 0.5, 0.95);
  for (const s of [-1, 1]) { m.box(CREAM, 0.35, 1.1, 0.4, s * 1.75, 1.85, 0.42); m.box(CREAM, 0.42, 0.7, 0.4, s * 2.0, 7.9, 0.1, CARVED); }
  // Pilaster on the left edge; the next bay brings the one on the right
  m.box(CREAM, 0.95, 0.5, 0.75, -w / 2, 1.55, 0.05); m.box(SAND, 0.75, 9.3, 0.6, -w / 2, 6.4, 0.05, ASHLAR); m.box(CREAM, 1.05, 0.8, 0.85, -w / 2, 11.3, 0.05, CARVED);
  m.box(CREAM, w, 0.4, 0.5, 0, 11.95, 0.1, PLAIN, S); m.box(SAND, w, 0.35, 0.3, 0, 12.3, 0.1, PLAIN, S + "tu");
  for (let k = 0; k < 6; k++) m.box(CREAM, 0.36, 0.3, 0.45, (k / 6 - 0.42) * w, 12.35, 0.4, PLAIN, "bt");
  m.box(CREAM, w, 0.28, 1.15, 0, 12.64, 0.35, PLAIN, S + "t"); m.box(CREAM, w, 0.3, 1.45, 0, 12.92, 0.42, PLAIN, S);
  m.drop = ""; m.balustrade(CREAM, w, PALACE_H - 0.13, 0.3, 0.72, 1.1); m.box(CREAM, 0.6, 1.35, 0.6, -w / 2, PALACE_H + 0.5, 0.3); m.add(new THREE.SphereGeometry(0.36, 6, 4).translate(-w / 2, PALACE_H + 1.5, 0.3), CREAM);
  return m.mesh();
}

const HOTEL_W = 4.4, HOTEL_H = 17;
/** One bay of the grand hotels: rusticated arcade, three floors of French windows, cornice and a mansard with its dormer. */
function hotelBay() {
  const m = new Mason(), w = HOTEL_W, S = "rlb", rail = (y: number, rw: number) => { m.box(CREAM, rw, 0.2, 1.05, 0, y - 0.1, 0.5); m.box(IRON, rw, 0.06, 0.06, 0, y + 0.95, 0.98, PLAIN, "rlbu"); for (let k = 0; k <= 9; k++) m.strip(IRON, 0.06, 0.94, (k / 9 - 0.5) * rw, y + 0.47, 0.98); };
  m.flood = 0.55; m.drop = "b";
  m.panel(w, -4, 5.3, STONE, RUSTIC, [{ x: 0, y: 0.9, w: 2.3, h: 2.2, arch: true, bars: [3, 2], trim: 0.3, depth: 0.55, key: true, hex: CREAM, glass: "#39434a", frame: "#3d352b" }]);
  m.box(CREAM, w, 0.45, 0.55, 0, 5.45, 0.1, PLAIN, S);
  m.panel(w, 5.6, 16.2, "#f3e2c1", ASHLAR, [5.95, 9.6, 13.1].map((y, i) => ({ x: 0, y, w: 1.45, h: [2.55, 2.4, 1.9][i], trim: 0.24, bars: [2, 3] as [number, number], frame: "#e9e2d2", glass: "#46535b", depth: 0.35, sill: i === 2 })));
  m.balustrade(CREAM, 2.9, 5.7, 0.85, 0.5); m.box(CREAM, 3.1, 0.22, 1.1, 0, 5.72, 0.5); rail(9.55, 2.8);
  m.add(new THREE.CylinderGeometry(1.25, 1.25, 0.4, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI).scale(1, 0.45, 1).translate(0, 9.02, 0.18), CREAM); m.box(CREAM, 2.3, 0.18, 0.5, 0, 12.4, 0.15);
  m.box(CREAM, 0.42, 10.4, 0.26, -w / 2, 10.9, 0.06); m.box(CREAM, 0.62, 0.7, 0.4, -w / 2, 15.6, 0.08, CARVED);
  for (let k = 0; k < 5; k++) m.box(CREAM, 0.34, 0.32, 0.42, (k / 5 - 0.4) * w, 16.05, 0.3, PLAIN, "bt");
  m.box(CREAM, w, 0.3, 1, 0, 16.35, 0.3, PLAIN, S + "t"); m.box(CREAM, w, 0.3, 1.3, 0, 16.62, 0.35, PLAIN, S); m.balustrade(CREAM, w, 16.75, 0.45, 0.88, 0.85);
  // Slate slope with a dormer
  m.quad([-w / 2, HOTEL_H - 0.3, -0.5], [w / 2, HOTEL_H - 0.3, -0.5], [w / 2, HOTEL_H + 3.2, -1.7], [-w / 2, HOTEL_H + 3.2, -1.7], "#6f7f84", COPPER);
  m.box(CREAM, 1.7, 2.3, 1.6, 0, HOTEL_H + 1.1, -1.05); m.at.makeTranslation(0, 0, -0.25); m.window({ x: 0, y: HOTEL_H + 0.35, w: 1, h: 1.2, arch: true, trim: 0.16, bars: [2, 1], sill: false }); m.at.identity();
  return m.mesh();
}

/** One bay of the café: glazed arch, a striped awning over the tables and a low parapet. */
function cafeBay() {
  const m = new Mason(), w = 4.4, red = "#b8382c", white = "#f7efe0"; m.flood = 0.9; m.drop = "b";
  m.panel(w, -4, 5.6, SAND, ASHLAR, [{ x: 0, y: 0.15, w: 2.9, h: 2.5, arch: true, bars: [4, 2], trim: 0.28, depth: 0.4, hex: CREAM, glass: "#4c4a40", frame: "#2f4a3c", sill: false }]);
  m.box(CREAM, 0.7, 5.4, 0.5, -w / 2, 2.7, 0.05); m.drop = ""; m.box(CREAM, w, 0.4, 0.8, 0, 5.6, 0.2); m.box(CREAM, w, 0.3, 1.1, 0, 5.9, 0.3); m.balustrade(CREAM, w, 6.05, 0.4, 0.6, 0.95); m.box(CREAM, 0.6, 1.2, 0.6, -w / 2, 6.6, 0.4); m.drop = "b";
  for (let k = 0; k < 8; k++) {
    const a = (k / 8 - 0.5) * 4, b = a + 0.5, hex = k % 2 ? white : red;
    m.quad([a, 3.05, 2.1], [b, 3.05, 2.1], [b, 4.2, 0.12], [a, 4.2, 0.12], hex); m.quad([b, 3.03, 2.1], [a, 3.03, 2.1], [a, 4.18, 0.12], [b, 4.18, 0.12], hex); m.quad([a, 2.72, 2.11], [b, 2.72, 2.11], [b, 3.05, 2.11], [a, 3.05, 2.11], hex);
  }
  return m.mesh();
}

/** Blind arch of the walls that carry the terraces. */
function arcadeBay() {
  const m = new Mason(); m.drop = "b";
  m.panel(7, -12, 0, "#dbc193", ASHLAR, [{ x: 0, y: -10.6, w: 4.4, h: 6, arch: true, trim: 0.4, bars: [1, 0], depth: 1.1, hex: CREAM, sill: false }]);
  m.box(CREAM, 7, 0.4, 0.7, 0, -0.2, 0.1); m.box("#cdb285", 1, 11.6, 0.5, -3.5, -6.2, 0.1, ASHLAR);
  m.box("#a08c69", 4.6, 8.6, 0.1, 0, -6.6, -0.95, ASHLAR); // closes the arch in front of its glass
  return m.mesh();
}

/** Flat-topped stone pine: bare leaning trunk, a fan of branches and a few wide, thin crowns. */
export function umbrellaPine() {
  const m = new Mason(), r = mulberry(5), bark = "#7a5f49", top = new THREE.Vector3(0.7, 6.6, 0.3);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => m.add(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 6, 1, true).translate(0, a.distanceTo(b) / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate(a.x, a.y, a.z), bark);
  limb(new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0.45, 3.4, 0.1), 0.42, 0.3); limb(new THREE.Vector3(0.45, 3.3, 0.1), top, 0.3, 0.24);
  for (const [a, reach, size, y] of [[0, 0.2, 3, 10.1], [0.6, 2.9, 2.7, 9.5], [1.9, 3.1, 2.5, 9.2], [3.2, 2.8, 2.8, 9.6], [4.4, 3.1, 2.5, 9.1], [5.5, 2.8, 2.6, 9.4]]) {
    const c = new THREE.Vector3(top.x + Math.cos(a) * reach, y, top.z + Math.sin(a) * reach); limb(top, c, 0.17, 0.06);
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.16 * Math.sin(v.x * 5 + a * 3) * Math.cos(v.z * 6 + a) + 0.08 * Math.sin(v.x * 13 + v.z * 11); p.setXYZ(i, v.x * size * k, (v.y > 0 ? v.y * 1.05 : v.y * 0.55) * k, v.z * size * k); }
    g.computeVertexNormals(); m.add(g.translate(c.x, c.y, c.z), r() > 0.5 ? "#4d6a2b" : "#45602a", LEAF);
  }
  return m.mesh();
}

/** Round shrub, about 1.6 m across. */
export const shrub = () => { const m = new Mason(); for (const [x, y, z, r] of [[0, 0.5, 0, 0.8], [0.6, 0.4, 0.3, 0.58], [-0.5, 0.38, -0.35, 0.6]]) m.add(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.85, 1).translate(x, y, z), "#ffffff", LEAF); return m.mesh(); };

const LEAN = 0.5; // how far the flagpoles tip out from the wall
/** A flag in red over white; its cloth blows level although the pole leans. */
function flagpole() {
  const m = new Mason(), N = 7, L = 2.6;
  m.add(new THREE.CylinderGeometry(0.035, 0.05, 6.4, 6).translate(0, 3.2, 0), "#e8e4da"); m.add(new THREE.SphereGeometry(0.12, 6, 5).translate(0, 6.45, 0), GOLD);
  for (const [y, hex] of [[4.75, "#c4202c"], [3.35, "#f6f4ee"]] as const) for (let i = 0; i < N; i++) for (const back of [false, true]) {
    const p = (k: number, t: number) => { const u = k / N, sag = u * u * 0.4; return new THREE.Vector3(u * L * Math.cos(LEAN) + sag * Math.sin(LEAN), y + t * 1.4 + u * L * Math.sin(LEAN) - sag * Math.cos(LEAN), 0); };
    const [a, b, c, d] = back ? [p(i + 1, 0), p(i, 0), p(i, 1), p(i + 1, 1)] : [p(i, 0), p(i + 1, 0), p(i + 1, 1), p(i, 1)], g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]);
    g.computeVertexNormals(); m.add(g, hex, CLOTH);
  }
  const g = m.mesh(), uv = g.attributes.uv, x = g.attributes.position;
  for (let i = 0; i < uv.count; i++) if (uv.getX(i) === CLOTH) uv.setY(i, x.getX(i) / L);
  return g;
}

// --- The places ----------------------------------------------------------------

/** Returns where the casino's front stands: +z out to the square, the middle of the terrace 19.7 m out and 15 m up. */
export function buildLandmarks({ kit, squareY, paving, to, beside, claim, nightLights, palm }: MonacoTown): THREE.Matrix4 {
  const { arch, facing, instance, keep, uTime, clear, ground } = kit, len = kit.circuit.totalLengthM, rand = mulberry(1866);
  const stone = landmarkMaterial(uTime), leaves = landmarkMaterial(uTime, true); nightLights.push([stone, 1.1]);
  /** Detail that throws no shadow of its own: the plain bodies behind it do that at a tenth of the triangles. */
  const detail = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], colors?: THREE.Color[]) => { const from = arch.children.length; instance(geo, mat, mats, arch, colors); for (const o of arch.children.slice(from)) o.castShadow = false; };
  const one = [new THREE.Matrix4()], place = (m: Mason) => instance(m.mesh(), stone, one, arch);
  /** Front line beside the lap, from left to right as seen from the road. */
  const front = (from: number, to: number, side: 0 | 1, off: number, step: number, y?: number): P3[] => {
    const k = Math.max(1, Math.round(((to - from) * len) / step)), out = Array.from({ length: k + 1 }, (_, i): P3 => { const p = beside(from + ((to - from) * i) / k, side, off); return [p.x, y ?? p.y, p.z]; });
    return side ? out.reverse() : out;
  };
  /** Bays of about `w` metres along a front, stretched a little to fill it. */
  const bays = (path: P3[], w: number, y = 0) => path.slice(1).flatMap((b, i) => {
    const a = path[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]), k = Math.max(1, Math.round(l / w));
    return Array.from({ length: k }, (_, j) => { const t = (j + 0.5) / k; return facing(a[0] + (b[0] - a[0]) * t, Math.min(a[1], b[1]) + y, a[2] + (b[2] - a[2]) * t, -(b[2] - a[2]), b[0] - a[0], l / (k * w), 1, 1); });
  });
  const claimFront = (path: P3[], depth: number, before = 1) => path.slice(1).forEach((b, i) => {
    const a = path[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l, mid = (before - depth) / 2;
    claim((a[0] + b[0]) / 2 + nx * mid, (a[2] + b[2]) / 2 + nz * mid, nx, nz, l + 5, depth + before);
  });
  const palaces: THREE.Matrix4[] = [], hotels: THREE.Matrix4[] = [], hotelTint: THREE.Color[] = [], arcades: THREE.Matrix4[] = [], flags: THREE.Matrix4[] = [], pines: THREE.Matrix4[] = [], bushes: THREE.Matrix4[] = [], bushTint: THREE.Color[] = [];
  const greens = ["#4f6f2c", "#5e7d34", "#476427", "#6b8a3c"].map(C), blossom = ["#c43a78", "#d85f9a", "#d9518c", "#e8a0be"].map(C);
  const bush = (x: number, y: number, z: number, size: number, flower = 0.15) => { const a = rand() * 6.28; bushes.push(facing(x, y, z, Math.sin(a), Math.cos(a), size, size * (0.75 + rand() * 0.4), size)); const list = rand() < flower ? blossom : greens; bushTint.push(list[Math.floor(rand() * list.length)]); };
  const pine = (x: number, y: number, z: number, size: number) => { const a = rand() * 6.28; pines.push(facing(x, y, z, Math.sin(a), Math.cos(a), size, size * (0.92 + rand() * 0.16), size)); };
  const signs: THREE.BufferGeometry[] = [];
  /** Lettering from the sign sheet, standing `z` in front of a matrix. */
  const sign = (row: number, h: number, m: THREE.Matrix4, y: number, z: number) => { const g = new THREE.PlaneGeometry(h * 4, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, (3 - row + uv.getY(i)) / 4); signs.push(g.translate(0, y, z).applyMatrix4(m)); };

  // --- Casino square ---
  const [nex, nez] = to(238, -270), [sex, sez] = to(236, -180), Y = squareY;
  let front0: THREE.Matrix4;
  {
    const m = new Mason(); m.flood = 1; m.foot = Y;
    const flank = front(0.2248, 0.2462, 1, 4.6, PALACE_W * 2, Y), [nw, sw] = [flank[0], flank[flank.length - 1]];
    const north: P3[] = [[nex, Y, nez], nw], south: P3[] = [sw, [sex, Y, sez]], east: P3[] = [south[1], north[0]];
    for (const p of [flank, south, east]) palaces.push(...bays(p, PALACE_W));
    // The front keeps its middle free for the pavilion between the two towers
    const l = Math.hypot(nw[0] - nex, nw[2] - nez), dx = -(nw[2] - nez) / l, dz = (nw[0] - nex) / l, on = (t: number): P3 => [nex + (nw[0] - nex) * t, Y, nez + (nw[2] - nez) * t], half = 18.6 / l;
    for (const p of [[on(0), on(0.5 - half)], [on(0.5 + half), on(1)]]) palaces.push(...bays(p, PALACE_W));
    const mid = on(0.5); front0 = facing(mid[0] - dx * 14, Y, mid[2] - dz * 14, dx, dz);
    for (const p of [south, east]) for (const y of [-1.5, -13.5]) arcades.push(...bays(p, 7, y));
    const plan = [...flank, south[1], north[0]], roof = new THREE.ShapeGeometry(new THREE.Shape(plan.map(([x, , z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2);
    m.add(roof.translate(0, Y + PALACE_H - 0.35, 0), "#b7aa92");
    for (const p of [flank, south, east, north]) { m.band(Mason.shift(p, -0.75), -26, PALACE_H - 0.4, "#8d7c60"); m.shelf(Mason.shift(p, 1.1), Mason.shift(p, -0.75), PALACE_H - 0.12, CREAM); }
    m.at.copy(front0);
    // Copper roofs: the gaming rooms along the front, the theatre behind them
    m.box(SAND, 52, 2.4, 13, 0, 14, 4.5, ASHLAR); m.box(CREAM, 53, 0.4, 14, 0, 15.3, 4.5); m.hip(GREEN, 52, 5, 13, 0, 15.5, 4.5, COPPER, 0.7);
    m.box(SAND, 30, 5.5, 34, -6, 15.4, -26, ASHLAR); m.box(CREAM, 31.2, 0.6, 35.2, -6, 18.3, -26); m.hip(GREEN, 30, 6.5, 34, -6, 18.6, -26, COPPER, 0.7); m.box(CREAM, 21.6, 0.5, 24.4, -6, 25.2, -26);
    // Pavilion with its three doors and the terrace on top
    m.at.copy(front0).multiply(new THREE.Matrix4().makeTranslation(0, 0, 20));
    m.panel(23, 0, 13, SAND, ASHLAR, [-7, 0, 7].flatMap((x) => [{ x, y: 0.75, w: 3.5, h: 4.6, arch: true, bars: [4, 4] as [number, number], trim: 0.45, depth: 0.9, key: true, hex: CREAM, glass: "#5a5246", frame: "#5d4a34", sill: false }, { x, y: 9.3, w: 2, h: 1.3, trim: 0.22, bars: [2, 1] as [number, number], hex: CREAM }]));
    for (const x of [-10.6, -4.4, -2.6, 2.6, 4.4, 10.6]) { m.drum(CREAM, 0.5, 0.42, 9.6, x, 1.4, 0.7, PLAIN, 10); m.box(CREAM, 1.2, 0.8, 1.2, x, 1, 0.7); m.box(CREAM, 1.2, 0.7, 1.2, x, 11.3, 0.7, CARVED); }
    m.box(CREAM, 24, 1.4, 1.9, 0, 12.4, 0.5); m.box(CREAM, 24.6, 0.6, 2.6, 0, 13.4, 0.6); m.box(CREAM, 12, 1, 0.3, 0, 8.3, 0.1, CARVED);
    for (const s of [-1, 1]) m.box(SAND, 0.5, 13.6, 6, s * 11.3, 6.6, -3.1, ASHLAR); m.box("#cbb994", 23, 0.6, 6.6, 0, 13.7, -3); m.at.multiply(new THREE.Matrix4().makeTranslation(0, 0, 1.3)); m.balustrade(CREAM, 23.6, 13.7, 0, 0.6, 1.1); m.at.multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.3));
    for (let k = 0; k < 5; k++) m.box("#e8dcc4", 26 + k * 1.2, 0.16, 7 + k * 0.8, 0, 0.62 - k * 0.15, 2.6 + k * 0.4); m.box("#a3262b", 4, 0.04, 7.2, 0, 0.73, 2.7);
    // Glass canopy over the entrance
    m.box("#8fa9a4", 12, 0.12, 4.4, 0, 6.1, 2.6, GLASS); for (const x of [-5.6, 5.6]) m.box(IRON, 0.16, 5.4, 0.16, x, 3.4, 4.4); m.box(GOLD, 12.2, 0.3, 0.12, 0, 6.15, 4.8);
    sign(0, 1.9, front0, 14.6 - 7.2, 21.6);
    /** Square bell tower with a copper dome. */
    const tower = (w: number, h: number) => {
      m.box(SAND, w, h + 8, w, 0, h / 2 - 4, 0, ASHLAR); for (const y of [PALACE_H - 0.6, h]) { m.box(CREAM, w + 0.9, 0.5, w + 0.9, 0, y, 0); m.box(CREAM, w + 1.5, 0.3, w + 1.5, 0, y + 0.35, 0); }
      const top = m.at.clone();
      for (let s = 0; s < 4; s++) {
        m.at.copy(top).multiply(new THREE.Matrix4().makeRotationY((s * Math.PI) / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0, w / 2));
        m.window({ x: 0, y: PALACE_H + 1.4, w: w * 0.36, h: 3, arch: true, trim: 0.34, hex: CREAM, key: true, glass: "#3c464c" }); for (const x of [-1, 1]) m.box(CREAM, 0.7, h - PALACE_H - 0.6, 0.35, x * (w / 2 - 0.4), (h + PALACE_H) / 2, 0.1);
        if (s !== 2) { m.window({ x: 0, y: 1.8, w: w * 0.36, h: 4.4, arch: true, trim: 0.3, hex: CREAM, key: true, glass: "#5a6870" }); m.box(CREAM, w * 0.6, 1, 0.2, 0, 9.4, 0.06, CARVED); }
        m.add(new THREE.CylinderGeometry(1.15, 1.15, 0.3, 18).rotateX(Math.PI / 2).translate(0, h + 1.9, -0.4), GOLD); m.add(new THREE.CylinderGeometry(0.95, 0.95, 0.34, 18).rotateX(Math.PI / 2).translate(0, h + 1.9, -0.39), "#fbfaf4");
      }
      m.at.copy(top); m.box(CREAM, w - 0.9, 3, w - 0.9, 0, h + 1.9, 0); m.box(CREAM, w - 0.2, 0.35, w - 0.2, 0, h + 3.5, 0);
      m.add(new THREE.SphereGeometry(w * 0.5, 16, 8, 0, 7, 0, 1.6).scale(1, 1.2, 1).translate(0, h + 3.6, 0), GREEN, DOME); m.drum(CREAM, 0.7, 0.6, 1.8, 0, h + 3.4 + w * 0.6, 0, PLAIN, 8); m.add(new THREE.ConeGeometry(0.5, 3, 8).translate(0, h + 6.6 + w * 0.6, 0), GOLD);
    };
    for (const s of [-1, 1]) { m.at.copy(front0).multiply(new THREE.Matrix4().makeTranslation(s * 15, 0, 16)); tower(6.6, 21.5); }
    /** Round corner pavilion, the part that meets the car first. */
    const turret = ([x, , z]: P3, r: number, h: number, tall: number) => {
      m.at.makeTranslation(x, Y, z); m.drum(STONE, r + 0.35, r + 0.35, 27, 0, -26, 0, RUSTIC); m.drum(SAND, r, r, h - 1, 0, 1, 0, ASHLAR);
      for (const [y, d, t] of [[1, 0.6, 0.35], [8.6, 0.3, 0.3], [h - 1.2, 0.45, 0.4], [h - 0.5, 0.95, 0.35], [h - 0.15, 1.2, 0.3]]) m.drum(CREAM, r + d, r + d, t, 0, y, 0);
      m.drum(SAND, r - 0.6, r - 0.6, tall, 0, h, 0, ASHLAR); m.drum(CREAM, r + 0.1, r + 0.1, 0.5, 0, h + tall - 0.2, 0);
      for (let s = 0; s < 8; s++) {
        const a = ((s + 0.5) * Math.PI) / 4, f = Math.cos(Math.PI / 16); // the drums have sixteen sides, a window takes every other one
        m.at.makeTranslation(x, Y, z).multiply(new THREE.Matrix4().makeRotationY(a - Math.PI / 16)).multiply(new THREE.Matrix4().makeTranslation(0, 0, r * f));
        m.window({ x: 0, y: 1.9, w: 1.15, h: 4.8, arch: true, trim: 0.22, hex: CREAM, bars: [2, 4], glass: "#6a7780" }); m.window({ x: 0, y: 9.4, w: 0.9, h: 1.4, trim: 0.18, hex: CREAM, bars: [2, 1] });
        m.at.multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.6 * f)); m.window({ x: 0, y: h + 0.7, w: 0.95, h: tall - 2.4, arch: true, trim: 0.2, hex: CREAM, glass: "#3c464c", sill: false });
      }
      m.at.makeTranslation(x, Y, z); m.add(new THREE.SphereGeometry(r, 18, 9, 0, 7, 0, 1.6).scale(1, 1.05, 1).translate(0, h + tall + 0.2, 0), GREEN, DOME);
      m.drum(CREAM, 0.8, 0.7, 1.9, 0, h + tall + r, 0, PLAIN, 8); m.add(new THREE.SphereGeometry(0.95, 10, 5, 0, 7, 0, 1.6).translate(0, h + tall + 1.8 + r, 0), GREEN, DOME); m.add(new THREE.ConeGeometry(0.16, 2.6, 6).translate(0, h + tall + 3.6 + r, 0), GOLD);
    };
    const inward = ([x, y, z]: P3, d: number): P3 => { const l = Math.hypot(mid[0] - dx * 25 - x, mid[2] - dz * 25 - z); return [x + ((mid[0] - dx * 25 - x) / l) * d, y, z + ((mid[2] - dz * 25 - z) / l) * d]; };
    turret(inward(sw, 0.9), 4.1, PALACE_H, 4.4); turret(inward(nw, 0.9), 4.1, PALACE_H, 4.4); turret(north[0], 3.6, PALACE_H, 6.2); turret(south[1], 3.6, PALACE_H, 6.2);
    // Red and white along the road, on every other pier
    flank.slice(1, -1).forEach(([x, , z], i) => { const a = flank[i], b = flank[i + 2], l2 = Math.hypot(b[0] - a[0], b[2] - a[2]), fx = -(b[2] - a[2]) / l2, fz = (b[0] - a[0]) / l2; flags.push(facing(x + fx * 0.8, Y + 5.4, z + fz * 0.8, fx, fz).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(-LEAN))); });
    claimFront(flank, 12, 4); claimFront(north, 34, 3); claim(mid[0] + dx * 15, mid[2] + dz * 15, dx, dz, 56, 30);
    { const p = beside(0.2545, 1, 12); claim(p.x, p.z, p.ox, p.oz, 34, 22); for (const u of [0.2515, 0.2555, 0.2595]) { const q = beside(u, 1, 6); if (clear(q.x, q.z, 3)) palm(q.x, Y - 0.2, q.z, 1.1 + rand() * 0.2); } } claimFront(south, 34, 4); claimFront(east, 20, 4);
    claim((nw[0] + sex) / 2, (nw[2] + sez) / 2, 1, 0, 66, 78);

    // Square: paving, lawns, flower beds and a fountain
    const [cx, cz] = to(188, -318), garden = new Mason(), disc = (r: number, h: number, y: number, hex: string, kind = PLAIN) => garden.add(new THREE.CylinderGeometry(r, r, h, 40).translate(cx, Y + y, cz), hex, kind);
    const pave = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(33, 33, 3, 48).translate(cx, Y - 1.5, cz), new THREE.BoxGeometry(56, 3, 26).applyMatrix4(facing(mid[0] + dx * 12, Y - 1.52, mid[2] + dz * 12, dx, dz))]), paving);
    pave.receiveShadow = true; arch.add(pave);
    disc(19, 0.5, 0.1, "#e2d6c0"); disc(18.5, 0.5, 0.16, "#5d8433"); disc(9.4, 0.6, 0.22, "#e2d6c0"); disc(9, 0.7, 0.24, "#c0405f"); disc(7.7, 0.8, 0.26, "#e8b43c"); disc(7.2, 0.8, 0.3, "#5d8433"); disc(5.6, 0.9, 0.4, "#e6ddcb"); disc(5.1, 0.9, 0.44, "#4fa3b5"); disc(1, 1.8, 1, "#e6ddcb"); disc(2.2, 0.3, 1.9, "#e6ddcb"); disc(0.35, 2.4, 2, "#e6ddcb"); disc(1.1, 0.2, 3.1, "#e6ddcb");
    for (const k of [0, 1, 2, 3]) { garden.at.makeTranslation(cx, Y, cz).multiply(new THREE.Matrix4().makeRotationY((k * Math.PI) / 2)); garden.box("#d9ccb4", 3.4, 0.06, 10, 0, 0.42, 14); for (const s of [-1, 1]) garden.box("#c0405f", 1.1, 0.4, 7.5, s * 3, 0.45, 14); }
    for (let k = 0; k < 20; k++) { const a = ((k + 0.5) / 20) * 6.283; bush(cx + Math.cos(a) * 17.2, Y + 0.3, cz + Math.sin(a) * 17.2, 1, 0.35); }
    for (let k = 0; k < 12; k++) { const a = ((k + 0.5) / 12) * 6.283, r = k % 2 ? 13.5 : 24, px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; if (clear(px, pz, 4)) palm(px, Y + 0.2, pz, 1.05 + rand() * 0.35); }
    claim(cx, cz, 1, 0, 50, 50); place(garden); place(m);
  }

  // --- Grand hotels opposite, one on each side of the lane that leaves the square ---
  {
    const m = new Mason(); m.flood = 0.55;
    for (const [from, to, tint, gate] of [[0.2035, 0.2492, "#ffffff", 0.236], [0.2575, 0.2885, "#fff2dd", 0.27]] as Array<[number, number, string, number]>) {
      const y = beside((from + to) / 2, 0, 5).y, path = front(from, to, 0, 5, HOTEL_W * 2.5, y), rear = Mason.shift(path, -13.7), found = bays(path, HOTEL_W); m.foot = y;
      const ends = [[rear[0], path[0]], [path[path.length - 1], rear[rear.length - 1]]].flatMap((p) => bays(Mason.shift(p, 0.7), HOTEL_W)); hotels.push(...ends); ends.forEach(() => hotelTint.push(C(tint)));
      hotels.push(...found); found.forEach(() => hotelTint.push(C(tint))); claimFront(path, 16, 3);
      m.body(Mason.shift(path, -0.7), 13, -8, 16.4, "#e9d6b2"); m.shelf(Mason.shift(path, 0.95), Mason.shift(path, -0.7), 16.76, CREAM); m.body(Mason.shift(path, -1.75), 10.6, 16, HOTEL_H + 3.2, "#6f7f84", COPPER, "#8f8a80");
      // Domed corners close each front
      for (const [x, , z0] of [path[0], path[path.length - 1]]) {
        m.at.makeTranslation(x, y, z0); m.drum(STONE, 3.3, 3.3, 13.3, 0, -8, 0, RUSTIC); m.drum("#f3e2c1", 3.1, 3.1, 14, 0, 5.3, 0, ASHLAR);
        for (const [h, r] of [[5.2, 3.6], [16.1, 3.7], [16.5, 4], [19.2, 3.5]]) m.drum(CREAM, r, r, 0.42, 0, h, 0);
        for (let s = 0; s < 8; s++) { for (const [h, t, a, z] of [[1, 2, 1, 3.24], [6, 2.4, 0, 3.04], [9.6, 2.3, 0, 3.04], [13.1, 1.8, 0, 3.04]]) { m.at.makeTranslation(x, y, z0).multiply(new THREE.Matrix4().makeRotationY(((s + 0.25) * Math.PI) / 4)).multiply(new THREE.Matrix4().makeTranslation(0, 0, z)); m.window({ x: 0, y: h, w: 0.8, h: t, arch: a > 0, trim: 0.13, bars: [2, 2], hex: CREAM, sill: false }); } }
        m.at.makeTranslation(x, y, z0); m.add(new THREE.SphereGeometry(3.2, 16, 8, 0, 7, 0, 1.6).scale(1, 1.3, 1).translate(0, 19.5, 0), GREEN, DOME); m.drum(CREAM, 0.5, 0.4, 1.2, 0, 23.4, 0, PLAIN, 8); m.add(new THREE.ConeGeometry(0.3, 2.4, 6).translate(0, 25.6, 0), GOLD);
      }
      m.at.identity();
      const p = beside(gate, 0, 5), g = facing(p.x, y, p.z, -p.ox, -p.oz); m.at.copy(g);
      m.box("#7c2430", 5.4, 0.14, 3, 0, 4.7, 1.8); m.box("#7c2430", 5.4, 0.5, 0.1, 0, 4.5, 3.3); for (const x of [-2.5, 2.5]) m.box(GOLD, 0.1, 4.6, 0.1, x, 2.3, 3.1); m.at.identity(); sign(1, 1.5, g, 17.9, 0.95);
      for (let i = 2; i < found.length - 1; i += 4) flags.push(found[i].clone().multiply(new THREE.Matrix4().makeTranslation(HOTEL_W / 2, 9.4, 0.4)).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(-LEAN)));
    }
    place(m);
  }

  // --- Café between the square and the road down to Mirabeau ---
  {
    const y = beside(0.293, 1, 5).y - 0.2, path = front(0.2865, 0.3005, 1, 5, 8.8, y), back = Mason.shift(path, -14).reverse(), m = new Mason(), cafe = [path, back, [back[back.length - 1], path[0]], [path[path.length - 1], back[0]]].flatMap((p) => bays(p, 4.4)); m.flood = 0.9; m.foot = y;
    m.body(Mason.shift(path, -0.55), 12.9, -9, 5.9, SAND, ASHLAR); const [a, b] = [path[0], path[path.length - 1]], [mx, mz] = [(a[0] + b[0]) / 2 + (back[0][0] - b[0]) / 2, (a[2] + b[2]) / 2 + (back[0][2] - b[2]) / 2], g = facing(mx, y, mz, -(b[2] - a[2]), b[0] - a[0]);
    m.at.copy(g); m.box(SAND, 16, 2.6, 7, 0, 7, 0, ASHLAR); m.box(CREAM, 17, 0.4, 8, 0, 8.3, 0); m.hip(GREEN, 16, 2.6, 7, 0, 8.4, 0, COPPER, 0.6);
    sign(2, 1.5, facing((a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2, -(b[2] - a[2]), b[0] - a[0]), 7.7, 0.7); m.at.identity();
    // Tables under parasols on the garden side
    for (let i = 0; i < 9; i++) { const q = back[0], e = back[back.length - 1], t = (i + 0.5) / 9, nx = -(e[2] - q[2]), nz = e[0] - q[0], l = Math.hypot(nx, nz), o = 4.2 + (i % 2) * 2.6, x = q[0] + (e[0] - q[0]) * t + (nx / l) * o, z = q[2] + (e[2] - q[2]) * t + (nz / l) * o; m.at.makeTranslation(x, y, z); m.drum("#f4efe4", 0.05, 0.05, 2.6, 0, 0, 0, PLAIN, 5); m.drum("#f4efe4", 0.6, 0.6, 0.06, 0, 0.74, 0, PLAIN, 10); m.add(new THREE.ConeGeometry(1.6, 0.6, 8).translate(0, 2.7, 0), i % 2 ? "#b8382c" : "#f4efe4"); }
    place(m); detail(cafeBay(), stone, cafe); claimFront(path, 24, 3);
  }

  // --- Mirabeau: the white tower that closes the view down the hill ---
  {
    const top = 99, line: P3[] = ([[250, -514], [263, -505], [279, -501], [295, -504], [308, -514]] as P2[]).map(([x, z]) => { const q = to(x, z); return [q[0], 0, q[1]]; }), F = 3.05, rows = Math.floor((top - 9) / F), glass = Mason.shift(line, -1.7);
    const storey = (odd: boolean) => {
      const m = new Mason(), rail = Mason.shift(line, -0.12), wall = "#d9d4c9";
      m.band(glass, 0.05, 2.5, "#3a454c", PATIO, 1); m.band(glass, 2.5, F, wall); m.shelf(line, glass, 0.08, "#cfc9bd"); m.shelf(line, glass, -0.14, "#c9c4b9", PLAIN, true); m.band(line, -0.14, 0.95, "#fff3e0"); m.band([...rail].reverse(), 0.08, 0.95, "#e8e4da"); m.shelf(line, rail, 0.95, "#ffffff");
      line.slice(1).forEach((b, i) => {
        const a = line[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]); m.at.copy(facing(a[0], 0, a[2], -(b[2] - a[2]), b[0] - a[0]));
        for (let k = i ? 1 : 0; k <= 3; k++) m.box(wall, k % 3 ? 0.18 : 0.5, F, 1.75, (k / 3) * l, F / 2, -0.9);
        for (let k = 0; k < 6; k++) { const x = ((k + 0.5) / 6) * l; if ((k * 5 + i * 3 + (odd ? 2 : 0)) % 7 === 0) m.quad([x - 1.1, 1.85, -0.1], [x + 1.1, 1.85, -0.1], [x + 1.1, 2.6, -1.6], [x - 1.1, 2.6, -1.6], odd ? "#e9e2d2" : "#d8c49c"); }
        m.at.identity();
      });
      return m.mesh();
    };
    for (const odd of [false, true]) instance(storey(odd), stone, Array.from({ length: rows }, (_, i) => i).filter((i) => i % 2 === (odd ? 1 : 0)).map((i) => new THREE.Matrix4().makeTranslation(0, 9 + i * F, 0)), arch);
    const m = new Mason(), roof = 9 + rows * F; m.body(glass, 14, -6, roof, "#e6e1d6", PLAIN, "#b8b2a6"); m.band(line, roof - 0.14, roof + 1.1, "#ffffff"); m.shelf(line, glass, roof + 0.1, "#cfc9bd"); m.shelf(line, glass, roof - 0.14, "#c9c4b9", PLAIN, true); m.band([...line].reverse(), roof, roof + 1.1, "#e8e4da");
    const pent = Mason.shift(line.slice(1, 4), -5); m.band(pent, roof, roof + 3.4, "#3a454c", GLASS, 1); m.body(pent, 6, roof, roof + 3.6, "#e6e1d6"); claimFront(line, 18, 9);
    // Portier: the glass grid and the grey tower behind the pines
    for (const [x, z, w, d, h, a, hex] of [[391, -533, 27, 21, 84, 0.42, "#dfe2de"], [424, -521, 19, 19, 66, 0.2, "#a9b0b0"]] as const) { const [px, pz] = to(x, z), y = Math.max(1, ground(px, pz).h) - 8; m.at.copy(facing(px, y, pz, -Math.sin(a), Math.cos(a))); m.box(hex, w, h, d, 0, h / 2, 0, GRID); m.box("#a9aca9", w - 4, 3, d - 4, 0, h + 1.5, 0); m.at.identity(); claim(px, pz, -Math.sin(a), Math.cos(a), w + 6, d + 6); }
    const g = m.mesh(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) if (uv.getX(i) === GRID) uv.setY(i, 1);
    instance(g, stone, one, arch);
  }

  // --- Garden walls: Mirabeau on the left, the pine terrace above Portier ---
  {
    const m = new Mason(), green = new Mason(); m.flood = 0.25;
    /** Retaining wall `h` above the road with a hedge and a planted slope behind it. */
    const garden = (from: number, to: number, off: number, h: number, deep: number, rise: number) => {
      // The far end comes down to the pavement
      const path = front(from, to, 0, off, 6), n = path.length - 1, low = (i: number) => Math.min(1, 0.3 + (n - i) * 0.25), top = path.map(([x, y, z], i): P3 => [x, y + h * low(i), z]), back = Mason.shift(top, -deep).map(([x, y, z], i): P3 => [x, y + rise * low(i), z]);
      for (let i = 0; i < n; i++) m.quad([path[i][0], path[i][1] - 4, path[i][2]], [path[i + 1][0], path[i + 1][1] - 4, path[i + 1][2]], top[i + 1], top[i], "#c9b594", RUBBLE); m.band(Mason.shift(top, 0.14), -0.1, 0.24, CREAM); m.shelf(Mason.shift(top, 0.14), Mason.shift(top, -0.5), 0.24, CREAM); m.band(Mason.shift(top, -0.5).reverse(), -0.1, 0.24, CREAM);
      for (let i = 0; i < n; i++) m.quad(top[i], top[i + 1], back[i + 1], back[i], "#6f7d44", GRASS); m.band([...back].reverse(), -14, 0, "#b9a688", RUBBLE); m.band([back[0], top[0]], -14, 0, "#b9a688", RUBBLE); m.band([top[n], back[n]], -14, 0, "#b9a688", RUBBLE);
      const hedge = [Mason.shift(top, -0.7), Mason.shift(top, -1.5)]; green.band(hedge[0], 0.1, 1.15, "#54752f", LEAF); green.shelf(hedge[0], hedge[1], 1.15, "#5f8236", LEAF); green.band([...hedge[1]].reverse(), 0, 1.15, "#54752f", LEAF); green.band([hedge[1][0], hedge[0][0]], 0, 1.15, "#54752f", LEAF); green.band([hedge[0][n], hedge[1][n]], 0, 1.15, "#54752f", LEAF);
      claimFront(path, deep + 1, 1); return { path, top, back };
    };
    const slope = garden(0.3125, 0.3385, 2.4, 2.4, 8, 1.6), terrace = garden(0.3978, 0.4185, 2.6, 3.1, 13, 0.6);
    const spot = ({ top, back }: typeof slope, i: number, t: number, s: number) => [0, 1, 2].map((n) => (top[i][n] * (1 - t) + top[i + 1][n] * t) * (1 - s) + (back[i][n] * (1 - t) + back[i + 1][n] * t) * s) as P3;
    for (const bed of [slope, terrace]) for (let i = 0; i + 1 < bed.top.length; i++) for (let k = 0; k < 4; k++) { const s = 0.24 + rand() * 0.7, [x, y, z] = spot(bed, i, (k + rand()) / 4, s); bush(x, y - 0.1, z, 0.8 + rand() * 0.9, 0.22); }
    for (let i = 1; i + 1 < terrace.top.length; i += 2) { const [x, y, z] = spot(terrace, i, 0.5, i % 4 > 1 ? 0.62 : 0.38); if (clear(x, z, 7.5)) pine(x, y, z, 0.95 + rand() * 0.3); }
    for (const i of [1, 5]) { const [x, y, z] = spot(slope, i, 0.5, 0.7); pine(x, y, z, 0.95); }
    // Between the two decks: garden walls in three steps, from the lower road up to the edge of the upper one
    {
      const N = 8, at = (i: number, u0: number, u1: number, off: number): P3 => { const p = beside(u0 + ((u1 - u0) * i) / N, 0, off); return [p.x, p.y, p.z]; };
      const foot = Array.from({ length: N + 1 }, (_, i) => at(i, 0.3912, 0.3985, 1.5)), head = Array.from({ length: N + 1 }, (_, i) => at(i, 0.3472, 0.3372, 1.2));
      const step = (t: number, y: number) => foot.map((a, i): P3 => { const b = head[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - 0.1 - a[1]) * y, a[2] + (b[2] - a[2]) * t]; }), face = (low: P3[], high: P3[]) => { for (let i = 0; i < N; i++) m.quad(low[i], low[i + 1], high[i + 1], high[i], "#c9b594", RUBBLE); };
      const rows: Array<[P3[], P3[]]> = [[step(0, 0.34), step(0.34, 0.37)], [step(0.34, 0.74), step(0.68, 0.77)], [step(0.68, 0.98), step(1, 1)]];
      face(step(0, -0.15), rows[0][0]); face(rows[0][1], rows[1][0]); face(rows[1][1], rows[2][0]); m.band([rows[2][1][N], rows[0][0][N]].reverse(), -6, 0, "#b9a688", RUBBLE);
      rows.forEach(([a, b], k) => {
        for (let i = 0; i < N; i++) m.quad(a[i], a[i + 1], b[i + 1], b[i], "#6f7d44", GRASS);
        const rim = Mason.shift(a, 0.1); m.band(rim, -0.15, 0.14, CREAM); m.shelf(rim, Mason.shift(a, -0.4), 0.14, CREAM);
        for (let i = 2; i < N; i++) { green.band([a[i], a[i + 1]].map((p, j): P3 => [p[0] * 0.9 + b[i + j][0] * 0.1, p[1], p[2] * 0.9 + b[i + j][2] * 0.1]), 0, 0.8, "#54752f", LEAF); for (let q = 0; q < 2; q++) { const s = 0.3 + rand() * 0.5, t = rand(), n = (j: 0 | 1 | 2) => (a[i][j] * (1 - t) + a[i + 1][j] * t) * (1 - s) + (b[i][j] * (1 - t) + b[i + 1][j] * t) * s; bush(n(0), n(1) - 0.1, n(2), 0.6 + rand() * 0.5, 0.4); } }
        if (k < 2) palm((a[N - 1][0] + b[N - 1][0]) / 2, a[N - 1][1], (a[N - 1][2] + b[N - 1][2]) / 2, 0.55);
      });
      const [a, b] = [foot[N - 1], head[N - 1]], l = Math.hypot(a[0] - b[0], a[2] - b[2]); claim((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[0] - b[0]) / l, (a[2] - b[2]) / l, 22, l);
    }
    instance(green.mesh(), leaves, one, arch);
    place(m);
  }

  // --- Hairpin hotel: stepped terraces around the outside of the bend ---
  {
    const y = beside(0.371, 1, 6).y + 0.6, line = front(0.353, 0.3875, 1, 5.5, 8.5, y), m = new Mason(), F = 3.4; m.flood = 0.4; m.foot = y;
    m.band(line, -5, 3.6, "#efdcba", ASHLAR); const shop = Mason.shift(line, 0.06); m.band(shop, 0.5, 3, "#33404a", PATIO, 1); m.band(Mason.shift(line, 0.1), 3, 3.6, "#f7f1e4");
    for (let f = 1; f < 6; f++) {
      const edge = Mason.shift(line, -(f - 1) * 1.5), wall = Mason.shift(edge, -2.1), h = 0.2 + f * F, rail = Mason.shift(edge, -0.14);
      m.band(edge, h - 0.3, h + 0.12, "#ffecca"); m.shelf(edge, wall, h, "#cda27c"); m.shelf(edge, wall, h - 0.3, "#e6d9c2", PLAIN, true);
      if (f < 5) m.band(wall, h, h + F - 0.7, "#35414a", PATIO, 1);
      // Low parapet with a railing of thin bars on top
      m.band(edge, h + 0.12, h + 0.42, "#ffecca"); m.band([...rail].reverse(), h, h + 0.42, "#e6d6bb"); m.shelf(edge, rail, h + 0.42, "#ffecca"); for (const y1 of [0.58, 0.74, 0.9, 1.06]) { const t = y1 > 1 ? 0.07 : 0.035, bar = Mason.shift(edge, -0.05); m.band(bar, h + y1, h + y1 + t, y1 > 1 ? "#f3ead8" : IRON); m.band([...bar].reverse(), h + y1, h + y1 + t, y1 > 1 ? "#f3ead8" : IRON); }
      if (f === 5) break;
      line.slice(1).forEach((_, i) => {
        const a = edge[i], b = edge[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); m.at.copy(facing(a[0], y, a[2], -(b[2] - a[2]), b[0] - a[0]));
        for (const t of [0, 0.5]) m.box("#f7e8cb", 0.24, F - 0.3, 2.1, t * l, h + F / 2 - 0.1, -1.05); m.box("#f7e8cb", l, 0.5, 0.2, l / 2, h + F - 0.45, -2.05);
        for (let k = 0; k <= 8; k++) m.strip(IRON, 0.05, 0.64, (k / 8) * l, h + 0.74, -0.04);
        if ((i + f) % 3 === 0) { m.box("#e9dcc2", l * 0.36, 0.4, 0.5, l * 0.25, h + 0.6, -0.42); m.box("#5e7d34", l * 0.35, 0.4, 0.42, l * 0.25, h + 0.95, -0.42); } if ((i * 2 + f) % 5 === 0) { const x = l * 0.52; m.quad([x, h + 2.1, -0.4], [x + l * 0.42, h + 2.1, -0.4], [x + l * 0.42, h + F - 0.6, -2], [x, h + F - 0.6, -2], "#c9683c"); }
        m.at.identity();
      });
    }
    // Shopfront pillars, awnings and the canopy over the door
    line.slice(1).forEach((b, i) => {
      const a = line[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]); m.at.copy(facing(a[0], y, a[2], -(b[2] - a[2]), b[0] - a[0])); for (const t of [0, 0.33, 0.67]) m.box("#efe5d0", 0.5, 3.1, 0.3, t * l, 1.5, 0.1);
      const door = i === Math.floor(line.length / 2) - 1; for (let k = 0; k < 3; k++) { const x = (k / 3) * l + 0.35, w = l / 3 - 0.4; if (!door) m.quad([x, 2.45, 1.5], [x + w, 2.45, 1.5], [x + w, 3.1, 0.12], [x, 3.1, 0.12], (i + k) % 2 ? "#31584a" : "#f0e6d2"); }
      if (door) { m.box("#fffaf0", l, 0.3, 3, l / 2, 3.3, 1.4); m.box(GOLD, l, 0.12, 0.05, l / 2, 3.3, 2.92); sign(1, 1.5, facing((a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2, -(b[2] - a[2]), b[0] - a[0]), 4.25, 2.8); }
      m.at.identity();
    });
    const roof = 0.2 + 5 * F; for (let f = 1; f < 5; f++) m.body(Mason.shift(line, -(f - 1) * 1.5 - 2.12), 13 - f * 1.5, f === 1 ? -14 : f * F - 0.2, 0.2 + (f + 1) * F, "#f5e6c9", PLAIN, "#d2bd9c");
    Mason.shift(line, -9.5).forEach(([x, , z], i) => { if (i % 2 && i < line.length - 1) palm(x, y + roof, z, 0.5); });
    place(m); claimFront(line, 18, 4);
  }

  // --- Portier: sandstone corner house with brown shutters ---
  {
    const m = new Mason(), p = beside(0.4205, 1, 9.6), g = facing(p.x, p.y, p.z, -p.ox, -p.oz); m.flood = 0.5; m.foot = p.y;
    house(m, g, 13, 12, 3, "#e3c99a", "#6b4630"); place(m); claim(p.x, p.z, p.ox, p.oz, 17, 16);
  }

  detail(palaceBay(), stone, palaces); detail(hotelBay(), stone, hotels, hotelTint); detail(arcadeBay(), stone, arcades); instance(flagpole(), stone, flags, arch);
  instance(umbrellaPine(), leaves, pines, arch); detail(shrub(), leaves, bushes, bushTint);
  const text = keep(makeCanvasTex(512, 512, (ctx) => {
    ctx.clearRect(0, 0, 512, 512); ctx.font = "700 104px Georgia, 'Times New Roman', serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ["CASINO", "HOTEL", "CAFE"].forEach((word, i) => { ctx.fillStyle = "#6d4c14"; ctx.fillText(word, 258, 68 + i * 128, 490); ctx.fillStyle = "#f3cf73"; ctx.fillText(word, 255, 65 + i * 128, 490); });
  })), letters = new THREE.MeshStandardMaterial({ map: text, emissiveMap: text, emissive: 0xffd08a, emissiveIntensity: 0, alphaTest: 0.5, roughness: 0.4, side: THREE.DoubleSide });
  nightLights.push([letters, 1.4]); arch.add(new THREE.Mesh(mergeGeometries(signs), letters));
  return front0;
}

/** Four-square town house: shuttered windows on every side, a stone doorway, an iron balcony and a tiled roof. */
function house(m: Mason, at: THREE.Matrix4, w: number, d: number, floors: number, wall: string, shutter: string) {
  const F = 3.5, h = floors * F + 0.6;
  for (let s = 0; s < 4; s++) {
    const [a, b] = s % 2 ? [d, w] : [w, d], n = Math.round(a / 4);
    m.at.copy(at).multiply(new THREE.Matrix4().makeRotationY((s * Math.PI) / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0, b / 2));
    const holes: Array<Hole & Glazing> = [];
    for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) / n - 0.5) * a, y = f * F + (f ? 1 : 0.9), door = !f && !s && k === 1;
      holes.push(door ? { x, y: 0.05, w: 1.7, h: 2.9, trim: 0.4, bars: [2, 3], frame: "#4a2f1f", glass: "#4a3a2c", hex: "#efe2c6", sill: false, key: true } : { x, y, w: 1.15, h: 2, trim: 0.2, bars: [2, 3], frame: "#efe9dc", hex: "#f2e6cc" });
      if (door) continue;
      for (const e of [-1, 1]) { m.box(shutter, 0.62, 2.05, 0.09, x + e * 1.1, y + 1, 0.1); for (let q = 0; q < 4; q++) m.box("#4d3221", 0.5, 0.05, 0.04, x + e * 1.1, y + 0.35 + q * 0.45, 0.16); }
    }
    m.panel(a, -0.4, h, wall, ASHLAR, holes);
    m.box("#efe2c6", a + 0.3, 0.3, 0.3, 0, F + 0.1, 0.05); m.box("#efe2c6", a + 1, 0.35, 1.1, 0, h + 0.1, 0.1); m.box("#cdb388", a, 6, 0.3, 0, -3, 0, RUSTIC);
    if (!s) { m.box("#efe2c6", a * 0.62, 0.2, 1.2, 0, F + 0.35, 0.6); m.box(IRON, a * 0.62, 0.07, 0.07, 0, F + 1.45, 1.15); for (let k = 0; k <= 26; k++) m.box(IRON, 0.035, 1, 0.035, (k / 26 - 0.5) * a * 0.62, F + 0.95, 1.15); }
  }
  m.at.copy(at); m.hip("#c27a55", w + 1.8, 2.6, d + 1.8, 0, h + 0.25, 0, TILED); for (const [x, z] of [[-w * 0.22, 1.2], [w * 0.2, -1.5]]) { m.box("#dcc6a0", 1.1, 2.4, 0.8, x, h + 2.4, z, ASHLAR); m.box("#c27a55", 1.3, 0.2, 1, x, h + 3.7, z); } m.at.identity();
}
