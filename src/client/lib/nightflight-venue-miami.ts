import * as THREE from "three";
import { computeTrackside, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Miami International Autodrome, Miami Gardens, Florida. The race starts at 13:00, so this is a daylight build only.
// What makes it Miami: a flat site laid out over the car parks of Hard Rock Stadium, the stadium's bowl with its white
// canopy ring beside the pit straight, a long pit building with a three-storey office block on top, grandstands on the
// far side of the longest straight, and Snake Creek, a canal that runs along that straight behind the grandstands.
// Palms come from the generic scatter. Nothing is in fixed world coordinates.
// Layout 2026: the corners are read from kit.circuit by number (turns 1 and 17 here). The 2022-2024 layouts were
// reworked (esses at turns 4-7, turns 14-15 chicane), and no 2026 change turned up in search, so the 2026 data decides.
// Sources: Autosport and Motorsport.com (2022 build, Snake Creek, Turn 17 at the end of the longest straight),
// Thornton Tomasetti (pit building about 1,000 ft long with a three-storey office tower), Red Bull Racing track guide
// (pit straight along the north-east side of the stadium). The stadium size is an estimate, not a survey.
// ============================================================================

type Side = -1 | 1; // the frame's right vector: -1 left, 1 right

const CANAL_M = 85, BANK_M = 22; // canal centre-line metres from the track, and how far its banks ease out

interface Anchors {
  straight: [number, number]; // longest straight: start and end progress
  pitSide: Side; // which side of that straight the pit lane is on
  canalSide: Side; // the canal runs on the other side, behind the grandstands
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const straight: [number, number] = longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN];
  const pit = circuit.pitLanePoints;
  let pitSide: Side = 1;
  if (pit.length > 2 && Number.isFinite(straight[0])) {
    const mid = sampleFrame(circuit.frames, wrap(straight[0] + span(straight[0], straight[1]) / 2)), [rx, rz] = unitRight(mid);
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * rx + (cz - mid.pos[2]) * rz < 0 ? -1 : 1;
  }
  const out: Anchors = { straight, pitSide, canalSide: pitSide < 0 ? 1 : -1 };
  memo.set(circuit, out);
  return out;
}

const wrap = (p: number) => ((p % 1) + 1) % 1;
const span = (from: number, to: number) => (((to - from) % 1) + 1) % 1;
const unitRight = (f: { right: [number, number, number] }): [number, number] => {
  const len = Math.hypot(f.right[0], f.right[2]) || 1;
  return [f.right[0] / len, f.right[2] / len];
};
/** Progress of the nearest track point, its height and signed metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  const f = frames[k], [rx, rz] = unitRight(f);
  return { progress: k / frames.length, y: f.pos[1], right: (x - f.pos[0]) * rx + (z - f.pos[2]) * rz };
}
/** 1 inside from..to (which may run over the line), easing in and out over `soft` of a lap. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};
/** How deep the canal channel is at a point: 1 in its bed, easing out over the banks. */
function bed(p: number, right: number, A: Anchors): number {
  const [s0, s1] = A.straight;
  return during(p, s0 + 0.012, s1 - 0.012, 0.006) * smooth(BANK_M, 12, Math.abs(right - A.canalSide * CANAL_M));
}

export const miami: Venue = {
  // Car parks at track level within a few hundred metres; the canal bed is cut into the flat ground
  shape: (x, z, h, d, circuit) => {
    const A = anchors(circuit), { progress: p, y, right } = trackside(circuit, x, z);
    const out = h + (y - 0.4 - h) * smooth(260, 90, d);
    return out + (y - 3.2 - out) * bed(p, right, A);
  },
  // Tarmac car parks right up to the barriers, open ground with palms beyond; the canal banks are grass
  woods: (x, z, d, circuit) => {
    const A = anchors(circuit), { progress: p, right } = trackside(circuit, x, z);
    return {
      wood: smooth(300, 420, d + (fbm(x / 170 + 40, z / 170) - 0.5) * 120),
      conifer: 0,
      paved: smooth(170, 120, d) * (1 - bed(p, right, A)),
    };
  },
  build: buildMiami,
};

