import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Scenery } from "./nightflight-scenery";
import { bankRise, clamp, dropShortRuns, foldLimit, makeBox, makeCanvasTex, mergeGeometries, type TracksideSide } from "./nightflight-scene-builders";

/** A place on the wall line: `o` is one metre away from the road, `s` metres along the wall itself. */
interface Station { s: number; x: number; y: number; z: number; ox: number; oy: number; oz: number }
/** Cross-section from bottom to top: metres away from the road, height, normal in the same two directions, texture v. A repeated point is a hard edge. */
type Profile = Array<[d: number, h: number, nd: number, nh: number, v: number]>;
type Tint = [r: number, g: number, b: number, bare: number];
interface Slot { k: number; s0: number; s1: number; at: Station[]; chunk: number; use: "" | "blocks" | "gate"; fence: boolean; white: boolean; straight: boolean }

const hash = (a: number, b: number) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

/** Profile with normals and v from its points alone; corners sharper than `hard` get two normals. */
function profile(points: Array<[d: number, h: number]>, hard: number): Profile {
  const seg = points.slice(1).map(([d, h], i) => { const dd = d - points[i][0], dh = h - points[i][1], l = Math.hypot(dd, dh); return { l, nd: -dh / l, nh: dd / l }; });
  const total = seg.reduce((sum, q) => sum + q.l, 0), out: Profile = [];
  let v = 0;
  points.forEach(([d, h], i) => {
    const a = seg[i - 1] ?? seg[i], b = seg[i] ?? a, m = Math.hypot(a.nd + b.nd, a.nh + b.nh) || 1;
    if (a.nd * b.nd + a.nh * b.nh < hard) out.push([d, h, a.nd, a.nh, v], [d, h, b.nd, b.nh, v]);
    else out.push([d, h, (a.nd + b.nd) / m, (a.nh + b.nh) / m, v]);
    v += (seg[i]?.l ?? 0) / total;
  });
  return out;
}

const BEAMS = 3, PITCH = 0.335, BLOCK_H = 1.05, FENCE_H = 3.65;
const BEAM = profile([[0.06, -0.155], [0.004, -0.11], [0.012, -0.055], [0.075, 0], [0.012, 0.055], [0.004, 0.11], [0.06, 0.155]], -1);
const CONCRETE = profile([[0, -0.1], [0, 0.1], [0.1, 0.3], [0.14, BLOCK_H - 0.03], [0.17, BLOCK_H], [0.47, BLOCK_H], [0.5, BLOCK_H - 0.03], [0.58, -0.1]], 0.9);
/** Panels lean against the concrete and hang straight in front of the rails, the foam blocks and the catch fence. */
const PANEL = { concrete: profile([[0.05, 0.1], [-0.03, 0.11], [0.08, 1.0], [0.16, 1.0]], 0.9), rails: profile([[0.03, 0.06], [-0.05, 0.06], [-0.05, 1.03], [0.06, 1.04]], 0.9), blocks: profile([[-1.0, 0.1], [-1.06, 0.1], [-1.06, 1.12], [-1.0, 1.12]], 0.9), fence: profile([[0.09, 1.14], [0.05, 1.14], [0.05, 2.12], [0.09, 2.12]], 0.9) };
/** Dark sheet behind the rails: it closes the slits between the beams and throws the shadow for them. */
const BACK: Profile = [[0.1, 0.03, -1, 0, 0], [0.1, 1.02, -1, 0, 1]];

