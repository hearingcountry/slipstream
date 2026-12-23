import * as THREE from "three";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Red Bull Ring, Spielberg, Styria, Austria. The race starts at 15:00, so this is a daylight build only.
// What makes it Spielberg: a short, steep lap in a natural bowl of green meadow. The track sits on the valley floor and
// the banks rise around it; grandstands are cut into those banks, spruce climbs the slopes behind them, and a grey
// ridge of mountains closes the view. Wooden alpine barns stand in the meadow.
// Layout 2026: corners, the longest straight and the pit lane are read from kit.circuit, so nothing sits at fixed world
// coordinates. Layout research: 10 turns, 4.318 km per the F1 circuit guide. A 2022 chicane at Turn 2 is MotoGP-only;
// the 2024 track-limits work moved gravel at Turn 6. No 2025-2026 layout change turned up, so the telemetry decides.
// ============================================================================

type Side = -1 | 1; // left, right

const wrap = (p: number) => ((p % 1) + 1) % 1;

/** Progress span of the longest straight, [start, end]. NaN when the lap has none. */
function longestStraight(circuit: BuiltCircuit3D): [number, number] {
  const z = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((b, s) => (!b || s.lengthM > b.lengthM ? s : b), null);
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
  const { circuit, sides, arch, ground, claim, clear, facing, instance, keep, rand, cx, cz, radius } = kit;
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
  const plaster = std(0xe9e3d3, 0.9), terracotta = std(0x8a3d2b, 0.8), copper = std(0x4f8f7a, 0.5, { metalness: 0.3 }), bronze = std(0x8c2a22, 0.45, { metalness: 0.55 }), stone = std(0x8d8a82, 0.9), horn = std(0xcfc3a2, 0.5);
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
      const s = spot(c.progress, side, 42), x = s.x, z = s.z, y = ground(x, z).h, at = facing(x, y - 0.5, z, s.inX, s.inZ, 2.6, 2.6, 2.6);
      claim(x, z, 14);
      const body = new THREE.SphereGeometry(1, 18, 12).scale(1.7, 1.05, 0.95).translate(0, 2.7, 0), hump = new THREE.SphereGeometry(1, 12, 10).scale(0.9, 0.75, 0.9).translate(0.9, 3.5, 0);
      const neck = new THREE.SphereGeometry(1, 12, 10).scale(0.9, 0.8, 0.75).translate(-1.5, 2.9, 0), head = new THREE.SphereGeometry(1, 12, 10).scale(0.75, 0.62, 0.55).translate(-2.3, 2.5, 0);
      const legs = mergeGeometries([[-1, 0.62], [-1, -0.62], [1, 0.62], [1, -0.62]].map(([lx, lz]) => new THREE.CylinderGeometry(0.2, 0.15, 1.7, 8).translate(lx * 1.05, 1.0, lz)));
      const horns = mergeGeometries([-1, 1].map((e) => new THREE.ConeGeometry(0.13, 1.2, 8).rotateZ(e * -1.1).rotateX(0).translate(-2.15, 3.0, e * 0.62)));
      instance(makeBox(3.4, 1.1, 5.6, 0, 0.55, 0), stone, [at], arch);
      instance(mergeGeometries([body, hump, neck, head, legs, new THREE.ConeGeometry(0.1, 1.5, 6).rotateZ(0.6).translate(1.9, 2.4, 0)].map((g) => g.translate(0, 1.1, 0))).rotateY(Math.PI / 2), bronze, [at], arch);
      instance(horns.translate(0, 1.1, 0).rotateY(Math.PI / 2), horn, [at], arch);
    }
  }

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["pit", "stands", "masts", "bridges"] };
}
