import * as THREE from "three";
import type { BuiltCircuit3D, CircuitCorner3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { densifyCircuit, makeBox, makeCanvasTex, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { makeHoardingTex } from "./nightflight-barriers";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Silverstone Circuit, Northamptonshire. Race starts at 15:00, so this is a daylight build only.
// What makes it Silverstone: a flat former RAF bomber station (opened 1943, closed 1946) with its concrete
// hardstands and hangars beside the long Hangar Straight, the Stowe and Copse grandstands on the outside of their
// corners, a control tower on the pit side, and farmland edged by broken tree belts and few conifers.
// Layout 2026: corners are read from kit.circuit by number and the longest straight by its zone. Nothing sits in
// fixed world coordinates. No 2022-2026 change to Abbey, Village or Wellington Straight was found in public sources.
// Sources: formula1.com corner-name feature, Wikipedia (RAF Silverstone; Silverstone Circuit), Motorsport.com
// (10 things), Northamptonshire HER records for the airfield. Turn numbers checked against Wikipedia's lap walkthrough
// and the 2026 corner data: 1 Abbey right, 9 Copse right, 15 Stowe right, 16 Vale left, 17-18 Club (chicane, right).
// Sourced features, each next to its named corner: Abbey (1), Copse (9), Maggotts, Becketts, Chapel (10-13), Stowe (15),
// Vale (16), Club (18), and the Hangar Straight (770 m, Wikipedia). The Club stand is new in this pass and is placed
// by the turn number above.
// UNCONFIRMED, placed by eye: the four hangars on Hangar Straight (the HER says most airfield hangars were demolished
// by 1963 and one survives on the western margin), the tower at the Club end (the HER says it survives as BRDC
// offices), and the Wing on the pit side (no source read here). Kept by the owner's decision, not source-checked.
// The walkway and tree row on the side away from the pit are filler, not a feature. They make every 500 m of the lap
// hold a stand, a walkway or trees (card 7).
// The houses, streets and trees round the circuit are from OpenStreetMap (public/3d/silverstone.bin, made by circuit-3d.mjs map silverstone).
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel
const COPSE = 9, STOWE = 15;

interface Layout {
  pitX: number; pitZ: number; pitSide: Side; hasPit: boolean;
  cx: number; cz: number; // centre of the lap, for telling infield from outside
  straight: [number, number] | null; // longest straight, the Hangar Straight
  corner: (num: number) => CircuitCorner3D | undefined;
}

const memo = new WeakMap<BuiltCircuit3D, Layout>();
/** Pit centre and the side it lies on, the centre of the lap, and the longest straight. */
function layout(circuit: BuiltCircuit3D): Layout {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const { frames, pitLanePoints: pit } = circuit, m = Math.max(1, pit.length);
  const pitX = pit.reduce((s, q) => s + q[0], 0) / m, pitZ = pit.reduce((s, q) => s + q[2], 0) / m;
  let near = frames[0];
  for (const f of frames) if ((f.pos[0] - pitX) ** 2 + (f.pos[2] - pitZ) ** 2 < (near.pos[0] - pitX) ** 2 + (near.pos[2] - pitZ) ** 2) near = f;
  const lane = (pitX - near.pos[0]) * near.right[0] + (pitZ - near.pos[2]) * near.right[2];
  const longest = circuit.straightZones.reduce<BuiltCircuit3D["straightZones"][number] | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);
  const out: Layout = {
    pitX, pitZ, pitSide: lane >= 0 ? 1 : -1, hasPit: pit.length > 2,
    cx: frames.reduce((s, f) => s + f.pos[0], 0) / frames.length, cz: frames.reduce((s, f) => s + f.pos[2], 0) / frames.length,
    straight: longest ? [longest.startProgress, longest.endProgress] : null,
    corner: (num) => circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num),
  };
  memo.set(circuit, out);
  return out;
}

const wrap = (x: number) => ((x % 1) + 1) % 1;
/** Circular distance between two progresses on the lap. */
const lapGap = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, 1 - d); };

/** Nearest track frame: progress, height and metres to its right. */
function trackside(circuit: BuiltCircuit3D, x: number, z: number) {
  let f = circuit.frames[0], best = Infinity;
  for (const g of circuit.frames) {
    const d = (g.pos[0] - x) ** 2 + (g.pos[2] - z) ** 2;
    if (d < best) { best = d; f = g; }
  }
  return { progress: f.progress, y: f.pos[1], right: (x - f.pos[0]) * f.right[0] + (z - f.pos[2]) * f.right[2] };
}

