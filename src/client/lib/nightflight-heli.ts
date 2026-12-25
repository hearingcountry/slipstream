import * as THREE from "three";
import { HELI_CAM, type BuiltCircuit3D } from "./nightflight-types";
import { clamp, sampleFrame } from "./nightflight-scene-builders";

// ============================================================================
// Line of sight of the helicopter camera. In a real town the houses stay as tall as they are, so the helicopter has to
// look for its way: it climbs, or changes sides, where a roof would come between it and the car.
// ============================================================================

const { lerp } = THREE.MathUtils;
export interface HeliOffset { back: number; up: number; right: number }
const STEP = 6, CELL = 4, key = (x: number, z: number) => Math.round(x / CELL) * 65536 + Math.round(z / CELL);

interface Look { pos: [number, number, number]; ahead: [number, number, number]; tx: number; tz: number; rx: number; rz: number; free: boolean }
/** Every few metres of the lap: the car, the road just ahead, and the directions of the camera, which trail those of the car as on screen. */
function looks(circuit: BuiltCircuit3D, follow: number): Look[] {
  const len = circuit.totalLengthM, n = Math.round(len / STEP), out: Look[] = [], [tIn, tOut] = circuit.tunnel ?? [2, 2];
  let tx = 0, tz = 0, rx = 0, rz = 0;
  for (let i = -30; i < n; i++) {
    const u = ((i / n) % 1 + 1) % 1, f = sampleFrame(circuit.frames, u), k = i === -30 ? 1 : 1 - Math.exp((-follow * STEP) / Math.max(12, f.speedHintKph / 3.6));
    tx = lerp(tx, f.tangent[0], k); tz = lerp(tz, f.tangent[2], k); rx = lerp(rx, f.right[0], k); rz = lerp(rz, f.right[2], k);
    // Under a roof the picture comes from the chase camera
    if (i >= 0) out.push({ pos: f.pos, ahead: sampleFrame(circuit.frames, (u + 14 / len) % 1).pos, tx, tz, rx, rz, free: u > tIn && u < tOut + 10 / len });
  }
  return out;
}
/** Walks the line from a point near the car up to the camera. */
function along(l: Look, o: HeliOffset, at: readonly [number, number, number], visit: (x: number, y: number, z: number) => boolean): boolean {
  const cx = l.pos[0] - l.tx * o.back + l.rx * o.right, cy = l.pos[1] + o.up, cz = l.pos[2] - l.tz * o.back + l.rz * o.right;
  for (let t = 0.08; t <= 1.05; t += 0.05) if (!visit(lerp(at[0], cx, t), lerp(at[1] + 0.8, cy, t), lerp(at[2], cz, t))) return false;
  return true;
}

/** For planting: how high something may grow at a spot before it hides the car from the usual helicopter position. */
export function sightCeiling(circuit: BuiltCircuit3D): (x: number, z: number) => number {
  const low = new Map<number, number>();
  for (const l of [...looks(circuit, HELI_CAM.follow), ...looks(circuit, 1e3)]) if (!l.free) for (const at of [l.pos, l.ahead]) along(l, HELI_CAM, at, (x, y, z) => {
    for (const a of [-CELL, 0, CELL]) for (const b of [-CELL, 0, CELL]) { const k = key(x + a, z + b); if (y < (low.get(k) ?? Infinity)) low.set(k, y); }
    return true;
  });
  return (x, z) => low.get(key(x, z)) ?? Infinity;
}

const LEVELS = [25, 31, 38, 46, 56, 68], SIDES = [15, 7, 0, -7, -15];
const PLACES: HeliOffset[] = LEVELS.flatMap((up) => SIDES.map((right) => ({ up, right, back: HELI_CAM.back - (up - HELI_CAM.up) * 0.45 })));