/** What closes the track in: concrete blocks on most street circuits, steel rails elsewhere; panels, catch fence, foam blocks and marshal gates on top. */
export function buildBarriers(fine: BuiltCircuit3D, sides: [left: TracksideSide, right: TracksideSide], sc: Scenery, textures: THREE.Texture[]): THREE.Group {
  const group = new THREE.Group(), n = fine.frames.length, hw = fine.trackHalfWidthM, concrete = sc.street && !sc.armco, wall = concrete ? "concrete" : "rails";
  group.name = "Barriers";
  const chunks = Math.max(4, Math.round(fine.totalLengthM / 600)); // pieces of the lap, so that only what is in the picture gets drawn
  const strips = new Map<string, Strip>(), copies = new Map<string, Array<{ m: THREE.Matrix4; tone?: THREE.Color }>>();
  // Rare things are one mesh for the whole lap
  const strip = (kind: string, chunk: number) => { const key = `${kind}:${chunk}`; let s = strips.get(key); if (!s) strips.set(key, s = new Strip()); return s; };
  const copy = (kind: string, slot: Slot, p: Station, dir: 1 | -1 = 1, d = 0, tone?: THREE.Color) => {
    const out = new THREE.Vector3(p.ox, 0, p.oz).normalize(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4().makeBasis(up.clone().cross(out).multiplyScalar(dir), up, out.clone().multiplyScalar(dir));
    const key = `${kind}:${kind === "post" || kind === "stub" ? slot.chunk : 0}`, list = copies.get(key) ?? [];
    list.push({ m: m.setPosition(p.x + p.ox * d, p.y + p.oy * d, p.z + p.oz * d), tone }); copies.set(key, list);
  };
  const lines = ([0, 1] as const).map((side) => new WallLine(fine, sides[side], side)), impacts = headOn(fine, lines);
  const designs = Array.from(DESIGNS, (_, i) => i).sort((a, b) => hash(a, fine.totalLengthM) - hash(b, fine.totalLengthM)).slice(0, 6); // six per circuit: calmer, and no two circuits alike

  lines.forEach((line, side) => {
    const s = sides[side], start = (u: number) => Math.min(u, 1 - u) * fine.totalLengthM;
    const crowd = dropShortRuns(Uint8Array.from(fine.frames, (f, i) => +(sc.street || start(f.progress) < 320 || s.pit[i] > 0.5 || s.runoff[i] > 0.62)), 40 / (fine.totalLengthM / n));
    const tunnelFar = (u: number) => fine.tunnel ? Math.max(fine.tunnel[0] - u, u - fine.tunnel[1]) * fine.totalLengthM : Infinity;
    for (const run of line.runs(s.gap, 18 / (fine.totalLengthM / n))) {
      const slots: Slot[] = run.joints.slice(1).map((s1, j) => {
        const s0 = run.joints[j], at = line.between(s0, s1), mid = line.frame((s0 + s1) / 2), k = Math.round(s0 / 4), u = fine.frames[mid].progress, a = at[0], b = at[at.length - 1];
        const hit = impacts.some((q) => q.side === side && Math.abs(line.gapTo((s0 + s1) / 2, q.s)) < q.half) && line.off[mid] > hw + 1.35;
        const straight = (a.ox * b.ox + a.oz * b.oz) / (Math.hypot(a.ox, a.oz) * Math.hypot(b.ox, b.oz)) > 0.9995 && s1 - s0 > 3.2;
        const white = !!sc.armco && (start(u) < 190 || tunnelFar(u) < 75 || hash(Math.floor(k / 14), side + 40) > 0.86);
        return { k, s0, s1, at, chunk: Math.min(chunks - 1, Math.floor(u * chunks)), use: hit ? "blocks" : "", fence: crowd[mid] === 1, white, straight };
      });
      // A gate for the marshals now and then, on straight pieces away from the ends
      let last = Math.floor(hash(run.joints.length, side) * 22);
      const every = sc.street ? 34 : 70;
      slots.forEach((q, j) => { if (j - last >= every && j > 3 && j < slots.length - 4 && q.straight && [-2, -1, 1, 2].every((d) => !slots[j + d].use)) { q.use = "gate"; last = j; } });

      slots.forEach((q, j) => {
        const { at, k, chunk } = q, gate = q.use === "gate", [r, g, b] = gate ? [1.15, 0.2, 0.03] : [1, 1, 1];
        if (!concrete || gate) for (let beam = 0; beam < BEAMS; beam++) {
          const t = 0.8 + 0.2 * hash(k * 7 + beam, side + 3), look = Math.floor(hash(k * 5 + beam, side) * 4), u0 = (look % 2) / 2, painted = gate || q.white;
          const lap = extend(at, 0.07), len = q.s1 - q.s0; // every beam laps over the next one
          strip("rail", concrete ? 0 : chunk).sweep(lap, lap.map((p) => u0 + 0.5 * clamp((p.s - q.s0) / len, 0.002, 0.998)), BEAM, side, painted ? [r * t * 1.3, g * t * 1.3, b * t * 1.24, 0] : [t, t, t * 1.02, 1],
            { d: (k % 2) * 0.008 + hash(k * 13 + beam, side + 9) * 0.006 + (concrete ? 0.06 : 0), h: 0.19 + beam * PITCH + (hash(k * 3 + beam, side) - 0.5) * 0.012, v: [Math.floor(look / 2) / 2 + 0.01, Math.floor(look / 2) / 2 + 0.49] });
        } else {
          const t = 0.86 + 0.22 * hash(k, side + 5), u0 = Math.floor(hash(k, side + 11) * 2) / 2, ends: [number, number] = run.closed ? [0, 0] : [+!j, +(j === slots.length - 1)];
          strip("block", chunk).sweep(at, at.map((p) => u0 + 0.5 * clamp((p.s - q.s0) / (q.s1 - q.s0), 0.002, 0.998)), CONCRETE, side, [t, t, t, 1],
            { d: (hash(k * 3, side) - 0.5) * 0.014, h: (hash(k * 9, side) - 0.5) * 0.012, v: [0, 1], caps: ends });
        }
        if (!concrete) strip("panel", chunk).sweep(at, at.map(() => 0.01), BACK, side, [1, 1, 1, 1], { v: [1 - 1.12 / DESIGNS.length, 1 - 1.12 / DESIGNS.length] });
        if (gate) { copy("pad", q, line.at(q.s0 + 0.1)); copy("pad", q, line.at(q.s1 - 0.1)); }
        // Upright posts, one at every joint; the fence hangs on the tall ones
        const before = slots[j - 1] ?? (run.closed ? slots[slots.length - 1] : undefined), after = slots[j + 1] ?? (run.closed ? slots[0] : undefined);
        if (q.fence) {
          strip("net", chunk).sweep(at, at.map((p) => p.s - at[0].s + (k % 100) * 4), NET(concrete), side, [1, 1, 1, 1], { v: [0, NET_LEN] });
          copy("post", q, at[0]);
          if (!after?.fence) copy("post", q, at[at.length - 1]);
        } else if (!concrete && !before?.fence) copy("stub", q, at[0]);
      });
      if (!run.closed) for (const [p, q] of [[line.at(run.joints[0] + 0.22), slots[0]], [line.at(run.joints[slots.length] - 0.22), slots[slots.length - 1]]] as const) {
        if (tunnelFar(fine.frames[line.frame(p.s)].progress) > 25) copy("pad", q, p);
      }

      // Foam blocks and panels, one unbroken stretch at a time
      for (let a = 0, b = 0; a < slots.length; a = b) {
        while (b < slots.length && slots[b].use === slots[a].use) b++;
        const s0 = slots[a].s0, s1 = slots[b - 1].s1, len = s1 - s0, panel = (from: number, to: number, design: number, half: number, kind: keyof typeof PANEL) => {
          const at = line.between(from, to), v = (DESIGNS.length - 1 - design) / DESIGNS.length, slot = slots.find((q) => q.s1 > from + 0.01) ?? slots[a];
          strip("panel", slot.chunk).sweep(at, at.map((p) => { const t = (p.s - from) / (to - from); return (half + 0.002 + 0.996 * (side ? 1 - t : t)) / 2; }), PANEL[kind], side, [1, 1, 1, 1], { v: [v + 0.004, v + 1 / DESIGNS.length - 0.004], face: true, caps: [1, 1] });
        };
        if (slots[a].use === "blocks") {
          const count = Math.floor(len / 1.42), hit = impacts.findIndex((q) => q.side === side && Math.abs(line.gapTo((s0 + s1) / 2, q.s)) < q.half + 6), [one, two] = FOAM[Math.max(0, hit) % FOAM.length], pitch = len / count;
          for (let i = 0; i < count; i++) {
            const s = s0 + (i + 0.5) * pitch, tone = new THREE.Color(i % 8 < 4 ? one : two).multiplyScalar(0.9 + 0.2 * hash(i, hit));
            copy("foam", slots.find((q) => q.s1 >= s) ?? slots[a], line.at(s), 1, -0.53 + hash(i, 3) * 0.02, tone);
          }
          if (hit % 2 === 0 && len > 14) for (let i = 0, c = Math.floor((len - 2) / 6.4); i < c; i++) panel(s0 + (len - c * 6.4) / 2 + i * 6.4, s0 + (len - c * 6.4) / 2 + i * 6.4 + 6.38, designs[hit % designs.length], 0, "blocks");
        } else if (!slots[a].use) for (let i = a, j = a; i < b; i = j) {
          // One design at a time over 50 to 110 m: panel to panel, one here and there, or the bare wall
          j = Math.min(b, i + 12 + Math.floor(hash(slots[i].k, side + 21) * 15)); if (b - j < 6) j = b;
          const from = slots[i].s0, to = slots[j - 1].s1, pick = hash(slots[i].k, side + 33), design = designs[Math.floor(hash(slots[i].k, side + 57) * designs.length)], grid = start(fine.frames[line.frame((from + to) / 2)].progress) < 260;
          const [full, some] = concrete ? [0.68, 0.88] : sc.street ? [grid ? 0.6 : 0.24, 0.66] : [grid ? 0.7 : 0.16, 0.3], solid = pick < full || pick > some;
          const high = pick > some && !!sc.armco && pick < some + 0.12;
          if ((pick > some && !high) || to - from < 9) continue;
          const room = to - from - 0.6, count = solid ? Math.round(room / 6.4) : Math.floor(room / 12), step = room / count, size = solid ? step - 0.02 : 6.4;
          for (let p = 0; p < count; p++) { const at = from + 0.3 + p * step + (step - size) / 2; panel(at, at + size, design, solid ? p % 2 : 0, high ? "fence" : wall); }
        }
      }
    }
  });

  const keep = (tex: THREE.Texture | null) => { if (tex) textures.push(tex); return tex; };
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 }), steel = new THREE.MeshStandardMaterial({ color: 0x9a9fa2, roughness: 0.5, metalness: 0.55 });
  const looks: Record<string, () => { mat: THREE.Material; geo?: THREE.BufferGeometry }> = {
    rail: () => ({ mat: railMaterial(keep(railTex())) }), block: () => ({ mat: new THREE.MeshStandardMaterial({ map: keep(concreteTex()), vertexColors: true, roughness: 0.88 }) }),
    panel: () => ({ mat: new THREE.MeshStandardMaterial({ map: keep(panelTex()), roughness: 0.5 }) }), net: () => ({ mat: netMaterial() }),
    post: () => ({ mat: steel, geo: postGeo(concrete) }), stub: () => ({ mat: steel, geo: stubGeo() }),
    pad: () => ({ mat: plain, geo: padGeo() }), foam: () => ({ mat: plain, geo: foamGeo() }),
  };
  const made = new Map<string, ReturnType<(typeof looks)[string]>>();
  const look = (key: string) => { const kind = key.split(":")[0]; let l = made.get(kind); if (!l) made.set(kind, l = looks[kind]()); return l; };
  const add = (key: string, mesh: THREE.Mesh) => {
    const net = key.startsWith("net"); mesh.castShadow = !net && !key.startsWith("rail"); mesh.receiveShadow = true; mesh.renderOrder = net ? 2 : 0;
    group.add(mesh);
  };
  for (const [key, s] of strips) { const { mat } = look(key); add(key, new THREE.Mesh(s.geometry(!!(mat as THREE.MeshStandardMaterial).vertexColors), mat)); }
  for (const [key, list] of copies) {
    const { mat, geo } = look(key), mesh = new THREE.InstancedMesh(geo as THREE.BufferGeometry, mat, list.length);
    list.forEach(({ m, tone }, i) => { mesh.setMatrixAt(i, m); if (tone) mesh.setColorAt(i, tone); });
    add(key, mesh);
  }
  return group;
}

