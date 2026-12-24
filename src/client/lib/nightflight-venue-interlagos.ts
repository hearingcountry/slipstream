import * as THREE from "three";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Autódromo José Carlos Pace (Interlagos), São Paulo, Brasil. The race starts at 14:00, so this is a daylight build only.
// What makes it Interlagos: an anticlockwise lap that runs down from the S do Senna (turns 1-2, the high ground) into the
// valley of the Descida do Lago (turns 4-5) and climbs back out through Ferradura and Subida dos Boxes; the lowest point,
// Curva do Lago, sits beside a small lake; forested slopes close the valley; old concrete grandstands line the main
// straight, the pit building stands across the track from them, and a newer steel stand has gone up by the S do Senna.
// Houses crowd the rim of the valley beyond the wood, and the ground rises all round the circuit like an amphitheatre.
// Layout 2026: the corners are read from kit.circuit by number, and the valley floor by its lowest height. Nothing is in
// fixed world coordinates, so each season's telemetry moves the scenery with the track. Sources disagree on the descent's
// numbers (4-5 or 5-6); the 2026 corner data decides.
// ============================================================================

type Side = -1 | 1; // left, right

interface Lake { x: number; z: number; r: number; level: number }
interface Anchors {
  senna: [number, number]; // turns 1-2, the high ground
  straight: [number, number]; // longest straight, start and end progress
  lake: Lake; // beside the lowest point of the lap, on the side with more clear ground
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corners and straights, and the lap's lowest point. NaN when the data lacks one. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? NaN;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const f = circuit.frames, m = f.length;
  let low = 0;
  for (let i = 1; i < m; i++) if (f[i].pos[1] < f[low].pos[1]) low = i;
  // The lake lies 110 m off the low point, on whichever side keeps the most room from the track
  let lake: Lake = { x: f[low].pos[0], z: f[low].pos[2], r: 58, level: f[low].pos[1] - 3.5 }, bestGap = -Infinity;
  for (const s of [-1, 1] as Side[]) {
    const len = Math.hypot(f[low].right[0], f[low].right[2]);
    const x = f[low].pos[0] + (f[low].right[0] / len) * s * 110, z = f[low].pos[2] + (f[low].right[2] / len) * s * 110;
    let gap = Infinity;
    for (let i = 0; i < m; i += 3) gap = Math.min(gap, Math.hypot(f[i].pos[0] - x, f[i].pos[2] - z));
    if (gap > bestGap) { bestGap = gap; lake = { x, z, r: 58, level: f[low].pos[1] - 3.5 }; }
  }
  const out: Anchors = {
    senna: [at(1), at(2)],
    straight: longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN],
    lake,
  };
  memo.set(circuit, out);
  return out;
}

/** Progress of the nearest track point, its height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  const f = frames[k];
  return { progress: k / frames.length, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}
/** 1 inside from..to (which may run over the line), easing in and out over `soft` of a lap. NaN bounds give 0. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  if (!Number.isFinite(from + to)) return 0;
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Open ground by the track, as [from, to, metres]: the main straight, the S do Senna and the descent. Forest beyond. */
function openAreas(A: Anchors): Array<[number, number, number]> {
  return [[A.straight[0], A.straight[1], 60], [A.senna[0], A.senna[1], 42]];
}

export const interlagos: Venue = {
  // The lake bed is pulled down inside the lake's rim; the rim of the valley lifts into hills, kept off the track
  shape: (x, z, h, d, circuit) => {
    const { lake } = anchors(circuit);
    const dl = Math.hypot(x - lake.x, z - lake.z);
    const bowl = smooth(lake.r + 12, lake.r - 6, dl);
    const rim = smooth(160, 500, dl) * smooth(60, 200, d) * (fbm(x / 360 + 5, z / 360) - 0.35) * 60;
    // The amphitheatre: the whole circuit sits in a basin and the ground climbs 80-130 m all round it, from 0.4 to 1.3 radii out
    const { bounds } = circuit, dc = Math.hypot(x - (bounds.minX + bounds.maxX) / 2, z - (bounds.minZ + bounds.maxZ) / 2), R = Math.max(250, bounds.radius || 400);
    const wall = smooth(R * 0.4, R * 1.3, dc) * smooth(45, 170, d) * (80 + 50 * fbm(x / 520 + 11, z / 520 - 4));
    return h + (lake.level - 2.5 - h) * bowl + rim + wall;
  },
  // Broadleaf forest on the slopes, open ground by the track and parkland round the lake; tarmac on the straight
  woods: (x, z, d, circuit) => {
    const A = anchors(circuit), { progress: p } = trackside(circuit, x, z);
    const rag = (fbm(x / 30, z / 30) - 0.5) * 20, dl = Math.hypot(x - A.lake.x, z - A.lake.z);
    let room = 22;
    for (const [from, to, metres] of openAreas(A)) if (during(p, from, to, 0.004) > 0.5) room = Math.max(room, metres);
    const park = smooth(A.lake.r + 70, A.lake.r + 30, dl);
    const tarmac = during(p, A.straight[0], A.straight[1], 0.006) * smooth(60, 34, d);
    return { wood: clamp01(smooth(room - 4, room + 6, d + rag) * (1 - park)), conifer: 0, paved: tarmac * 0.85 };
  },
  build: buildInterlagos,
};

