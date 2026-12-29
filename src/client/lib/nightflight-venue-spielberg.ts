import * as THREE from "three";
import { extrudeDualWallProfile, groundUniforms, surfaceMaterial, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, planBox } from "./nightflight-buildings";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { fbm, smooth } from "./nightflight-noise";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Red Bull Ring, Spielberg, Styria, Austria. The 2026 race starts in the afternoon, so this is a daylight build only (our choice).
// Signature features (corner numbers as in the 2026 telemetry, 10 turns):
//  1. Niki Lauda Turn (T1), the uphill right-hander straight after the start line. The road climbs from the line (0 m) to its
//     high point near T3 (telemetry: 63 m of height over the lap). BUILT: concrete stands with people opposite the pit lane
//     along the pit straight (recipe A style, cut into the bank), a tiled concourse in front of them (recipe B), our own
//     boards (recipe E) and a stand on the outside of T1. Sources: formula1.com 2026 guide ("a pair of uphill right-handers"),
//     redbullring.com track guide (the incline of T1 "should not be underestimated"), Total Motorsport (renamed for Lauda in 2019).
//  2. T3, the lap's high point and slowest corner, the best overtaking spot. BUILT: a stand on its outside, a big steel bull on a
//     plinth on the slope above it, and a chalet (recipe J). Sources: Total Motorsport, redbullring.com (T3 is the best overtaking
//     spot, 60 km/h). The bull itself is a real landmark standing on a hill above a grandstand (dpa photo caption; Red Bull
//     interview calls it a giant metal sculpture); that it stands above T3 is OUR choice, no source places it.
//  3. The Munzer kink (T2) and the downhill second half: from T4 the lap drops "into a run of quick corners" (formula1.com). BUILT:
//     rows of spruce on both sides of the climb and along the descent (recipe G), stands on the outsides of T4 and T9, and
//     chalets (recipe J, ours) at T5 and T10.
//  4. Graz Turn (T7), "first drop into a dip and then climb again" (Total Motorsport). The telemetry shows the dip (12 m at
//     T7, from 31 m at T6). BUILT: a chalet and a stand beside it (ours), boards on the way up to T8.
//  5. The natural bowl in the Styrian mountains (formula1.com). BUILT: banks that rise round the track, a grey ridge, spruce on the
//     slopes, a village church on the rim and alpine farmsteads, all ours in detail.
// Also ours: the pit building, boards every few hundred metres (own panels: SLIPSTREAM, PIT WALL, NIGHT FLIGHT only) and the
// farmsteads. Known shared fault: the barrier panels that shared code draws print other app names (ERA COMPARE, WORLD ATLAS,
// TELEMETRY LAB, RACE RADIO); this file does not draw them. The T3 stand and sculpture appear together in Chase at 18 s (2026 R8).
// The town round the circuit (houses, streets, trees) is the real map from OpenStreetMap (recipe L, `loadMap`, made by
// `circuit-3d.mjs map spielberg`); the credit is shown on screen.
// Not claimed: where Rindt Turn is (sources
// give T8 or T9). The lap is 4.326 km by formula1.com; the 2026 telemetry gives 4291 m and nothing is placed at fixed coordinates.
// Sources: https://www.formula1.com/en/racing/2026/austria
//          https://www.redbullring.com/en/news/track-guide-to-the-red-bull-ring-pedal-to-metal-for-the-perfect-lap/
//          https://www.total-motorsport.com/red-bull-ring-corner-names-austrian-gp/
//          https://en.wikipedia.org/wiki/Red_Bull_Ring (lap length, 10 turns)
// ============================================================================

type Side = -1 | 1; // left, right

const wrap = (p: number) => ((p % 1) + 1) % 1;

/** Progress span of the pit straight: the zone that holds the start line (progress 0); else the longest. NaN when the lap has none. */
function longestStraight(circuit: BuiltCircuit3D): [number, number] {
  const holds0 = circuit.straightZones.find((s) => s.startProgress > s.endProgress);
  const z = holds0 ?? circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((b, s) => (!b || s.lengthM > b.lengthM ? s : b), null);
  return z ? [z.startProgress, z.endProgress] : [NaN, NaN];
}

