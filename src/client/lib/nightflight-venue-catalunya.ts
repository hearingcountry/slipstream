import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { densifyCircuit, makeCanvasTex, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { makeHoardingTex } from "./nightflight-barriers";

// ============================================================================
// Circuit de Barcelona-Catalunya, Montmeló, north-east of Barcelona. 2026 round 7 (14 June), race 13:00 UTC = 15:00
// local, so this is a daylight build only. 14 turns, 4.657 km (formula1.com circuit guide; Wikipedia).
// Signature features, each with its corner:
// 1. Turn 1, right at the end of the main straight: the main passing spot. Stand, 220 m long, with a roof. Source: formula1.com
//    circuit guide ("Turn 1 pretty much the only spot you can pass at"). Built by cornerStand(1).
// 2. Turns 3 and 9, long right-handers with wide open run-off. Turn 3 gets a small stand, Turn 9 an earth bank. Source:
//    formula1.com circuit guide (long corners through Turns 3 to 4 and Turn 9); Pirelli (Turn 3 long right-hander).
// 3. Turn 10, the overtaking point with a stand. Source: Red Bull 2026 circuit guide (Turn 1 or Turn 10 for watching
//    passes). Built by cornerStand(10).
// 4. Main grandstand across from the pit lane, on the start/finish straight, with a long white roof. Pit hall (430 m)
//    and start gantry. Source: Sky Sports circuit guide ("the main grandstand is instantly recognisable"; older 16-turn
//    layout, so only the grandstand is taken from it). Pit hall, gantry, sign: ours.
// Not sourced, so ours: the Aleppo pine over dry scrub, the ridge behind the car parks, and the tones of the buildings.
// Turns 4 and 5 are a downhill braking zone (formula1.com): the height comes from the telemetry, not a built feature.
// Layout 2026: corners and the longest straight are read from kit.circuit by number and progress. Nothing sits at a
// fixed world coordinate, so each season's telemetry moves the scenery with the track.
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel

interface Zone { from: number; to: number; side: Side; open: number; paved?: [number, number] }
interface Layout {
  zones: Zone[]; pitSide: Side; straight: [number, number];
  t3: number; t9: number; out3: Side; out9: Side; // progress of Turns 3 and 9, and the outside of each
}

const wrap = (x: number) => ((x % 1) + 1) % 1;
const flip = (s: Side): Side => (s < 0 ? 1 : -1);
/** 1 inside from..to (which may run over the line), easing over `soft` of a lap at both ends. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const t = to < from ? to + 1 : to, q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(t + soft, t - soft, q);
};

const memo = new WeakMap<BuiltCircuit3D, Layout>();
/** Corners, the longest straight, and the side the pit lane lies on, from this season's telemetry. */
function layout(circuit: BuiltCircuit3D): Layout {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const corner = (k: number) => circuit.corners.find((c) => c.number === k && !c.letter) ?? circuit.corners.find((c) => c.number === k);
  const at = (k: number) => corner(k)?.progress ?? NaN;
  /** The outside of a corner: a right-hander is run on its left. */
  const outside = (k: number): Side => (corner(k)?.direction === "Right" ? -1 : 1);
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const straight: [number, number] = longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN];
  const mid = sampleFrame(circuit.frames, Number.isFinite(straight[0]) ? wrap(straight[0] + wrap(straight[1] - straight[0]) / 2) : 0);
  const pit = circuit.pitLanePoints, m = Math.max(1, pit.length);
  const lat = pit.reduce((s, q) => s + (q[0] - mid.pos[0]) * mid.right[0] + (q[2] - mid.pos[2]) * mid.right[2], 0) / m;
  const pitSide: Side = lat < 0 ? -1 : 1;
  const t3 = at(3), t9 = at(9), out3 = outside(3), out9 = outside(9);
  const zones: Zone[] = [
    { from: straight[0], to: straight[1], side: pitSide, open: 150, paved: [60, 150] }, // pit side: the lane, the pit building, then car parks
    { from: straight[0], to: straight[1], side: flip(pitSide), open: 60 }, // grandstand side
    { from: t3 - 0.012, to: t3 + 0.012, side: out3, open: 64 }, // Turn 3: wide run-off
    { from: t9 - 0.012, to: t9 + 0.012, side: out9, open: 60 }, // Turn 9: wide run-off
  ];
  const out: Layout = { zones, pitSide, straight, t3, t9, out3, out9 };
  memo.set(circuit, out);
  return out;
}

