import * as THREE from "three";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { createTowers, planBox } from "./nightflight-buildings";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Madring, IFEMA-Valdebebas, north-east Madrid. Race starts at 15:00, so this is a daylight build only.
// What makes it Madring: a new permanent-tarmac lap that mixes in public roads at its southern end, the pit lane and
// paddock built into the IFEMA exhibition complex (pale halls, glass bands), the M-11 motorway cutting the lap in two,
// temporary steel grandstands with blue and grey seats (covered on the main straight), the 270-degree La Monumental
// bend with a wall of stands outside and hospitality inside, a dry flat plateau with pines and scrub beyond the fences.
// Layout 2026: the start-finish straight and the sustained 270-degree bend are read from kit.circuit (straight zones,
// frame tangents). Nothing sits in fixed world coordinates.
// Sources: formula1.com circuit guide (22 turns, 5.414 km), the-race.com and skysports.com (layout and location),
// madring.com (location, handbook: M-11 splits the circuit, pit lane in IFEMA), alpinef1.com (La Monumental,
// IFEMA pit area), motorsporttickets.com (covered Gold stands on the main straight).
// Not verified against the 2026 map image: which corner number is La Monumental, and whether the M-11 crossing is
// a bridge; so no bridge is built and the bend is found from the geometry, not from a turn number.
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel
const flip = (s: Side): Side => (s < 0 ? 1 : -1);

interface Info {
  straight: [number, number] | null; // start-finish straight: start and end progress
  bend: { from: number; to: number; side: Side } | null; // La Monumental: outside side of the bend
  pitX: number; pitZ: number; pitSide: Side; hasPit: boolean;
}

const memo = new WeakMap<BuiltCircuit3D, Info>();
/** The straight that runs through progress 0 (the start line), and the sharpest sustained turn of the lap. */
function info(circuit: BuiltCircuit3D): Info {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const { frames, pitLanePoints: pit } = circuit, m = Math.max(1, pit.length);
  const pitX = pit.reduce((s, q) => s + q[0], 0) / m, pitZ = pit.reduce((s, q) => s + q[2], 0) / m;
  let near = frames[0];
  for (const f of frames) if ((f.pos[0] - pitX) ** 2 + (f.pos[2] - pitZ) ** 2 < (near.pos[0] - pitX) ** 2 + (near.pos[2] - pitZ) ** 2) near = f;
  const lane = (pitX - near.pos[0]) * near.right[0] + (pitZ - near.pos[2]) * near.right[2];
  const zones = circuit.straightZones;
  const onLine = zones.find((z) => z.startProgress > z.endProgress || z.startProgress < 0.01 || z.endProgress > 0.99);
  const longest = zones.reduce<(typeof zones)[number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const z = onLine ?? longest;
  const out: Info = {
    straight: z ? [z.startProgress, z.endProgress] : null,
    bend: sharpBend(circuit), pitX, pitZ, pitSide: lane >= 0 ? 1 : -1, hasPit: pit.length > 2,
  };
  memo.set(circuit, out);
  return out;
}

/** Heading change summed over the widest window of up to a quarter lap. Left turns sum negative, so the outside is the right. */
function sharpBend(circuit: BuiltCircuit3D): Info["bend"] {
  const f = circuit.frames, n = f.length, P = new Float64Array(2 * n + 1);
  for (let i = 0; i < 2 * n; i++) {
    const a = f[i % n].tangent, b = f[(i + 1) % n].tangent;
    P[i + 1] = P[i] + Math.atan2(a[0] * b[2] - a[2] * b[0], a[0] * b[0] + a[2] * b[2]);
  }
  const W = Math.floor(n / 4);
  let bi = 0, bj = 0, bs = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j <= i + W; j++) {
    const s = P[j] - P[i];
    if (Math.abs(s) > Math.abs(bs)) { bs = s; bi = i; bj = j; }
  }
  if (Math.abs(bs) < 3.5) return null; // under about 200 degrees: no La Monumental in this data
  return { from: (bi / n) % 1, to: (bj / n) % 1, side: bs < 0 ? 1 : -1 };
}

