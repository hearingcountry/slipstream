import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { VenueKit } from "./nightflight-scenery";
import { photoFile } from "./nightflight-quality";
import { bankRise, computeTrackside, densifyCircuit } from "./nightflight-scene-builders";
import { clearRoad, fitMap, layOnRoad, mapOf, type CityMap, type MapFit } from "./nightflight-map";
import { sightCeiling } from "./nightflight-heli";
import type { Person } from "./nightflight-people";
import { buildTown, landGeometry, landHeight, makeNoise, openMap, type BuiltTown, type TownPlan, type TownStyle } from "../vendor/riviera";

// ============================================================================
// A real town round a circuit: one call for the venue. Houses, streets, trees and boats come from the map file of the
// circuit; everything the venue builds itself is claimed first and stays free of them.
// ============================================================================

interface Laid { map: CityMap; fit: MapFit; land: THREE.BufferGeometry | null; seaY: number; height: (x: number, z: number) => number }
const laid = new WeakMap<BuiltCircuit3D, Laid>();

/** The map of a circuit, laid on this lap. The map must be loaded (`Venue.load`). */
function layMap(circuit: BuiltCircuit3D, id: string, street: boolean): Laid | null {
  const known = laid.get(circuit), map = mapOf(id);
  if (known || !map) return known ?? null;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, street), fit = fitMap(circuit, map, fine, sides), p = new THREE.Vector3(), scale = fit.matrix.getMaxScaleOnAxis(), seaY = fit.matrix.elements[13];
  const land = map.land ? landGeometry(map.land) : null;
  let height: Laid["height"] = () => seaY;
  if (land) {
    const pos = land.attributes.position, corners = [0, 0, 0], hw = circuit.trackHalfWidthM, y = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) { fit.move(p.fromBufferAttribute(pos, i), false); pos.setXYZ(i, p.x, p.y, p.z); }
    const at = landHeight(land); // after the move: it sorts the triangles by where they lie
    // Wherever the land comes through the road or its verge, that triangle sinks by as much as it stands too high
    fine.frames.forEach((f, i) => {
      for (const s of [-1, 1]) {
        const edge = sides[s < 0 ? 0 : 1].edge[i], steps = Math.ceil(edge / 0.75);
        for (let k = 0; k <= steps; k++) {
          const lat = (s * edge * k) / steps, top = (p.set(f.pos[0] + f.right[0] * lat, f.pos[1] + bankRise(f.bank, lat, hw, Math.max(6, edge - hw)) - 0.55, f.pos[2] + f.right[2] * lat).applyMatrix4(fit.inverse), p.y);
          // Steep land folds over itself, so several triangles may lie on top of each other
          for (let n = 0, over; n < 30 && (over = at(p.x, p.z, -1e9, corners) - top) > 0.001; n++) for (const c of corners) y[c + 1] = Math.max(y[c + 1] - over, Math.min(y[c + 1], top));
        }
      }
    });
    clearRoad(land, fit); land.computeVertexNormals(); land.computeBoundingSphere();
    height = (x, z) => { p.set(x, 0, z).applyMatrix4(fit.inverse); return at(p.x, p.z, -11) * scale + seaY; };
  }
  const out = { map, fit, land, seaY, height };
  laid.set(circuit, out);
  return out;
}

/** For `Venue.shape` of a map with its own land: the real relief instead of the made-up one. */
export const landShape = (id: string, street: boolean) => (x: number, z: number, h: number, _d: number, circuit: BuiltCircuit3D) => {
  const m = layMap(circuit, id, street);
  return m?.land ? m.height(x, z) : h;
};

/** World height of the sea in the map, or null when the map could not be loaded. */
export const mapSeaLevel = (circuit: BuiltCircuit3D, id: string, street: boolean) => layMap(circuit, id, street)?.seaY ?? null;