/** Path of the helicopter over the lap past everything solid below `root`. */
export function planHelicopter(circuit: BuiltCircuit3D, root: THREE.Object3D): (progress: number) => HeliOffset {
  const lap = looks(circuit, HELI_CAM.follow), jump = looks(circuit, 1e3) /* right after a jump in time nothing trails yet */, n = lap.length, REACH = 72;
  // Heights of roofs, slopes and trees on a grid round the road
  const x0 = Math.min(...lap.map((l) => l.pos[0])) - REACH - CELL, z0 = Math.min(...lap.map((l) => l.pos[2])) - REACH - CELL;
  const wide = Math.ceil((Math.max(...lap.map((l) => l.pos[0])) + REACH + CELL - x0) / CELL) + 1, deep = Math.ceil((Math.max(...lap.map((l) => l.pos[2])) + REACH + CELL - z0) / CELL) + 1;
  const x1 = x0 + wide * CELL, z1 = z0 + deep * CELL;
  const top = new Float32Array(wide * deep).fill(Infinity); // Infinity: too far from the road to matter
  for (const l of lap) for (let a = -REACH; a <= REACH; a += CELL) for (let b = -REACH; b <= REACH; b += CELL) top[Math.round((l.pos[2] + b - z0) / CELL) * wide + Math.round((l.pos[0] + a - x0) / CELL)] = -Infinity;
  const cell = (x: number, z: number) => { const i = Math.round((x - x0) / CELL), j = Math.round((z - z0) / CELL); return i < 0 || j < 0 || i >= wide || j >= deep ? -1 : j * wide + i; };
  const mark = (x: number, y: number, z: number) => { const k = cell(x, z); if (k >= 0 && y > top[k]) top[k] = y; };
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4(), one = new THREE.Matrix4(), ball = new THREE.Sphere(), box = new THREE.Box3(new THREE.Vector3(x0, -1e4, z0), new THREE.Vector3(x1, 1e4, z1));
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || (o instanceof THREE.InstancedMesh && (o.count > 60 || o.count * o.geometry.attributes.position.count > 1e5)) || o.name === "Water") return;
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material, geo = o.geometry as THREE.BufferGeometry, pos = geo.attributes.position, index = geo.index;
    if (!pos || mat.transparent || (geo as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const at = new Float32Array(pos.count * 3), v = new THREE.Vector3();
    for (let c = 0; c < (o instanceof THREE.InstancedMesh ? o.count : 1); c++) {
      m.copy(o.matrixWorld); if (o instanceof THREE.InstancedMesh) { o.getMatrixAt(c, one); m.multiply(one); }
      if (!box.intersectsSphere(ball.copy(geo.boundingSphere!).applyMatrix4(m))) continue;
      for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(m).toArray(at, i * 3);
      for (let t = 0, count = index ? index.count : pos.count; t < count; t += 3) {
        const a = (index ? index.getX(t) : t) * 3, b = (index ? index.getX(t + 1) : t + 1) * 3, d = (index ? index.getX(t + 2) : t + 2) * 3;
        if ((at[a] < x0 && at[b] < x0 && at[d] < x0) || (at[a] > x1 && at[b] > x1 && at[d] > x1) || (at[a + 2] < z0 && at[b + 2] < z0 && at[d + 2] < z0) || (at[a + 2] > z1 && at[b + 2] > z1 && at[d + 2] > z1)) continue;
        const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], wx = at[d] - at[a], wy = at[d + 1] - at[a + 1], wz = at[d + 2] - at[a + 2];
        const steps = Math.min(40, Math.ceil(Math.max(Math.abs(ux), Math.abs(uz), Math.abs(wx), Math.abs(wz), Math.abs(ux - wx), Math.abs(uz - wz)) / 3));
        for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) { const u = steps ? i / steps : 0, w = steps ? j / steps : 0; mark(at[a] + ux * u + wx * w, at[a + 1] + uy * u + wy * w, at[a + 2] + uz * u + wz * w); }
      }
    }
  });
  const open = (x: number, y: number, z: number) => { const k = cell(x, z); return k < 0 || top[k] === Infinity || y > top[k] + 1.2; };
  // Cheapest way round the lap: a hidden car costs most, then height, then being on the unusual side, then moving about
  const cost = lap.map((l, i) => PLACES.map((o) => (l.free ? 0 : (along(l, o, l.pos, open) ? 0 : 60) + (along(l, o, l.ahead, open) ? 0 : 14) + (along(jump[i], o, l.pos, open) ? 0 : 20)) + (o.up - HELI_CAM.up) / 9 + Math.abs(o.right - HELI_CAM.right) / 24));
  const move = PLACES.map((a) => PLACES.map((b) => Math.abs(a.up - b.up) / 2.4 + Math.abs(a.right - b.right) / 3));
  let sum = new Float64Array(PLACES.length);
  const from: Uint8Array[] = [];
  // Twice round, so that the end of the lap meets its beginning
  for (let i = 0; i < n * 2; i++) {
    const next = new Float64Array(PLACES.length), back = new Uint8Array(PLACES.length);
    for (let b = 0; b < PLACES.length; b++) {
      let best = Infinity;
      for (let a = 0; a < PLACES.length; a++) { const c = sum[a] + move[a][b]; if (c < best) { best = c; back[b] = a; } }
      next[b] = best + cost[i % n][b];
    }
    sum = next; from.push(back);
  }
  const way: HeliOffset[] = new Array(n);
  for (let i = n * 2 - 1, at = sum.indexOf(Math.min(...sum)); i >= 0; i--) { if (i < n + n / 2 && i >= n / 2) way[i % n] = PLACES[at]; at = from[i][at]; }
  const even = way.map((_, i) => { const o = { back: 0, up: 0, right: 0 }; for (let d = -5; d <= 5; d++) { const q = way[(i + d + n) % n]; o.back += q.back / 11; o.up += q.up / 11; o.right += q.right / 11; } return o; });
  return (progress) => {
    const v = clamp(progress, 0, 1) * n, a = even[Math.floor(v) % n], b = even[(Math.floor(v) + 1) % n], t = v % 1;
    return { back: lerp(a.back, b.back, t), up: lerp(a.up, b.up, t), right: lerp(a.right, b.right, t) };
  };
}