/** The foot of the barrier on one side, measured along itself: joints, posts and lettering keep their size through every bend. */
class WallLine {
  private feet: Station[]; private total = 0; off: number[] = [];
  constructor(private fine: BuiltCircuit3D, s: TracksideSide, side: 0 | 1) {
    const { frames, trackHalfWidthM: hw } = fine, sign = side ? 1 : -1;
    // Leave room for the full depth of the barrier inside a tight corner.
    this.feet = frames.map((f, i) => {
      const off = Math.max(hw + 0.2, Math.min(s.wall[i], foldLimit(frames, i, side) - 0.7));
      const rise = (d: number) => bankRise(f.bank, sign * (off + d), hw, Math.max(6, s.edge[i] - hw)), y = rise(0), [x, h, z] = [0, 1, 2].map((a) => f.pos[a] + f.right[a] * sign * off + f.up[a] * y);
      this.off.push(off);
      return { s: 0, x, y: h, z, ox: f.right[0] * sign, oy: rise(1) - y, oz: f.right[2] * sign };
    });
    this.feet.forEach((p, i) => { p.s = this.total; const q = this.feet[(i + 1) % frames.length]; this.total += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); });
  }
  /** Index of the frame at or before `s`. */
  frame(s: number): number {
    const at = ((s % this.total) + this.total) % this.total;
    let lo = 0, hi = this.feet.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.feet[mid].s <= at) lo = mid; else hi = mid; }
    return lo;
  }
  at(s: number): Station {
    const i = this.frame(s), a = this.feet[i], b = this.feet[(i + 1) % this.feet.length], from = ((s % this.total) + this.total) % this.total, t = (from - a.s) / ((i + 1 < this.feet.length ? b.s : this.total) - a.s || 1);
    const mix = (key: "x" | "y" | "z" | "ox" | "oy" | "oz") => a[key] + (b[key] - a[key]) * t;
    return { s, x: mix("x"), y: mix("y"), z: mix("z"), ox: mix("ox"), oy: mix("oy"), oz: mix("oz") };
  }
  /** Both ends and every bend of the wall line between them. */
  between(s0: number, s1: number): Station[] {
    const out = [this.at(s0)], n = this.feet.length;
    for (let i = this.frame(s0) + 1, lap = Math.floor(s0 / this.total) * this.total; ; i++) {
      const s = this.feet[i % n].s + lap + Math.floor(i / n) * this.total;
      if (s >= s1 - 0.05) break;
      if (s > s0 + 0.05) out.push({ ...this.feet[i % n], s });
    }
    out.push(this.at(s1));
    return out;
  }
  gapTo(a: number, b: number): number { const d = (((a - b) % this.total) + this.total) % this.total; return Math.min(d, this.total - d); }
  /** Stretches without a gap, cut into pieces of about 4 m; the joints sit on the bends of the wall line wherever they can. */
  runs(gap: Uint8Array, shortest: number): Array<{ joints: number[]; closed: boolean }> {
    const n = this.feet.length, on = dropShortRuns(gap.map((g) => 1 - g), shortest), first = on.indexOf(0), out: Array<{ joints: number[]; closed: boolean }> = [];
    const cut = (a: number, b: number, closed: boolean) => {
      const s = (i: number) => this.feet[i % n].s + Math.floor(i / n) * this.total, joints = [s(a)];
      for (let i = a + 1; i <= b; i++) {
        const last = joints[joints.length - 1], len = s(i) - last;
        if (len < 3 && i < b) continue;
        if (len < 2 && joints.length > 1) joints.pop();
        const from = joints[joints.length - 1], parts = Math.max(1, Math.round((s(i) - from) / 4.4));
        for (let p = 1; p <= parts; p++) joints.push(from + ((s(i) - from) * p) / parts);
      }
      out.push({ joints, closed });
    };
    if (first < 0) { cut(0, n, true); return out; }
    for (let i = first, a = -1; i <= first + n; i++) { if (on[i % n] && i < first + n) { if (a < 0) a = i; } else if (a >= 0) { if (i - 1 > a) cut(a, i - 1, false); a = -1; } }
    return out;
  }
  /** Where a car leaving the road at `p` along `t` meets this wall within `reach` frames, and how squarely (0..1). */
  hit(p: number[], t: number[], from: number, reach: number): { s: number; square: number } | null {
    const n = this.feet.length;
    for (let k = from; k < from + reach; k++) {
      const a = this.feet[k % n], b = this.feet[(k + 1) % n], ex = b.x - a.x, ez = b.z - a.z, det = t[0] * ez - t[2] * ex, len = Math.hypot(ex, ez);
      const along = ((a.x - p[0]) * ez - (a.z - p[2]) * ex) / det, u = ((a.x - p[0]) * t[2] - (a.z - p[2]) * t[0]) / det;
      if (along > 0 && u >= 0 && u <= 1) return { s: a.s + u * len, square: Math.abs(det) / len };
    }
    return null;
  }
}

