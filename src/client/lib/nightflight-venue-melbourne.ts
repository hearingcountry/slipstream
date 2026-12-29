import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeCircuitMetrics, computeTrackside, densifyCircuit, makeBox, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, planBox } from "./nightflight-buildings";
import { fbm, mulberry, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type StandRow } from "./nightflight-people";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";
import { buildWater } from "./nightflight-water";
import { buildMarina, type Pier } from "./nightflight-boats";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { makeHoardingTex } from "./nightflight-barriers";

// ============================================================================
// Albert Park, Melbourne. Open parkland round a lake, with the city centre as a backdrop. Day circuit (no night light).
//
// Signature features, with the recipe that builds each one:
//   1. Albert Park Lake inside the loop; Lakeside Drive (T7-T13) runs along its shore with barriers and no run-off.
//      Built: toolbox water (buildWater) on a lake carved by shape(); recipe H jetty and boats; recipe J-style boathouse.
//   2. Grandstand opposite the pit complex on the main straight, a stand on the inside of T1 and one on the outside of T3.
//      Built: recipe A (open stand with crowd) at those places.
//   3. Melbourne's skyscrapers as the backdrop north of the park.
//      Built: createTowers().tower in a block grid, far enough out that it never hides the car from the helicopter.
//   4. Behind the barrier every 500 m (card 7): an avenue of park trees (recipe G) and hoardings on the right (recipe E).
//   5. The real houses and streets round the park, from OpenStreetMap (recipe L; "© OpenStreetMap contributors" on screen).
//      Counted from public/3d/melbourne.bin: 116 houses within 150 m of the road, 2,899 within 500 m.
//
// Sources: en.wikipedia.org/wiki/Albert_Park_Circuit (lake, clockwise, Lakeside Drive = T7-T13 with barriers at the shore, 14 turns,
// 5.278 km, rowing boathouses in the park); travel.grandprix.com.au/blog/grandstand-guide and f1experiences.com/blog/
// best-places-to-watch-the-action-australian-grand-prix (stand opposite the pit complex, stand at T1 infield, stand at T3 outfield);
// formula1.com circuit guide for 2026 (the city's skyscrapers as the backdrop).
//
// Ours, not sourced or surveyed: the exact lake outline (the water is whatever lies 26-86 m (plus a bank) from the road, so the shore is
// further from Lakeside Drive than the real one, which has barriers at the water), where the jetty and boathouse stand, the
// compass direction and distance of the skyline (we assume -z is north in the telemetry frame), the stand sizes, the avenue and boards.
// Not recipe-built: the shore path (it follows the carved lake contour, no recipe fits) and the terrain carving in shape().
// Recipe I (lamp light) does not apply: day circuit. Recipe D is not needed: the nearest tower is over 1 km out.
// ============================================================================

/**
 * The lake is not a traced outline: it is whatever part of the loop interior lies more than a setback away from the road,
 * the setback wobbling between 26 and 86 m so there are lawns and peninsulas. That keeps the water inside the lap whatever
 * the season's geometry, and puts it close to the track where the real road runs along Lakeside Drive.
 */
interface Loop { xs: Float32Array; zs: Float32Array }
let loopCache: { circuit: BuiltCircuit3D; loop: Loop } | null = null;
function loopOf(circuit: BuiltCircuit3D): Loop {
  if (loopCache?.circuit === circuit) return loopCache.loop;
  const f = circuit.frames.filter((_, i) => i % 3 === 0), loop = { xs: Float32Array.from(f, (p) => p.pos[0]), zs: Float32Array.from(f, (p) => p.pos[2]) };
  loopCache = { circuit, loop };
  return loop;
}
function insideLoop({ xs, zs }: Loop, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = xs.length - 1; i < xs.length; j = i++)
    if (zs[i] > z !== zs[j] > z && x < xs[i] + ((z - zs[i]) / (zs[j] - zs[i])) * (xs[j] - xs[i])) inside = !inside;
  return inside;
}
/** Metres into the lake (negative: on land or outside the loop). d is the distance to the track. */
function lakeDepth(circuit: BuiltCircuit3D, x: number, z: number, d: number): number {
  if (d < 30 || !insideLoop(loopOf(circuit), x, z)) return -999; // land, far from any water
  return d - (26 + 60 * smooth(0.5, 0.75, fbm(x / 330 + 4, z / 330 - 2)));
}

