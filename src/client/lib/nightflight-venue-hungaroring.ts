import * as THREE from "three";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { makeHoardingTex } from "./nightflight-barriers";
import { buildPeople, type Person } from "./nightflight-people";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Hungaroring, Mogyoród, near Budapest, Hungary. The race starts in the afternoon, so this is a daylight build only.
// Signature features, with the source for each and what is ours:
//  1. Main straight and turn 1: a long straight (lengthened in 2003, Wikipedia) into a big braking zone and a right-hander
//     (formula1.com circuit guide). Built: one covered main stand along the straight, tricolour poles, an open stand on the
//     outside of turn 1 and our own boards on the run in. Stand size, roof and board text are ours.
//  2. Natural amphitheatre: "set in a natural amphitheater" (budapest.com), in a valley where "about 80 percent of it can be
//     seen from any point" (Wikipedia). Built: a ring of hills (shape), and grass banks with standing fans on the outside of
//     turns 2, 5, 10, 11 and 13, each with pop-up tents. The banks, their height, the tents and the crowd are ours.
//  3. Final corner hill: a Mercedes-AMG F1 feature names the final corner "up on the hill" as a favourite viewing spot, and
//     ticket guides place a trackside stand at the exit of turn 14 with a higher one on the hill behind it. Built: both stands
//     on the outside of turn 14 and the knoll under the upper one. The exact sizes and seat colours are ours.
//  4. Dry, dusty ground: Wikipedia says midsummer is "extremely hot and dry" and the sandy soil makes the track dusty. This is
//     the ochre ground in SCENERY, the stubble, and the hay bales; the bales and the Mogyoród village on the rim are ours.
// Layout 2026: corners are read from kit.circuit, so nothing sits in world coordinates. Sources: formula1.com circuit guide,
// en.wikipedia.org/wiki/Hungaroring, budapest.com/en/locations/hungaroring, mercedesamgf1.com ("why hungary is the best
// grand prix on the f1 calendar"), Motorsport Magazine (the 2003 changes).
// ============================================================================

type Side = -1 | 1; // left, right

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrap = (p: number) => ((p % 1) + 1) % 1;

/** Progress of the nearest track point, its height, and which side of it the point is on (negative left, positive right). */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  const f = frames[k];
  return { progress: k / frames.length, y: f.pos[1], lat: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}

/** The outside of a corner: a left-hander is run on its right-hand side. */
function outsideOf(circuit: BuiltCircuit3D, num: number): Side | null {
  const c = circuit.corners.find((k) => k.number === num && !k.letter);
  return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
}

/** Corners with a grass bank and fans on the outside. */
const BANKS = [2, 5, 10, 11, 13] as const;

/** Turn 1, turn 14 and the longest straight, by progress. NaN when the data lacks one. */
function anchors(circuit: BuiltCircuit3D) {
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  // The longest straight is the start straight and runs over the line: its end is past 1, so the middle is the middle
  const s0 = longest?.startProgress ?? NaN, s1 = (longest?.endProgress ?? NaN) + (longest && longest.endProgress < longest.startProgress ? 1 : 0);
  return { s0, s1, t1: at(1), t14: at(14) };
}

/** 1 inside from..to (may run over the line), easing at both edges. NaN bounds give 0. */
function during(p: number, from: number, to: number, soft: number) {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
}

