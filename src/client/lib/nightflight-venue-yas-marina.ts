import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { bake, buildMarina, strut, type Part, type Pier } from "./nightflight-boats";
import { makeHoardingTex } from "./nightflight-barriers";
import { buildPeople, buildStandCrowd, type StandRow } from "./nightflight-people";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Yas Marina Circuit, Yas Island, Abu Dhabi. The race starts at dusk and finishes under the lights, so this is a dusk
// build: the floodlights come on and the hotel skin glows, while the sky keeps the generic dusk light.
// Signature features (corner numbers as in the 2026 telemetry; the hotel's turn is not checked against a source):
//  1. The hotel the lap runs under, turns 15-16 in our data. BUILT (ours): two wings either side of the road behind the barriers,
//     a steel deck and a curved glass canopy across the track, with an LED skin that lights from dusk. Sources: Wikipedia
//     ("the circuit goes under" the hotel) and racingcircuits.info ("the circuit actually passes underneath"). Their turn
//     numbers are not given, so the place is anchored to turn 15 of our data; shape, colours and glow are our design.
//  2. The marina, along the hotel section. BUILT: piers and moored yachts at the shore found from the hotel's own stretch of road
//     (recipe H) and a lit Ferris wheel on the promenade (ours, not sourced). Source for the marina: Wikipedia ("passes by the marina").
//  3. The dusk race under permanent floodlights. BUILT: tall mast rows on both sides of the lap with lamp panels turned to the
//     road, a pool of light on the verge under every mast and a pool every 20 m on the asphalt (recipe I, level 1). Sources:
//     Wikipedia and racingcircuits.info (permanent lighting by Musco; "the largest permanent sports venue lighting project in
//     the world"; "a dusk race"). Number and spacing of masts are ours.
//  4. The north hairpin, turn 5 in the 2021 layout, banked and taken fast. BUILT (ours): open concrete stands with people on
//     the outside of the turn (recipe A) and palms behind them. Source for the corner: yasmarinacircuit.com (the old chicane
//     is gone, the old turn 7 hairpin is now turn 5, 20 m wide and super-elevated); the layout has 16 corners (Wikipedia).
//  5. The back straight, 1.14 km (Wikipedia: longest straight) towards the turn 6-7 chicane. BUILT (ours): rows of palms on both
//     sides (recipe G) and boards on posts (recipe E). Our telemetry zone for it is shorter (760 m), so we claim only the source's figure.
// NOT built: the pit-lane exit tunnel under turn 1 (racingcircuits.info). The lap data leaves the tunnel out, and the road
// must not change, so there is no portal to put it to.
// Also ours, not sourced: a pit and paddock block on the marina side, a red three-lobed shell roof with a launch tower and a
// coaster loop behind the pit lane (a generic theme-park pavilion, own design, no real name), boards every 500 m.
// Layout 2026: the hotel is anchored to turn 15 read from kit.circuit, the paddock to the pit lane, the stands to turn 5 and the
// masts to the lap's own progress. No fixed world coordinates.
// Sources: https://en.wikipedia.org/wiki/Yas_Marina_Circuit
//          https://www.racingcircuits.info/middle-east/united-arab-emirates/yas-marina.html
//          https://www.yasmarinacircuit.com/en/w/track-reveal-1
//          https://www.the-race.com/formula-1/full-set-of-abu-dhabi-f1-track-changes-revealed/
// ============================================================================

const HOTEL_TURN = 15;
const HOTEL_FALLBACK = 0.85; // share of the lap, when the turn is missing from the data
const CANOPY_R = 10; // half the canopy's depth along the track, metres
const DECK_Y = 13; // height of the bridge deck above the track
const TOWER_LAND = 64, TOWER_WATER = 82; // wing heights in metres: the one on land is lower than the one on the marina

type XZ = [x: number, z: number];
const unit = (x: number, z: number): XZ => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

/** Progress of a numbered turn in this season's data. */
function turnProgress(circuit: BuiltCircuit3D, num: number, fallback: number): number {
  return circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? fallback;
}

