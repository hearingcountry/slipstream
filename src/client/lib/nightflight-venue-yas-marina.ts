import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";

// ============================================================================
// Yas Marina Circuit, Yas Island, Abu Dhabi. The race starts at 17:00 local and finishes after dark, so this is a dusk
// build: the floodlights come on and the hotel skin glows, while the sky keeps the generic dusk light.
// What makes it Yas: a hotel with two wings either side of the track, joined by a curved canopy over the road in the
// third sector; a pit and paddock block on the marina side; and a ring of tall floodlight masts. Names are our own.
// Layout 2026: the hotel is anchored to turn 15 read from kit.circuit, the paddock to the pit lane, and the masts to
// the lap's own progress. No fixed world coordinates. Turn 15's place in the sector comes from public sources and is
// not checked against the 2026 data.
// ============================================================================

const HOTEL_TURN = 15;
const HOTEL_FALLBACK = 0.85; // share of the lap, when the turn is missing from the data
const CANOPY_R = 10; // half the canopy's depth along the track, metres
const DECK_Y = 13; // height of the bridge deck above the track
const MIN_TRACK_GAP = 36; // wings stay this far from the centreline, metres
const TOWER_LAND = 46, TOWER_WATER = 58; // wing heights in metres: the one on land is lower than the one on the marina

type XZ = [x: number, z: number];
const unit = (x: number, z: number): XZ => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

/** Progress of a numbered turn in this season's data. */
function turnProgress(circuit: BuiltCircuit3D, num: number, fallback: number): number {
  return circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? fallback;
}