export const hungaroring: Venue = {
  // Track level by the road; past the verge the land rises into a bowl of low hills, with a knoll above the final corner
  shape: (x, z, _h, d, circuit) => {
    const { progress: p, y, lat } = trackside(circuit, x, z), A = anchors(circuit), side14 = outsideOf(circuit, 14);
    const floor = y - 0.55;
    // The ring of hills is what makes the place: terraced slopes climb 60 to 110 m in a few hundred metres, then roll away
    const bowl = smooth(90, 380, d) * (0.6 + fbm(x / 380 + 5, z / 380) * 0.8) * 58;
    const far = smooth(420, 1600, d) * fbm(x / 1100 + 5, z / 1100) * 70;
    // The knoll under the upper stand at the final corner, on its outside only
    const knoll = side14 && lat * side14 > 0 ? during(p, A.t14 - 0.02, A.t14 + 0.004, 0.006) * smooth(30, 70, d) * smooth(170, 90, d) * 14 : 0;
    // Grass banks on the outside of the slow corners, where the fans stand
    let bank = 0;
    for (const num of BANKS) {
      const c = circuit.corners.find((k) => k.number === num && !k.letter), o = outsideOf(circuit, num);
      if (c && o && lat * o > 0) bank = Math.max(bank, during(p, c.progress - 0.007, c.progress + 0.007, 0.005));
    }
    return floor + bowl + far + knoll + bank * smooth(24, 42, d) * smooth(130, 80, d) * 6;
  },
  // Open grass by the road and the stands, broadleaf woods up the slopes, conifers in patches
  woods: (x, z, d, circuit) => {
    const { progress: p } = trackside(circuit, x, z), A = anchors(circuit);
    const open = during(p, A.s0, A.s1, 0.004) > 0.5 ? 70 : 40;
    const rag = (fbm(x / 30, z / 30) - 0.5) * 20;
    // Mostly stubble and meadow: woods only in belts and on the steepest slopes
    const belt = smooth(0.54, 0.62, fbm(x / 190 + 21, z / 190 + 8)) * 0.9 + smooth(260, 700, d) * 0.12;
    return { wood: clamp01(smooth(open - 4, open + 10, d + rag) * belt), conifer: smooth(0.62, 0.7, fbm(x / 220 + 3, z / 220 + 60)) * 0.5 };
  },
  build: buildHungaroring,
};