/** Barrel-shaped canopy whose axis runs across the track, from one wing to the other: nine thin ribs, so the helicopter sees the road through it. */
function canopy(base: THREE.Vector3, tan: XZ, right: XZ, lat0: number, lat1: number): THREE.BufferGeometry {
  const ribs = 9, cols = 12, pos: number[] = [], idx: number[] = [];
  for (let r = 0; r < ribs; r++) for (const w of [-0.45, 0.45]) {
    const lat = lat0 + ((lat1 - lat0) * r) / (ribs - 1) + w;
    for (let j = 0; j < cols; j++) {
      const a = (Math.PI * j) / (cols - 1), along = CANOPY_R * Math.cos(a), up = CANOPY_R * Math.sin(a);
      pos.push(base.x + tan[0] * along + right[0] * lat, base.y + DECK_Y + up, base.z + tan[1] * along + right[1] * lat);
    }
  }
  for (let r = 0; r < ribs; r++) for (let j = 0; j < cols - 1; j++) {
    const a = r * 2 * cols + j, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, sides, arch, ground, clear, claim, facing, keep, instance, settle, rand } = kit, len = circuit.totalLengthM;
  // Shoreline direction from the circuit centre, as the generic scenery uses it
  const water: XZ = sc.waterDeg == null ? [0, 1] : [Math.sin((sc.waterDeg * Math.PI) / 180), Math.cos((sc.waterDeg * Math.PI) / 180)];
  /** Distance from the centreline to the barrier on one side, at a lap progress. */
  const wall = (side: -1 | 1, p: number) => {
    const w = sides[side < 0 ? 0 : 1].wall, n = w.length;
    return w[Math.round((((p % 1) + 1) % 1) * n) % n];
  };

  // The barriers use frames three times as dense; whatever stands beside the road follows the same frames
  const fine = densifyCircuit(circuit, 3), sidesF = computeTrackside(fine, sc.street), nF = fine.frames.length;
  /** A point `off` metres behind the barrier, with the direction away from the road. Side 0 = left, 1 = right. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(fine.frames, u), sg = side ? 1 : -1, l = (sidesF[side].wall[Math.floor(f.progress * nF) % nF] + off) * sg;
    return { x: f.pos[0] + f.right[0] * l, y: f.pos[1], z: f.pos[2] + f.right[2] * l, outX: f.right[0] * sg, outZ: f.right[2] * sg };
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
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e9e6, roughness: 0.6, side: THREE.DoubleSide });
  // Lamp panels: dull by day, warm white at dusk
  const lampDay = new THREE.Color(0xc4c8cc), lampNight = new THREE.Color(0xfff1d0).multiplyScalar(3.5);

  // --- Hotel: two wings across the track, a steel deck between them and a glass canopy over the road ---
  const p = turnProgress(circuit, HOTEL_TURN, HOTEL_FALLBACK), f = sampleFrame(circuit.frames, p);
  const tan = unit(f.tangent[0], f.tangent[2]), right = unit(f.right[0], f.right[2]);
  const point = (lat: number): XZ => [f.pos[0] + right[0] * lat, f.pos[2] + right[1] * lat];
  // The wing on the marina side is the taller one. Each wing moves outward until it clears the track.
  const waterSide = Math.sign(right[0] * water[0] + right[1] * water[1]) || 1;
  // A wing's inner face stands 8 m behind the barrier on its side (the podium is 22 m across)
  const sideOf = (dir: number): 0 | 1 => (dir < 0 ? 0 : 1);
  const clearLat = (dir: number) => dir * (sidesF[sideOf(dir)].wall[Math.floor(p * nF) % nF] + 8 + 11);
  const waterLat = clearLat(waterSide), landLat = clearLat(-waterSide);
  // Each wing is a podium, a tower set back on it, a stepped top and a crown; all steps stay inside 22 m across the track
  const wing = (lat: number, height: number) => {
    const [x, z] = point(lat), base = ground(x, z).h;
    claim(x, z, 24);
    const piece = (w: number, h: number, d: number, y0: number, along: number) =>
      makeBox(1, 1, 1).applyMatrix4(facing(x + tan[0] * along, base + y0 + h / 2, z + tan[1] * along, tan[0], tan[1], w, h, d));
    const top = height - 12;
    return [piece(22, 14, 64, -1, 0), piece(21, top * 0.78, 44, 13, -6), piece(16, top * 0.22 + 1, 20, 11 + top * 0.78, -10), piece(10, 4, 26, height, -6)];
  };
  const skinParts = [
    ...wing(landLat, TOWER_LAND), ...wing(waterLat, TOWER_WATER),
  ];
  put(skinParts, skin);
  put([canopy(new THREE.Vector3(f.pos[0], f.pos[1], f.pos[2]), tan, right, landLat, waterLat)], white);
  const [mx, mz] = point((landLat + waterLat) / 2);
  put([makeBox(1, 1, 1).applyMatrix4(facing(mx, f.pos[1] + DECK_Y, mz, tan[0], tan[1], Math.abs(waterLat - landLat), 1.4, 3))], steel);

  // --- Floodlight masts: a row on each side, every ~110 m, lamp panels turned to the track (the permanent lighting) ---
  const lampMast = new THREE.MeshStandardMaterial({ color: 0x8f969b, roughness: 0.5, metalness: 0.55 });
  const masts: THREE.Matrix4[] = [], pools: THREE.Matrix4[] = [];
  const poolTex = keep(makeCanvasTex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,236,200,0.9)"); grd.addColorStop(1, "rgba(255,236,200,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  }));
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: "#000000", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (let s = 40, k = 0; s < len; s += 110, k++) {
    const sd: 0 | 1 = k % 2 ? 1 : 0, sg = sd ? 1 : -1, off = 3.2, q = beside(s / len, sd, off), f = sampleFrame(fine.frames, s / len);
    if (!clear(q.x, q.z, 1.6, 6)) continue;
    claim(q.x, q.z, 3);
    masts.push(facing(q.x, ground(q.x, q.z).h, q.z, -q.outX, -q.outZ));
    // The light lies in the plane of the road, just above it: a level square would cut through a sloping track
    const along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right), lat = sg * (sidesF[sd].wall[Math.floor(f.progress * nF) % nF] + off - 11);
    pools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate())
      .setPosition(f.pos[0] + f.right[0] * lat, f.pos[1] + f.right[1] * lat + 0.12, f.pos[2] + f.right[2] * lat));
  }
  instance(mergeGeometries([makeBox(0.5, 32, 0.5, 0, 16, 0), makeBox(0.3, 0.3, 3, 0, 32, 1.5)]), lampMast, masts, arch);
  instance(makeBox(7.4, 2.8, 0.6, 0, 33.2, 2.8), lampMast, masts, arch);
  const lampMat = new THREE.MeshBasicMaterial({ color: lampDay, fog: false });
  onNight.push((k) => { lampMat.color.copy(lampDay).lerp(lampNight, k); poolMat.color.setScalar(0.36 * k); });
  instance(makeBox(7, 2.4, 0.1, 0, 33.2, 3.15), lampMat, masts, arch);
  instance(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), poolMat, pools, arch);
  // Level 1 night light (recipe I): a pool every 20 m on the asphalt itself, so the road is bright and even
  const spotTex = keep(makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(0.7, "#222"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }));
  const roadPool = new THREE.MeshBasicMaterial({ map: spotTex, color: "#000000", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const roadPools: THREE.Matrix4[] = [];
  for (let s = 0; s < len; s += 20) {
    const f = sampleFrame(fine.frames, s / len), along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right);
    roadPools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate()).setPosition(f.pos[0], f.pos[1] + 0.12, f.pos[2]));
  }
  instance(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), roadPool, roadPools, arch);
  const fill = new THREE.HemisphereLight(0xfff1dc, 0x8a7a62, 0); // soft fill without shadows
  kit.group.add(fill);
  onNight.push((k) => { roadPool.color.set("#ffe2b8").multiplyScalar(0.16 * k); fill.intensity = 0.9 * k; });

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

  // --- North hairpin (turn 5): open concrete stands on the outside of the turn, with people (recipe A) ---
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
  const stand = (u: number, side: 0 | 1, rows = 14) => {
    const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, q = beside(u, side, 3);
    const spot = settle({ x: q.x, y: q.y, z: q.z, inX: -q.outX, inZ: -q.outZ }, WIDE / 2, deep + 1);
    if (!spot) return;
    const m = facing(spot.x, spot.y, spot.z, spot.inX, spot.inZ), top = (r: number) => 2 + r * RISE;
    instance(mergeGeometries(Array.from({ length: rows }, (_, r) => makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD))), concrete, [m], arch);
    const seats = Array.from({ length: rows }, (_, r): StandRow => {
      const at = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m);
      return { from: at(-WIDE / 2 + 0.4), to: at(WIDE / 2 - 0.4), look: Math.atan2(spot.inX, spot.inZ) };
    });
    buildStandCrowd(kit, seats, arch);
    claim(spot.x - spot.inX * (deep / 2), spot.z - spot.inZ * (deep / 2), WIDE / 2 + 2);
  };
  const t5 = circuit.corners.find((c) => c.number === 5 && !c.letter);
  if (t5) {
    const out: 0 | 1 = /left/i.test(t5.direction) ? 1 : 0; // the outside of a left turn is the right-hand side
    for (const d of [-60, -30, 0, 30, 60]) stand(t5.progress + d / len, out);
  }

  // --- Palms: rows on both sides of the back straight and the road into the hotel (recipe G) ---
  const palms: TreeSpot[] = [];
  const palmRow = (u0: number, u1: number, side: 0 | 1, gap: number) => {
    for (let s = u0 * len; s < u1 * len; s += gap + rand() * 4) {
      const q = beside(s / len, side, 7);
      if (!clear(q.x, q.z, 3, 10)) continue;
      palms.push({ kind: "palm", x: q.x, y: ground(q.x, q.z).h - 0.15, z: q.z, height: 9 + rand() * 3, open: true });
    }
  };
  for (const z of circuit.straightZones) for (const side of [0, 1] as const) palmRow(z.startProgress, z.endProgress, side, 16);
  for (const side of [0, 1] as const) palmRow(p - 0.03, p - 0.012, side, 14);
  for (const t of palms) claim(t.x, t.z, 3);
  if (palms.length) kit.group.add(buildForest(palms, rand, keep));

  // --- Our own boards on posts 4 m behind the barrier, one per 500 m step, so that no step of the lap is bare (recipe E) ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let q = 0; q < a.count; q++) a.setX(q, a.getX(q) * (count / 8));
    return g;
  };
  const boards: THREE.Matrix4[] = [];
  for (let b = 0; b < len; b += 500) {
    const s = Math.min(b + 250, len - 40);
    for (const sd of [0, 1] as const) {
      const q = beside(s / len, sd, 4);
      if (clear(q.x, q.z, 2, 6)) { boards.push(facing(q.x, ground(q.x, q.z).h, q.z, -q.outX, -q.outZ)); break; }
    }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, boards, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, boards, arch);

  // --- The real town, from OpenStreetMap (recipe L): houses and streets fill what the venue left free ---
  // No house within 6 m of the road or its barriers (as Sepang and Jeddah); hotel, marina and palms are already claimed
  const town = buildMapTown(kit, { id: "yas-marina", townStyle: "night", taken: (x, z) => kit.taken(x, z) || !clear(x, z, 6) }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch); // guests on the balconies

  return {
    skip: town ? ["masts", "city"] : ["masts"],
    update: town?.update,
    applyAtmosphere: (a) => {
      const k = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0; // same scale as the other night-lit venues
      for (const fn of onNight) fn(k);
      town?.setNight(k);
    },
  };
}

export const yasMarina: Venue = { build, load: () => loadMap("yas-marina") }; // made by: node scripts/circuit-3d.mjs map yas-marina