export const silverstone: Venue = {
  load: () => loadMap("silverstone"), // made by: node scripts/circuit-3d.mjs map silverstone
  // Flat airfield: the land stays level with the road out to a couple of hundred metres, then rolls gently
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), base = y - 0.6, roll = fbm(x / 520 + 9, z / 520) - 0.5;
    return base + (h - base) * 0.35 * smooth(120, 420, d) + smooth(160, 420, d) * roll * 3.5;
  },
  // Broken tree belts and hedgerow lines on farmland, with broadleaf; the airfield and paddock stay open
  woods: (x, z, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), L = layout(circuit);
    const belt = smooth(0.6, 0.68, fbm(x / 170 + 11, z / 170 + 3)), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    let wood = smooth(90, 200, d + rag) * belt;
    for (const num of [COPSE, STOWE]) {
      const c = L.corner(num);
      if (c) wood *= 1 - smooth(0.012, 0.004, lapGap(p, c.progress)) * (1 - smooth(30, 70, d));
    }
    const pitD = Math.hypot(x - L.pitX, z - L.pitZ);
    const paved = pitD < 120 && right * L.pitSide > 0 ? 1 : 0;
    return { wood: wood * (1 - paved), conifer: smooth(0.62, 0.7, fbm(x / 260 + 5, z / 260 + 40)) * 0.25, paved };
  },
  build: buildSilverstone,
};