/** Height of the track at the nearest point to (x, z). */
function trackHeight(circuit: BuiltCircuit3D, x: number, z: number): number {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return frames[k].pos[1];
}

export const spielberg: Venue = {
  load: () => loadMap("spielberg"), // made by: node scripts/circuit-3d.mjs map spielberg
  // The bowl: banks rise from the track edge to the rim, then a grey ridge closes the valley
  shape: (x, z, h, d) => {
    const bank = smooth(50, 280, d) * (35 + fbm(x / 210 + 9, z / 210) * 70);
    const ridge = (1 - Math.abs(2 * fbm(x / 900 + 3, z / 900 + 41) - 1)) ** 2.5;
    return h + bank + smooth(600, 1400, d) * ridge * 420;
  },
  // Open meadow inside the bowl, then forest on the banks; spruce takes over higher up
  woods: (x, z, d) => {
    const rag = (fbm(x / 40, z / 40) - 0.5) * 60;
    return {
      wood: smooth(150, 230, d + rag),
      conifer: smooth(0.44, 0.5, fbm(x / 300 + 3, z / 300 + 60) + smooth(450, 1100, d) * 0.2),
    };
  },
  build: buildSpielberg,
};

function buildSpielberg(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, group, arch, ground, claim, clear, settle, facing, instance, keep, rand, cx, cz, radius } = kit;
  const n = circuit.frames.length, L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const span = (a: number, b: number) => ((b - a) % 1 + 1) % 1;
  /** Progress every `step` metres from `from` across `width` (a fraction of the lap). */
  const along = (from: number, width: number, step: number): number[] => {
    const out: number[] = [];
    if (!Number.isFinite(from + width)) return out;
    for (let d = 0; d <= width * L; d += step) out.push(wrap(from + d / L));
    return out;
  };
  /** A point `beyond` metres past the barrier on `side`, and the inward direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n];
    const len = Math.hypot(f.right[0], f.right[2]), rx = f.right[0] / len, rz = f.right[2] / len, off = (wall + beyond) * side;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xb4b1a8, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), white = std(0xe8e8e4, 0.6);
  const seatsA = std(0xffffff, 0.75, { map: keep(makeCanvasTex(128, 16, (ctx) => { for (let k = 0; k < 16; k++) { ctx.fillStyle = ["#b2342b", "#e9e5db", "#b2342b", "#d9701f", "#22262c"][Math.floor(rand() * 5)]; ctx.fillRect(k * 8, 0, 8, 16); } }, true)) }), seatsB = std(0x9c3b32, 0.7), grey = std(0x7d8389, 0.8);
  const wood = std(0x6e4b2c, 0.9), shingle = std(0x3b3f44, 0.8), pitWall = std(0xd9dad6, 0.7), dark = std(0x23272c, 0.6);
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#e07a1f", "#56694a", "#9ea3aa"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 40 - 14 + 8);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

  // Every piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  const going = 0.9, rise = 0.55;
  /** A grandstand cut into the bank. Each row sinks into whatever ground is there, so the hill carries the stand; rows the bank covers are left out. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const s = spot(p, side, beyond), tx = s.inZ, tz = -s.inX;
    const roofY = s.y + 1.4 + rows * rise + 5.5;
    for (let r = 0; r < rows; r++) {
      const back = r * going + going / 2, rx = s.x - s.inX * back, rz = s.z - s.inZ * back;
      const top = s.y + 1.4 + r * rise, g = ground(rx, rz).h;
      claim(rx, rz, 8);
      if (g > top - 0.6) continue;
      const base = Math.min(g, top) - 2.5, h = top - base;
      put(concrete, makeBox(len, h, going, 0, h / 2, 0), facing(rx, base, rz, s.inX, s.inZ));
      put(seats, makeBox(len - 1, 0.12, going * 0.8, 0, h + 0.06, 0), facing(rx, base, rz, s.inX, s.inZ));
      // Spectators on the front edge of the row
      const fx = rx + s.inX * going / 2, fz = rz + s.inZ * going / 2;
      const crowdRow = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, 0.45, 0), uv = crowdRow.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, uv.getY(k));
      put(crowd, crowdRow, facing(fx, top + 0.1, fz, s.inX, s.inZ));
    }
    if (roof) {
      const mx = s.x - s.inX * (rows * going / 2), mz = s.z - s.inZ * (rows * going / 2);
      put(white, makeBox(len + 2, 0.5, rows * going + 6, 0, 0, 0), facing(mx, roofY, mz, s.inX, s.inZ));
      for (const back of [going / 2, (rows - 1) * going + going / 2]) for (const e of [-1, 1]) {
        const px = s.x - s.inX * back + tx * e * (len / 2 - 1), pz = s.z - s.inZ * back + tz * e * (len / 2 - 1), g = ground(px, pz).h, hp = roofY - g;
        if (hp > 0) put(steel, makeBox(0.4, hp, 0.4, 0, hp / 2, 0), facing(px, g, pz, s.inX, s.inZ));
      }
    }
  };

  // --- Main straight: the grandstand sits on the bank opposite the pit lane; the pit building runs along the pit side ---
  const [s0, s1] = longestStraight(circuit), pit = circuit.pitLanePoints;
  const mid = wrap(s0 + span(s0, s1) / 2);
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const f = frame(mid);
    const pcx = pit.reduce((s, q) => s + q[0], 0) / pit.length, pcz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (pcx - f.pos[0]) * f.right[0] + (pcz - f.pos[2]) * f.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;
  for (const p of along(s0, span(s0, s1), 120)) stand(p, grandSide, 16, 116, 16, seatsA, true);

  // The pit building: one 14 m garage module after another between the lane and the wall
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const p of along(s0, span(s0, s1), 14)) {
    const f = frame(p);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], sg = Math.sign(lane);
    if (Math.abs(lane) < 10 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 14 * sg), z = f.pos[2] + f.right[2] * (lane + 14 * sg);
    hall.push(facing(x, f.pos[1], z, -f.right[0] * sg, -f.right[2] * sg));
    claim(x, z, 12);
  }
  if (hall.length) {
    instance(makeBox(14, 9.5, 12, 0, 4.75, 0), pitWall, hall, arch);
    instance(makeBox(13.6, 3.2, 0.3, 0, 6, 6.1), dark, hall, arch);
    instance(makeBox(15.5, 0.7, 13, 0, 10, 0.5), dark, hall, arch);
  }

  // --- Smaller banked stands on the outside of Turns 1 and 3, when the 2026 layout has them ---
  for (const [num, seats] of [[1, seatsB], [3, grey]] as const) {
    const side = outside(num), c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (side && c && Number.isFinite(c.progress)) stand(c.progress, side, 18, 44, 7, seats, false);
  }

  // --- Alpine farmsteads on the bowl floor and lower banks: whitewashed house, gabled roof, timber barn, each turned to face the track ---
  const gable = (w: number, h: number, d: number, y: number) => {
    const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }).translate(0, y, -d / 2);
  };
  const plaster = std(0xe9e3d3, 0.9), terracotta = std(0x8a3d2b, 0.8), copper = std(0x4f8f7a, 0.5, { metalness: 0.3 }), bronze = std(0xc4271c, 0.4, { metalness: 0.5 }), stone = std(0x8d8a82, 0.9), horn = std(0xcfc3a2, 0.5);
  const houseAt: THREE.Matrix4[] = [], barnAt: THREE.Matrix4[] = [];
  for (let i = 0; i < 90 && houseAt.length < 9; i++) {
    const a = rand() * Math.PI * 2, r = radius * (0.55 + rand() * 0.9);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!clear(x, z, 16)) continue;
    const y = ground(x, z).h, e = 10;
    if (Math.abs(ground(x + e, z).h - ground(x - e, z).h) + Math.abs(ground(x, z + e).h - ground(x, z - e).h) > 9) continue; // not on a cliff
    houseAt.push(facing(x, y - 0.3, z, cx - x, cz - z));
    const bx = x + (cz - z) / Math.hypot(cx - x, cz - z) * 15, bz = z - (cx - x) / Math.hypot(cx - x, cz - z) * 15;
    if (clear(bx, bz, 8)) barnAt.push(facing(bx, ground(bx, bz).h - 0.3, bz, cx - bx, cz - bz));
    claim(x, z, 14);
  }
  instance(makeBox(11, 4.4, 8, 0, 2.2, 0), plaster, houseAt, arch);
  instance(gable(12.4, 3.4, 9.4, 4.4).rotateY(Math.PI / 2), terracotta, houseAt, arch);
  instance(makeBox(11.4, 0.5, 1.6, 0, 3.4, 4.7), wood, houseAt, arch); // balcony, as on every Styrian farmhouse
  instance(makeBox(7, 3.6, 5, 0, 1.8, 0), wood, barnAt, arch);
  instance(gable(8, 2.6, 6, 3.6).rotateY(Math.PI / 2), shingle, barnAt, arch);

  // --- The village church on the rim of the bowl: white nave, red roof, tower with a green onion dome, as seen from every Styrian valley ---
  {
    const c = circuit.corners.find((k) => k.number === 5 && !k.letter) ?? circuit.corners[Math.floor(circuit.corners.length / 2)];
    const f = frame(c?.progress ?? 0.5);
    let best: THREE.Matrix4 | null = null, bestH = -Infinity;
    for (let k = 0; k < 40; k++) { // a high spot clear of everything, 280 to 420 m from the track on whichever side has the slope
      const side: Side = k % 2 ? 1 : -1, off = 280 + (k >> 1) * 7, x = f.pos[0] + f.right[0] * side * off, z = f.pos[2] + f.right[2] * side * off, h = ground(x, z).h;
      if (h > bestH && clear(x, z, 20)) { bestH = h; best = facing(x, h - 0.4, z, -f.right[0] * side, -f.right[2] * side); claim(x, z, 20); }
    }
    if (best) {
      instance(makeBox(9, 8, 17, 0, 4, 0), plaster, [best], arch);
      instance(gable(10, 5.2, 18, 8).rotateY(Math.PI / 2), terracotta, [best], arch);
      instance(makeBox(5, 20, 5, 0, 10, 10.5), plaster, [best], arch);
      instance(new THREE.SphereGeometry(1, 14, 10).scale(3.1, 4.4, 3.1).translate(0, 22.6, 10.5), copper, [best], arch);
      instance(new THREE.ConeGeometry(0.9, 9, 8).translate(0, 29.4, 10.5), copper, [best], arch);
    }
  }

  // --- The bull: a big steel sculpture on a stone plinth on the hillside above the outside of Turn 3, looking down on the climb ---
  {
    const side = outside(3), c = circuit.corners.find((k) => k.number === 3 && !k.letter);
    if (side && c) {
      const s = spot(c.progress, side, 42), x = s.x, z = s.z, y = ground(x, z).h, at = facing(x, y - 0.5, z, s.inX, s.inZ, 3.8, 3.8, 3.8);
      // Show the profile on the climb. Turn the plinth and sculpture together.
      at.multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 3));
      claim(x, z, 14);
      const body = new THREE.SphereGeometry(1, 18, 12).scale(1.7, 1.05, 0.95).translate(0, 2.7, 0), hump = new THREE.SphereGeometry(1, 12, 10).scale(0.9, 0.75, 0.9).translate(0.9, 3.5, 0);
      const neck = new THREE.SphereGeometry(1, 12, 10).scale(0.9, 0.8, 0.75).translate(-1.5, 2.9, 0), head = new THREE.SphereGeometry(1, 12, 10).scale(0.75, 0.62, 0.55).translate(-2.3, 2.5, 0);
      // Local y=0 rests on the plinth. The legs extend into the curved body.
      const legHeight = 2.6;
      const legs = mergeGeometries([[-1, 0.62], [-1, -0.62], [1, 0.62], [1, -0.62]].map(([lx, lz]) => new THREE.CylinderGeometry(0.2, 0.15, legHeight, 8).translate(lx * 1.05, legHeight / 2, lz)));
      const horns = mergeGeometries([-1, 1].map((e) => new THREE.ConeGeometry(0.13, 1.2, 8).rotateX(e * 0.9).translate(-2.4, 3.1, e * 0.75)));
      instance(makeBox(3.4, 2.4, 5.6, 0, 1.2, 0), stone, [at], arch);
      instance(mergeGeometries([body, hump, neck, head, legs, new THREE.ConeGeometry(0.1, 1.5, 6).rotateZ(0.6).translate(1.9, 2.4, 0)].map((g) => g.translate(0, 2.4, 0))).rotateY(Math.PI / 2), bronze, [at], arch);
      instance(horns.translate(0, 2.4, 0).rotateY(Math.PI / 2), horn, [at], arch);
    }
  }

  // --- Recipe helpers (side 0 = left, 1 = right, as in the guide) ---
  const beside = (u: number, side: 0 | 1, off: number) => { const q = spot(u, side ? 1 : -1, off); return { x: q.x, y: q.y, z: q.z, outX: -q.inX, outZ: -q.inZ }; };
  const corner = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress;
  const sideOf = (num: number): 0 | 1 | null => { const o = outside(num); return o === null ? null : o < 0 ? 0 : 1; };

  // More banked stands, ours: outside T4 and T9, inside T7 (the Graz dip) and T10
  for (const [num, mode, seats] of [[4, 1, seatsB], [9, 1, grey], [7, -1, seatsB], [10, 1, grey]] as const) {
    const o = outside(num), u = corner(num);
    if (o && u !== undefined) stand(u, (o * mode) as Side, 18, 44, 7, seats, false);
  }

  // --- Recipe B: tiled concourse between the barrier and the stands of the pit straight ---
  const fine = densifyCircuit(circuit, 3), fsides = computeTrackside(fine, false);
  const soil: THREE.Texture[] = [];
  const paving = surfaceMaterial("spielberg-paving", groundUniforms(kit.sc, soil), [], /* glsl */ `
    vec2 slab = fract(vWPos.xz / 0.6), w = fwidth(vWPos.xz / 0.6) + 0.02;
    float line = max(1.0 - smoothstep(0.02, 0.02 + w.x, min(slab.x, 1.0 - slab.x)), 1.0 - smoothstep(0.02, 0.02 + w.y, min(slab.y, 1.0 - slab.y)));
    float near = 1.0 - smoothstep(15.0, 45.0, dist);
    col = vec3(0.58, 0.56, 0.52) * (0.8 + 0.4 * fbm2(vWPos.xz * 0.3)) * (1.0 - 0.35 * line * near);
    rough = 0.9;
  `);
  for (const t of soil) keep(t);
  const gi = grandSide < 0 ? 0 : 1, pitSpan = Number.isFinite(s0 + s1) ? span(s0, s1) : 0;
  const onPitStraight = (q: number) => Number.isFinite(s0 + s1) && span(s0 - 0.002, q) < pitSpan + 0.004;
  const walk = new THREE.Mesh(extrudeDualWallProfile(fine, { left: fsides[0].wall, right: fsides[1].wall },
    [[0.7, -0.6, 0], [0.7, 0.14, 0.1], [12, 0.14, 0.9], [12, -2, 1]],
    { mask: (i, side) => side === gi && onPitStraight(fine.frames[i].progress) && !fsides[side].gap[i] }), paving);
  walk.receiveShadow = true;
  arch.add(walk);

  // --- Recipe E: our own boards on posts, one or two in every 500 m of the lap. Only SLIPSTREAM, PIT WALL and NIGHT FLIGHT
  // read on them (the shared hoarding texture also prints other names, so it is not used here) ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeCanvasTex(1200, 100, (ctx) => {
    [["SLIPSTREAM", "#c8141c", "#ffffff"], ["PIT WALL", "#0f3a31", "#efe6cf"], ["NIGHT FLIGHT", "#101f49", "#ffffff"], ["SLIPSTREAM", "#15171b", "#ffffff"]].forEach(([word, bg, fg], i) => {
      ctx.fillStyle = bg; ctx.fillRect(i * 300, 0, 300, 100);
      ctx.fillStyle = fg; ctx.font = "bold 34px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(word, i * 300 + 150, 52);
    });
  })), roughness: 0.6 });
  const signs: THREE.Matrix4[] = [];
  for (const [m, side] of [[150, 0], [330, 1], [620, 0], [800, 1], [980, 0], [1180, 1], [1300, 0], [1580, 1], [1760, 0], [1960, 1], [2120, 0], [2300, 1], [2540, 0], [2700, 1], [2900, 0], [3120, 1], [3300, 0], [3480, 1], [3640, 0], [3880, 1], [4060, 0], [4220, 1]] as Array<[number, 0 | 1]>) {
    const q = beside(m / L, side, 4);
    if (clear(q.x, q.z, 2, 6)) { signs.push(facing(q.x, q.y, q.z, -q.outX, -q.outZ)); claim(q.x, q.z, 4); }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
  instance(new THREE.PlaneGeometry(14.6, 1.2).translate(0, 2.6, 0), boardMat, signs, arch);

  // --- Recipe G: spruce in rows beside the road: up the climb from T1 to T3, along the straight after it, and down the descent ---
  const firs: TreeSpot[] = [];
  for (const [from, to, side] of [[480, 1050, 0], [480, 1050, 1], [1100, 1380, 1], [1480, 2100, 0], [1520, 2100, 1], [2420, 2700, 0], [2440, 3000, 1], [3380, 3700, 0], [3380, 3700, 1]] as Array<[number, number, 0 | 1]>) {
    for (let m = from; m < to; m += 11 + rand() * 6) {
      const q = beside(m / L, side, 9 + rand() * 5);
      if (!clear(q.x, q.z, 4, 12)) continue;
      firs.push({ kind: "conifer", x: q.x, y: ground(q.x, q.z).h - 0.15, z: q.z, height: 13 + rand() * 7, open: true });
      claim(q.x, q.z, 4);
    }
  }
  group.add(buildForest(firs, rand, keep));

  // --- Recipe J: ours, Styrian chalets close behind the barrier: whitewashed storey, timber gable with a deep roof ---
  const towers = createTowers();
  for (const [num, side, back, wide, deep, high, wall, ridge] of [
    [3, "in", 16, 18, 10, 6.5, "#e6dfcf", 4.2], [5, "out", 14, 20, 10, 6, "#ddd3bd", 4], [7, "out", 14, 22, 11, 6.5, "#e6dfcf", 4.4], [10, "out", 14, 22, 10, 6, "#d8cdb4", 4],
  ] as Array<[number, "in" | "out", number, number, number, number, string, number]>) {
    const u = corner(num), o = sideOf(num);
    if (u === undefined || o === null) continue;
    const q = beside(u, (side === "out" ? o : 1 - o) as 0 | 1, back);
    const at = settle({ x: q.x, y: q.y, z: q.z, inX: -q.outX, inZ: -q.outZ }, wide / 2, deep);
    if (!at || !clear(at.x, at.z, wide / 2, 8)) continue;
    const x = at.x + q.outX * (deep / 2), z = at.z + q.outZ * (deep / 2), y = ground(x, z).h, rot = Math.atan2(-q.outX, -q.outZ);
    towers.volume(planBox(x, z, wide, deep, rot), y - 4, y + high, "stone", { tint: wall, lit: 0.3, base: y });
    put(shingle, gable(deep + 2.6, ridge, wide + 1.6, high).rotateY(Math.PI / 2), facing(x, y, z, -q.outX, -q.outZ));
    put(wood, makeBox(wide + 0.4, 0.4, 1.8, 0, high - 2.6, deep / 2 + 0.9), facing(x, y, z, -q.outX, -q.outZ)); // balcony on the track side
    claim(x, z, wide / 2 + 4);
  }
  towers.flush(arch);

  // --- The real town, from OpenStreetMap (recipe L): houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "spielberg" });
  if (town) buildPeople(kit, town.people, arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: town ? ["pit", "stands", "masts", "bridges", "city"] : ["pit", "stands", "masts", "bridges"], update: town?.update, planHeli: !!town };
}