export interface TownOptions extends TownPlan {
  id: string;
  /** Architectural preset for buildings and roofs (`"riviera"` | `"modern"` | `"night"`). */
  townStyle?: TownStyle;
  /** Moored yachts and the harbour of the map. */
  boats?: boolean;
  /** True where the venue has built something itself; without it, all that is claimed in the kit. */
  taken?: (x: number, z: number) => boolean;
}
export interface MapTown {
  fit: MapFit; seaY: number; people: Person[]; town: BuiltTown;
  /** From map metres to the world, moved with the road. */
  place: (x: number, y: number, z: number) => THREE.Vector3;
  /** No house, street or barrier within a few metres: room for plants. */
  empty: (x: number, z: number) => boolean;
  setNight: (night: number) => void;
  update: (elapsedSec: number, camera: THREE.PerspectiveCamera) => void;
}

/** Heights in a map without land count from the ground: put them on the terrain of the scene. */
function drape(map: CityMap, g: (x: number, z: number) => number): CityMap {
  const every = (list: number[] | undefined, size: number) => list?.map((v, i) => (i % size === 1 ? v + g(list[i - 1], list[i + 1]) : v));
  const mid = (o: number[]) => { let x = 0, z = 0; for (let i = 0; i < o.length; i += 2) { x += o[i]; z += o[i + 1]; } return g((x * 2) / o.length, (z * 2) / o.length); };
  return {
    ...map, line: every(map.line, 4)!, trees: every(map.trees, 3), groves: every(map.groves, 4), shore: every(map.shore, 3),
    roads: map.roads?.map(([w, pts]) => [w, every(pts, 3)!]),
    buildings: map.buildings.map(([y, n, style, d, o, s, r]) => { const b = mid(o); return [y + b, n, style, d, o, s && [s[0] + b, s[1] + b, s[2]], r]; }),
    blocks: map.blocks?.map(([y, top, n, o]) => { const b = mid(o); return [y + b, top + b, n, o]; }),
  };
}

