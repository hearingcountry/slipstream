import * as THREE from "three";
import type { BuiltCircuit3D, CircuitCorner3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { densifyCircuit, makeBox, makeCanvasTex, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";

// ============================================================================
// Silverstone Circuit, Northamptonshire. Race starts at 15:00, so this is a daylight build only.
// What makes it Silverstone: a flat former RAF bomber station (opened 1943, closed 1946) with its concrete
// hardstands and hangars beside the long Hangar Straight, the Stowe and Copse grandstands on the outside of their
// corners, a control tower on the pit side, and farmland edged by broken tree belts and few conifers.
// Layout 2026: corners are read from kit.circuit by number and the longest straight by its zone. Nothing sits in
// fixed world coordinates. No 2022-2026 change to Abbey, Village or Wellington Straight was found in public sources.
// Sources: formula1.com corner-name feature, Wikipedia (RAF Silverstone; Silverstone Circuit), Motorsport.com
// (10 things), Northamptonshire HER record for the airfield. Turn numbers 9 (Copse) and 15 (Stowe) are assumed from
// the usual 18-turn lap and have not been checked against the 2026 corner data.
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
  // Flat airfield: the land stays level with the road out to a couple of hundred metres, then rolls gently
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), base = y - 0.6, roll = fbm(x / 520 + 9, z / 520) - 0.5;
    return base + (h - base) * 0.35 * smooth(120, 420, d) + smooth(160, 420, d) * roll * 8;
  },
  // Broken tree belts and hedgerow lines on farmland, with broadleaf; the airfield and paddock stay open
  woods: (x, z, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), L = layout(circuit);
    const belt = smooth(0.52, 0.6, fbm(x / 170 + 11, z / 170 + 3)), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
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
  const { circuit, arch, ground, claim, facing, instance, keep, rand } = kit;
  const L = layout(circuit), fine = densifyCircuit(circuit, 3), n = fine.frames.length, hw = circuit.trackHalfWidthM;
  const len = circuit.totalLengthM / n;
  const wrapped = (p: number) => wrap(p);

  const concrete = new THREE.MeshStandardMaterial({ color: 0xbdb8ab, roughness: 0.9, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xd6d4cc, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x7d8a84, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2f4553, roughness: 0.15, metalness: 0.5 });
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

  /** A ribbon along the lap from frame a for count frames, `gap` metres out on `side`; profile gives (metres outward, metres up). */
  const ribbon = (a: number, count: number, side: Side, gap: number, prof: Array<[number, number]>, mat: THREE.Material) => {
    const cols = prof.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = 0; r <= count; r++) {
      const f = fine.frames[(a + r) % n], ox = f.right[0] * side, oz = f.right[2] * side;
      const base = ground(f.pos[0] + ox * gap, f.pos[2] + oz * gap).h;
      prof.forEach(([u, v], j) => {
        pos.push(f.pos[0] + ox * (gap + u), base + v, f.pos[2] + oz * (gap + u));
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

  // --- Stowe and Copse: stepped stands on the outside of each corner (outside of a right-hander is the left) ---
  const stand = (num: number, depth: number, height: number, roof: boolean) => {
    const c = L.corner(num);
    if (!c) return;
    const side: Side = c.direction === "Right" ? -1 : 1, gap = hw + 15, pad = 0.007;
    const a = Math.round(wrapped(c.progress - pad) * n), count = Math.max(2, Math.round(2 * pad * n));
    const tiers = Math.max(3, Math.round(height / 1.4)), step = depth / tiers, rise = height / tiers;
    const terraces: Array<[number, number]> = [[0, 0]];
    for (let k = 1; k <= tiers; k++) terraces.push([(k - 1) * step, k * rise], [k * step, k * rise]);
    terraces.push([depth, 0]);
    ribbon(a, count, side, gap, terraces, seatMat);
    const top = height + (roof ? 3 : 1.5);
    ribbon(a, count, side, gap, [[depth, 0], [depth + 0.8, 0], [depth + 0.8, top], [depth, top]], concrete);
    if (roof) ribbon(a, count, side, gap, [[-1, height + 3], [depth + 4, height + 3], [depth + 4, height + 3.6], [-1, height + 3.6]], white);
    for (let r = 0; r <= count; r += 6) {
      const f = fine.frames[(a + r) % n];
      for (const u of [0, depth]) claim(f.pos[0] + f.right[0] * side * (gap + u), f.pos[2] + f.right[2] * side * (gap + u), 4);
    }
  };
  stand(STOWE, 12, 8, true);
  stand(COPSE, 10, 7, false);

  // --- Hangar Straight: a hardstand on the outer side, and two Nissen-style hangars standing on it ---
  if (L.straight) {
    const [from, to] = L.straight, span = wrapped(to - from);
    const side: Side = (() => {
      const f = sampleFrame(circuit.frames, wrapped(from + span / 2));
      return (f.pos[0] - L.cx) * f.right[0] + (f.pos[2] - L.cz) * f.right[2] >= 0 ? 1 : -1;
    })();
    ribbon(Math.round(wrapped(from) * n), Math.max(2, Math.round(span * n)), side, hw, [[28, 0.12], [120, 0.12]], apron);
    const hangarGeo = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
    const hangars: Array<[number, number]> = [[0.36, 70], [0.6, 56]]; // [progress along the straight, length in metres]
    for (const [q, length] of hangars) {
      const f = sampleFrame(circuit.frames, wrapped(from + span * q)), off = hw + 64;
      const x = f.pos[0] + f.right[0] * side * off, z = f.pos[2] + f.right[2] * side * off;
      instance(hangarGeo.clone(), hangarMat, [facing(x, ground(x, z).h - 0.1, z, f.tangent[0], f.tangent[2], 14, 13, length)], arch);
      claim(x, z, 22);
    }
    hangarGeo.dispose();
    for (let r = 0; r <= Math.max(2, Math.round(span * n)); r += 8) {
      const f = fine.frames[(Math.round(wrapped(from) * n) + r) % n];
      for (const u of [30, 60, 90, 120]) claim(f.pos[0] + f.right[0] * side * (hw + u), f.pos[2] + f.right[2] * side * (hw + u), 5);
    }
  }

  // --- Control tower on the pit side, facing the lane ---
  if (L.hasPit) {
    let f = circuit.frames[0];
    for (const g of circuit.frames) if ((g.pos[0] - L.pitX) ** 2 + (g.pos[2] - L.pitZ) ** 2 < (f.pos[0] - L.pitX) ** 2 + (f.pos[2] - L.pitZ) ** 2) f = g;
    const x = L.pitX + f.right[0] * L.pitSide * 40, z = L.pitZ + f.right[2] * L.pitSide * 40, y = ground(x, z).h;
    const at = facing(x, y, z, -f.right[0] * L.pitSide, -f.right[2] * L.pitSide);
    instance(makeBox(8, 6, 8, 0, 3, 0), concrete, [at], arch);
    instance(new THREE.CylinderGeometry(1.9, 2.5, 20, 12).translate(0, 16, 0), white, [at], arch);
    instance(makeBox(7, 3.4, 7, 0, 27.7, 0), glass, [at], arch);
    instance(makeBox(9, 0.5, 9, 0, 29.6, 0), white, [at], arch);
    claim(x, z, 10);
  }

  return { skip: ["stands"] };
}