/** Stretches a car would hit head-on: straight ahead from the turn-in of a slow corner behind a long braking zone. */
function headOn({ frames, totalLengthM }: BuiltCircuit3D, lines: WallLine[]): Array<{ side: number; s: number; half: number }> {
  const n = frames.length, step = totalLengthM / n, near = Math.round(60 / step), before = Math.round(260 / step), out: Array<{ side: number; s: number; half: number }> = [];
  const at = (i: number) => frames[((i % n) + n) % n];
  for (let i = 0; i < n; i++) {
    const v = at(i).speedHintKph;
    let slowest = true, top = 0, peak = i;
    for (let d = -near; d <= near; d++) if (at(i + d).speedHintKph < v || (d < 0 && at(i + d).speedHintKph === v)) slowest = false;
    for (let d = 1; d <= before; d++) top = Math.max(top, at(i - d).speedHintKph);
    if (!slowest || v > 185 || top - v < 55) continue;
    for (let d = -Math.round(30 / step); d <= Math.round(30 / step); d++) if (Math.abs(at(i + d).curvature) > Math.abs(at(peak).curvature)) peak = i + d;
    const bend = at(peak).curvature, side = bend > 0 ? 1 : 0;
    let turnIn = peak;
    while (peak - turnIn < 60 / step && at(turnIn).curvature * Math.sign(bend) > 0.3 * Math.abs(bend)) turnIn--;
    const hit = lines[side].hit(at(turnIn).pos, at(turnIn).tangent, ((turnIn % n) + n) % n, Math.round(170 / step));
    if (hit && hit.square > 0.2) out.push({ side, s: hit.s, half: 9 + clamp((top - v) / 20, 0, 10) });
  }
  return out;
}

/** The last station moved on along the wall. */
const extend = (at: Station[], by: number): Station[] => {
  const a = at[at.length - 2], b = at[at.length - 1], k = by / (b.s - a.s);
  return [...at.slice(0, -1), { ...b, s: b.s + by, x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k, z: b.z + (b.z - a.z) * k }];
};