export function buildMapTown(kit: VenueKit, { id, boats, taken = kit.taken, ...plan }: TownOptions): MapTown | null {
  const m = layMap(kit.circuit, id, kit.sc.street);
  if (!m) return null;
  const { fit, land } = m, p = new THREE.Vector3(), night = { value: 0 }, loader = new THREE.TextureLoader();
  const picture = (url: string, repeat: boolean, onError?: () => void) => { const t = loader.load(url, undefined, undefined, onError); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return kit.keep(t); };
  // The copy for this quality preset; when it is missing, the original comes instead (a bigger download, but the land keeps its picture)
  const aerial = (file: string) => {
    const small = photoFile(file, kit.quality);
    const t: THREE.Texture = picture(`/3d/${small}`, false, small === file ? undefined : () => loader.load(`/3d/${file}`, (full) => { t.image = full.image; t.needsUpdate = true; }));
    return t;
  };
  const reflection = picture("/textures/harbour-env.webp", false);
  reflection.mapping = THREE.EquirectangularReflectionMapping;
  const maps = { stone: picture("/textures/rock-wall.webp", true), noise: kit.keep(makeNoise()), reflection, photos: land ? m.map.photos?.map(({ file, box }) => ({ map: aerial(file), box })) : undefined };
  const scale = fit.matrix.getMaxScaleOnAxis(), place = (x: number, y: number, z: number) => { p.set(x, y, z); fit.move(p, false); return p.clone().applyMatrix4(fit.matrix); };
  // The town is built on the untouched land; what was moved for the road is baked in afterwards
  const raw = m.map.land ? landGeometry(m.map.land) : null, height = raw ? landHeight(raw) : (x: number, z: number) => { const w = place(x, 0, z); return (kit.surface(w.x, w.z) - m.seaY) / scale; };
  const map = raw ? m.map : drape(m.map, height);
  openMap(map, fit.turn);

  const room = (x: number, z: number) => { fit.move(p.set(x, 0, z), false); return fit.room(p.x, p.z); };
  const busy = (x: number, z: number) => { const w = place(x, 0, z); return taken(w.x, w.z); };
  const ceiling = sightCeiling(kit.circuit), hides = (x: number, z: number) => { const w = place(x, 0, z), y = ceiling(w.x, w.z); return y < Infinity && y < kit.ground(w.x, w.z).h + 11; };
  // A house gives way when any part of it stands on ground that is taken, or most of it on the road
  const blocked = (pts: THREE.Vector2[]) => {
    const c = pts.reduce((s, q) => s.add(q), new THREE.Vector2()).divideScalar(pts.length);
    return room(c.x, c.y) < -1.5 || pts.some((q, i) => { const r = pts[(i + 1) % pts.length]; return [0.02, 0.35, 0.68].some((t) => [0.96, 0.5, 0.1].some((k) => busy(c.x + (q.x + (r.x - q.x) * t - c.x) * k, c.y + (q.y + (r.y - q.y) * t - c.y) * k))); });
  };
  const town = buildTown({ ...plan, boats, land: raw, height, maps, night, blocked, plant: (x, z) => room(x, z) < 2.4 || busy(x, z) || hides(x, z), streets: (x, z) => room(x, z) > 3 && !busy(x, z) });
  const { root } = town;
  layOnRoad(root, fit);
  if (land && town.ground) { const mesh = new THREE.Mesh(land, town.ground); mesh.name = "MapLand"; mesh.receiveShadow = true; root.add(mesh); }
  root.name = "MapTown"; root.matrixAutoUpdate = false; root.matrix.copy(fit.matrix);
  kit.arch.add(root);

  const people: Person[] = [], stand = (v: THREE.Vector3, angle: number) => { const w = place(v.x, v.y, v.z); if (room(v.x, v.z) > 0.4) people.push({ x: w.x, y: w.y, z: w.z, look: angle - fit.turn, kind: "guest" }); };
  for (const [at, angle] of town.people.patrons) stand(at, angle);
  for (const { from, to, orientation = 0 } of town.people.perches) for (let k = kit.rand() < 0.45 ? 1 : 0; k; k--) stand(p.clone().lerpVectors(from, to, kit.rand()), orientation);

  // What the map itself covers, in cells of 4 m
  const full = new Set<string>(), cell = (x: number, z: number) => `${Math.round(x / 4)},${Math.round(z / 4)}`;
  const cover = (x0: number, z0: number, x1: number, z1: number, wide: number) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3) || 1; for (let i = 0; i <= n; i++) for (let a = -wide; a <= wide; a += 3) for (let b = -wide; b <= wide; b += 3) full.add(cell(x0 + ((x1 - x0) * i) / n + a, z0 + ((z1 - z0) * i) / n + b)); };
  for (const [, , , toRoad, o] of map.buildings) {
    if (toRoad > 130) continue;
    let cx = 0, cz = 0;
    for (let i = 0; i < o.length; i += 2) { cx += (o[i] * 2) / o.length; cz += (o[i + 1] * 2) / o.length; }
    for (let i = 0; i < o.length; i += 2) for (const k of [1, 0.7, 0.4, 0.1]) { const j = (i + 2) % o.length; cover(cx + (o[i] - cx) * k, cz + (o[i + 1] - cz) * k, cx + (o[j] - cx) * k, cz + (o[j + 1] - cz) * k, 3); }
  }
  for (const [wide, pts] of map.roads ?? []) for (let i = 3; i < pts.length; i += 3) cover(pts[i - 3], pts[i - 1], pts[i], pts[i + 2], wide / 2 + 1);
  // Stands, masts and trees that come later keep off it
  for (const key of full) { const [x, z] = key.split(",").map((v) => +v * 4), w = place(x, 0, z); kit.claim(w.x, w.z, 1); }
  const empty = (x: number, z: number) => { p.set(x, 0, z).applyMatrix4(fit.inverse); return !full.has(cell(p.x, p.z)) && fit.room(p.x, p.z) > 5; };

  // The town thinks in map metres: it gets a camera that does so too
  const eye = new THREE.PerspectiveCamera(), quality = matchMedia("(pointer: coarse)").matches ? 0.6 : 1;
  eye.matrixAutoUpdate = false;
  return {
    fit, seaY: m.seaY, people, town, place, empty, setNight: (value) => { night.value = value; },
    update: (time, camera) => {
      camera.updateMatrixWorld();
      eye.matrixWorld.multiplyMatrices(fit.inverse, camera.matrixWorld); eye.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, fit.matrix);
      eye.projectionMatrix.copy(camera.projectionMatrix); eye.position.setFromMatrixPosition(eye.matrixWorld); eye.fov = camera.fov; eye.aspect = camera.aspect;
      town.update({ camera: eye, time, quality });
    },
  };
}
