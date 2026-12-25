import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { TracksideSide } from "./nightflight-scene-builders";
import { clamp } from "./nightflight-scene-builders";
import { smooth } from "./nightflight-noise";

// ============================================================================
// Real towns. A map file (public/3d/<circuit>.bin, made by scripts/circuit-3d.mjs) holds houses, streets, trees and the
// centre line of the road in metres, x east and z south. Here that map is laid on the lap that is open: every season and
// every timing feed has its own origin, turn and drift.
// ============================================================================

export interface CityMap {
  /** The licences ask for it: the first line stands on screen, all of them in its tooltip. */
  credit: string[];
  /** x, y, z, width of the road every `step` metres, closed. */
  line: number[]; step: number; length: number; tunnel?: [number, number];
  centre: [x: number, z: number];
  /** Ground height, storeys, facade 0-5, metres to the road, outline, [ground, top, storeys] where surveyed, [x, z, wide, deep, turn, s, distance] of the largest rectangle on the roof. */
  buildings: Array<[number, number, number, number, number[], [number, number, number] | 0, number[] | 0]>;
  /** Simple houses further out: ground, top, storeys, outline. */
  blocks?: Array<[number, number, number, number[]]>;
  /** Tree tops from the air: x, y, z, lightness. */
  groves?: number[];
  trees?: number[]; shore?: number[]; piers?: number[][]; roads?: Array<[width: number, points: number[]]>;
  land?: { p: number[]; c: number[]; i: number[] };
  photos?: Array<{ file: string; box: [west: number, north: number, east: number, south: number] }>;
  oldTown?: (x: number, z: number, y: number) => boolean;
}

const maps = new Map<string, CityMap>();
export async function loadMap(id: string): Promise<CityMap> {
  const known = maps.get(id);
  if (known) return known;
  const res = await fetch(`/3d/${id}.bin`);
  if (!res.ok || !res.body) throw new Error(`map of ${id}: HTTP ${res.status}`);
  const map = (await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json()) as CityMap;
  maps.set(id, map);
  return map;
}
export const mapOf = (id: string) => maps.get(id);

/** Turn, scale and shift of the map, plus the small rest that the road needs so that both centre lines meet. All in map metres. */
export interface MapFit {
  matrix: THREE.Matrix4; inverse: THREE.Matrix4; turn: number;
  /** Mean and largest distance between both centre lines after the turn and the shift, in metres. */
  error: [mean: number, worst: number];
  /** Moves a point of the map: with the road, and out of the way of its barriers. `false` = it lies on the road itself. */
  move: (p: THREE.Vector3, clear?: boolean) => boolean;
  /** Metres to the nearest barrier, negative on the road, Infinity far away. */
  room: (x: number, z: number) => number;
  /** True inside the barriers, up to the height that cars and cameras need. */
  inWay: (x: number, y: number, z: number) => boolean;
}