/** Progress of the nearest track frame, its height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  let f = circuit.frames[0], best = Infinity;
  for (const g of circuit.frames) {
    const d = (g.pos[0] - x) ** 2 + (g.pos[2] - z) ** 2;
    if (d < best) { best = d; f = g; }
  }
  return { progress: f.progress, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}

/** Metres of open ground around this spot, and whether it is tarmac car park. */
function clearing(circuit: BuiltCircuit3D, x: number, z: number, d: number) {
  const { progress: p, right } = trackside(circuit, x, z);
  let room = 14, paved = 0;
  for (const zone of layout(circuit).zones) {
    if (Math.sign(right) !== zone.side || during(p, zone.from, zone.to, 0.004) < 0.5) continue;
    room = Math.max(room, zone.open);
    if (zone.paved && d > zone.paved[0] && d < zone.paved[1]) paved = 1;
  }
  return { room, paved };
}

export const catalunya: Venue = {
  // The ground by the track is levelled to the road, then the hills of Montmeló rise beyond the car parks and woods
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), { paved } = clearing(circuit, x, z, d), base = y - 0.55;
    const ridge = (1 - Math.abs(2 * fbm(x / 1000 + 4, z / 1000 + 33) - 1)) ** 2; // the Serralada de la Marina behind the circuit
    return base + (h - base) * smooth(40, 240, d) * (1 - 0.85 * paved) * 0.85 + smooth(500, 1500, d) * ridge * 190;
  },
  // Aleppo pine in patches over scrub: thinner than the forests elsewhere, open where the car parks and run-offs are
  woods: (x, z, d, circuit) => {
    const { room, paved } = clearing(circuit, x, z, d);
    const rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    return {
      wood: smooth(room - 4, room + 6, d + rag * smooth(20, 60, room)) * (1 - paved) * 0.85 * smooth(0.5, 0.62, fbm(x / 240 + 17, z / 240 + 5)), // pine in patches over open scrub
      conifer: 0.6 + 0.3 * fbm(x / 180 + 9, z / 180 + 70),
      paved,
    };
  },
  build: buildCatalunya,
};

