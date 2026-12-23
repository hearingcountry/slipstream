import * as THREE from "three";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Sepang International Circuit, Selangor, Malaysia. The race starts at 15:00, so this is a daylight build only.
// What makes it Sepang: flat tropical ground, oil palm estate in regular rows with patches of secondary forest
// between them, a long main straight with a tall tower grandstand on one side and a two-storey pit building on the
// other. Concrete and white steel throughout, no hills.
// Layout 2026: the longest straight is read from kit.circuit.straightZones. Everything else is placed from the
// track itself or from that straight. Nothing sits in fixed world coordinates.
// Layout research: no change to the lap between 2022 and 2026 turned up in public sources. The last revamp (2016)
// reworked nine corners, and the lap in use comes from that. Sources: Autosport (nine corners, 2016), Motorsport.com,
// the Sepang circuit site (plantation origin, two-storey pit building, grandstand canopy), Wikipedia.
// Not verified: the grandstand is built on one side only (the real one is double-fronted), its exact height, and the
// 2026 corner list, which was not checked outside the browser.
// ============================================================================

type Side = -1 | 1; // left, right

const memo = new WeakMap<BuiltCircuit3D, [number, number]>();
/** Start and end progress of the longest straight. NaN when the data lacks one. */
function mainStraight(circuit: BuiltCircuit3D): [number, number] {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const arc: [number, number] = longest ? [longest.startProgress, longest.endProgress] : [NaN, NaN];
  memo.set(circuit, arc);
  return arc;
}

const wrap = (p: number) => ((p % 1) + 1) % 1;
/** Progress p lies on the arc from..to, which may run over the line. */
const onArc = (p: number, from: number, to: number) => ((p - from + 1) % 1) <= ((to - from + 1) % 1);

/** The nearest point of the lap: its progress, its height and the metres from it to (x, z). */
function nearest(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d < best) { best = d; k = i; }
  }
  return { progress: k / frames.length, y: frames[k].pos[1], d: Math.sqrt(best) };
}

/** Oil palm estate (true) or secondary forest (false), in large patches. */
const estate = (x: number, z: number) => fbm(x / 560 + 3, z / 560 + 9) > 0.5;

/** Share of the ground that is wooded, 0 open to 1 closed. The ground stays open wider beside the main straight. */
function wooded(x: number, z: number, d: number, circuit: BuiltCircuit3D): number {
  if (d > 140) return 1;
  const [from, to] = mainStraight(circuit);
  const room = onArc(nearest(circuit, x, z).progress, from, to) ? 110 : 45;
  return smooth(room - 8, room + 12, d + (fbm(x / 40 + 2, z / 40) - 0.5) * 18);
}

export const sepang: Venue = {
  // A flat plain: the land stays at track height near the circuit and rolls only a few metres further out
  shape: (x, z, h, d, circuit) => {
    if (d < 120) return h;
    const flat = nearest(circuit, x, z).y - 0.6 + (fbm(x / 300 + 4, z / 300) - 0.5) * 3.5;
    return h + (flat - h) * smooth(120, 520, d);
  },
  woods: (x, z, d, circuit) => ({ wood: wooded(x, z, d, circuit), conifer: 0 }),
  build: buildSepang,
};