/** Growing mesh of profiles swept along the wall. */
class Strip {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private idx: number[] = [];
  /** `face`: only the upright front takes the texture, edges and ends take the colour of its rim. `caps`: brightness of the closed ends, 0 for an open one. */
  sweep(at: Station[], us: number[], prof: Profile, side: number, tint: Tint, o: { d?: number; h?: number; v: [number, number]; caps?: [number, number]; face?: boolean }) {
    const { pos, nor, uv, col, idx } = this, m = prof.length, base = pos.length / 3, D = o.d ?? 0, H = o.h ?? 0;
    const lo = o.face ? Math.min(...prof.filter((p) => p[2] < -0.5).map((p) => p[4])) : 0, hi = o.face ? Math.max(...prof.filter((p) => p[2] < -0.5).map((p) => p[4])) : 1;
    const V = (v: number) => o.v[0] + (o.v[1] - o.v[0]) * clamp((v - lo) / (hi - lo), 0, 1);
    const put = (p: Station, d: number, h: number) => pos.push(p.x + p.ox * d, p.y + p.oy * d + h, p.z + p.oz * d);
    at.forEach((p, j) => { for (const [d, h, nd, nh, v] of prof) { put(p, d + D, h + H); nor.push(p.ox * nd, nh, p.oz * nd); uv.push(us[j], V(v)); col.push(...tint); } });
    for (let j = 0; j + 1 < at.length; j++) for (let i = 0; i + 1 < m; i++) {
      if (prof[i][0] === prof[i + 1][0] && prof[i][1] === prof[i + 1][1]) continue;
      const a = base + j * m + i, b = a + 1, c = a + m, d = c + 1;
      if (side) idx.push(a, b, d, a, d, c); else idx.push(a, c, d, a, d, b);
    }
    o.caps?.forEach((shade, end) => {
      if (!shade) return;
      const p = at[end ? at.length - 1 : 0], q = at[end ? at.length - 2 : 1], l = Math.hypot(p.x - q.x, p.z - q.z) || 1, first = pos.length / 3, pts = prof.filter((e, i) => !i || e[0] !== prof[i - 1][0] || e[1] !== prof[i - 1][1]);
      for (const [d, h, , , v] of pts) { put(p, d + D, h + H); nor.push((p.x - q.x) / l, 0, (p.z - q.z) / l); uv.push(us[end ? at.length - 1 : 0], V(v)); col.push(tint[0] * shade, tint[1] * shade, tint[2] * shade, tint[3]); }
      const last = first + pts.length - 1; // the back bottom corner sees all the others
      for (let i = first; i < last - 1; i++) if (!!end === !!side) idx.push(last, i, i + 1); else idx.push(last, i + 1, i);
    });
  }
  geometry(colours: boolean): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (colours) geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 4));
    geo.setIndex(this.idx);
    return geo;
  }
}

// ---- Shapes that repeat. x runs along the wall, y up, z away from the road; 0 is the wall line on the ground.

/** Parts in one geometry, each with its own colour. */
function coloured(parts: Array<[geo: THREE.BufferGeometry, hex: string]>): THREE.BufferGeometry {
  const col = parts.flatMap(([g, hex]) => { const c = new THREE.Color(hex); return Array.from({ length: g.index?.count ?? g.getAttribute("position").count }, () => [c.r, c.g, c.b]).flat(); });
  const geo = mergeGeometries(parts.map(([g]) => g));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

/** The net starts behind the top of the wall, stands up straight and leans in over the track. */
const NET = (concrete: boolean): Profile => { const d = concrete ? 0.3 : 0.125; return [[d, 0.97, -1, 0, 0], [d, 2.86, -1, 0, 0.62], [d - 0.05, 2.98, -0.9, -0.4, 0.66], [d - 0.74, FENCE_H, -0.7, -0.7, 1]]; };
const NET_LEN = 3.0;

/** A box without the faces nobody sees; faces are 0 +x, 1 -x, 2 up, 3 down, 4 away from the road, 5 towards it. */
const open = (geo: THREE.BufferGeometry, faces: number[]) => geo.setIndex(Array.from(geo.index!.array).filter((_, i) => faces.includes(Math.floor(i / 6))));

/** Steel post: a channel section up to 2.9 m, then an arm at 45 degrees that carries the top of the net over the track. */
function postGeo(concrete: boolean): THREE.BufferGeometry {
  const z = concrete ? 0.32 : 0.145, foot = concrete ? 0.98 : -0.2, h = 2.95 - foot, y = foot + h / 2;
  return mergeGeometries([
    open(makeBox(0.1, h, 0.014, 0, y, z), [0, 1, 4, 5]), open(makeBox(0.014, h, 0.12, 0, y, z + 0.06), [0, 1]), open(makeBox(0.1, h, 0.014, 0, y, z + 0.12), [4, 5]),
    open(makeBox(0.055, 1.12, 0.055, 0, 3.27, z - 0.32, -Math.PI / 4), [0, 1, 2, 4, 5]), open(makeBox(0.02, 0.5, 0.035, 0, 2.82, z - 0.09, -0.62), [0, 1, 5]),
  ]);
}
const stubGeo = () => mergeGeometries([open(makeBox(0.1, 1.25, 0.014, 0, 0.42, 0.13), [2, 4]), open(makeBox(0.014, 1.25, 0.12, 0, 0.42, 0.19), [0, 1, 2]), open(makeBox(0.1, 1.25, 0.014, 0, 0.42, 0.25), [2, 4])]);

/** Padded cover over the end of a run and both ends of a gate. */
function padGeo(): THREE.BufferGeometry {
  const parts: Array<[THREE.BufferGeometry, string]> = [[makeBox(0.46, 1.06, 0.34, 0, 0.55, 0.07), "#d8481a"]];
  for (const x of [-0.15, 0, 0.15]) parts.push([makeBox(0.07, 0.98, 0.02, x, 0.55, -0.1), "#ece9e2"]);
  return coloured(parts);
}

/** Energy-absorbing block, 1.4 m long, 1.2 m high and 0.94 m deep: bevelled front corners, two grooves, two straps. Its back is against the rails. */
function foamGeo(): THREE.BufferGeometry {
  const rows: Array<[h: number, inset: number]> = [[0, 0.02], [0.38, 0], [0.385, 0.04], [0.425, 0.04], [0.43, 0], [0.79, 0], [0.795, 0.04], [0.835, 0.04], [0.84, 0], [1.16, 0], [1.2, 0.05]];
  const ring = (inset: number, h: number) => { const x = 0.695 - inset, z = 0.47 - inset, c = 0.075; return [[x, h, -z + c], [x, h, 0.47], [-x, h, 0.47], [-x, h, -z + c], [-x + c, h, -z], [x - c, h, -z]]; };
  const shape = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  const wall = (from: number, to: number) => { const a = ring(rows[from][1], rows[from][0]), b = ring(rows[to][1], rows[to][0]); return shape([0, 2, 3, 4, 5].flatMap((k) => { const q = (k + 1) % 6; return [a[k], b[q], a[q], a[k], b[k], b[q]].flat(); })); };
  const top = ring(0.05, 1.2), quad = (x: number, y: number, z: number, w: number, l: number, flat: boolean) => new THREE.PlaneGeometry(w, l).rotateX(flat ? -Math.PI / 2 : 0).rotateY(flat ? 0 : Math.PI).translate(x, y, z);
  return coloured([
    ...rows.slice(1).map((_, i): [THREE.BufferGeometry, string] => [wall(i, i + 1), i % 4 === 0 || i > 8 ? "#ffffff" : "#4a4a4a"]), [shape([1, 2, 3, 4].flatMap((k) => [top[0], top[k], top[k + 1]].flat())), "#ffffff"],
    ...[-0.42, 0.42].flatMap((x): Array<[THREE.BufferGeometry, string]> => [[quad(x, 0.6, -0.476, 0.05, 1.16, false), "#2a2a2c"], [quad(x, 1.205, 0.02, 0.05, 0.86, true), "#2a2a2c"]]),
  ]);
}
const FOAM: Array<[string, string]> = [["#43474c", "#b3222a"], ["#43474c", "#c9cbca"], ["#24479a", "#d5d7d6"], ["#43474c", "#858b90"]];

// ---- Surfaces

/** Galvanised steel, or paint over it where the vertex colour's fourth number is 0. */
function railMaterial(map: THREE.Texture | null): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vColor.a;"); };
  mat.customProgramCacheKey = () => "rail";
  return mat;
}