function buildSilverstone(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, clear, facing, instance, keep, rand, front } = kit;
  const L = layout(circuit), fine = densifyCircuit(circuit, 3), n = fine.frames.length, hw = circuit.trackHalfWidthM;
  const len = circuit.totalLengthM / n;
  const wrapped = (p: number) => wrap(p);

  const concrete = new THREE.MeshStandardMaterial({ color: 0xbdb8ab, roughness: 0.9, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xd6d4cc, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x56625d, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x35566a, roughness: 0.12, metalness: 0.55, side: THREE.DoubleSide });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc9ced1, roughness: 0.32, metalness: 0.65, side: THREE.DoubleSide });
  const seatMat = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(64, 256, (ctx) => {
      ctx.fillStyle = "#6f6b62"; ctx.fillRect(0, 0, 64, 256);
      for (let row = 0; row < 16; row++) {
        ctx.fillStyle = ["#2c4a6b", "#d8d5ca", "#8c3b33", "#4d5a4c"][Math.floor(rand() * 4)];
        ctx.fillRect(0, row * 16 + 3, 64, 10);
      }
    }, true)),
    roughness: 0.85, side: THREE.DoubleSide,
  });
  // Hardstand: slabs with joints, oil and tyre marks. The grid is coarse so the joints stay visible at range.
  const apron = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(256, 256, (ctx) => {
      ctx.fillStyle = "#b7b4aa"; ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "rgba(70,68,62,.55)"; ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke(); }
      for (let i = 0; i < 120; i++) { ctx.fillStyle = `rgba(60,56,50,${rand() * 0.18})`; ctx.fillRect(rand() * 256, rand() * 256, 4 + rand() * 18, 3 + rand() * 10); }
    }, true)),
    roughness: 0.92,
  });

  /** A ribbon along the lap from frame a for count frames, `gap` metres out on `side` (or per frame); profile gives (metres outward, metres up). */
  const ribbon = (a: number, count: number, side: Side, gap: number | ((i: number) => number), prof: Array<[number, number]>, mat: THREE.Material) => {
    const cols = prof.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = 0; r <= count; r++) {
      const i = (a + r) % n, f = fine.frames[i], ox = f.right[0] * side, oz = f.right[2] * side, g = typeof gap === "number" ? gap : gap(i);
      const base = ground(f.pos[0] + ox * g, f.pos[2] + oz * g).h;
      prof.forEach(([u, v], j) => {
        pos.push(f.pos[0] + ox * (g + u), base + v, f.pos[2] + oz * (g + u));
        uv.push((r * len) / 12, j / (cols - 1));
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

  /** Stepped stand on `side`, its front 6 m behind the barrier, spanning progress p0..p1. */
  const standBetween = (p0: number, p1: number, side: Side, depth: number, height: number, roof: boolean) => {
    const gap = (i: number) => front[side < 0 ? 0 : 1][i] + 6, a = Math.round(wrapped(p0) * n), count = Math.max(2, Math.round(wrapped(p1 - p0) * n));
    const tiers = Math.max(3, Math.round(height / 1.4)), step = depth / tiers, rise = height / tiers;
    const terraces: Array<[number, number]> = [[0, 0]];
    for (let k = 1; k <= tiers; k++) terraces.push([(k - 1) * step, k * rise], [k * step, k * rise]);
    terraces.push([depth, 0]);
    ribbon(a, count, side, gap, terraces, seatMat);
    const top = height + (roof ? 3 : 1.5);
    ribbon(a, count, side, gap, [[depth, 0], [depth + 0.8, 0], [depth + 0.8, top], [depth, top]], concrete);
    if (roof) ribbon(a, count, side, gap, [[-1, height + 3], [depth + 4, height + 3], [depth + 4, height + 3.6], [-1, height + 3.6]], white);
    for (let r = 0; r <= count; r += 2) {
      const i = (a + r) % n, f = fine.frames[i];
      for (let u = -4; u <= depth + 6; u += 8) claim(f.pos[0] + f.right[0] * side * (gap(i) + u), f.pos[2] + f.right[2] * side * (gap(i) + u), 4);
    }
  };
  // Stands on the outside of a corner (outside of a right-hander is the left)
  const stand = (num: number, depth: number, height: number, roof: boolean, pad = 0.007) => {
    const c = L.corner(num);
    if (c) standBetween(c.progress - pad, c.progress + pad, c.direction === "Right" ? -1 : 1, depth, height, roof);
  };
  stand(STOWE, 12, 8, true);
  stand(COPSE, 10, 7, false);
  // Maggotts, Becketts and Chapel: the fast sweeps have a long bank of stands on the outside; Abbey (1), Vale (16) and Club (18) one each
  stand(10, 9, 6, false, 0.008); stand(11, 12, 7, true, 0.009); stand(13, 9, 6, false, 0.007); stand(1, 10, 6, false, 0.008); stand(16, 10, 6, true, 0.008);
  stand(18, 9, 6, false, 0.008);

  // --- Behind the barrier on the side away from the pit: a paved walkway all round the lap, and a row of trees 10 m back.
  // Stands and claimed ground are skipped, so the row fills the bare farmland between the corners.
  const spectator = -L.pitSide as Side, walkFront = (i: number) => front[spectator < 0 ? 0 : 1][i];
  ribbon(0, n, spectator, (i) => walkFront(i) + 0.6, [[0, 0.1], [3.8, 0.1]], apron);
  const trunk = new THREE.CylinderGeometry(0.25, 0.35, 3, 6).translate(0, 1.5, 0), crown = new THREE.ConeGeometry(2.4, 6, 7).translate(0, 6, 0);
  const trunkAt: THREE.Matrix4[] = [], crownAt: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i += 4) {
    if (rand() < 0.2) continue;
    const f = fine.frames[i], dist = walkFront(i) + 10 + rand() * 3;
    const x = f.pos[0] + f.right[0] * spectator * dist, z = f.pos[2] + f.right[2] * spectator * dist;
    if (!clear(x, z, 3)) continue;
    const s = 0.9 + rand() * 0.5, at = facing(x, ground(x, z).h - 0.05, z, 0, 1, s, s, s);
    trunkAt.push(at); crownAt.push(at.clone());
  }
  instance(trunk, new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 0.9 }), trunkAt, arch);
  instance(crown, new THREE.MeshStandardMaterial({ color: 0x3f6b3a, roughness: 0.85, flatShading: true }), crownAt, arch);

  // --- The pit side: the Wing, a long silver building whose roof sweeps up and out over the lane like an aerofoil ---
  const lap = fine.frames;
  let pitP = 0;
  if (L.hasPit) {
    let near = 0;
    for (let i = 0; i < n; i++) if ((lap[i].pos[0] - L.pitX) ** 2 + (lap[i].pos[2] - L.pitZ) ** 2 < (lap[near].pos[0] - L.pitX) ** 2 + (lap[near].pos[2] - L.pitZ) ** 2) near = i;
    pitP = lap[near].progress;
    const laneCache = new Map<number, number>();
    const laneAt = (i: number) => {
      const hit = laneCache.get(i);
      if (hit !== undefined) return hit;
      const f = lap[i];
      let sum = 0, count = 0;
      for (const q of circuit.pitLanePoints) {
        const dx = q[0] - f.pos[0], dz = q[2] - f.pos[2], lat = dx * f.right[0] + dz * f.right[2];
        if (dx * dx + dz * dz < 35 * 35 && Math.sign(lat) === L.pitSide) { sum += Math.abs(lat); count++; }
      }
      const v = count ? sum / count : hw + 12;
      laneCache.set(i, v);
      return v;
    };
    const half = 175 / circuit.totalLengthM, a = Math.round(wrapped(pitP - half) * n), count = Math.round(2 * half * n), gapAt = (i: number) => laneAt(i) + 6, side = L.pitSide;
    const D = 17; // depth of the building
    ribbon(a, count, side, gapAt, [[0, -1], [0, 3.2]], concrete); // garage level
    ribbon(a, count, side, gapAt, [[0, 3.2], [0, 7]], glass); // hospitality glazing
    ribbon(a, count, side, gapAt, [[0, 7], [0, 9.6]], silver); // panelled mid band
    ribbon(a, count, side, gapAt, [[D, -1], [D, 15]], concrete);
    ribbon(a, count, side, gapAt, [[-2, 9.6], [D, 9.6]], white);
    ribbon(a, count, side, gapAt, [[4, 9.6], [4, 13.2]], glass); // set-back top floor
    // The two aerofoil blades: lower one over the pit wall, upper one over the top floor, thin edge towards the track
    ribbon(a, count, side, gapAt, [[-8, 9.9], [-4.5, 10.6], [0, 11], [8, 11.3], [D, 11.5], [D, 11.9], [8, 11.7], [0, 11.4], [-4.5, 11], [-8, 10.2], [-8, 9.9]], white);
    ribbon(a, count, side, gapAt, [[-10, 13.4], [-5, 14.3], [1, 14.8], [9, 15], [D, 15.1], [D, 15.6], [9, 15.5], [1, 15.3], [-5, 14.8], [-10, 13.7], [-10, 13.4]], white);
    // A pale stripe under the upper blade, so it reads as a wing from the side
    ribbon(a, count, side, gapAt, [[-9, 13.5], [-4, 14.1], [1, 14.5]], silver);
    for (let r = 0; r <= count; r += 6) {
      const f = lap[(a + r) % n], g = gapAt((a + r) % n) + D / 2;
      claim(f.pos[0] + f.right[0] * side * g, f.pos[2] + f.right[2] * side * g, 11);
    }
    // Pit-straight grandstand on the other side, facing the Wing, plus a taller block towards the exit
    standBetween(pitP - half * 1.3, pitP + half * 0.9, -side as Side, 20, 11, true);
    // The old RAF control tower stands behind the Wing, at the Club end
    const tf = sampleFrame(circuit.frames, wrapped(pitP + 0.035)), x = tf.pos[0] + tf.right[0] * side * (laneAt(Math.round(wrapped(pitP + 0.035) * n) % n) + 48), z = tf.pos[2] + tf.right[2] * side * (laneAt(Math.round(wrapped(pitP + 0.035) * n) % n) + 48), y = ground(x, z).h;
    const at = facing(x, y, z, -tf.right[0] * side, -tf.right[2] * side);
    instance(makeBox(8, 6, 8, 0, 3, 0), concrete, [at], arch);
    instance(new THREE.CylinderGeometry(1.9, 2.5, 20, 12).translate(0, 16, 0), white, [at], arch);
    instance(makeBox(7, 3.4, 7, 0, 27.7, 0), glass, [at], arch);
    instance(makeBox(9, 0.5, 9, 0, 29.6, 0), white, [at], arch);
    claim(x, z, 10);
  }

  // --- Hangar Straight: a hardstand on the outer side, and Nissen-style hangars standing on it, a long stand on the infield ---
  let hangarSide: Side = 1;
  if (L.straight) {
    const [from, to] = L.straight, span = wrapped(to - from);
    const side: Side = (() => {
      const f = sampleFrame(circuit.frames, wrapped(from + span / 2));
      return (f.pos[0] - L.cx) * f.right[0] + (f.pos[2] - L.cz) * f.right[2] >= 0 ? 1 : -1;
    })();
    hangarSide = side;
    ribbon(Math.round(wrapped(from) * n), Math.max(2, Math.round(span * n)), side, hw, [[28, 0.12], [120, 0.12]], apron);
    const hangarGeo = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
    const hangars: Array<[number, number]> = [[0.22, 70], [0.4, 56], [0.58, 70], [0.78, 56]]; // [progress along the straight, length in metres]
    for (const [q, length] of hangars) {
      const f = sampleFrame(circuit.frames, wrapped(from + span * q)), off = hw + 36; // near enough for the helicopter frame (about 35 m)
      const x = f.pos[0] + f.right[0] * side * off, z = f.pos[2] + f.right[2] * side * off;
      instance(hangarGeo.clone(), hangarMat, [facing(x, ground(x, z).h - 0.1, z, f.tangent[0], f.tangent[2], 14, 13, length)], arch);
      claim(x, z, 22);
    }
    hangarGeo.dispose();
    for (let r = 0; r <= Math.max(2, Math.round(span * n)); r += 8) {
      const f = fine.frames[(Math.round(wrapped(from) * n) + r) % n];
      for (const u of [30, 60, 90, 120]) claim(f.pos[0] + f.right[0] * side * (hw + u), f.pos[2] + f.right[2] * side * (hw + u), 5);
    }
    // The Hangar Straight stand: a long run of seats on the infield side, towards the Stowe end
    standBetween(from + span * 0.45, from + span * 0.9, -side as Side, 14, 8, true);
  }

  // --- Campsites: tents in rows on flat fields beyond the trees, three fields tied to Village, Aintree and the Hangar Straight ---
  const tentGeo = new THREE.ConeGeometry(1.5, 1.5, 4).rotateY(Math.PI / 4).translate(0, 0.75, 0);
  const tentAt: THREE.Matrix4[] = [], tentCol: THREE.Color[] = [];
  const palette = ["#c8553d", "#e4b429", "#3a6ea5", "#e6e1d5", "#5d8a4f", "#d77fa1", "#f08a24"];
  const field = (px: number, side: Side, outM: number, rows: number, cols: number) => {
    const f = sampleFrame(circuit.frames, wrapped(px));
    const ox = f.right[0] * side, oz = f.right[2] * side, tx = f.tangent[0], tz = f.tangent[2];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const out = outM + r * 6.5, along = (c - cols / 2) * 5.2 + (rand() - 0.5) * 1.4;
      const x = f.pos[0] + ox * out + tx * along, z = f.pos[2] + oz * out + tz * along;
      if (rand() < 0.1 || !clear(x, z, 3)) continue;
      const s = 0.9 + rand() * 0.5;
      tentAt.push(facing(x, ground(x, z).h - 0.05, z, f.tangent[0] + (rand() - 0.5) * 0.4, f.tangent[2], s, s, s));
      tentCol.push(new THREE.Color(palette[Math.floor(rand() * palette.length)]));
    }
  };
  for (const num of [3, 5]) { const c = L.corner(num); if (c) field(c.progress, (c.direction === "Right" ? -1 : 1) as Side, 210, 7, 26); }
  if (L.straight) field(wrapped(L.straight[0] + wrapped(L.straight[1] - L.straight[0]) * 0.5), hangarSide, 240, 7, 34);
  if (tentAt.length) instance(tentGeo, new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), tentAt, arch, tentCol);

  // --- Card 7: our boards behind the barrier (recipe E), one per gap, metres along the 5,812 m lap ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a9196, roughness: 0.5, metalness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) * (count / 8));
    return g;
  };
  const boards: THREE.Matrix4[] = [];
  for (const metres of [600, 1200, 1750, 2350, 2800, 5650]) {
    const i = Math.round((metres / circuit.totalLengthM) * n) % n, f = fine.frames[i];
    const g = front[1][i] + 2, x = f.pos[0] + f.right[0] * g, z = f.pos[2] + f.right[2] * g;
    if (clear(x, z, 2, 6)) boards.push(facing(x, ground(x, z).h, z, -f.right[0], -f.right[2]));
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, boards, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, boards, arch);

  // --- The real town, from OpenStreetMap: houses, streets and trees fill whatever the landmarks above have left free ---
  const town = buildMapTown(kit, { id: "silverstone" }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  return { skip: ["stands", "pit"], update: town?.update, planHeli: !!town };
}
