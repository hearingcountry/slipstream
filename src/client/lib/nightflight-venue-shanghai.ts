import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeCircuitMetrics, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { smooth } from "./nightflight-noise";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";

// ============================================================================
// Shanghai International Circuit, daylight race. Built on this season's lap:
// the pit straight (corner 16 to corner 1) has the pit building on one side and
// the main grandstand across it, with two gantries bridging the track between
// them. The infield is a lake, with paddock pavilions on stilts. Everything is
// anchored to corner progress and metres from the centreline, because the lap
// is rebuilt from each season's telemetry.
//
// Signature features (source: en.wikipedia.org/wiki/Shanghai_International_Circuit unless noted)
// 1. Snail, turns 1 to 4: wave-roofed stand on the outside of turns 1 and 2, red lanterns on the roof lip (Wikipedia: "the first snail" = turns 1 to 4)
// 2. Second snail, turns 11 to 13: the same stand on the outside of the chicane and turn 13 (Wikipedia: "the second" snail = turns 11 to 13)
// 3. Main grandstand, pit building and two gantries on the pit straight, turns 16 to 1 (Wikipedia: grandstand with ~30,000 seats, "wing-like viewing platforms" across both ends of the complex)
// 4. Paddock pavilions on stilts in the lake, styled after Yu Garden (Wikipedia)
// 5. Grandstand K, terraces on the outside of the long straight facing the turn 14 to 15 hairpin. UNVERIFIED: the placement came from a fan guide snippet ("Grandstand K ... overlooking the Turn 14-15 hairpin"); formula1.com's Shanghai guide does not mention it. Confirm before merge.
// Surroundings: a tree belt on the outside of the lap (design, not a sourced fact; Wikipedia says the site was swampland and rice paddies) and three boards on the long straight with allowed words only.
// ============================================================================

type Side = -1 | 1; // left, right

const LAYOUT = new WeakMap<BuiltCircuit3D, { inside: Side; minY: number }>();
/** Which side of the lap is the inside of the loop, and the lowest track height. */
function layout(circuit: BuiltCircuit3D) {
  let v = LAYOUT.get(circuit);
  if (!v) {
    const { cx, cz, minY } = computeCircuitMetrics(circuit);
    // Most frames see the box centre on the same side: that side is the infield
    let votes = 0;
    for (const f of circuit.frames) votes += Math.sign((cx - f.pos[0]) * f.right[0] + (cz - f.pos[2]) * f.right[2]);
    v = { inside: votes >= 0 ? 1 : -1, minY };
    LAYOUT.set(circuit, v);
  }
  return v;
}

/** The nearest track frame to a point: distance, metres to its right (negative = left). */
function nearest(circuit: BuiltCircuit3D, x: number, z: number) {
  const { frames } = circuit;
  let k = 0, best = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const d2 = (frames[i].pos[0] - x) ** 2 + (frames[i].pos[2] - z) ** 2;
    if (d2 < best) { best = d2; k = i; }
  }
  const f = frames[k], len = Math.hypot(f.right[0], f.right[2]);
  return { d: Math.sqrt(best), lateral: ((x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2]) / len };
}

export const shanghai: Venue = {
  // Infield lake: the ground falls into a bowl 40–56 m inside the track; all other land stays above the water
  shape: (x, z, h, d, circuit) => {
    const { inside, minY } = layout(circuit), water = minY - 2.2;
    const lake = nearest(circuit, x, z).lateral * inside > 0 ? smooth(40, 56, d) : 0;
    const land = Math.max(h, water + 0.4);
    return land + (water - 1.6 - land) * lake;
  },
  // No forest: flat farmland with a few sheds. The tree belt on the outside of the lap is placed in build()
  woods: () => ({ wood: 0, conifer: 0 }),
  build: buildShanghai,
};