/** Barrel-shaped canopy whose axis runs across the track, from one wing to the other. */
function canopy(base: THREE.Vector3, tan: XZ, right: XZ, lat0: number, lat1: number): THREE.BufferGeometry {
  const rows = 8, cols = 12, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < rows; i++) {
    const lat = lat0 + ((lat1 - lat0) * i) / (rows - 1);
    for (let j = 0; j < cols; j++) {
      const a = (Math.PI * j) / (cols - 1), along = CANOPY_R * Math.cos(a), up = CANOPY_R * Math.sin(a);
      pos.push(base.x + tan[0] * along + right[0] * lat, base.y + DECK_Y + up, base.z + tan[1] * along + right[1] * lat);
    }
  }
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, sides, arch, ground, clear, claim, facing, keep } = kit;
  // Shoreline direction from the circuit centre, as the generic scenery uses it
  const water: XZ = sc.waterDeg == null ? [0, 1] : [Math.sin((sc.waterDeg * Math.PI) / 180), Math.cos((sc.waterDeg * Math.PI) / 180)];
  /** Distance from the centreline to the barrier on one side, at a lap progress. */
  const wall = (side: -1 | 1, p: number) => {
    const w = sides[side < 0 ? 0 : 1].wall, n = w.length;
    return w[Math.round((((p % 1) + 1) % 1) * n) % n];
  };

  const onNight: Array<(k: number) => void> = [];
  const put = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (parts.length === 0) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    arch.add(mesh);
  };

  // Materials. The skin is glass with a pixel-LED layer that stays dark by day and glows from dusk.
  const ledTex = keep(makeCanvasTex(256, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#37d6ff"); g.addColorStop(0.35, "#6a5cff"); g.addColorStop(0.7, "#2fe3b0"); g.addColorStop(1, "#ff5fd0");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    for (let i = 0; i < 256; i += 8) { ctx.fillRect(i, 0, 2, 256); ctx.fillRect(0, i, 256, 2); }
  }));
  const windowsTex = keep(makeCanvasTex(128, 256, (ctx) => {
    ctx.fillStyle = "#4f6f80"; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = "#9fc3d2";
    for (let y = 4; y < 256; y += 16) for (let x = 6; x < 128; x += 16) ctx.fillRect(x, y, 10, 10);
  }));
  const skin = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: windowsTex, roughness: 0.3, metalness: 0.3,
    emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0, side: THREE.DoubleSide,
  });
  onNight.push((k) => { skin.emissiveIntensity = k * 2; });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: 0.45, metalness: 0.6 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e9e6, roughness: 0.6 });
  // Lamp heads: dull by day, warm white at dusk
  const lampDay = new THREE.Color(0xc4c8cc), lampNight = new THREE.Color(0xfff1d0).multiplyScalar(3);
  const lamp = new THREE.MeshBasicMaterial({ color: lampDay, fog: false, side: THREE.DoubleSide });
  onNight.push((k) => { lamp.color.copy(lampDay).lerp(lampNight, k); });

  // --- Hotel: two wings across the track, a steel deck between them and a glass canopy over the road ---
  const p = turnProgress(circuit, HOTEL_TURN, HOTEL_FALLBACK), f = sampleFrame(circuit.frames, p);
  const tan = unit(f.tangent[0], f.tangent[2]), right = unit(f.right[0], f.right[2]);
  const point = (lat: number): XZ => [f.pos[0] + right[0] * lat, f.pos[2] + right[1] * lat];
  // The wing on the marina side is the taller one. Each wing moves outward until it clears the track.
  const waterSide = Math.sign(right[0] * water[0] + right[1] * water[1]) || 1;
  const clearLat = (lat0: number, dir: number) => {
    let lat = lat0;
    while (Math.abs(lat) < 140 && ground(...point(lat)).d < MIN_TRACK_GAP) lat += 4 * dir;
    return lat;
  };
  const waterLat = clearLat(MIN_TRACK_GAP * waterSide, waterSide), landLat = clearLat(-MIN_TRACK_GAP * waterSide, -waterSide);
  const wing = (lat: number, height: number) => {
    const [x, z] = point(lat), base = ground(x, z).h;
    claim(x, z, 14);
    return makeBox(1, 1, 1).applyMatrix4(facing(x, base + height / 2, z, tan[0], tan[1], 22, height, 28));
  };
  const skinParts = [
    wing(landLat, TOWER_LAND), wing(waterLat, TOWER_WATER),
    canopy(new THREE.Vector3(f.pos[0], f.pos[1], f.pos[2]), tan, right, landLat, waterLat),
  ];
  put(skinParts, skin);
  const [mx, mz] = point((landLat + waterLat) / 2);
  put([makeBox(1, 1, 1).applyMatrix4(facing(mx, f.pos[1] + DECK_Y, mz, tan[0], tan[1], Math.abs(waterLat - landLat), 1.4, 8))], steel);

  // --- Floodlight masts: a ring of tall masts outside the barrier, lamp heads turned to the track ---
  const masts: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [];
  const RING = 14;
  for (let k = 0; k < RING; k++) {
    const q = (k + 0.5) / RING, g = sampleFrame(circuit.frames, q), r = unit(g.right[0], g.right[2]);
    const side: -1 | 1 = k % 2 ? 1 : -1, lat = side * (wall(side, q) + 9);
    const x = g.pos[0] + r[0] * lat, z = g.pos[2] + r[1] * lat;
    if (!clear(x, z, 4)) continue;
    claim(x, z, 4);
    const base = ground(x, z).h;
    masts.push(makeBox(1.1, 36, 1.1, x, base + 18, z));
    heads.push(makeBox(1, 1, 1).applyMatrix4(facing(x, base + 36, z, -r[0] * side, -r[1] * side, 6, 1.2, 2.4)));
  }
  put(masts, steel);
  if (heads.length) {
    const mesh = new THREE.Mesh(mergeGeometries(heads), lamp);
    mesh.castShadow = false;
    arch.add(mesh);
  }

  // --- Pit and paddock block on the marina side of the pit lane ---
  const pit = circuit.pitLanePoints;
  if (pit.length > 1) {
    const mx2 = pit.reduce((s, q) => s + q[0], 0) / pit.length, mz2 = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    const dir = unit(pit[pit.length - 1][0] - pit[0][0], pit[pit.length - 1][2] - pit[0][2]);
    for (let d = 40; d <= 160; d += 10) {
      const x = mx2 + water[0] * d, z = mz2 + water[1] * d;
      if (!clear(x, z, 8, 16)) continue;
      claim(x, z, 16);
      // shortcut: one block, no roof detail or glazing rhythm; add a second wing if the paddock needs more presence
      put([makeBox(1, 1, 1).applyMatrix4(facing(x, ground(x, z).h + 6, z, dir[0], dir[1], 22, 12, 90))], white);
      break;
    }
  }

  return {
    skip: ["masts"],
    applyAtmosphere: (a) => {
      const k = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0; // same scale as the other night-lit venues
      for (const fn of onNight) fn(k);
    },
  };
}

export const yasMarina: Venue = { build };
