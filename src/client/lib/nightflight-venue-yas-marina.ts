import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { bake, buildMarina, strut, type Part, type Pier } from "./nightflight-boats";

// ============================================================================
// Yas Marina Circuit, Yas Island, Abu Dhabi. The race starts at 17:00 local and finishes after dark, so this is a dusk
// build: the floodlights come on and the hotel skin glows, while the sky keeps the generic dusk light.
// What makes it Yas: a hotel with two wings either side of the track, joined by a curved canopy over the road in the
// third sector; a pit and paddock block on the marina side; and a ring of tall floodlight masts. Names are our own.
// Also here: a marina of yachts and pontoons on the water side of the hotel, a lit Ferris wheel on its promenade, and a
// low red double-curved shell roof (a three-lobed theme-park pavilion, own design) with a launch tower and a coaster loop
// behind the pit building. Boats hang off the shoreline found from the hotel's own turn, the shell off the pit lane.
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
  // Each wing is a podium, a tower set back on it, a stepped top and a crown; all steps stay inside 22 m across the track
  const wing = (lat: number, height: number) => {
    const [x, z] = point(lat), base = ground(x, z).h;
    claim(x, z, 24);
    const piece = (w: number, h: number, d: number, y0: number, along: number) =>
      makeBox(1, 1, 1).applyMatrix4(facing(x + tan[0] * along, base + y0 + h / 2, z + tan[1] * along, tan[0], tan[1], w, h, d));
    const top = height - 12;
    return [piece(22, 12, 50, -1, 0), piece(20, top * 0.78, 30, 11, -6), piece(16, top * 0.22 + 1, 20, 11 + top * 0.78, -10), piece(10, 4, 26, height, -6)];
  };
  const skinParts = [
    ...wing(landLat, TOWER_LAND), ...wing(waterLat, TOWER_WATER),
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
  // The pit lane when the data has one, else the start/finish straight
  const lane = circuit.pitLanePoints, sf = sampleFrame(circuit.frames, 0.012), pit = lane.length > 1 ? lane : [[sf.pos[0], sf.pos[1], sf.pos[2]], [sf.pos[0] + sf.tangent[0], sf.pos[1], sf.pos[2] + sf.tangent[2]]];
  {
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

  // --- Marina: pontoons and yachts where the water-side march from the hotel's stretch of track meets the shore ---
  const wet = (x: number, z: number) => ground(x, z).h < kit.seaY - 0.7;
  const piers: Pier[] = [], moored: Array<[number, number]> = [];
  let promenade: XZ | null = null;
  for (let q = p - 0.07; q <= p + 0.05; q += 0.008) {
    const g = sampleFrame(circuit.frames, q);
    for (let t = 60; t < 450; t += 6) {
      const x = g.pos[0] + water[0] * t, z = g.pos[2] + water[1] * t;
      if (!wet(x, z)) continue;
      // Shore found: the pier starts a few metres inland and runs out along the same line
      if (ground(x, z).d > 60 && piers.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > 52 ** 2)) {
        piers.push({ x: x - water[0] * 7, z: z - water[1] * 7, dx: water[0], dz: water[1], len: 62 + (piers.length % 3) * 14 });
        promenade ??= [x - water[0] * 34, z - water[1] * 34];
        moored.push([x + water[0] * 120, z + water[1] * 120], [x + water[0] * 190 + tan[0] * 30, z + water[1] * 190 + tan[1] * 30]);
      }
      break;
    }
  }
  if (piers.length) onNight.push(buildMarina(kit, kit.seaY, piers, wet, moored));

  // --- Ferris wheel on the marina promenade, lit in colour after dark ---
  if (promenade) {
    const [wx, wz] = promenade, base = ground(wx, wz).h, R = 26, H = 31, hub = new THREE.Vector3(0, H, 0);
    const ring: Part[] = [[new THREE.TorusGeometry(R, 0.55, 6, 56).translate(0, H, 0), "#ffffff"], [new THREE.TorusGeometry(R * 0.55, 0.3, 5, 40).translate(0, H, 0), "#ffffff"]];
    for (let k = 0; k < 10; k++) ring.push([makeBox(0.3, R * 2, 0.3).rotateZ((k * Math.PI) / 10).translate(0, H, 0), "#e9edf0"]);
    for (let k = 0; k < 28; k++) {
      const a = (k * Math.PI * 2) / 28;
      ring.push([makeBox(2.8, 2.2, 2.4, Math.cos(a) * R, H + Math.sin(a) * R - 1.5, 0), k % 4 === 0 ? "#ffd27a" : "#f1f3f4"]);
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) ring.push([strut(new THREE.Vector3(e * 15, 0, s * 4.5), hub.clone().setZ(s * 1.6), 0.9), "#cfd5d9"]);
    const m = facing(wx, base - 0.4, wz, -water[1], water[0]);
    const wheel = new THREE.Mesh(bake(ring).applyMatrix4(m), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    wheel.castShadow = true;
    arch.add(wheel);
    const rim = new THREE.Color(0xffffff);
    onNight.push((k) => { rim.setScalar(0.55 + k * 1.4); (wheel.material as THREE.MeshBasicMaterial).color.copy(rim); });
    claim(wx, wz, 36);
  }

  // --- Theme-park pavilion: a red three-lobed shell roof, white seam, a launch tower and a coaster loop, behind the pit building ---
  {
    const px = pit.reduce((s2, q) => s2 + q[0], 0) / pit.length, pz = pit.reduce((s2, q) => s2 + q[2], 0) / pit.length, R0 = 92;
    for (let d = 220; d < 1000; d += 25) {
      const x = px - water[0] * d, z = pz - water[1] * d;
      if (ground(x, z).d < R0 * 1.4 || wet(x, z) || wet(x - water[0] * R0, z - water[1] * R0)) continue;
      const base = ground(x, z).h, rows = 16, cols = 90, pos: number[] = [], col: number[] = [], idx: number[] = [], red = new THREE.Color(0xa8140e), seam = new THREE.Color(0xf2efe9), deep = new THREE.Color(0x7b0d0a);
      for (let i = 0; i <= rows + 1; i++) for (let j = 0; j <= cols; j++) {
        const rho = Math.min(i, rows) / rows, th = (j / cols) * Math.PI * 2, lobe = 0.72 + 0.28 * Math.cos(3 * th) + 0.08 * Math.cos(6 * th + 1);
        const r = R0 * (1 + 0.32 * Math.cos(3 * th)) * rho, h = i > rows ? -6 : 34 * lobe * Math.pow(Math.max(0, 1 - rho * rho), 0.75) + 2.5 * (1 - rho);
        pos.push(x + Math.cos(th) * r, base + h, z + Math.sin(th) * r);
        const c = Math.abs(rho - 0.62) < 0.018 || Math.abs(Math.cos(3 * th)) > 0.985 && rho > 0.2 ? seam : rho < 0.25 ? deep : red;
        col.push(c.r, c.g, c.b);
      }
      for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const shell = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25, side: THREE.DoubleSide }));
      shell.castShadow = shell.receiveShadow = true;
      arch.add(shell);
      // Launch tower and a vertical coaster loop on the shell's quiet side
      const tx = x + tan[0] * R0 * 1.25, tz = z + tan[1] * R0 * 1.25, tb = ground(tx, tz).h;
      const extra: Part[] = [[new THREE.CylinderGeometry(1.6, 3.2, 70, 10).translate(tx, tb + 35, tz), "#e8e6e1"], [new THREE.CylinderGeometry(2.4, 2.4, 3, 10).translate(tx, tb + 71, tz), "#b3170f"]];
      const lx = x - tan[0] * R0 * 1.3, lz = z - tan[1] * R0 * 1.3, lb = ground(lx, lz).h;
      extra.push([new THREE.TorusGeometry(17, 1, 6, 36).rotateY(Math.atan2(tan[0], tan[1])).translate(lx, lb + 19, lz), "#c21b12"]);
      for (const s of [-1, 1]) extra.push([strut(new THREE.Vector3(lx + tan[0] * s * 8, lb - 2, lz + tan[1] * s * 8), new THREE.Vector3(lx + tan[0] * s * 4, lb + 20, lz + tan[1] * s * 4), 1.1), "#d8dadb"]);
      const rides = new THREE.Mesh(bake(extra), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
      rides.castShadow = true;
      arch.add(rides);
      claim(x, z, R0 * 1.7);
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
