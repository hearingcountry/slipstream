import * as THREE from "three";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Hungaroring, Mogyoród, near Budapest, Hungary. The race starts at 15:00 local, so this is a daylight build only.
// What makes it the Hungaroring: a 4.4 km lap of slow, twisting corners in a shallow natural bowl, with low wooded
// hills on every side and little of the outside world in view. A covered grandstand on the main straight, a small
// stand at turn 1, and a knoll above the final corner where spectators sit on benches and look back down the lap.
// Layout 2026: turns 1 and 14 and the longest straight are read from kit.circuit, so nothing sits in world coordinates.
// Sources: formula1.com circuit guide and Budapest page; Mercedes-AMG F1 feature (the hill at the final corner);
// Motorsport Magazine (the 2003 changes). No dated 2022–2026 layout change turned up, so the 2026 data is taken as is.
// Stand shapes, seat colour and the knoll's height are stylised guesses, not surveys.
// ============================================================================

type Side = -1 | 1; // left, right

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const wrap = (p: number) => ((p % 1) + 1) % 1;

/** Progress of the nearest track point and its height. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return { progress: k / frames.length, y: frames[k].pos[1] };
}

/** Turn 1, turn 14 and the longest straight, by progress. NaN when the data lacks one. */
function anchors(circuit: BuiltCircuit3D) {
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  return { s0: longest?.startProgress ?? NaN, s1: longest?.endProgress ?? NaN, t1: at(1), t14: at(14) };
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
    const { progress: p, y } = trackside(circuit, x, z), A = anchors(circuit);
    const floor = y - 0.55;
    // The ring of hills is what makes the place: terraced slopes climb 60 to 110 m in a few hundred metres, then roll away
    const bowl = smooth(90, 380, d) * (0.6 + fbm(x / 380 + 5, z / 380) * 0.8) * 58;
    const far = smooth(420, 1600, d) * fbm(x / 1100 + 5, z / 1100) * 70;
    const knoll = during(p, A.t14 - 0.02, A.t14 + 0.004, 0.006) * smooth(30, 70, d) * smooth(170, 90, d) * 12;
    return floor + bowl + far + knoll;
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
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  // The grandstands go on the side away from the pit lane
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(A.s0)) {
    const mid = frame(wrap((A.s0 + A.s1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa9a8a3, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), seat = std(0x9e3b32, 0.7), white = std(0xe4e6e5, 0.6), wood = std(0x7a5a3a, 0.9);
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#56694a"], skin = ["#e9c09a", "#d3a078", "#9c6a45"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 34);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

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
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seat, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // Covered main grandstand mid-straight, a smaller open stand on the outside of turn 1
  const Lm = circuit.totalLengthM;
  if (Number.isFinite(A.s0)) for (const k of [-1, 0, 1]) stand(wrap((A.s0 + A.s1) / 2 + (k * 108) / Lm), grandSide, 14, 108, 12, true); // one long covered stand, 320 m end to end
  // Banked stands on the outside of the slow infield corners, each facing the apex
  for (const [num, len, rows] of [[4, 34, 6], [8, 30, 5], [12, 34, 6]] as const) {
    const o = outside(num), c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (o && c) stand(c.progress, o, 16, len, rows, false);
  }
  const turn1 = outside(1);
  if (Number.isFinite(A.t1) && turn1) stand(A.t1, turn1, 16, 40, 5, false);

  // Final-corner knoll: a row of benches and a rail on the outside, looking back over the corner
  const turn14 = outside(14);
  if (Number.isFinite(A.t14) && turn14) {
    const s = spot(A.t14, turn14, 38), at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    claim(s.x, s.z, 10);
    for (const a of [-6, -2, 2, 6]) {
      put(wood, makeBox(2.4, 0.12, 0.7, a, 0.45, -1), at); // seat
      put(wood, makeBox(2.4, 0.5, 0.12, a, 0.75, -1.4), at); // back
      put(concrete, makeBox(2.2, 0.45, 0.6, a, 0.22, -1), at); // block under the seat
    }
    put(steel, makeBox(16, 0.9, 0.08, 0, 0.45, 2.5), at);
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

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // Daylight race: no floodlights, and no sponsor bridges over the track
  return { skip: ["stands", "masts", "bridges"] };
}