/** Lake surface, a little under the lowest point of the track so the track never sits in water. */
const waterY = (circuit: BuiltCircuit3D) => computeCircuitMetrics(circuit).minY - 1;

function shape(x: number, z: number, h: number, d: number, circuit: BuiltCircuit3D): number {
  // No stray ponds outside the lake: the land never dips to the waterline. Not beside the track, whose low end (T13-T14) it would bury.
  const y = waterY(circuit), dry = Math.max(h, y + 2.4 * smooth(20, 60, d));
  return dry + (y - 2.5 - dry) * smooth(0, 34, lakeDepth(circuit, x, z, d));
}

/** Open parkland: scattered broadleaf trees, a little denser further out where the backdrop starts. */
function woods(x: number, z: number, d: number, circuit: BuiltCircuit3D) {
  const lake = lakeDepth(circuit, x, z, d);
  if (lake > -14) return { wood: 0, conifer: 0 }; // water and a strip of shore stay clear; the path runs there
  const park = insideLoop(loopOf(circuit), x, z); // lawns inside the loop, trees along the water and outside
  const edge = 1 - smooth(14, 90, -lake);
  return { wood: (park ? 0.12 : 0.2 + 0.35 * smooth(150, 400, d)) + 0.65 * edge * (park ? 1 : 0), conifer: 0.03 };
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sc, group, arch, rand, claim, ground, clear, settle, facing, instance, radius } = kit, len = circuit.totalLengthM, y = waterY(circuit);
  const nightJobs: Array<(k: number) => void> = [];

  // --- Helpers (as in the template) ---
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, sc.street), n = fine.frames.length;
  /** A point `off` metres behind the barrier, with the direction away from the road. Side 0 = left, 1 = right. */
  const beside = (u: number, side: 0 | 1, off: number) => {
    const f = sampleFrame(fine.frames, u), s = side ? 1 : -1, l = (sides[side].wall[Math.floor(f.progress * n) % n] + off) * s;
    return { x: f.pos[0] + f.right[0] * l, y: f.pos[1], z: f.pos[2] + f.right[2] * l, outX: f.right[0] * s, outZ: f.right[2] * s };
  };
  const corner = (number: number) => circuit.corners.find((c) => c.number === number && !c.letter)?.progress;
  const towers = createTowers();
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: 0.5, metalness: 0.5 });

  // --- Lake (water recipe): the toolbox water shader on a sheet that only shows where the terrain is carved below it ---
  const lake = buildWater(kit.cx, kit.cz, y, kit.uTime), R = radius + 80;
  lake.geometry.dispose();
  lake.geometry = new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2);
  (lake.material as THREE.MeshStandardMaterial).color.set(0x3d7479);
  lake.name = "AlbertParkLake";
  group.add(lake);

  // --- Shore: sample the carved terrain, claim the water for the tree pass, trace the dry contour 1.5 m above the water ---
  const STEP = 14, N = Math.ceil((R * 2) / STEP) + 1, x0 = kit.cx - R, z0 = kit.cz - R;
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const g = ground(x0 + i * STEP, z0 + j * STEP);
    H[j * N + i] = g.d > 400 ? 9 : g.h - y;
    if (H[j * N + i] < 2.6 && g.d > 34) claim(x0 + i * STEP, z0 + j * STEP, 11);
  }
  const pv: number[] = [], pi: number[] = [], shoreSeg: Array<[number, number, number, number]> = [];
  const LEVEL = 1.5, cross = (a: number, b: number) => (LEVEL - a) / (b - a);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const v = [H[j * N + i], H[j * N + i + 1], H[(j + 1) * N + i + 1], H[(j + 1) * N + i]], px = x0 + i * STEP, pz = z0 + j * STEP;
    const hit: Array<[number, number]> = [];
    // Edges: top, right, bottom, left
    if (v[0] < LEVEL !== v[1] < LEVEL) hit.push([px + cross(v[0], v[1]) * STEP, pz]);
    if (v[1] < LEVEL !== v[2] < LEVEL) hit.push([px + STEP, pz + cross(v[1], v[2]) * STEP]);
    if (v[3] < LEVEL !== v[2] < LEVEL) hit.push([px + cross(v[3], v[2]) * STEP, pz + STEP]);
    if (v[0] < LEVEL !== v[3] < LEVEL) hit.push([px, pz + cross(v[0], v[3]) * STEP]);
    if (hit.length !== 2) continue;
    const [[ax, az], [bx, bz]] = hit, len2 = Math.hypot(bx - ax, bz - az);
    if (len2 < 0.5) continue;
    const ga = ground(ax, az), gb = ground(bx, bz);
    if (ga.d < 36 || gb.d < 36) continue; // the path stops short of the road
    const nx = (-(bz - az) / len2) * 1.6, nz = ((bx - ax) / len2) * 1.6, ux = ((bx - ax) / len2) * 0.9, uz = ((bz - az) / len2) * 0.9, k = pv.length / 3;
    pv.push(ax - ux - nx, ga.h + 0.2, az - uz - nz, ax - ux + nx, ga.h + 0.2, az - uz + nz, bx + ux - nx, gb.h + 0.2, bz + uz - nz, bx + ux + nx, gb.h + 0.2, bz + uz + nz);
    pi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k, k + 2, k + 1, k + 1, k + 2, k + 3);
    shoreSeg.push([ax, az, bx - ax, bz - az]);
  }
  const pathGeo = new THREE.BufferGeometry();
  pathGeo.setAttribute("position", new THREE.Float32BufferAttribute(pv, 3));
  pathGeo.setIndex(pi);
  pathGeo.computeVertexNormals();
  const path = new THREE.Mesh(pathGeo, new THREE.MeshStandardMaterial({ color: 0xb4a58a, roughness: 0.96 }));
  path.name = "LakesidePromenade";
  path.receiveShadow = true;
  group.add(path);

  // --- Jetty and boats (recipe H) with a boathouse (recipe J pattern), on the shore nearest the road along the back straight ---
  const lap = (x: number, z: number) => fine.frames.reduce((best, f, i) => ((f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2 < best[0] ? [(f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2, i / n] : best), [Infinity, 0])[1];
  const onBack = shoreSeg.filter((sg) => { const u = lap(sg[0], sg[1]); return u > 0.45 && u < 0.6 && ground(sg[0], sg[1]).d > 40; });
  let pick = onBack[0] ?? shoreSeg[0];
  for (const sg of onBack) if (ground(sg[0], sg[1]).d < ground(pick[0], pick[1]).d) pick = sg;
  if (pick) {
    const [sx, sz, tx, tz] = pick, e = 6, tl = Math.hypot(tx, tz) || 1;
    // Direction towards the water: downhill
    let wx = ground(sx - e, sz).h - ground(sx + e, sz).h, wz = ground(sx, sz - e).h - ground(sx, sz + e).h;
    const wl = Math.hypot(wx, wz) || 1;
    wx /= wl; wz /= wl; // unit vector pointing into the lake
    const wet = (x: number, z: number) => ground(x, z).h < y - 0.8;
    let plen = 46;
    while (plen > 18 && !wet(sx + wx * (plen - 6), sz + wz * (plen - 6))) plen -= 4; // the pier must end in water
    // The marina recipe moors yachts up to 52 m; squeezing the dice keeps only its two smallest craft on a park lake
    const small = { ...kit, rand: () => 0.45 * rand() };
    nightJobs.push(buildMarina(small, y, [{ x: sx - wx * 6, z: sz - wz * 6, dx: wx, dz: wz, len: plen }], wet));
    const rot = Math.atan2(wx, wz);
    for (const [back, along] of [[12, 22], [12, -22], [18, 22], [18, -22], [26, 0]]) {
      const hx = sx - wx * back + (tx / tl) * along, hz = sz - wz * back + (tz / tl) * along, hy = ground(hx, hz).h;
      // the shore strip is claimed as water, so `clear` would refuse it: check dry land and room to the road by hand, along the house
      if ([-10, 0, 10].some((k) => { const g = ground(hx + (tx / tl) * k, hz + (tz / tl) * k); return g.h < y + 1.2 || g.d < 24; })) continue;
      towers.volume(planBox(hx, hz, 20, 9, rot), hy - 2, hy + 4.2, "plain", { tint: "#e6e1d3", lit: 0.2, base: hy });
      towers.volume(planBox(hx, hz, 21.5, 10.5, rot), hy + 4.2, hy + 6.4, "plain", { tint: "#7a4a40", top: planBox(hx, hz, 17, 0.5, rot) });
      claim(hx, hz, 16);
      break;
    }
  }

  // --- Grandstands (recipe A): main straight opposite the pits, T1 inside, T3 outside ---
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
  const stand = (u: number, side: 0 | 1, rows = 14) => {
    const TREAD = 0.8, RISE = 0.43, WIDE = 24, deep = rows * TREAD, p = beside(u, side, 3); // real step sizes
    const spot = settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, deep + 1);
    if (!spot) return;
    const m = facing(spot.x, spot.y, spot.z, spot.inX, spot.inZ), top = (r: number) => 2 + r * RISE;
    instance(mergeGeometries(Array.from({ length: rows }, (_, r) => makeBox(WIDE, top(r) + 4, TREAD, 0, (top(r) - 4) / 2, -(r + 0.5) * TREAD))), concrete, [m], arch);
    const seats = Array.from({ length: rows }, (_, r): StandRow => {
      const at = (x: number) => new THREE.Vector3(x, top(r) + 0.45, -(r + 0.6) * TREAD).applyMatrix4(m); // the bench is 45 cm above the step
      return { from: at(-WIDE / 2 + 0.4), to: at(WIDE / 2 - 0.4), look: Math.atan2(spot.inX, spot.inZ) };
    });
    buildStandCrowd(kit, seats, arch);
    claim(spot.x - spot.inX * (deep / 2), spot.z - spot.inZ * (deep / 2), WIDE / 2 + 2);
  };
  for (const s of [5120, 5150, 5180]) stand(s / len, 1); // the pit building is on the left, so the main-straight stands are on the right
  const u1 = corner(1), u3 = corner(3);
  if (u1 !== undefined) stand(u1 - 40 / len, 1);
  if (u3 !== undefined) stand(u3, 0);

  // --- Skyline (towers recipe): the city centre as a backdrop across the park, far enough that it never hides the car ---
  const city = mulberry(2026), b = circuit.bounds, mid = (b.minX + b.maxX) / 2;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) {
    const x = mid - 760 + i * 190 + (city() - 0.5) * 70, z = b.minZ - 1000 - j * 180 + (city() - 0.5) * 60;
    const peak = 1 - Math.abs(i - 4) / 5, h = 45 + 215 * city() ** 1.6 * peak + 30 * city();
    towers.tower(x, ground(x, z).h - 0.5, z, 34 + city() * 18, 30 + city() * 14, h, 0.35 + (city() - 0.5) * 0.1, city);
  }

  // --- Behind the barrier (card 7): an avenue of park trees in every 500 m of the lap (recipe G), boards on the straights (recipe E) ---
  const avenue: TreeSpot[] = [];
  for (let k = 0; k * 500 < len; k++) for (let s = k * 500 + 80; s < Math.min(len, k * 500 + 420); s += 10) {
    const first = k % 2 ? 1 : 0, p = [beside(s / len, first, 6), beside(s / len, first ? 0 : 1, 6)].find((q) => clear(q.x, q.z, 4, 12));
    if (!p) continue;
    avenue.push({ kind: "broadleaf", x: p.x, y: ground(p.x, p.z).h - 0.15, z: p.z, height: 9 + rand() * 2, open: true });
  }
  for (const t of avenue) claim(t.x, t.z, 4);
  group.add(buildForest(avenue, rand, kit.keep));

  const boardMat = new THREE.MeshStandardMaterial({ map: kit.keep(makeHoardingTex()), roughness: 0.6 });
  /** The texture holds eight boards; `count` is how many of them show. */
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const signs: THREE.Matrix4[] = [];
  for (let k = 0; k * 500 < len; k++) for (const s of [k * 500 + 250, k * 500 + 270, k * 500 + 290]) {
    const p = beside(s / len, 1, 4);
    if (clear(p.x, p.z, 2, 6)) signs.push(facing(p.x, ground(p.x, p.z).h, p.z, -p.outX, -p.outZ));
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);

  // --- The real town, from OpenStreetMap (recipe L): houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "melbourne" }); // null when the map is missing
  if (town) {
    buildPeople(kit, town.people, arch);
    nightJobs.push(town.setNight);
  }

  towers.flush(arch);
  nightJobs.push(towers.setNight);
  return { skip: ["city"], update: town?.update, planHeli: !!town, applyAtmosphere: (a) => { const k = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0; for (const job of nightJobs) job(k); } };
}

export const melbourne: Venue = {
  load: () => loadMap("melbourne"), // made by: node scripts/circuit-3d.mjs map melbourne
  shape, woods, build,
};