function buildMiami(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, arch, ground, facing, instance, keep, rand, claim } = kit;
  const A = anchors(circuit), L = circuit.totalLengthM, n = circuit.frames.length, pit = circuit.pitLanePoints;
  const [s0, s1] = A.straight;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((span(from, to) * L) / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyondWall` metres behind the barrier on `side`, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyondWall: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], [rx, rz] = unitRight(f);
    const off = (wall + beyondWall) * side;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };
  /** True when no track or pit point lies within r of (x, z). */
  const fits = (x: number, z: number, r: number) => {
    const r2 = r * r;
    return !circuit.frames.some((f) => (f.pos[0] - x) ** 2 + (f.pos[2] - z) ** 2 < r2) && !pit.some((q) => (q[0] - x) ** 2 + (q[2] - z) ** 2 < r2);
  };

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa9a8a3, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), white = std(0xe4e6e5, 0.6);
  const grey = std(0x7f858b, 0.8), teal = std(0x1f5f6b, 0.7), glass = std(0x2f4553, 0.15, { metalness: 0.5 });
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#e07a1f", "#c4ab4c", "#9ea3aa"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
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

  /** A grandstand: rows step up and back from the barrier, a roof on posts, crowd on the rows. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at);
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seats, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // --- Grandstands along the longest straight, on the side away from the pit lane ---
  if (Number.isFinite(s0)) for (const p of along(s0, s1, 110)) stand(p, A.canalSide, 16, 100, 10, teal, true);
  for (const num of [1, 17]) {
    const side = outside(num), c = circuit.corners.find((k) => k.number === num && !k.letter);
    if (side && c) stand(c.progress, side, 18, 46, 6, grey, false);
  }

  // --- Pit building: one 14 m garage module after another between the lane and the wall, a three-storey office on top ---
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const p of along(s0, s1, 14)) {
    const f = frame(p), [rx, rz] = unitRight(f);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * rx + (q[2] - f.pos[2]) * rz, s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + rx * (lane + 15 * s), z = f.pos[2] + rz * (lane + 15 * s);
    hall.push(facing(x, f.pos[1], z, -rx * s, -rz * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 9.5, 12, 0, 4.75, 0), white, hall, arch);
  instance(makeBox(13.6, 3.2, 0.3, 0, 6, 6.1), glass, hall, arch);
  instance(mergeGeometries([makeBox(15.5, 0.7, 13, 0, 10, 0.5), makeBox(14, 0.6, 0.4, 0, 9.6, 6.6)]), grey, hall, arch);
  if (hall.length) instance(makeBox(16, 13, 13, 0, 16, 0), white, [hall[Math.floor(hall.length / 2)]], arch);

  // --- Snake Creek: a canal cut along the longest straight, with its water laid flat in the bed ---
  if (Number.isFinite(s0)) {
    const water = std(0x3c6f6d, 0.2, { metalness: 0.1 });
    for (const p of along(s0 + 0.012, s1 - 0.012, 16)) {
      const f = frame(p), [rx, rz] = unitRight(f), off = A.canalSide * CANAL_M;
      put(water, makeBox(40, 0.3, 18), facing(f.pos[0] + rx * off, f.pos[1] - 1.45, f.pos[2] + rz * off, f.tangent[0], f.tangent[2]));
    }
  }

  // --- Hard Rock Stadium: a ribbed bowl with a white canopy ring, on the pit side beyond the car parks ---
  const R = 115, H = 46;
  if (Number.isFinite(s0)) {
    const mid = frame(wrap(s0 + span(s0, s1) / 2)), [rx, rz] = unitRight(mid);
    for (const dist of [200, 240, 280, 320, 360]) {
      const x = mid.pos[0] + rx * A.pitSide * dist, z = mid.pos[2] + rz * A.pitSide * dist;
      if (!fits(x, z, R + 20)) continue;
      const ribs = keep(makeCanvasTex(512, 64, (ctx) => {
        ctx.fillStyle = "#c9c6bd"; ctx.fillRect(0, 0, 512, 64);
        for (let k = 0; k < 512; k += 512 / 24) { ctx.fillStyle = "#9b988f"; ctx.fillRect(k, 0, 3, 64); }
        for (let k = 0; k < 40; k++) { ctx.fillStyle = `rgba(60,55,48,${rand() * 0.12})`; ctx.fillRect(rand() * 512, rand() * 64, 6 + rand() * 20, 4 + rand() * 10); }
      }, true));
      if (ribs) ribs.repeat.set(20, 1);
      const bowl = new THREE.Group();
      bowl.position.set(x, ground(x, z).h, z);
      bowl.add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 120, 1, true).translate(0, H / 2, 0), std(0xffffff, 0.8, { map: ribs })));
      bowl.add(new THREE.Mesh(new THREE.RingGeometry(R - 34, R + 6, 120).rotateX(-Math.PI / 2).translate(0, H + 1, 0), std(0xe8e8e4, 0.6, { side: THREE.DoubleSide })));
      bowl.add(new THREE.Mesh(new THREE.CylinderGeometry(R - 34, R - 34, H - 6, 120, 1, true).translate(0, (H - 6) / 2, 0), std(0x2a2f33, 0.9, { side: THREE.BackSide })));
      for (const m of bowl.children) (m as THREE.Mesh).castShadow = (m as THREE.Mesh).receiveShadow = true;
      arch.add(bowl);
      claim(x, z, R);
      break;
    }
  }

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["pit", "stands", "masts", "bridges", "city"] };
}