function buildHungaroring(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, arch, claim, clear, facing, instance, keep, rand, ground, cx, cz, radius, settle } = kit;
  const n = circuit.frames.length, A = anchors(circuit), pit = circuit.pitLanePoints;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** A spot `beyond` metres behind the barrier on `side`, on the ground, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };
  const outside = (num: number) => outsideOf(circuit, num);

  // The grandstands go on the side away from the pit lane
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(A.s0)) {
    const mid = frame(wrap((A.s0 + A.s1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa9a8a3, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), seat = std(0x9e3b32, 0.7), white = std(0xe4e6e5, 0.6);
  const people: Person[] = []; // everyone, drawn once at the end

  // Every piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    parts.set(mat, [...(parts.get(mat) ?? []), geo]);
  };

  /** A stand: rows step up and back from the barrier, crowd on the rows, optionally a roof on posts. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, roof: boolean) => {
    const going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise, s = settle(spot(p, side, beyond), len / 2, depth + 2);
    if (!s) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at); // base sunk into the ground
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going;
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seat, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      // Fans sit on the step, one every 0.55 m
      for (let a = -len / 2 + 0.8; a < len / 2 - 0.8; a += 0.55) {
        if (rand() > 0.9) continue;
        const q = new THREE.Vector3(a + (rand() - 0.5) * 0.12, y + 0.12, z - going * 0.45).applyMatrix4(at);
        people.push({ x: q.x, y: q.y, z: q.z, look: Math.atan2(s.inX, s.inZ), kind: "fan", sit: rand() > 0.05 });
      }
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // Covered main grandstand along the start straight, a smaller open stand on the outside of turn 1
  const Lm = circuit.totalLengthM;
  if (Number.isFinite(A.s0)) for (const k of [-1, 0, 1]) stand(wrap((A.s0 + A.s1) / 2 + (k * 108) / Lm), grandSide, 14, 108, 12, true); // one long covered stand, 320 m end to end
  // Banked stands on the outside of the slow infield corners, each facing the apex
  for (const [num, len, rows] of [[4, 34, 6], [8, 30, 5], [12, 34, 6]] as const) {
    const o = outside(num), c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (o && c) stand(c.progress, o, 16, len, rows, false);
  }
  const turn1 = outside(1);
  if (Number.isFinite(A.t1) && turn1) stand(A.t1, turn1, 16, 40, 5, false);

  // Final corner: a trackside stand at the exit, and a higher, roofed one on the knoll behind it
  const turn14 = outside(14);
  if (Number.isFinite(A.t14) && turn14) {
    stand(wrap(A.t14 + 0.006), turn14, 16, 44, 7, false);
    stand(wrap(A.t14 - 0.004), turn14, 38, 52, 9, true);
  }

  // --- Tricolour flags on tall poles along the main straight, in front of the stand, streaming with the lap ---
  if (Number.isFinite(A.s0)) {
    const flag = std(0xffffff, 0.9, { side: THREE.DoubleSide, map: keep(makeCanvasTex(8, 3, (ctx) => { ctx.fillStyle = "#c8312f"; ctx.fillRect(0, 0, 8, 1); ctx.fillStyle = "#f2f0ea"; ctx.fillRect(0, 1, 8, 1); ctx.fillStyle = "#3f7d45"; ctx.fillRect(0, 2, 8, 1); })) });
    flag.map!.magFilter = THREE.NearestFilter;
    const poles: THREE.Matrix4[] = [];
    for (let d = -150; d <= 150; d += 30) {
      const q = wrap((A.s0 + A.s1) / 2 + d / Lm), f = frame(q), s = spot(q, grandSide, 8);
      poles.push(facing(s.x, s.y, s.z, f.tangent[0], f.tangent[2]));
      claim(s.x, s.z, 3);
    }
    instance(new THREE.CylinderGeometry(0.09, 0.12, 11, 6).translate(0, 5.5, 0), steel, poles, arch);
    instance(new THREE.PlaneGeometry(3.6, 2.2).translate(-1.9, 9.8, 0), flag, poles, arch);
  }

  // --- Mogyoród on the slope: a cluster of cream houses with orange-red tile roofs round a church, high up on the rim of the bowl ---
  {
    const c = circuit.corners.find((k) => k.number === 6 && !k.letter), f = frame(c?.progress ?? 0.4);
    let bx = 0, bz = 0, bh = -Infinity;
    for (let k = 0; k < 60; k++) {
      const side: Side = k % 2 ? 1 : -1, off = 260 + (k >> 1) * 9, x = f.pos[0] + f.right[0] * side * off, z = f.pos[2] + f.right[2] * side * off, h = ground(x, z).h;
      if (h > bh && clear(x, z, 30)) { bh = h; bx = x; bz = z; }
    }
    if (bh > -Infinity) {
      const walls: THREE.Matrix4[] = [], roofs: THREE.Matrix4[] = [], wallCol: THREE.Color[] = [];
      const wallPal = ["#efe6cf", "#e8d9a8", "#f4efe4", "#dcc79a", "#e9d0b8"];
      for (let i = 0; i < 70 && walls.length < 26; i++) {
        const a = rand() * Math.PI * 2, r = 12 + Math.sqrt(rand()) * 70, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r;
        if (!clear(x, z, 8)) continue;
        const sc = 0.8 + rand() * 0.55, y = ground(x, z).h - 0.3, at = facing(x, y, z, f.pos[0] - x + (rand() - 0.5) * 120, f.pos[2] - z + (rand() - 0.5) * 120, sc, sc, sc);
        walls.push(at); roofs.push(at); wallCol.push(new THREE.Color(wallPal[Math.floor(rand() * wallPal.length)]));
        claim(x, z, 8);
      }
      instance(makeBox(9, 5, 11, 0, 2.5, 0), std(0xffffff, 0.9), walls, arch, wallCol);
      instance(new THREE.ConeGeometry(7.6, 3.2, 4).rotateY(Math.PI / 4).scale(1, 1, 1.22).translate(0, 6.6, 0), std(0xb8532f, 0.8), roofs, arch);
      const at = facing(bx, bh - 0.3, bz, f.pos[0] - bx, f.pos[2] - bz);
      instance(makeBox(9, 8, 16, 0, 4, 0), std(0xf0e9d6, 0.9), [at], arch);
      instance(new THREE.ConeGeometry(7.2, 4.4, 4).rotateY(Math.PI / 4).scale(1, 1, 1.8).translate(0, 10.2, 0), std(0x8c3a28, 0.8), [at], arch);
      instance(makeBox(4.6, 17, 4.6, 0, 8.5, 9.5), std(0xf0e9d6, 0.9), [at], arch);
      instance(new THREE.ConeGeometry(3.4, 9, 8).translate(0, 21.5, 9.5), std(0x5a6a60, 0.5, { metalness: 0.3 }), [at], arch);
      claim(bx, bz, 20);
    }
  }

  // --- Round hay bales left on the stubble, in short lines, on the open slopes between the track and the woods ---
  {
    const bales: THREE.Matrix4[] = [], bale = new THREE.CylinderGeometry(0.85, 0.85, 1.2, 12).rotateZ(Math.PI / 2).translate(0, 0.85, 0);
    for (let tries = 0; tries < 400 && bales.length < 120; tries++) {
      const a = rand() * Math.PI * 2, r = radius * (0.5 + rand() * 0.9), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, g = ground(x, z);
      if (g.d < 70 || g.d > 320 || !clear(x, z, 10)) continue;
      const dir = rand() * Math.PI, dx = Math.cos(dir), dz = Math.sin(dir);
      for (let k = 0; k < 6; k++) { const bx = x + dx * k * 3.1, bz = z + dz * k * 3.1; bales.push(facing(bx, ground(bx, bz).h - 0.1, bz, dx, dz)); }
      claim(x, z, 8);
    }
    instance(bale, std(0xd2b25c, 0.95), bales, arch);
  }

  // --- Grass banks on the outside of the slow corners: fans stand on the slope, tents behind them. The bank itself is in shape() ---
  {
    const tents: THREE.Matrix4[] = [], tentCol: THREE.Color[] = [], canopy = ["#e4e6e5", "#c8312f", "#e4e6e5", "#2f4c7c"];
    for (const num of BANKS) {
      const c = circuit.corners.find((k) => k.number === num && !k.letter), o = outside(num);
      if (!c || !o) continue;
      for (let along = -32; along <= 32; along += 2.6) for (let beyond = 12; beyond <= 46; beyond += 2.2) {
        const q = wrap(c.progress + (along + (rand() - 0.5) * 1.4) / Lm), t = spot(q, o, beyond + (rand() - 0.5) * 1.2);
        if (rand() > 0.8 || !clear(t.x, t.z, 1.2)) continue;
        people.push({ x: t.x, y: t.y, z: t.z, look: Math.atan2(t.inX, t.inZ), kind: "fan" });
      }
      for (const along of [-24, 0, 24]) {
        const t = spot(wrap(c.progress + along / Lm), o, 56);
        if (!clear(t.x, t.z, 5)) continue;
        tents.push(facing(t.x, t.y - 0.1, t.z, t.inX, t.inZ));
        tentCol.push(new THREE.Color(canopy[Math.floor(rand() * canopy.length)]));
        claim(t.x, t.z, 6);
      }
      const mid = spot(c.progress, o, 30);
      claim(mid.x, mid.z, 20);
    }
    instance(makeBox(5, 2.4, 5, 0, 1.2, 0), std(0xffffff, 0.8), tents, arch, tentCol);
    instance(new THREE.ConeGeometry(4.2, 1.6, 4).rotateY(Math.PI / 4).translate(0, 3.2, 0), std(0xdadcd8, 0.8), tents, arch);
  }

  // --- Our own boards on posts, on the run into turn 1 and at the corners where the lap is otherwise bare ---
  {
    const boardMat = std(0xffffff, 0.6, { map: keep(makeHoardingTex()) }), signs: THREE.Matrix4[] = [];
    const board = (w: number, h: number, count: number) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (count / 8));
      return g;
    };
    for (const m of [540, 1500, 2230, 3290, 3880]) {
      const side: Side = m === 540 ? (turn1 ? (-turn1 as Side) : grandSide) : (-pitSide as Side), t = spot(m / Lm, side, 10);
      if (clear(t.x, t.z, 4, 8)) { signs.push(facing(t.x, t.y, t.z, t.inX, t.inZ)); claim(t.x, t.z, 8); }
    }
    instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, signs, arch);
    instance(board(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, signs, arch);
  }

  // --- Recipe G: belts of tall broadleaf trees close behind the barrier on stretches the woods do not reach ---
  {
    const belt: TreeSpot[] = [];
    for (const [from, to, side] of [[670, 900, -1], [1300, 1650, 1], [2100, 2450, -1], [3200, 3420, 1], [3880, 3990, 1]] as const) {
      for (let m = from; m < to; m += 11) {
        const t = spot(m / Lm, side, 11 + rand() * 5);
        if (clear(t.x, t.z, 4, 12)) belt.push({ kind: "broadleaf", x: t.x, y: t.y - 0.15, z: t.z, height: 9 + rand() * 4, open: true });
      }
    }
    for (const t of belt) claim(t.x, t.z, 4);
    arch.add(buildForest(belt, rand, keep));
  }

  buildPeople(kit, people, arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // Daylight race: no floodlights, and no sponsor bridges over the track
  return { skip: ["stands", "masts", "bridges"] };
}
