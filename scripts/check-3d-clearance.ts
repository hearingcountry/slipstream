// Self-check: nothing may lie on the road or between the road and its barriers, on the laps kept in fixtures/track-lines.json.
// Other laps: pass files that hold a built circuit as { circuitId, circuit }.
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import * as THREE from "three";
import { bankRise, buildTrackMeshes, computeTrackside, densifyCircuit } from "../src/client/lib/nightflight-scene-builders";
import { buildNightEnvironment, loadScenery, sceneryFor } from "../src/client/lib/nightflight-scenery";
import { buildNightFlightData } from "../src/client/lib/nightflight-track";
import type { BuiltCircuit3D } from "../src/client/lib/nightflight-types";

(globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
// Canvases are painted on nothing: only the shapes matter here
const pen: unknown = new Proxy(() => pen, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as { document?: unknown }).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }), createElementNS: () => ({}) };
THREE.TextureLoader.prototype.load = (() => new THREE.Texture()) as never;
// The maps of real towns come from the public folder
globalThis.fetch = (async (url: string) => new Response(readFileSync(new URL(`../public${url}`, import.meta.url)))) as never;

const CELL = 8, LOW = 0.07, HIGH = 4.6; // kerbs stand 5.6 cm proud; cars and cameras need 4.6 m
interface Spot { x: number; y: number; z: number; s: number; lat: number; road: boolean }
interface Fault { what: string; road: number; verge: number; worst: number; at: string; lat: number }

function assertSurfaceJoins(track: THREE.Group, env: THREE.Group, circuitId: string): void {
  const meshesFor = (group: THREE.Group, material: string) => {
    const meshes: THREE.Mesh<THREE.BufferGeometry>[] = [];
    group.traverse((o) => {
      if (o instanceof THREE.Mesh && !Array.isArray(o.material) && o.material.customProgramCacheKey() === material) meshes.push(o);
    });
    return meshes;
  };
  const [asphalt] = meshesFor(track, "asphalt"), verges = meshesFor(track, "verge"), [bank] = meshesFor(env, "bank");
  assert(asphalt && verges.length === 2 && bank, `${circuitId}: missing road surface or terrain bank`);
  const road = asphalt.geometry.attributes.position, terrain = bank.geometry.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [side, mesh] of verges.entries()) {
    const verge = mesh.geometry.attributes.position;
    for (let row = 0; row < road.count / 2; row++) {
      a.fromBufferAttribute(road, row * 2 + side);
      b.fromBufferAttribute(verge, row * 2 + 1 - side);
      assert(a.distanceTo(b) < 0.001, `${circuitId}: gap between asphalt and verge at row ${row}, side ${side}`);
      const j = Math.floor(row / 2) * 4 + side * 2;
      a.fromBufferAttribute(terrain, j);
      if (row % 2) a.lerp(b.fromBufferAttribute(terrain, j + 4), 0.5);
      b.fromBufferAttribute(verge, row * 2 + side);
      assert(a.distanceTo(b) < 0.001, `${circuitId}: gap between verge and terrain bank at row ${row}, side ${side}`);
    }
  }
}