/** Progress of the nearest track point, its height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  let f = circuit.frames[0], best = Infinity;
  for (const g of circuit.frames) {
    const d = (g.pos[0] - x) ** 2 + (g.pos[2] - z) ** 2;
    if (d < best) { best = d; f = g; }
  }
  return { progress: f.progress, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}

export const madring: Venue = {
  // Dry flat plateau: level with the road out to a few hundred metres, then a slight roll
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), base = y - 0.6, roll = fbm(x / 480 + 4, z / 480) - 0.5;
    return base + (h - base) * 0.4 * smooth(140, 420, d) + smooth(180, 420, d) * roll * 7;
  },
  // Sparse umbrella pines and scrub on the dry ground; paved paddock and car parks on the IFEMA side of the pit lane
  woods: (x, z, d, circuit) => {
    const { right } = trackside(circuit, x, z), I = info(circuit);
    const pitD = Math.hypot(x - I.pitX, z - I.pitZ), paved = pitD < 130 && right * I.pitSide > 0 ? 1 : 0;
    const scrub = smooth(0.5, 0.62, fbm(x / 200 + 2, z / 200 + 9));
    return { wood: smooth(170, 340, d) * scrub * (1 - paved), conifer: 0.7, paved };
  },
  build: buildMadring,
};

function buildMadring(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, claim, clear, facing, instance, keep, rand, cx, cz, radius, ground } = kit;
  const I = info(circuit), fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const wrap = (p: number) => ((p % 1) + 1) % 1;
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A spot `beyond` metres behind the barrier on `side`, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };

  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0xb5b1a6, 0.95), steel = std(0x5d6670, 0.5, { metalness: 0.5 }), white = std(0xeceeed, 0.6);
  const seatBlue = std(0x2d5a8c, 0.7), seatGrey = std(0x8d9296, 0.8), hall = std(0xd9d0bd, 0.7), glass = std(0x33505e, 0.15, { metalness: 0.4 });
  const dark = std(0x2a2d31, 0.7), red = std(0xb8382f, 0.7);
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

  // Pieces merge into one mesh per material, each placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  /** Temporary steel grandstand: stepped rows of seats on a concrete base, crowd on the rows, optional roof. Local +z faces the track. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, roof: boolean) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), going = 0.9, rise = 0.5, depth = rows * going, top = 1.4 + rows * rise;
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 0.8, depth + 1, 0, -0.4, -depth / 2), at);
    for (let r = 0; r < rows; r++) {
      const y = 1.0 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(steel, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seats, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (roof) {
      const high = top + 6.5;
      put(white, makeBox(len + 2, 0.5, depth + 6, 0, high, -depth / 2 + 1), at);
      for (const x of [-len / 2, len / 2]) { put(steel, makeBox(0.4, high, 0.4, x, high / 2, 0.6), at); put(steel, makeBox(0.4, high, 0.4, x, high / 2, -depth - 0.5), at); }
    }
  };

  // --- Start-finish straight: covered Gold stands on the side away from the pit lane ---
  const straight = I.straight ? along(I.straight[0], I.straight[1], 150) : [];
  const grandSide: Side = I.pitSide > 0 ? -1 : 1;
  for (const p of straight) stand(p, grandSide, 16, 120, 14, seatBlue, true);

  // --- Pit building: IFEMA-style halls with a glass band, one 14 m module after another along the pit side ---
  const halls: THREE.Matrix4[] = [];
  if (I.hasPit && I.straight) for (const p of along(I.straight[0], I.straight[1], 14)) {
    const f = frame(p);
    let q = circuit.pitLanePoints[0];
    for (const c of circuit.pitLanePoints) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 15 * s), z = f.pos[2] + f.right[2] * (lane + 15 * s);
    halls.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 9.5, 12, 0, 4.75, 0), hall, halls, arch);
  instance(makeBox(13.6, 3.2, 0.3, 0, 6, 6.1), glass, halls, arch);
  instance(mergeGeometries([makeBox(15.5, 0.7, 13, 0, 10, 0.5), makeBox(14, 0.6, 0.4, 0, 9.6, 6.6)]), dark, halls, arch);

  // --- La Monumental: a wall of stands on the outside of the 270-degree bend, hospitality blocks inside ---
  const B = I.bend;
  if (B) {
    for (const p of along(B.from, B.to, 30)) {
      stand(p, B.side, 18, 34, 10, seatGrey, false);
      const h = spot(p, flip(B.side), 10), at = facing(h.x, h.y, h.z, h.inX, h.inZ);
      put(hall, makeBox(10, 6, 22, 0, 3, 0), at);
      claim(h.x, h.z, 12);
    }
  }

  // --- Fan zone: a few red and white pavilions on open ground beyond the straight's grandstands ---
  const fanAt = straight.filter((_, i) => i % 6 === 2);
  for (const p of fanAt) {
    const s = spot(p, flip(grandSide), 70);
    if (!clear(s.x, s.z, 14)) continue;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    put(white, makeBox(20, 0.6, 14, 0, 4.2, 0), at);
    put(steel, makeBox(0.3, 4.2, 0.3, -9, 2.1, -6), at); put(steel, makeBox(0.3, 4.2, 0.3, 9, 2.1, -6), at);
    put(red, makeBox(18, 0.5, 2.2, 0, 3.2, 6.8), at);
    claim(s.x, s.z, 14);
  }

  // --- Madrid skyline on the far horizon: the four-tower business cluster and a leaning twin pair, off the lap's centre and radius ---
  const sky = createTowers(), dist = radius + 1300, ax = cx - radius * 0.5, az = cz + dist;
  [[250, "#6f93a8", 0], [236, "#4c6577", 1], [230, "#a9bcc6", 2], [215, "#5d7f8f", 3]].forEach(([h, tint, k]) => {
    const x = ax + (k as number) * 125, z = az + ((k as number) % 2) * 60, y = ground(x, z).h, w = 46 - (k as number) * 2;
    sky.volume(planBox(x, z, w, w + 6, 0.2), y - 3, y + 14, "grid", { tint: "#cfcac0" });
    sky.volume(planBox(x, z, w, w + 6, 0.2), y + 12, y + (h as number), "glass", { tint: tint as string, crown: 1, top: planBox(x, z, w * 0.82, w * 0.86, 0.2), lit: 0.4 });
  });
  const tx = cx + radius * 0.7, tz = cz + dist - 320, ty = ground(tx, tz).h;
  for (const d of [-1, 1]) sky.volume(planBox(tx + d * 24, tz, 30, 30), ty - 3, ty + 118, "glass", { tint: "#7d8f9a", crown: 1, top: planBox(tx + d * 24 - d * 14, tz, 30, 30) });
  claim(ax + 190, az, 300); claim(tx, tz, 60);
  sky.flush(arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // No generic city: IFEMA-Valdebebas is open plateau and exhibition halls, not a downtown grid
  return { skip: ["pit", "stands", "masts", "bridges", "city"] };
}