/** Four beams of 4 m, two by two: rolling marks, dirt in the folds, bolts at the laps and black marks from tyres. */
function railTex(): THREE.CanvasTexture | null {
  return makeCanvasTex(2048, 512, (ctx) => {
    ctx.fillStyle = "#cfd2d3"; ctx.fillRect(0, 0, 2048, 512);
    const rand = (k: number) => hash(k, 77);
    for (let i = 0; i < 2600; i++) { ctx.fillStyle = i % 3 ? "rgba(48,52,56,.05)" : "rgba(255,255,255,.13)"; ctx.fillRect(rand(i) * 2048, rand(i + 0.5) * 512, 20 + rand(i + 0.2) * 260, 1 + rand(i + 0.7) * 2); }
    for (let i = 0; i < 1500; i++) { ctx.fillStyle = i % 2 ? "rgba(40,44,48,.07)" : "rgba(255,255,255,.12)"; ctx.fillRect(rand(i + 0.31) * 2048, rand(i + 0.83) * 512, 3 + rand(i) * 9, 2 + rand(i + 0.4) * 7); }
    for (let row = 0; row < 2; row++) {
      // Folds: the middle valley and both lips lie in the shade of the crests
      const g = ctx.createLinearGradient(0, row * 256, 0, row * 256 + 256), dark = (a: number) => `rgba(24,26,30,${a})`;
      for (const [p, a] of [[0, 0.5], [0.1, 0.2], [0.2, 0], [0.36, 0.1], [0.5, 0.4], [0.64, 0.1], [0.8, 0], [0.9, 0.16], [1, 0.4]]) g.addColorStop(p, dark(a));
      ctx.fillStyle = g; ctx.fillRect(0, row * 256, 2048, 256);
      for (let col = 0; col < 2; col++) {
        const x = col * 1024, y = row * 256, id = row * 2 + col;
        for (let i = 0; i < 5 + id; i++) { // rubber and scrapes on the crests, along the way the cars go
          const cy = y + (i % 2 ? 62 : 194) + rand(id * 31 + i) * 14 - 7, cx = x + 90 + rand(id * 17 + i + 0.3) * 640, len = 60 + rand(id * 7 + i + 0.6) * 230;
          for (let q = 0; q < 16; q++) { ctx.fillStyle = q % 6 ? `rgba(28,27,27,${0.05 + 0.1 * rand(q + i)})` : "rgba(250,250,246,.3)"; ctx.fillRect(cx + rand(q + i * 3) * len * 0.5, cy + rand(q * 5 + i) * 22 - 11, len * (0.3 + 0.5 * rand(q + 0.1)), 1 + rand(q + 0.8) * 2.4); }
        }
        ctx.fillStyle = "rgba(20,22,24,.75)"; ctx.fillRect(x, y, 5, 256); ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.fillRect(x + 1016, y, 4, 256);
        ctx.fillStyle = "rgba(30,30,32,.16)"; ctx.fillRect(x, y, 26, 256);
        for (const bx of [16, 1008]) for (const by of [40, 92, 164, 216]) bolt(ctx, x + bx, y + by, 7);
        for (const bx of [341, 683]) bolt(ctx, x + bx, y + 128, 9);
      }
    }
  }, true);
}
function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "rgba(20,20,22,.6)"; ctx.beginPath(); ctx.arc(x + 1.5, y + 3, r * 1.15, 0, 7); ctx.fill();
  ctx.fillStyle = "#8d9296"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.35, r * 0.4, 0, 7); ctx.fill();
}