export function clearanceFaults(circuit: BuiltCircuit3D, circuitId: string): Fault[] {
  const sc = sceneryFor(circuitId), track = buildTrackMeshes(circuit, sc), env = buildNightEnvironment(circuit, sc, circuitId);
  assertSurfaceJoins(track.group, env.group, circuitId);
  const root = new THREE.Group();
  root.add(track.group, env.group);
  root.updateMatrixWorld(true);
  const fine = densifyCircuit(circuit, 3), hw = fine.trackHalfWidthM, sides = computeTrackside(fine, sc.street);
  const spots: Spot[] = [], cells = new Map<string, number[]>();
  fine.frames.forEach((f, i) => {
    for (let lat = -30; lat <= 30; lat += 0.75) {
      const side = sides[lat < 0 ? 0 : 1], edge = side.edge[i];
      if (Math.abs(lat) > Math.min(side.wall[i] - 1.8, edge - 0.3)) continue; // tyre stacks stand 1.15 m in front of the wall
      const rise = bankRise(f.bank, lat, hw, Math.max(6, edge - hw)), [x, y, z] = [0, 1, 2].map((k) => f.pos[k] + f.right[k] * lat + f.up[k] * rise);
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, list = cells.get(key);
      if (list) list.push(spots.length); else cells.set(key, [spots.length]);
      spots.push({ x, y, z, s: f.sMeters, lat, road: Math.abs(lat) < hw });
    }
  });
  const faults: Fault[] = [], p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m = new THREE.Matrix4(), local = new THREE.Matrix4();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return;
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material, geo = o.geometry as THREE.BufferGeometry, pos = geo.attributes.position, index = geo.index;
    if (!pos || (geo as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || (mat.transparent && !mat.depthWrite)) return;
    // Inside the tightest hairpins the verge fans out around a point while the road falls, so its own strips cross by up to 29 cm
    const low = o.parent === track.group || o.parent?.name === "Barriers" ? 0.3 : LOW, onRoad = o.parent?.name === "PitLaneLayer" ? 0 : LOW; // the pit lane has no business there at all
    const hit = new Map<number, number>(), count = index ? index.count : pos.count, copies = o instanceof THREE.InstancedMesh ? o.count : 1;
    for (let c = 0; c < copies; c++) {
      m.copy(o.matrixWorld);
      if (o instanceof THREE.InstancedMesh) { o.getMatrixAt(c, local); m.multiply(local); }
      for (let t = 0; t < count; t += 3) {
        for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index ? index.getX(t + k) : t + k).applyMatrix4(m);
        const [a, b, d] = p, det = (b.z - d.z) * (a.x - d.x) + (d.x - b.x) * (a.z - d.z);
        const x0 = Math.min(a.x, b.x, d.x), x1 = Math.max(a.x, b.x, d.x), z0 = Math.min(a.z, b.z, d.z), z1 = Math.max(a.z, b.z, d.z);
        if (x1 - x0 > 3000 || z1 - z0 > 3000) continue;
        // Upright faces have no footprint: walk over them in half-metre steps instead
        const area = Math.hypot((b.y - a.y) * (d.z - a.z) - (b.z - a.z) * (d.y - a.y), det, (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x));
        if (Math.abs(det) < 0.2 * area) {
          let near = false;
          for (let u = Math.floor(x0 / CELL); !near && u <= Math.floor(x1 / CELL); u++) for (let v = Math.floor(z0 / CELL); v <= Math.floor(z1 / CELL); v++) if (cells.has(`${u},${v}`)) near = true;
          const steps = near ? Math.min(90, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(d), d.distanceTo(a)) / 0.5)) : 0;
          for (let u = 0; u <= steps; u++) for (let v = 0; steps && v <= steps - u; v++) {
            const s = u / steps, w = v / steps, r = 1 - s - w, x = a.x * r + b.x * s + d.x * w, y = a.y * r + b.y * s + d.y * w, z = a.z * r + b.z * s + d.z * w;
            for (const i of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
              const q = spots[i], h = y - q.y;
              if (h > (spots[i].road ? onRoad : low) && h < HIGH && (q.x - x) ** 2 + (q.z - z) ** 2 < 0.25 && h > (hit.get(i) ?? 0)) hit.set(i, h);
            }
          }
        }
        if (Math.abs(det) < 1e-6) continue;
        for (let u = Math.floor(x0 / CELL); u <= Math.floor(x1 / CELL); u++) for (let v = Math.floor(z0 / CELL); v <= Math.floor(z1 / CELL); v++) for (const i of cells.get(`${u},${v}`) ?? []) {
          const q = spots[i], l1 = ((b.z - d.z) * (q.x - d.x) + (d.x - b.x) * (q.z - d.z)) / det, l2 = ((d.z - a.z) * (q.x - d.x) + (a.x - d.x) * (q.z - d.z)) / det;
          if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
          const h = l1 * a.y + l2 * b.y + (1 - l1 - l2) * d.y - q.y;
          if (h > (spots[i].road ? onRoad : low) && h < HIGH && h > (hit.get(i) ?? 0)) hit.set(i, h);
        }
      }
    }
    if (!hit.size) return;
    const on = [...hit].filter(([i]) => spots[i].road), [i, worst] = (on.length ? on : [...hit]).reduce((x, y) => (y[1] > x[1] ? y : x)), key = mat.customProgramCacheKey();
    const color = (mat as THREE.MeshStandardMaterial).color?.getHexString();
    faults.push({ what: `${o.name || o.parent?.name || "?"} ${key.length < 24 ? key : ""} #${color} ${geo.type}`, road: on.length, verge: hit.size - on.length, worst, at: `${Math.round(spots[i].s)} m (${((100 * spots[i].s) / fine.totalLengthM).toFixed(1)}%)`, lat: spots[i].lat });
  });
  track.dispose(); env.dispose();
  return faults.sort((a, b) => b.road - a.road || b.verge - a.verge);
}

interface Line { id: string; season: number; x: number[]; y: number[]; z: number[]; speed: number[]; time: number[]; corners: unknown }
const laps: Array<[string, string, BuiltCircuit3D]> = process.argv.length > 2
  ? process.argv.slice(2).map((file) => { const { circuitId, circuit } = JSON.parse(readFileSync(file, "utf8")); return [file.replace(/^.*[\\/]|\.json$/g, ""), circuitId, circuit]; })
  : (JSON.parse(readFileSync(new URL("./fixtures/track-lines.json", import.meta.url), "utf8")) as Line[]).map(({ id, season, corners, ...tel }) => [
      `${id} ${season}`, id,
      buildNightFlightData({ raceDetail: { race: { circuitId: id } }, lapsBundle: null, cornersRaw: corners, pole: { payload: { tel }, previousLap: null, season, lapTimeSec: tel.time[tel.time.length - 1] } } as never).circuit,
    ]);
let bad = 0;
for (const [name, id, circuit] of laps) {
  await loadScenery(id);
  const faults = clearanceFaults(circuit, id), road = faults.reduce((s, f) => s + f.road, 0), verge = faults.reduce((s, f) => s + f.verge, 0);
  bad += road + verge;
  console.log(`${name}: ${circuit.frames.length} frames, ${road} spots covered on the road, ${verge} beside it`);
  for (const f of faults) console.log(`   ${f.what}: road ${f.road}, beside ${f.verge}, up to ${f.worst.toFixed(2)} m at ${f.at}, ${f.lat.toFixed(1)} m from the middle`);
}
if (bad) { console.error("3D clearance: something lies on the track"); process.exit(1); }
console.log("3D clearance: ok");
