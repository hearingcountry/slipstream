import * as THREE from "three";
import { C, GLSL_NOISE } from "./nightflight-scene-builders";
import { mulberry } from "./nightflight-noise";

// ============================================================================
// Stone, plaster, glass and leaves in one material, and the Mason that lays them: walls are cut open for their
// windows, so depth and shadow come from the shape and not from a picture. Used by the tunnel and for the planting.
// ============================================================================

type P2 = [x: number, z: number];
type P3 = [x: number, y: number, z: number];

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

export const SAND = "#ead1a8", CREAM = "#f8e8cb", STONE = "#d8bf98";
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