/** Two cast blocks of 4 m side by side; from bottom to top: foot, slope, face, flat top, back. */
function concreteTex(): THREE.CanvasTexture | null {
  return makeCanvasTex(2048, 512, (ctx) => {
    const len = CONCRETE.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - CONCRETE[i - 1][0], p[1] - CONCRETE[i - 1][1]) : 0), 0), Y = (m: number) => 512 - (m / len) * 512, rand = (k: number) => hash(k, 99); // metres along the profile
    ctx.fillStyle = "#c4c1b9"; ctx.fillRect(0, 0, 2048, 512);
    for (let i = 0; i < 2400; i++) { const r = 1 + rand(i + 0.2) * (i % 9 ? 3 : 26); ctx.fillStyle = `rgba(${i % 2 ? "74,70,64" : "244,242,236"},${i % 9 ? 0.13 : 0.045})`; ctx.beginPath(); ctx.ellipse(rand(i) * 2048, rand(i + 0.6) * 512, r * 1.6, r, 0, 0, 7); ctx.fill(); }
    for (let i = 0; i < 90; i++) { // rain streaks from the top edge down
      const x = rand(i + 0.9) * 2048, w = 3 + rand(i) * 16, h = 40 + rand(i + 0.4) * 150, g = ctx.createLinearGradient(0, Y(1.17), 0, Y(1.17) + h);
      g.addColorStop(0, `rgba(62,58,52,${0.05 + 0.14 * rand(i + 0.7)})`); g.addColorStop(1, "rgba(62,58,52,0)"); ctx.fillStyle = g; ctx.fillRect(x, Y(1.17), w, h);
    }
    const low = ctx.createLinearGradient(0, Y(0.62), 0, Y(0)); low.addColorStop(0, "rgba(40,38,35,0)"); low.addColorStop(1, "rgba(40,38,35,.6)"); ctx.fillStyle = low; ctx.fillRect(0, Y(0.62), 2048, 512 - Y(0.62));
    ctx.fillStyle = "rgba(255,253,246,.22)"; ctx.fillRect(0, Y(1.62), 2048, Y(1.17) - Y(1.62));
    ctx.fillStyle = "rgba(255,253,246,.4)"; ctx.fillRect(0, Y(1.19), 2048, 4); ctx.fillStyle = "rgba(60,56,50,.3)"; ctx.fillRect(0, Y(0.425), 2048, 3);
    for (let b = 0; b < 2; b++) {
      const x = b * 1024;
      for (let i = 0; i < 5; i++) { const y = Y(0.5 + rand(b * 9 + i) * 0.4), l = 120 + rand(b * 5 + i) * 420, at = x + 60 + rand(b * 3 + i + 0.5) * 480; for (let q = 0; q < 9; q++) { ctx.fillStyle = `rgba(28,27,26,${0.05 + 0.07 * rand(q + i)})`; ctx.fillRect(at + rand(q + i * 2) * 80, y + rand(q * 3 + i) * 16, l * (0.4 + 0.6 * rand(q)), 1.5 + rand(q + 0.5) * 2.5); } }
      // Slots for the forklift, a bevel at both ends
      for (const sx of [250, 700]) { ctx.fillStyle = "rgba(20,18,16,.85)"; ctx.fillRect(x + sx, Y(0.2), 78, Y(0.09) - Y(0.2)); ctx.fillStyle = "rgba(255,250,240,.28)"; ctx.fillRect(x + sx, Y(0.09), 78, 3); }
      for (const [ex, c] of [[0, "rgba(44,42,38,.6)"], [1016, "rgba(44,42,38,.6)"], [8, "rgba(255,252,244,.35)"], [1011, "rgba(255,252,244,.35)"]] as const) { ctx.fillStyle = c; ctx.fillRect(x + ex, 0, c.startsWith("rgba(255") ? 5 : 8, 512); }
      for (const cx of [330, 694]) { ctx.fillStyle = "rgba(50,46,42,.7)"; ctx.beginPath(); ctx.arc(x + cx, Y(1.4), 9, 0, 7); ctx.fill(); }
    }
  }, true);
}