function buildShanghai(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, group, arch, rand, ground, clear, claim, facing, instance, keep, radius, cx, cz } = kit;
  const { inside, minY } = layout(circuit), water = minY - 2.2, n = circuit.frames.length, L = circuit.totalLengthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  const index = (p: number) => Math.round((((p % 1) + 1) % 1) * n) % n;
  const wallMax = (s: Side, from: number, to: number) => {
    let m = 0;
    for (let p = from; p <= to; p += 0.002) m = Math.max(m, sides[s > 0 ? 1 : 0].wall[index(p)]);
    return m;
  };
  /** A point `metres` from the centreline on side s, and the direction from it back towards the track. */
  const at = (p: number, s: Side, metres: number) => {
    const f = frame(p), len = Math.hypot(f.right[0], f.right[2]), rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * metres * s, y: f.pos[1], z: f.pos[2] + rz * metres * s, inX: -rx * s, inZ: -rz * s };
  };
  const std = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });

  // --- Pit straight: from corner 16 to corner 1, with the grandstand opposite the pit building ---
  const corner = (num: number, fallback: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? fallback;
  const p16 = corner(16, 0.97), p1 = corner(1, 0.03);
  const gap = (((p1 - p16) % 1) + 1) % 1, mid = p16 + gap / 2, half = Math.min(0.024, gap * 0.4);

  const pitNear = circuit.pitLanePoints.map((q) => nearest(circuit, q[0], q[2])).filter((o) => o.d < 60);
  const pitSide: Side = pitNear.reduce((s, o) => s + Math.sign(o.lateral), 0) >= 0 ? 1 : -1;
  const pitOff = pitNear.reduce((m, o) => (Math.sign(o.lateral) === pitSide ? Math.max(m, Math.abs(o.lateral)) : m), 0);
  const stSide: Side = pitSide > 0 ? -1 : 1;
  const pitC = Math.max(pitOff, wallMax(pitSide, mid - half, mid + half)) + 9;
  const standOff = wallMax(stSide, mid - half, mid + half) + 10;

  // Keep the open-ground props out of the stand and pit footprints
  for (let p = mid - half; p <= mid + half; p += 0.004) {
    claim(at(p, stSide, standOff).x, at(p, stSide, standOff).z, 12);
    claim(at(p, stSide, standOff + 25).x, at(p, stSide, standOff + 25).z, 12);
    claim(at(p, pitSide, pitC).x, at(p, pitSide, pitC).z, 9);
  }

  // Pit building: 12 m modules, pale body, glass band on the track side, red canopy
  const modules: THREE.Matrix4[] = [];
  for (let p = mid - half; p <= mid + half; p += 12 / L) {
    const a = at(p, pitSide, pitC);
    modules.push(facing(a.x, ground(a.x, a.z).h, a.z, a.inX, a.inZ));
  }
  instance(makeBox(12, 8, 12, 0, 4, 0), std(0xc9ccc8, 0.85), modules, arch);
  instance(makeBox(12.1, 3, 0.3, 0, 5.2, 6.1), std(0x2c3d48, 0.15, { metalness: 0.5 }), modules, arch);
  instance(makeBox(12.6, 0.5, 6, 0, 8.3, 3), std(0xa8322c, 0.6), modules, arch);

  // Main grandstand: six terraces stepping back, a swept roof on thin columns
  const stand = at(mid, stSide, standOff), standY = ground(stand.x, stand.z).h - 3, sLen = 2 * half * L;
  const terraces: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) terraces.push(makeBox(sLen, 4 * (k + 1) + 3, 5.5, 0, (4 * (k + 1) - 3) / 2, -5.5 * k - 2.75));
  const seats = keep(makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = "#8f8f8c"; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      const r = rand();
      ctx.fillStyle = r < 0.5 ? "#a8403f" : r < 0.75 ? "#c9cac6" : "#5a6066";
      ctx.fillRect(0, y, 256, 11);
    }
  }, true));
  const standAt = facing(stand.x, standY, stand.z, stand.inX, stand.inZ);
  instance(mergeGeometries(terraces), std(0xffffff, 0.8, { map: seats }), [standAt], arch);
  const top = (t: number) => 26 + 4 * Math.abs(2 * t - 1) ** 2.5; // ends lift like the real canopy
  const roofShape = new THREE.Shape(), steps = 24;
  roofShape.moveTo(-sLen / 2, top(0) - 0.9);
  for (let k = 0; k <= steps; k++) roofShape.lineTo(-sLen / 2 + (k / steps) * sLen, top(k / steps));
  for (let k = steps; k >= 0; k--) roofShape.lineTo(-sLen / 2 + (k / steps) * sLen, top(k / steps) - 0.9);
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 36, bevelEnabled: false }).translate(0, 0, -30);
  const columns: THREE.BufferGeometry[] = [];
  for (let x = -sLen / 2 + 8; x < sLen / 2; x += 36) columns.push(makeBox(1.2, 26, 1.2, x, 13, -27.5), makeBox(1, 29, 1, x, 11.5, 1.5));
  instance(roof, std(0xe9ebe6, 0.55), [standAt], arch);
  instance(mergeGeometries(columns), std(0x59616a, 0.5, { metalness: 0.5 }), [standAt], arch);

  // Two gantries, one at each end of the stand, bridging the track to the pit building
  for (const p of [mid - half, mid + half]) {
    const f = frame(p), span = Math.abs(stSide * (standOff + 18) - pitSide * (pitC + 3));
    const zc = (stSide * (standOff + 18) + pitSide * (pitC + 3)) / 2;
    const gantry = mergeGeometries([
      makeBox(4, 1.4, span, 0, 14, zc),
      makeBox(3, 14, 3, 0, 7, stSide * (standOff + 18)),
      makeBox(3, 14, 3, 0, 7, pitSide * (pitC + 3)),
      new THREE.SphereGeometry(3, 14, 10).scale(1.4, 0.45, 2.6).translate(0, 16.4, zc), // pod on the deck
    ]);
    instance(gantry, std(0xdfe3e6, 0.5, { metalness: 0.3 }), [facing(f.pos[0], f.pos[1], f.pos[2], f.right[0], f.right[2])], arch);
  }

  // Control tower on top of the pit building, in the middle of the straight: a white block with a tilted glass front
  const tower = at(mid, pitSide, pitC);
  const towerAt = facing(tower.x, ground(tower.x, tower.z).h + 8, tower.z, tower.inX, tower.inZ);
  instance(makeBox(18, 13, 11, 0, 6.5, 0), std(0xe7e9e6, 0.6), [towerAt], arch);
  instance(makeBox(18.2, 5, 0.4, 0, 8.5, 5.6), std(0x2c3d48, 0.12, { metalness: 0.5 }), [towerAt], arch);
  instance(makeBox(20, 0.8, 14, 0, 13.4, 1), std(0xa8322c, 0.6), [towerAt], arch);

  // The snails (turns 1 to 4 and 11 to 13, per the Wikipedia layout section): wave-roofed stands wrapping the outside, red lanterns along the lip of the roof
  const snail = (first: number, last: number) => {
  const c1 = circuit.corners.find((c) => c.number === first && !c.letter), c2 = circuit.corners.find((c) => c.number === last && !c.letter);
  if (c1 && c2) {
    const out: Side = c2.direction === "Left" ? 1 : -1, from = c1.progress - 12 / L, to = Math.max(c1.progress, c2.progress) + 40 / L;
    const bays: THREE.Matrix4[] = [], roofs: THREE.Matrix4[] = [], lanterns: THREE.Matrix4[] = [];
    for (let p = from, k = 0; p <= to; p += 22 / L, k++) {
      const a = at(p, out, sides[out > 0 ? 1 : 0].wall[index(p)] + 26), y = ground(a.x, a.z).h - 1.5;
      if (!clear(a.x, a.z, 4, 20)) continue;
      const lift = 1.5 + 1.5 * Math.sin(k * 0.9);
      bays.push(facing(a.x, y, a.z, a.inX, a.inZ));
      roofs.push(facing(a.x, y + lift, a.z, a.inX, a.inZ));
      lanterns.push(facing(a.x, y + lift, a.z, a.inX, a.inZ));
      claim(a.x, a.z, 14);
    }
    const rows: THREE.BufferGeometry[] = [], posts: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 7; r++) rows.push(makeBox(22, 2.4 + r * 1.9, 2.4, 0, (2.4 + r * 1.9) / 2, -r * 2.4 - 1.2));
    for (const x of [-10.5, 10.5]) posts.push(makeBox(0.6, 19, 0.6, x, 9.5, -16));
    instance(mergeGeometries(rows), std(0xffffff, 0.8, { map: seats }), bays, arch);
    instance(mergeGeometries(posts), std(0x59616a, 0.5, { metalness: 0.5 }), bays, arch);
    instance(new THREE.CylinderGeometry(11, 11, 0.7, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1, 1.0).translate(0, 19.5, -7), std(0xe9ebe6, 0.55, { side: THREE.DoubleSide }), roofs, arch);
    instance(new THREE.SphereGeometry(1.3, 8, 6).translate(0, 20.8, 4.2), std(0xc4201c, 0.5), lanterns, arch);
  }
  };
  snail(1, 2);
  snail(11, 13);

  // Grandstand K: open terraces at the end of the long straight, turned to the turn 14 to 15 hairpin (source unverified, see the header)
  const k14 = circuit.corners.find((c) => c.number === 14 && !c.letter)?.progress, k15 = circuit.corners.find((c) => c.number === 15 && !c.letter)?.progress;
  if (k14 !== undefined && k15 !== undefined) {
    const pc = k14 - 0.03, hm = sampleFrame(circuit.frames, (k14 + k15) / 2).pos, kOff = (s: Side) => wallMax(s, pc - 0.008, pc + 0.008) + 12;
    const near = (s: Side) => { const a = at(pc, s, kOff(s)); return Math.hypot(a.x - hm[0], a.z - hm[2]); };
    const ks: Side = near(1) > near(-1) ? 1 : -1; // the far side: the hairpin's exit leg runs on the near side and the rows would stand in it
    for (let p = pc - 0.008; p <= pc + 0.008; p += 0.004) claim(at(p, ks, kOff(ks)).x, at(p, ks, kOff(ks)).z, 12);
    const k = at(pc, ks, kOff(ks)), kAt = facing(k.x, ground(k.x, k.z).h - 1, k.z, k.inX, k.inZ), kLen = 0.016 * L;
    const rows: THREE.BufferGeometry[] = [], kRoof: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 4; r++) rows.push(makeBox(kLen, 4 * (r + 1) + 3, 5.5, 0, (4 * (r + 1) - 3) / 2, -5.5 * r - 2.75));
    kRoof.push(makeBox(kLen, 0.8, 9, 0, 15, -4));
    for (let x = -kLen / 2 + 6; x < kLen / 2; x += 30) kRoof.push(makeBox(1, 15, 1, x, 7.5, -8));
    instance(mergeGeometries(rows), std(0xffffff, 0.8, { map: seats }), [kAt], arch);
    instance(mergeGeometries(kRoof), std(0xe9ebe6, 0.55), [kAt], arch);
  }

  // Behind the barrier on the outside of the lap: a belt of broadleaf trees every 15 m where the ground is free
  const outS: Side = -inside as Side, treeSpots: TreeSpot[] = [];
  for (let p = 0.12; p < 0.94; p += 15 / L) {
    const a = at(p, outS, sides[outS > 0 ? 1 : 0].wall[index(p)] + 9);
    if (!clear(a.x, a.z, 4, 12)) continue;
    treeSpots.push({ kind: "broadleaf", x: a.x, y: ground(a.x, a.z).h - 0.15, z: a.z, height: 9 + rand() * 2, open: true });
    claim(a.x, a.z, 4);
  }
  kit.group.add(buildForest(treeSpots, rand, keep));

  // Three boards on the outside of the long straight, facing the track. Only the allowed words: SLIPSTREAM, PIT WALL, NIGHT FLIGHT
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeCanvasTex(1536, 128, (ctx) => {
    ctx.fillStyle = "#1d2b3a"; ctx.fillRect(0, 0, 1536, 128);
    ctx.fillStyle = "#f2f2ee"; ctx.font = "bold 48px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("SLIPSTREAM  ·  PIT WALL  ·  NIGHT FLIGHT", 768, 66);
  }, true)), roughness: 0.6 });
  const boardPlane = new THREE.PlaneGeometry(14.6, 1.2).translate(0, 2.6, 0);
  const signs: THREE.Matrix4[] = [];
  for (const p of [0.845, 0.86, 0.875]) {
    const a = at(p, outS, sides[outS > 0 ? 1 : 0].wall[index(p)] + 4);
    if (clear(a.x, a.z, 2, 6)) signs.push(facing(a.x, ground(a.x, a.z).h, a.z, a.inX, a.inZ));
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), std(0x9aa0a6, 0.5, { metalness: 0.4 }), signs, arch);
  instance(boardPlane, boardMat, signs, arch);

  // Paddock pavilions standing in the lake: deck on stilts, two stepped tile roofs
  const pavilion = mergeGeometries([
    makeBox(9, 0.6, 9, 0, 1.9, 0),
    ...[[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]].map(([x, z]) => makeBox(0.6, 4.6, 0.6, x, -0.3, z)),
  ]);
  const pavRoof = mergeGeometries([
    new THREE.ConeGeometry(7.4, 3.2, 4).rotateY(Math.PI / 4).translate(0, 3.8, 0),
    new THREE.ConeGeometry(4.9, 2.6, 4).rotateY(Math.PI / 4).translate(0, 6.7, 0),
  ]);
  const pavs: THREE.Matrix4[] = [];
  for (const t of [-0.8, -0.4, 0, 0.4, 0.8]) {
    const a = at(mid + t * half, inside, 64);
    pavs.push(facing(a.x, water, a.z, a.inX, a.inZ));
    claim(a.x, a.z, 10);
  }
  instance(pavilion, std(0x7a4e2c, 0.85), pavs, arch);
  instance(pavRoof, std(0x2d3a3f, 0.6), pavs, arch);

  // Lake surface: the land is kept above it outside the infield bowl (see shape), so it only shows in the lake
  const lakeSize = radius + 120;
  const lakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * lakeSize, 2 * lakeSize), std(0x3f6f76, 0.12, { metalness: 0.05 }));
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(cx, water, cz);
  lakeMesh.receiveShadow = true;
  group.add(lakeMesh);

  // Surroundings: flat farmland and sheds close in, a few towers at the edge of the scenery
  const tints = ["#cfcabd", "#aeb5b8", "#d8d2c2", "#97a094", "#bca88f"].map((c) => new THREE.Color(c));
  const sheds: THREE.Matrix4[] = [], shedTint: THREE.Color[] = [];
  for (let tries = 0; tries < 1200 && sheds.length < 32; tries++) {
    const a = rand() * Math.PI * 2, r = 180 + rand() * (radius - 40), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const g = ground(x, z).h;
    const w = 16 + rand() * 26, d = 12 + rand() * 18, r2 = Math.hypot(w, d) / 2 + 2;
    if (g < water + 1 || !clear(x, z, r2 + 8, r2 + 16)) continue;
    const h = 6 + rand() * 12, t = rand() * Math.PI * 2;
    sheds.push(facing(x, g, z, Math.cos(t), Math.sin(t), w, h, d));
    shedTint.push(tints[Math.floor(rand() * tints.length)]);
    claim(x, z, 14);
  }
  instance(makeBox(1, 1, 1, 0, 0.5, 0), std(0xffffff, 0.85), sheds, arch, shedTint);

  const windows = keep(makeCanvasTex(64, 128, (ctx) => {
    ctx.fillStyle = "#5d6b74"; ctx.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 8) for (let x = 2; x < 64; x += 8) {
      ctx.fillStyle = rand() < 0.2 ? "#e8d9a6" : "#2c3b47";
      ctx.fillRect(x, y, 5, 5);
    }
  }, true));
  const towers: THREE.Matrix4[] = [];
  for (let tries = 0; tries < 600 && towers.length < 12; tries++) {
    const a = rand() * Math.PI * 2, r = radius + 60 + rand() * 60, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!clear(x, z, 30, 40)) continue;
    const w = 22 + rand() * 12, h = 60 + rand() * 70;
    towers.push(facing(x, ground(x, z).h, z, Math.cos(a), Math.sin(a), w, h, w * 0.9));
    claim(x, z, 24);
  }
  instance(makeBox(1, 1, 1, 0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, map: windows, roughness: 0.5, metalness: 0.2 }), towers, arch);

  return { skip: ["pit", "stands", "masts", "bridges", "city", "trees"] };
}