export function fitMap(circuit: BuiltCircuit3D, map: CityMap, fine: BuiltCircuit3D, sides: [TracksideSide, TracksideSide]): MapFit {
  const M = map.line.length / 4, K = 360, wrap = (i: number, n: number) => ((i % n) + n) % n;
  const mine = Array.from({ length: K }, (_, i) => circuit.frames[Math.floor((i / K) * circuit.frames.length)].pos);
  const theirs = Array.from({ length: K }, (_, i) => { const k = Math.floor((i / K) * M) * 4; return [map.line[k], map.line[k + 1], map.line[k + 2]]; });
  /** Least squares over pairs: map point a[i] belongs to our point b[pair(i)]. */
  const solve = (pair: (i: number) => number) => {
    let ax = 0, az = 0, bx = 0, bz = 0;
    for (let i = 0; i < K; i++) { const p = theirs[i], q = mine[pair(i)]; ax += p[0] / K; az += p[2] / K; bx += q[0] / K; bz += q[2] / K; }
    let re = 0, im = 0, norm = 0;
    for (let i = 0; i < K; i++) { const p = theirs[i], q = mine[pair(i)], x = p[0] - ax, z = p[2] - az, u = q[0] - bx, v = q[2] - bz; re += x * u + z * v; im += x * v - z * u; norm += x * x + z * z; }
    re /= norm; im /= norm;
    return { re, im, tx: bx - ax * re + az * im, tz: bz - ax * im - az * re };
  };
  const cost = (t: ReturnType<typeof solve>, pair: (i: number) => number) => theirs.reduce((s, p, i) => { const q = mine[pair(i)]; return s + (p[0] * t.re - p[2] * t.im + t.tx - q[0]) ** 2 + (p[0] * t.im + p[2] * t.re + t.tz - q[2]) ** 2; }, 0);
  // The line of the map may start anywhere and run either way round
  let best = solve((i) => i), least = Infinity;
  for (const way of [1, -1]) for (let from = 0; from < K; from += 6) {
    const pair = (i: number) => wrap(i * way + from, K), t = solve(pair), c = cost(t, pair);
    if (c < least) { least = c; best = t; }
  }
  const nearest = new Int32Array(K);
  for (let round = 0; round < 40; round++) {
    theirs.forEach((p, i) => {
      const x = p[0] * best.re - p[2] * best.im + best.tx, z = p[0] * best.im + p[2] * best.re + best.tz;
      let d = Infinity;
      mine.forEach((q, j) => { const e = (q[0] - x) ** 2 + (q[2] - z) ** 2; if (e < d) { d = e; nearest[i] = j; } });
    });
    best = solve((i) => nearest[i]);
  }
  const scale = Math.hypot(best.re, best.im), turn = Math.atan2(best.im, best.re);
  const lift = map.land ? theirs.map((p, i) => mine[nearest[i]][1] - p[1] * scale).sort((a, b) => a - b)[K >> 1] : 0;
  // three.js turns the other way round y than from x to z
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(best.tx, lift, best.tz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn), new THREE.Vector3(scale, scale, scale)), inverse = matrix.clone().invert();

  // --- Our road in map metres
  const N = fine.frames.length, P = new Float32Array(N * 3), R = new Float32Array(N * 2), v = new THREE.Vector3(), c = Math.cos(turn), s = Math.sin(turn);
  fine.frames.forEach((f, i) => { v.set(...f.pos).applyMatrix4(inverse).toArray(P, i * 3); const l = Math.hypot(f.right[0], f.right[2]) || 1; R[i * 2] = (f.right[0] * c + f.right[2] * s) / l; R[i * 2 + 1] = (f.right[2] * c - f.right[0] * s) / l; });
  const wall = sides.map((side) => Float32Array.from(side.wall, (w) => w / scale));
  // Rest: from the map's line to ours, at each of our frames
  const rest = new Float32Array(N * 3);
  let sum = 0, worst = 0;
  for (let i = 0; i < N; i++) {
    const x = P[i * 3], z = P[i * 3 + 2];
    let d = Infinity, at = [0, 0, 0];
    for (let k = 0; k < M; k++) {
      const a = k * 4, b = ((k + 1) % M) * 4, dx = map.line[b] - map.line[a], dz = map.line[b + 2] - map.line[a + 2], t = clamp(((x - map.line[a]) * dx + (z - map.line[a + 2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const px = map.line[a] + dx * t, pz = map.line[a + 2] + dz * t, e = (px - x) ** 2 + (pz - z) ** 2;
      if (e < d) { d = e; at = [px, map.line[a + 1] + (map.line[b + 1] - map.line[a + 1]) * t, pz]; }
    }
    rest.set([x - at[0], map.land ? P[i * 3 + 1] - at[1] : 0, z - at[2]], i * 3);
    sum += Math.sqrt(d); worst = Math.max(worst, Math.sqrt(d));
  }
  // --- Both on an 8 m grid round the road: the smoothed rest, and which frame is nearest
  const CELL = 8, REACH = 96, key = (i: number, j: number) => i * 65536 + j, grid = new Map<number, [near: number, dist: number, dx: number, dy: number, dz: number]>(), span = REACH / CELL;
  for (let i = 0; i < N; i += 4) {
    const ci = Math.round(P[i * 3] / CELL), cj = Math.round(P[i * 3 + 2] / CELL);
    for (let a = -span; a <= span; a++) for (let b = -span; b <= span; b++) {
      const d = Math.hypot((ci + a) * CELL - P[i * 3], (cj + b) * CELL - P[i * 3 + 2]), k = key(ci + a, cj + b), known = grid.get(k);
      if (d < REACH && (!known || d < known[1])) grid.set(k, [i, d, 0, 0, 0]);
    }
  }
  for (const [k, cell] of grid) {
    const j = ((k + 32768) & 65535) - 32768, x = ((k - j) / 65536) * CELL, z = j * CELL;
    let w = 0;
    for (let i = 0; i < N; i += 9) { const d2 = (P[i * 3] - x) ** 2 + (P[i * 3 + 2] - z) ** 2, q = 1 / (d2 + 60) ** 2; w += q; for (let a = 0; a < 3; a++) cell[2 + a] += rest[i * 3 + a] * q; }
    const fade = smooth(REACH - 12, 30, cell[1]) / w;
    for (let a = 2; a < 5; a++) cell[a] *= fade;
  }
  /** Signed metres from the centre line and the frame it belongs to. */
  const beside = (x: number, z: number): { lat: number; i: number } | null => {
    const cell = grid.get(key(Math.round(x / CELL), Math.round(z / CELL)));
    if (!cell || cell[1] > 46) return null;
    let d = Infinity, i = cell[0];
    for (let j = cell[0] - 12, q = 0; q < 25; q++, j++) { const k = j < 0 ? j + N : j >= N ? j - N : j, u = P[k * 3] - x, w = P[k * 3 + 2] - z, e = u * u + w * w; if (e < d) { d = e; i = k; } }
    const lat = (x - P[i * 3]) * R[i * 2] + (z - P[i * 3 + 2]) * R[i * 2 + 1];
    return { lat: Math.sign(lat || 1) * Math.sqrt(d), i };
  };
  const room = (x: number, z: number) => { const b = beside(x, z); return b ? Math.abs(b.lat) - wall[b.lat < 0 ? 0 : 1][b.i] : Infinity; };
  const legs = new Map<number, number[]>();
  for (let i = 0; i < N; i++) {
    const ci = Math.round(P[i * 3] / CELL), cj = Math.round(P[i * 3 + 2] / CELL);
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const k = key(ci + a, cj + b), list = legs.get(k); if (list) list.push(i); else legs.set(k, [i]); }
  }
  const IN = 8, OUT = 2, EDGE = 0.8;
  return {
    matrix, inverse, turn, error: [sum / N, worst], room,
    // Two legs of a hairpin lie side by side at different heights: every one of them counts
    inWay: (x, y, z) => (legs.get(key(Math.round(x / CELL), Math.round(z / CELL))) ?? []).some((i) => {
      const dx = x - P[i * 3], dz = z - P[i * 3 + 2], lat = dx * R[i * 2] + dz * R[i * 2 + 1], along2 = dx * dx + dz * dz - lat * lat, h = y - P[i * 3 + 1];
      return along2 < 9 && Math.abs(lat) - wall[lat < 0 ? 0 : 1][i] < -0.9 && h > -0.3 && h < 5.2;
    }),
    move: (p, clear = true) => {
      const u = p.x / CELL, w = p.z / CELL, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
      const q = [grid.get(key(i, j)), grid.get(key(i + 1, j)), grid.get(key(i, j + 1)), grid.get(key(i + 1, j + 1))];
      if (!q[0] && !q[1] && !q[2] && !q[3]) return true;
      const mix = (n: number) => ((q[0]?.[n] ?? 0) * (1 - a) + (q[1]?.[n] ?? 0) * a) * (1 - b) + ((q[2]?.[n] ?? 0) * (1 - a) + (q[3]?.[n] ?? 0) * a) * b;
      p.x += mix(2); p.y += mix(3); p.z += mix(4);
      const at = clear ? beside(p.x, p.z) : null;
      if (!at) return true;
      const side = at.lat < 0 ? 0 : 1, over = Math.abs(at.lat) - wall[side][at.i], h = p.y - P[at.i * 3 + 1];
      // Deep below or high above the road nothing is in the way
      if (over > OUT || (h < -6 && over > 0)) return true;
      const out = (EDGE + ((OUT - EDGE) * Math.max(0, over + IN)) / (OUT + IN) - over) * (side ? 1 : -1);
      p.x += R[at.i * 2] * out; p.z += R[at.i * 2 + 1] * out;
      return over > -IN;
    },
  };
}

/** Drops the triangles that lie on the road, or cut across it between two corners that do not. */
export function clearRoad(geo: THREE.BufferGeometry, fit: MapFit, onRoad?: Uint8Array): void {
  const { array, count } = geo.attributes.position, index = geo.index, total = index ? index.count : count, keep: number[] = [];
  const at = (i: number, k: number) => array[i * 3 + k], close = Uint8Array.from({ length: count }, (_, i) => (fit.room(at(i, 0), at(i, 2)) < 4 ? 1 : 0));
  const cuts = (a: number, b: number, c: number) => [[1, 1, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1]].some(([u, v, w]) => { const [x, y, z] = [0, 1, 2].map((k) => (at(a, k) * u + at(b, k) * v + at(c, k) * w) / (u + v + w)); return fit.inWay(x, y, z); });
  for (let t = 0; t < total; t += 3) {
    const [a, b, c] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
    if (!(onRoad && (onRoad[a] || onRoad[b] || onRoad[c])) && !((close[a] || close[b] || close[c]) && cuts(a, b, c))) keep.push(a, b, c);
  }
  if (keep.length < total) geo.setIndex(keep);
}

/** Bakes the rest of the fit into everything below `root`, whose own matrix is the fit itself. Triangles on the road disappear. */
export function layOnRoad(root: THREE.Object3D, fit: MapFit): void {
  root.updateMatrixWorld(true);
  const base = root.matrixWorld.clone().invert(), local = new THREE.Matrix4(), p = new THREE.Vector3(), done = new Map<THREE.BufferGeometry, number>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    local.multiplyMatrices(base, o.matrixWorld);
    if (done.has(o.geometry)) o.geometry = o.geometry.clone();
    done.set(o.geometry, 1);
    const geo = o.geometry as THREE.BufferGeometry, pos = geo.attributes.position, onRoad = new Uint8Array(pos.count), still = local.equals(IDENTITY);
    if (!still) { geo.applyMatrix4(local); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); o.matrixAutoUpdate = true; }
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); if (!fit.move(p, !o.userData.standing)) onRoad[i] = 1; pos.setXYZ(i, p.x, p.y, p.z); }
    clearRoad(geo, fit, onRoad);
    geo.computeBoundingSphere();
  });
  // Every mesh now carries map metres itself, so the groups between them and the root must stand still
  root.traverse((o) => { if (o !== root && !(o instanceof THREE.Mesh)) { o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); } });
  root.updateMatrixWorld(true);
}
const IDENTITY = new THREE.Matrix4();