/** Wire mesh and four steel cables. Coverage is averaged over the pixel, so up close it is wire and far away a veil, with nothing in between that could shimmer. */
function netMaterial(): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.55, metalness: 0.35 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vNet;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvNet = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
      varying vec2 vNet;
      float filled(float x, float t) { return floor(x) * t + min(fract(x), t); }
      float cover(float x, float t) { float w = max(fwidth(x), 1e-4); return (filled(x + 0.5 * (w + t), t) - filled(x + 0.5 * (t - w), t)) / w; }`)
      .replace("#include <color_fragment>", /* glsl */ `
        // Round wires keep their width when the net is seen along its length: it closes up, but never so far that the city behind it disappears
        float facing = max(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.1), thick = 0.066 * min(sqrt(0.5 + 0.5 / (facing * facing)), 3.6);
        float a = cover((vNet.x + vNet.y) / 0.08, thick), b = cover((vNet.x - vNet.y) / 0.08, thick), mesh = 1.0 - (1.0 - a) * (1.0 - b), rope = cover((vNet.y - 0.36) / 0.8, 0.02);
        diffuseColor = vec4(mix(vec3(0.33, 0.34, 0.35), vec3(0.16, 0.165, 0.17), rope / max(rope + mesh, 1e-3)), 1.0 - (1.0 - mesh) * (1.0 - rope));`);
  };
  mat.customProgramCacheKey = () => "catch-net";
  return mat;
}

// ---- Panels. Our own names only: no real sponsor marks.

type Mark = "slip" | "moon" | "wave" | "wall" | "globe" | "pair" | "radio";
interface Design { name: string; line: string; bg: string; fg: string; accent: string; mark: Mark; serif?: boolean }
const DESIGNS: Design[] = [
  { name: "SLIPSTREAM", line: "EVERY LAP SINCE 1950", bg: "#c8141c", fg: "#ffffff", accent: "#7d0b11", mark: "slip" },
  { name: "SLIPSTREAM", line: "EVERY LAP SINCE 1950", bg: "#15171b", fg: "#ffffff", accent: "#e10600", mark: "slip" },
  { name: "ERA COMPARE", line: "THEN AND NOW", bg: "#2a2d33", fg: "#f1efe9", accent: "#e8832a", mark: "pair" },
  { name: "NIGHT FLIGHT", line: "THE LAP IN 3D", bg: "#101f49", fg: "#ffffff", accent: "#5fb4f0", mark: "moon" },
  { name: "WORLD ATLAS", line: "EVERY CIRCUIT", bg: "#173fa6", fg: "#ffffff", accent: "#f4c62c", mark: "globe" },
  { name: "PIT WALL", line: "LIVE TIMING", bg: "#0f3a31", fg: "#efe6cf", accent: "#c9a65a", mark: "wall", serif: true },
  { name: "TELEMETRY LAB", line: "SPEED  BRAKE  GEAR", bg: "#0d5a5e", fg: "#ffffff", accent: "#7fe0d0", mark: "wave" },
  { name: "RACE RADIO", line: "HEARD ON TRACK", bg: "#d9581c", fg: "#ffffff", accent: "#ffffff", mark: "radio" },
  { name: "SLIPSTREAM", line: "EVERY LAP SINCE 1950", bg: "#eeeeea", fg: "#c8141c", accent: "#c8141c", mark: "slip" },
  { name: "TELEMETRY LAB", line: "SPEED  BRAKE  GEAR", bg: "#e9ebec", fg: "#15212e", accent: "#0f8a80", mark: "wave" },
];

function paintMark(ctx: CanvasRenderingContext2D, mark: Mark, x: number, y: number, r: number, fg: string, accent: string) {
  ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.lineWidth = 0.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = accent; ctx.fillStyle = accent;
  const line = (...p: number[]) => { ctx.beginPath(); for (let i = 0; i < p.length; i += 2) if (i) ctx.lineTo(p[i], p[i + 1]); else ctx.moveTo(p[i], p[i + 1]); };
  const ring = (cx: number, cy: number, rr: number, a = 0, b = 6.3) => { ctx.beginPath(); ctx.arc(cx, cy, rr, a, b); };
  if (mark === "slip") [[-0.55, 0.95, -0.7], [-0.95, 0.75, -0.1], [-0.6, 0.5, 0.5]].forEach(([a, b, h], i) => { ctx.fillStyle = i === 1 ? fg : accent === fg ? fg : accent; line(a + 0.12, h, b + 0.12, h, b - 0.03, h + 0.36, a - 0.03, h + 0.36); ctx.closePath(); ctx.fill(); });
  else if (mark === "moon") { ctx.beginPath(); ctx.arc(0, 0, 0.95, 0.6, 5.0); ctx.arc(0.42, -0.28, 0.78, 4.35, 1.05, true); ctx.closePath(); ctx.fill(); ctx.fillStyle = fg; line(0.02, 0.18, 1.05, -0.62, 0.62, 0.45, 0.4, 0.12); ctx.closePath(); ctx.fill(); }
  else if (mark === "wave") { line(-1, 0.25, -0.6, 0.25, -0.3, -0.8, 0.1, 0.8, 0.4, -0.3, 0.6, 0.05, 1, 0.05); ctx.stroke(); }
  else if (mark === "wall") for (const [a, h, w] of [[-0.9, -0.75, 0.8], [0.02, -0.75, 0.88], [-0.9, -0.2, 0.45], [-0.33, -0.2, 0.8], [0.59, -0.2, 0.31], [-0.9, 0.35, 0.8], [0.02, 0.35, 0.88]]) ctx.fillRect(a, h, w, 0.43);
  else if (mark === "globe") { ring(0, 0, 0.9); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, 0, 0.4, 0.9, 0, 0, 7); ctx.stroke(); line(-0.88, 0, 0.88, 0); ctx.stroke(); }
  else if (mark === "pair") { ctx.fillStyle = fg; ring(-0.36, 0, 0.62); ctx.fill(); ctx.fillStyle = accent; ring(0.36, 0, 0.62); ctx.fill(); }
  else { ring(-0.6, 0, 0.22); ctx.fill(); for (const rr of [0.62, 1.05, 1.48]) { ring(-0.6, 0, rr, -0.72, 0.72); ctx.stroke(); } }
  ctx.restore();
}

/** One panel in a w x h box: mark and name, or (`second`) the turned-round colours with the line below the name. */
function paintPanel(ctx: CanvasRenderingContext2D, d: Design, w: number, h: number, second = false) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = d.bg; ctx.fillRect(0, 0, w, h);
  if (second) { ctx.fillStyle = d.accent; ctx.globalAlpha = 0.16; for (let x = -h; x < w; x += h * 0.9) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.lineTo(x + h * 1.3, 0); ctx.lineTo(x + h * 0.3, h); ctx.fill(); } ctx.globalAlpha = 1; }
  ctx.fillStyle = d.accent; ctx.fillRect(0, h * 0.91, w, h * 0.09);
  const size = h * (second ? 0.46 : 0.66), y = h * (second ? 0.36 : 0.48);
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = d.fg; ctx.font = d.serif ? `700 ${size}px Georgia, 'Times New Roman', serif` : `800 ${size}px Geist, 'Helvetica Neue', Arial, sans-serif`;
  const text = ctx.measureText(d.name).width, icon = h * 0.54, room = w * 0.9, k = Math.min(1, (room - icon * 1.7) / text), x = (w - text * k - icon * 1.6) / 2;
  paintMark(ctx, d.mark, x + icon * 0.55, h * 0.46, icon * 0.58, d.fg, d.accent);
  ctx.translate(x + icon * 1.6, y); if (d.mark === "slip") ctx.transform(1, 0, -0.18, 1, 0, 0); ctx.scale(k, 1); ctx.fillText(d.name, 0, 0);
  if (second) { ctx.scale(1 / k, 1); ctx.font = `600 ${h * 0.17}px Geist, Arial, sans-serif`; ctx.globalAlpha = 0.85; ctx.fillText(d.line, 2, h * 0.34); }
  ctx.restore();
}

/** One row per design, two panels of 6.4 x 1 m each. */
function panelTex(): THREE.CanvasTexture | null {
  const tex = makeCanvasTex(2048, DESIGNS.length * 192, (ctx) => DESIGNS.forEach((d, row) => {
    for (const second of [false, true]) {
      ctx.save(); ctx.translate(second ? 1024 : 0, row * 192); ctx.scale(1024 / 1229, 1); paintPanel(ctx, d, 1229, 192, second); ctx.restore();
      ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(second ? 1024 : 0, row * 192, 3, 192);
    }
    const dirt = ctx.createLinearGradient(0, row * 192 + 120, 0, row * 192 + 192); dirt.addColorStop(0, "rgba(40,36,32,0)"); dirt.addColorStop(1, "rgba(40,36,32,.22)"); ctx.fillStyle = dirt; ctx.fillRect(0, row * 192 + 120, 2048, 72);
  }));
  if (tex) tex.anisotropy = 16;
  return tex;
}

/** Eight 5 m boards side by side, for stands, pit buildings and bridges. */
export function makeHoardingTex(): THREE.CanvasTexture | null {
  return makeCanvasTex(4096, 128, (ctx) => [0, 9, 3, 8, 5, 4, 1, 2].forEach((row, i) => {
    ctx.save(); ctx.translate(i * 512, 0); paintPanel(ctx, DESIGNS[row], 512, 128); ctx.restore();
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(i * 512, 0, 3, 128);
  }), true);
}