function buildCatalunya(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, rand, keep, front } = kit;
  const fine = densifyCircuit(circuit, 3), n = fine.frames.length, stepM = circuit.totalLengthM / n;
  const { pitSide, straight, t3, t9, out3, out9 } = layout(circuit), hw = circuit.trackHalfWidthM;
  const span = (from: number, to: number) => ({ a: Math.round(wrap(from) * n), count: Math.max(2, Math.round(wrap(to - from) * n)) });

  /** A strip along the lap: `gapAt` gives metres from the centreline on `side` for each frame; each profile point is (metres out, metres up) from that line. */
  const ribbon = (from: number, to: number, side: Side, gapAt: (i: number) => number, prof: Array<[number, number]>, mat: THREE.Material) => {
    const { a, count } = span(from, to), cols = prof.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = 0; r <= count; r++) {
      const i = (a + r) % n, f = fine.frames[i], g = gapAt(i), ox = f.right[0] * side, oz = f.right[2] * side;
      const base = ground(f.pos[0] + ox * g, f.pos[2] + oz * g).h; // sit on the terrain, not the track
      prof.forEach(([u, v], j) => {
        pos.push(f.pos[0] + ox * (g + u), base + v, f.pos[2] + oz * (g + u));
        uv.push((r * stepM) / 12, j / (cols - 1));
      });
      if (r < count) for (let j = 0; j < cols - 1; j++) { const v = r * cols + j; idx.push(v, v + cols, v + 1, v + 1, v + cols, v + cols + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    arch.add(mesh);
  };

  const concrete = new THREE.MeshStandardMaterial({ color: 0xb8b3a6, roughness: 0.92, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2c4550, roughness: 0.15, metalness: 0.5, side: THREE.DoubleSide });
  const earth = new THREE.MeshStandardMaterial({ color: 0x8f8457, roughness: 1, side: THREE.DoubleSide });
  const teal = new THREE.MeshStandardMaterial({ color: 0x1f7a78, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x586068, roughness: 0.5, metalness: 0.6 });
  const sign = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(512, 64, (ctx) => { ctx.fillStyle = "#13353a"; ctx.fillRect(0, 0, 512, 64); ctx.fillStyle = "#f3efe4"; ctx.font = "700 34px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("SLIPSTREAM \u00b7 PIT WALL", 256, 34); })),
    roughness: 0.6,
  });
  const SEAT = ["#a8362c", "#c9a470", "#2f4a5e", "#d9d6cc"];
  const seats = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(64, 256, (ctx) => {
      ctx.fillStyle = "#6f6b62"; ctx.fillRect(0, 0, 64, 256);
      for (let row = 0; row < 16; row++) {
        ctx.fillStyle = SEAT[Math.floor(rand() * SEAT.length)];
        ctx.fillRect(0, row * 16 + 3, 64, 10);
      }
    }, true)),
    roughness: 0.85, side: THREE.DoubleSide,
  });

  /** Terraced concrete stand, its front `beyond` metres behind the barrier, with an optional roof. */
  const stand = (from: number, to: number, side: Side, depth: number, height: number, roof: boolean, beyond = 6) => {
    const gapAt = (i: number) => front[side < 0 ? 0 : 1][i] + beyond;
    const tiers = Math.max(3, Math.round(height / 1.4)), step = depth / tiers, rise = height / tiers;
    const terraces: Array<[number, number]> = [[0, 0]];
    for (let k = 1; k <= tiers; k++) terraces.push([(k - 1) * step, k * rise], [k * step, k * rise]);
    terraces.push([depth, 0]);
    ribbon(from, to, side, gapAt, terraces, seats);
    const top = height + (roof ? 3 : 1.5);
    ribbon(from, to, side, gapAt, [[depth, 0], [depth + 0.8, 0], [depth + 0.8, top], [depth, top]], concrete);
    if (roof) ribbon(from, to, side, gapAt, [[-1, height + 3], [depth + 4, height + 3], [depth + 4, height + 3.6], [-1, height + 3.6]], white);
    const { a, count } = span(from, to);
    for (let r = 0; r <= count; r += 2) {
      const f = fine.frames[(a + r) % n], gap = gapAt((a + r) % n);
      for (let u = -4; u <= depth + 6; u += 8) claim(f.pos[0] + f.right[0] * side * (gap + u), f.pos[2] + f.right[2] * side * (gap + u), 4);
    }
  };

  // Pit lane offset per frame, from the lane points near it on the pit side (memoised: the hall is four strips)
  const laneCache = new Map<number, number>();
  const laneAt = (i: number) => {
    const hit = laneCache.get(i);
    if (hit !== undefined) return hit;
    const f = fine.frames[i];
    let sum = 0, count = 0;
    for (const q of circuit.pitLanePoints) {
      const dx = q[0] - f.pos[0], dz = q[2] - f.pos[2], lat = dx * f.right[0] + dz * f.right[2];
      if (dx * dx + dz * dz < 35 * 35 && Math.sign(lat) === pitSide) { sum += Math.abs(lat); count++; }
    }
    const v = count ? sum / count : hw + 12;
    laneCache.set(i, v);
    return v;
  };

  if (Number.isFinite(straight[0])) {
    // Centre everything on the pit lane, which is where the start line is
    let near = 0;
    const pp = circuit.pitLanePoints;
    if (pp.length > 2) {
      const px = pp.reduce((q, c) => q + c[0], 0) / pp.length, pz = pp.reduce((q, c) => q + c[2], 0) / pp.length;
      for (let i = 0; i < n; i++) if ((fine.frames[i].pos[0] - px) ** 2 + (fine.frames[i].pos[2] - pz) ** 2 < (fine.frames[near].pos[0] - px) ** 2 + (fine.frames[near].pos[2] - pz) ** 2) near = i;
    } else near = Math.round(wrap(straight[0] + wrap(straight[1] - straight[0]) / 2) * n) % n;
    const mid = fine.frames[near].progress, hw1 = 215 / circuit.totalLengthM; // the building and the stand are about 430 m long

    // Main grandstand across from the pit lane: two tiers with a long white roof
    stand(mid - hw1 * 1.1, mid + hw1 * 1.1, flip(pitSide), 18, 14, true, 14);
    stand(mid - hw1 * 0.55, mid + hw1 * 0.55, flip(pitSide), 8, 5, false, 4); // lower stand in front, a different seat band

    // Pit building: one long hall between the lane and the wall. Concrete base, glass band, deep white overhang, teal sign band.
    const gapAt = (i: number) => laneAt(i) + 6, depth = 14, from = mid - hw1, to = mid + hw1;
    ribbon(from, to, pitSide, gapAt, [[0, -1], [0, 2.5]], concrete);
    ribbon(from, to, pitSide, gapAt, [[0, 2.5], [0, 6]], glass);
    ribbon(from, to, pitSide, gapAt, [[0, 6], [0, 7.4]], teal);
    ribbon(from, to, pitSide, gapAt, [[0, 7.4], [0, 9.6]], white);
    ribbon(from, to, pitSide, gapAt, [[depth, -1], [depth, 9.6]], concrete);
    ribbon(from, to, pitSide, gapAt, [[-6, 9.7], [-3, 10.2], [depth + 1, 10.4], [depth + 1, 10.9], [-3, 10.7], [-6, 10.1], [-6, 9.7]], white); // overhanging roof
    const { a, count } = span(from, to);
    for (let r = 0; r <= count; r += 6) {
      const f = fine.frames[(a + r) % n], g = gapAt((a + r) % n) + depth / 2;
      claim(f.pos[0] + f.right[0] * pitSide * g, f.pos[2] + f.right[2] * pitSide * g, 9);
    }

    // The gantry over the start line: two legs, a deep beam and a sign with an invented sponsor name
    const sf = fine.frames[near], wid = Math.max(laneAt(near) + 8, hw + 12) + 4, inner = hw + 14, top = sf.pos[1] + 9.2, yaw = Math.atan2(sf.tangent[0], sf.tangent[2]);
    const at = (u: number) => [sf.pos[0] + sf.right[0] * u, sf.pos[2] + sf.right[2] * u] as const; // u metres to the right of the centreline
    const beam = (u: number, y: number, w: number, h: number, d: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), [x, z] = at(u);
      m.position.set(x, y, z); m.rotation.y = yaw; m.castShadow = true; arch.add(m);
    };
    for (const u of [pitSide * wid, -pitSide * inner]) {
      const [x, z] = at(u), gy = ground(x, z).h;
      beam(u, (gy + top) / 2, 1.4, top - gy, 1.4, steel);
      claim(x, z, 4);
    }
    const mid2 = (pitSide * (wid - inner)) / 2, len2 = wid + inner;
    beam(mid2, top + 0.2, len2, 1.6, 1.2, steel);
    beam(mid2, top + 0.2, len2 * 0.62, 1.2, 1.3, sign); // the sign sits proud of the beam on both faces
  }

  // The big stands round the first and last corners: Turn 1 at the end of the straight, the hairpin, and the final chicane
  const cornerStand = (num: number, len: number, depth: number, height: number, roof: boolean) => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (c) stand(c.progress - len / 2 / circuit.totalLengthM, c.progress + len / 2 / circuit.totalLengthM, c.direction === "Right" ? -1 : 1, depth, height, roof);
  };
  cornerStand(1, 220, 14, 9, true); cornerStand(10, 120, 10, 6, false); cornerStand(13, 110, 10, 6, true); cornerStand(14, 130, 12, 7, false);

  // Turn 3: a small stand on the outside of the wide right-hander
  if (Number.isFinite(t3)) stand(t3 - 0.01, t3 + 0.01, out3, 7, 5, false);

  // Turn 9: the run-off is wide, so it gets a grass-and-earth bank instead of seats
  if (Number.isFinite(t9)) ribbon(t9 - 0.012, t9 + 0.012, out9, (i) => front[out9 < 0 ? 0 : 1][i] + 2, [[0, 0], [6, 0.5], [10, 2.8], [14, 3.2], [20, 0]], earth);

  // Card 7: the 500 m windows with only pine in them get a board fence 2.5 m behind the barrier, grandstand side
  const boards = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6, side: THREE.DoubleSide });
  const fence = flip(pitSide);
  for (const [a, b] of [[0.11, 0.15], [0.265, 0.32], [0.35, 0.43], [0.44, 0.54], [0.545, 0.6], [0.975, 1]] as const)
    ribbon(a, b, fence, (i) => front[fence < 0 ? 0 : 1][i] + 2.5, [[0, 0], [0, 2.4]], boards);

  return { skip: ["pit", "stands", "masts", "bridges"] };
}