function buildInterlagos(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, ground, clear, claim, settle, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const A = anchors(circuit), L = circuit.totalLengthM, lake = A.lake;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyondWall` metres behind the barrier on `side`, on the ground there, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyondWall: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyondWall) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len, x = f.pos[0] + rx * off, z = f.pos[2] + rz * off;
    return { x, y: ground(x, z).h, z, inX: -rx * side, inZ: -rz * side };
  };
  /** The outside of a corner: a left-hander is run on its right-hand side. */
  const outside = (num: number): Side | null => {
    const c = circuit.corners.find((k) => k.number === num && !k.letter);
    return c?.direction === "Left" ? 1 : c?.direction === "Right" ? -1 : null;
  };

  // Water: a flat lake at its level, the bed already pulled down in shape()
  group.add(new THREE.Mesh(
    new THREE.CircleGeometry(lake.r, 48).rotateX(-Math.PI / 2).translate(lake.x, lake.level, lake.z),
    new THREE.MeshStandardMaterial({ color: 0x2c5e6b, roughness: 0.1, metalness: 0.15, transparent: true, opacity: 0.9 }),
  ));

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xa39e93, 0.95), stain = std(0x7d786e, 0.97), steel = std(0x4f565c, 0.5, { metalness: 0.5 }), white = std(0xe8e7e1, 0.6);
  const seatNew = std(0x2f6f8f, 0.7), paint = std(0x5f7e62, 0.85), dark = std(0x2a2d30, 0.7), glass = std(0x2f4a52, 0.15, { metalness: 0.4 });
  const shirts = ["#f2c230", "#2f7a4a", "#ffffff", "#2b4f8a", "#d9482b", "#1c1d20", "#e7e0c9"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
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

  /**
   * A grandstand, rows stepping up and back from the barrier. `old` is poured concrete in bays, painted treads and
   * no seats; the other is steel with seat blocks. Local +z faces the track.
   */
  const grandstand = (p: number, side: Side, beyond: number, len: number, rows: number, old: boolean, roof: boolean) => {
    const going = 0.85, rise = old ? 0.42 : 0.5, depth = rows * going, s = settle(spot(p, side, beyond), len / 2, depth + 2);
    if (!s) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    const roofY = 1.1 + rows * rise + 5.5, bays = old ? Math.round(len / 6) : 1, bw = len / bays - 0.4;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(stain, makeBox(len, 8, depth + 1, 0, -4, -depth / 2), at); // base sunk into the ground
    for (let r = 0; r < rows; r++) {
      const y = 1.1 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      for (let k = 0; k < bays; k++) {
        const x = -len / 2 + (k + 0.5) * (len / bays);
        put(old ? concrete : steel, makeBox(bw, y, going, x, y / 2, z - going / 2), at);
        put(old ? paint : seatNew, makeBox(bw - 0.3, 0.25, going * 0.8, x, y + 0.12, z - going / 2), at);
      }
      put(crowd, row, at);
    }
    if (roof) {
      put(old ? stain : white, makeBox(len + 2, 0.7, depth + 5, 0, roofY, -depth / 2 + 1.5), at);
      for (let k = 0; k < bays; k += old ? 2 : bays) {
        const x = old ? -len / 2 + (k + 0.5) * (len / bays) : 0;
        put(old ? concrete : steel, makeBox(0.6, roofY, 0.6, x, roofY / 2, 0.4), at);
        put(old ? concrete : steel, makeBox(0.6, roofY, 0.6, x, roofY / 2, -depth - 0.5), at);
      }
      if (!old) for (const x of [-len / 2, len / 2]) put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, -depth / 2), at);
    }
  };

  // --- Pit side and grandstand side of the main straight. The pit building sits on one side, the stands on the other ---
  const straight = along(A.straight[0], A.straight[1], 150), pit = circuit.pitLanePoints;
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const mid = frame(wrap(A.straight[0] + ((A.straight[1] - A.straight[0] + 1) % 1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grandSide: Side = pitSide < 0 ? 1 : -1;
  for (const p of straight) grandstand(p, grandSide, 16, 120, 14, true, true);

  // Pit building: one long low hall with a deep overhang and a glazed band facing the track, in 30 m lengths
  if (pit.length > 2) for (const p of along(A.straight[0], A.straight[1], 30)) {
    const s = spot(p, pitSide, 20), at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    if (!pit.some((q) => (q[0] - s.x) ** 2 + (q[2] - s.z) ** 2 < 26 ** 2)) continue; // the straight is far longer than the lane, and passes the infield corners
    claim(s.x, s.z, 14);
    put(white, makeBox(30, 8.5, 13, 0, 4.25, 0), at);
    put(dark, makeBox(30, 0.7, 15.5, 0, 8.9, 0.8), at);
    put(glass, makeBox(29, 2.2, 0.2, 0, 4.6, 6.6), at);
  }

  // The new steel stand by the S do Senna, on the outside of turn 1
  const senna = outside(1);
  if (Number.isFinite(A.senna[0]) && senna) grandstand(wrap((A.senna[0] + A.senna[1]) / 2), senna, 20, 60, 8, false, true);

  // Housing on the rim of the valley: low blocks in brick and render, kept clear of the track and the wood's claims
  const houseColours = ["#9a5a3c", "#c9b79a", "#e2dcd0", "#7d4b35", "#b9a58a", "#d7d2c4"];
  const houses: THREE.Matrix4[] = [], houseCols: THREE.Color[] = [];
  for (let i = 0; i < 140; i++) {
    const a = rand() * Math.PI * 2, dl = lake.r + 80 + rand() * 170;
    const x = lake.x + Math.cos(a) * dl, z = lake.z + Math.sin(a) * dl;
    if (!clear(x, z, 9)) continue;
    houses.push(facing(x, ground(x, z).h, z, -Math.cos(a), -Math.sin(a), 1, 4 + rand() * 9, 1));
    houseCols.push(new THREE.Color(houseColours[Math.floor(rand() * houseColours.length)]));
  }
  if (houses.length) instance(makeBox(9, 1, 7, 0, 0.5, 0), std(0xffffff, 0.9), houses, arch, houseCols);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["pit", "stands", "city"] };
}