/** The twin canopy: two white petal-shaped wings dipping to the tower in the middle and sweeping up at both ends, higher at the back. Local +z faces the track. */
function twinCanopy(len: number, depth: number, roofY: number): THREE.BufferGeometry {
  const cols = 28, rows = 8, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const u = (j / cols) * 2 - 1, v = i / rows, x = (u * (len + 4)) / 2, z = 4 - v * (depth + 14);
    pos.push(x, roofY + 11 * Math.abs(u) ** 1.7 + 5 * v * v + 1.8 * Math.sin(v * Math.PI), z);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildSepang(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, group, ground, clear, claim, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length;
  const [A0, A1] = mainStraight(circuit), L = circuit.totalLengthM, pit = circuit.pitLanePoints;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** Progress every `step` metres from `from` to `to`, over the line if need be. Empty when the bounds are missing. */
  const along = (from: number, to: number, step: number): number[] => {
    if (!Number.isFinite(from + to)) return [];
    const count = Math.floor((((to - from) % 1) + 1) % 1 * L / step), out: number[] = [];
    for (let i = 0; i <= count; i++) out.push(wrap(from + (i * step) / L));
    return out;
  };
  /** A point `beyond` metres behind the barrier on `side`, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyond: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round(wrap(p) * n) % n], off = (wall + beyond) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };

  // Which side of the straight the pit lane is on; the grandstand goes on the other
  let pitSide: Side = 1;
  if (pit.length > 2) {
    const mid = frame(wrap((A0 + A1) / 2));
    const cx = pit.reduce((s, q) => s + q[0], 0) / pit.length, cz = pit.reduce((s, q) => s + q[2], 0) / pit.length;
    pitSide = (cx - mid.pos[0]) * mid.right[0] + (cz - mid.pos[2]) * mid.right[2] < 0 ? -1 : 1;
  }
  const grand: Side = pitSide < 0 ? 1 : -1;

  const std = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const sail = std(0xf1f2f0, 0.55, { side: THREE.DoubleSide, emissive: 0x4a4a46 }), concrete = std(0xb3b1a9, 0.95), white = std(0xe7e9e8, 0.6), dark = std(0x2b3036, 0.7), seat = std(0x2f5f86, 0.7);
  const steel = std(0x5d646c, 0.5, { metalness: 0.5 }), glass = std(0x2d4a58, 0.15, { metalness: 0.5 });
  const shirts = ["#b8322c", "#e8e6e1", "#e0a22a", "#2d5a8a", "#1f2a33", "#f2f2f2", "#3d8b4f"], skin = ["#e9c09a", "#c48d60", "#8d5b36"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowd = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let r = 0; r < 3; r++) for (let x = 4; x < 500; x += 18) {
      if (rand() > 0.85) continue;
      const py = r * 40 + 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(x, py + 14, 14, 26 + 8);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(x + 7, py + 7, 6, 0, 7); ctx.fill();
    }
  }, true)) });

  // Every grandstand piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };

  /** A grandstand section: stepped tiers rising away from the barrier, a canopy on posts, and optionally the tower.
   *  Local +z faces the track. Skipped when its middle would stand on the track or on something already built. */
  const stand = (p: number, side: Side, len: number, withTower: boolean) => {
    const rows = 16, going = 1, rise = 0.55, depth = rows * going, roofY = 1.4 + rows * rise + 6.5;
    const s = spot(p, side, 16);
    if (!clear(s.x, s.z, 6)) return;
    const at = facing(s.x, s.y, s.z, s.inX, s.inZ);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 8; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    put(concrete, makeBox(len, 6, depth + 1, 0, -3, -depth / 2), at);
    for (let r = 0; r < rows; r++) {
      const y = 1.4 + r * rise, z = -r * going, row = new THREE.PlaneGeometry(len - 2, 0.9).translate(0, y + 0.6, z - going / 2 - 0.1), uv = row.attributes.uv, shift = rand();
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (len / 18) + shift, (uv.getY(k) + (r % 3)) / 3);
      put(concrete, makeBox(len, y, going, 0, y / 2, z - going / 2), at);
      put(seat, makeBox(len - 1, 0.12, going * 0.8, 0, y + 0.06, z - going / 2), at);
      put(crowd, row, at);
    }
    if (len > 150) put(sail, twinCanopy(len, depth, roofY), at);
    else put(white, makeBox(len + 4, 0.5, depth + 8, 0, roofY, -depth / 2 + 1, 0.1), at);
    for (const x of len > 150 ? [-len / 2, -len / 4, 0, len / 4, len / 2] : [-len / 2, len / 2]) {
      put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, 0.6), at);
      put(steel, makeBox(0.4, roofY, 0.4, x, roofY / 2, -depth - 0.5), at);
    }
    if (withTower) {
      const tx = len / 2 - 8, top = roofY + 14;
      put(white, makeBox(14, top, 12, tx, top / 2, -depth - 6), at);
      put(glass, makeBox(14.2, 4, 12.2, tx, top - 2.4, -depth - 6), at);
      put(dark, makeBox(15.5, 0.6, 13.5, tx, top + 0.3, -depth - 6), at);
    }
  };

  // --- Main straight: three grandstand sections on the open side, the tower in the middle one ---
  // One long stand under the twin canopy, with the tower in its middle; falls back to three sections where the long one will not fit
  const sections = along(A0, A1, 130), mid = Math.floor(sections.length / 2), twin = along(A0, A1, 20);
  const centre = twin[Math.floor(twin.length / 2)];
  const roomy = Number.isFinite(A0) && clear(spot(centre, grand, 16).x, spot(centre, grand, 16).z, 6) && clear(spot(wrap(centre + 100 / L), grand, 16).x, spot(wrap(centre + 100 / L), grand, 16).z, 6) && clear(spot(wrap(centre - 100 / L), grand, 16).x, spot(wrap(centre - 100 / L), grand, 16).z, 6);
  if (roomy) stand(centre, grand, 220, true);
  else sections.slice(Math.max(0, mid - 1), mid + 2).forEach((p, i, list) => stand(p, grand, 120, i === Math.floor(list.length / 2)));

  // --- Two-storey pit building: 14 m garage modules along the pit side, lower garages and offices above ---
  const hall: THREE.Matrix4[] = [];
  if (pit.length > 2) for (const p of along(A0, A1, 14)) {
    const f = frame(p);
    let q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2], s = Math.sign(lane);
    if (Math.abs(lane) < 11 || Math.abs(lane) > 45 || s !== pitSide) continue;
    const x = f.pos[0] + f.right[0] * (lane + 14 * s), z = f.pos[2] + f.right[2] * (lane + 14 * s);
    hall.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    claim(x, z, 14);
  }
  instance(makeBox(14, 4.8, 10, 0, 2.4, 0), white, hall, arch);
  instance(makeBox(13.6, 3.3, 0.2, 0, 1.9, 5.05), dark, hall, arch);
  instance(makeBox(14, 4, 8, 0, 6.8, -1), white, hall, arch);
  instance(makeBox(13.6, 2.2, 0.2, 0, 6.6, 3.05), glass, hall, arch);
  instance(makeBox(15.4, 0.5, 11, 0, 9.3, 0.4), dark, hall, arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  // --- Plantation and forest, placed last so they keep clear of everything built above ---
  const { minX, maxX, minZ, maxZ } = circuit.bounds;
  const scatter = (step: number, pick: (x: number, z: number, d: number) => boolean, place: (x: number, z: number) => void) => {
    for (let x = minX - 300; x < maxX + 300; x += step) for (let z = minZ - 300; z < maxZ + 300; z += step) {
      const px = x + (rand() - 0.5) * step * 0.5, pz = z + (rand() - 0.5) * step * 0.5, { d } = nearest(circuit, px, pz);
      if (d > 40 && pick(px, pz, d) && clear(px, pz, 6)) place(px, pz);
    }
  };

  // Oil palm: a grey-brown ringed trunk and a crown of seven drooping fronds, planted about 12 m apart
  const palmTrunk: THREE.Matrix4[] = [], palmTop: THREE.Matrix4[] = [], palmTint: THREE.Color[] = [];
  const palmTints = ["#3f6b2a", "#4d7a31", "#56803a", "#355e25", "#6a8a3c"].map((c) => new THREE.Color(c));
  const frond = (k: number) => new THREE.BoxGeometry(1.5, 0.12, 5.2).translate(0, 0, 2.6).rotateX(0.5).rotateY((k * Math.PI * 2) / 9);
  const palmCrown = mergeGeometries([0, 1, 2, 3, 4, 5, 6, 7, 8].map(frond));
  scatter(12, (x, z, d) => estate(x, z) && wooded(x, z, d, circuit) > 0.6 && rand() > 0.12, (x, z) => {
    const h = 8 + rand() * 5, y = ground(x, z).h, a = rand() * Math.PI * 2, s = 0.9 + rand() * 0.3;
    palmTrunk.push(facing(x, y - 0.3, z, Math.cos(a), Math.sin(a), 1, h + 0.3, 1));
    palmTop.push(facing(x, y + h, z, Math.cos(a), Math.sin(a), s, s, s));
    palmTint.push(palmTints[Math.floor(rand() * palmTints.length)]);
  });
  // Ornamental palms in a row along the main straight, behind the stands and the pit building
  for (const side of [-1, 1] as const) for (const p of along(A0, A1, 16)) {
    const q = spot(p, side, side === grand ? 52 : 40);
    if (!clear(q.x, q.z, 4)) continue;
    const h = 11 + rand() * 3, y = ground(q.x, q.z).h, a = rand() * Math.PI * 2;
    palmTrunk.push(facing(q.x, y - 0.3, q.z, Math.cos(a), Math.sin(a), 1.2, h + 0.3, 1.2));
    palmTop.push(facing(q.x, y + h, q.z, Math.cos(a), Math.sin(a), 1.25, 1.25, 1.25));
    palmTint.push(palmTints[Math.floor(rand() * palmTints.length)]);
  }
  instance(new THREE.CylinderGeometry(0.2, 0.3, 1, 6).translate(0, 0.5, 0), std(0x7a6a52, 0.9), palmTrunk, group);
  instance(palmCrown, std(0xffffff, 0.8), palmTop, group, palmTint);

  // Secondary forest between the estates: broadleaf crowns on straight trunks, thinned so the ground shows through
  const treeTrunk: THREE.Matrix4[] = [], treeTop: THREE.Matrix4[] = [], treeTint: THREE.Color[] = [];
  const forestTints = ["#24431f", "#2f5526", "#3d6330", "#1f3a1c", "#4b6b2f"].map((c) => new THREE.Color(c));
  scatter(9, (x, z, d) => !estate(x, z) && wooded(x, z, d, circuit) > 0.6 && rand() > 0.4, (x, z) => {
    const h = 6 + rand() * 5, y = ground(x, z).h, a = rand() * Math.PI * 2, r = 2.6 + rand() * 1.8;
    treeTrunk.push(facing(x, y - 0.3, z, Math.cos(a), Math.sin(a), 0.8, h + 0.3, 0.8));
    treeTop.push(facing(x, y + h * 0.8, z, Math.cos(a), Math.sin(a), r, r * 0.85, r));
    treeTint.push(forestTints[Math.floor(rand() * forestTints.length)]);
  });
  instance(new THREE.CylinderGeometry(0.22, 0.32, 1, 6).translate(0, 0.5, 0), std(0x4a3b2a, 0.9), treeTrunk, group);
  instance(new THREE.IcosahedronGeometry(1, 1), std(0xffffff, 0.95), treeTop, group, treeTint);

  // Trees are placed here, so the generic ones stay off
  return { skip: ["pit", "stands", "masts", "bridges", "city", "trees"] };
}
