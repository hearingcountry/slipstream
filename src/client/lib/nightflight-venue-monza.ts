import * as THREE from "three";
import type { BuiltCircuit3D, CircuitCorner3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { densifyCircuit, makeCanvasTex } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";

// ============================================================================
// Autodromo Nazionale Monza, inside the Parco di Monza. Daylight only.
// Every zone is named by corner number and placed by lap progress and metres
// from the centreline, because the layout is rebuilt from each season's telemetry.
// Public sources (2021-2026 searches) name the corners: Prima Variante (1-2),
// Biassono or Curva Grande (3), Roggia (4-5), Lesmo (6-7), Ascari (8-10),
// Parabolica or Curva Alboreto (11). No 2022-2026 layout change was found.
// Source checked for this file: Wikipedia, "Autodromo Nazionale Monza" (2026-12-26): Variante del Rettifilo,
// Curva Grande, Variante della Roggia, Curve di Lesmo (first one "blind"), Variante Ascari, Curva Alboreto
// (formerly Parabolica); the 1954 oval and its banking, last raced on in 1969, escaped demolition in the 1990s.
// Signature features, metres from the start line on the 2025 telemetry (corner table of `data`):
// 1. Main straight grandstand with roof, opposite the pit lane, corners 11 to 1 (5175 m to 886 m). Geometry: ours (STANDS).
// 2. Old oval banking, behind the outside of corners 3 (1455 m) and 11 (5175 m). History: the Wikipedia page above.
//    Placement and weathered look: ours (banking).
// 3. Stand outside Variante Ascari, corners 8 to 9 (3897 m to 3988 m). Corner name: the Wikipedia page above. Stand: ours (STANDS).
// 4. Lesmo woodland, corners 6 to 7 (2511 m to 2829 m), where the road runs close to trees. Woodland: ours (OPEN and woods).
// Start time: day. The features 1 to 3 are built with this file's own code, not with recipe A or J.
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel
type Where = "pit" | "opp" | "out" | "both";

/** Open ground beside the lap: corners from..to, which side, metres clear, tarmac car-park band [near, far]. */
const OPEN: Array<{ from: number; to: number; where: Where; open: number; paved?: [number, number] }> = [
  { from: 11, to: 1, where: "pit", open: 150, paved: [60, 150] }, // pit complex and paddock car parks
  { from: 11, to: 1, where: "opp", open: 60 }, // the far side of the main straight
  { from: 11, to: 11, where: "out", open: 170, paved: [55, 160] }, // car parks outside the Parabolica
  { from: 3, to: 3, where: "out", open: 50 },
  { from: 4, to: 5, where: "both", open: 40 },
  { from: 6, to: 7, where: "both", open: 22 }, // Lesmo bends run through close woodland
  { from: 8, to: 10, where: "both", open: 45 },
];

/** Stands: corners from..to, side, depth and height in metres. The main grandstand faces the pit straight from across the track. */
const STANDS: Array<{ from: number; to: number; where: "opp" | "out"; depth: number; height: number; roof?: boolean }> = [
  { from: 11, to: 1, where: "opp", depth: 16, height: 13, roof: true },
  { from: 11, to: 11, where: "out", depth: 12, height: 9 },
  { from: 3, to: 3, where: "out", depth: 8, height: 6 },
  { from: 8, to: 9, where: "out", depth: 8, height: 6 },
  { from: 4, to: 5, where: "out", depth: 7, height: 5 },
];

let cached: { circuit: BuiltCircuit3D; pitSide: Side; corner: (k: number) => CircuitCorner3D | undefined } | null = null;
/** Corner lookups and the side the pit lane lies on, from this season's telemetry. */
function layout(circuit: BuiltCircuit3D) {
  if (cached?.circuit === circuit) return cached;
  const f0 = circuit.frames[0], pit = circuit.pitLanePoints, m = Math.max(1, pit.length);
  const px = pit.reduce((s, p) => s + p[0], 0) / m, pz = pit.reduce((s, p) => s + p[2], 0) / m;
  const pitSide: Side = (px - f0.pos[0]) * f0.right[0] + (pz - f0.pos[2]) * f0.right[2] >= 0 ? 1 : -1;
  cached = { circuit, pitSide, corner: (k) => circuit.corners.find((c) => c.number === k && !c.letter) };
  return cached;
}

/** The side a zone lies on: pit or opposite the pit lane, or the outside of a bend (outside of a right-hander is left). */
function sideOf(circuit: BuiltCircuit3D, where: "pit" | "opp" | "out", k: number): Side {
  const L = layout(circuit);
  if (where === "pit") return L.pitSide;
  if (where === "opp") return L.pitSide > 0 ? -1 : 1;
  return L.corner(k)?.direction === "Right" ? -1 : 1;
}

const wrap = (x: number) => ((x % 1) + 1) % 1;
/** Progress p lies between corner progresses a..b, widened by pad at both ends, counting a run over the line. */
const inSpan = (p: number, a: number, b: number, pad: number) => wrap(p - (a - pad)) <= wrap(b + pad - (a - pad));

/** Nearest track frame: progress, height, metres to its right. */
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
  const { progress: p, right } = trackside(circuit, x, z), L = layout(circuit);
  let room = 14, paved = 0;
  for (const zone of OPEN) {
    const a = L.corner(zone.from)?.progress, b = L.corner(zone.to)?.progress;
    if (a === undefined || b === undefined || !inSpan(p, a, b, 0.01)) continue;
    if (zone.where !== "both" && Math.sign(right) !== sideOf(circuit, zone.where, zone.from)) continue;
    room = Math.max(room, zone.open);
    if (zone.paved && d > zone.paved[0] && d < zone.paved[1]) paved = 1;
  }
  return { room, paved };
}

export const monza: Venue = {
  // Parkland is flat around the track; the hills of the wider park stay far out
  shape: (x, z, h, d, circuit) => {
    const { y } = trackside(circuit, x, z), { paved } = clearing(circuit, x, z, d), base = y - 0.55;
    return base + (h - base) * 0.4 * smooth(30, 200, d) * (1 - 0.9 * paved);
  },
  // Broadleaf parkland with thin stands of conifers, opening up where the stands and car parks are
  woods: (x, z, d, circuit) => {
    const { room, paved } = clearing(circuit, x, z, d);
    const rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    return {
      wood: smooth(room - 4, room + 6, d + rag * smooth(20, 60, room)) * (1 - paved),
      conifer: smooth(0.62, 0.7, fbm(x / 260 + 5, z / 260 + 40)) * 0.6,
      paved,
    };
  },
  build: buildMonza,
};

function buildMonza(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, ground, claim, rand, keep, front } = kit;
  const fine = densifyCircuit(circuit, 3), n = fine.frames.length, L = layout(circuit);
  /** From the centreline to the front of whatever stands behind the barrier. */
  const gapAt = (i: number, side: Side) => front[side < 0 ? 0 : 1][i] + 6;
  const SEAT = ["#a8362c", "#2f4a5e", "#d9d6cc", "#6b7f4a"];
  const seatMat = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(64, 256, (ctx) => {
      ctx.fillStyle = "#6f6b62"; ctx.fillRect(0, 0, 64, 256);
      for (let row = 0; row < 16; row++) {
        ctx.fillStyle = SEAT[Math.floor(rand() * SEAT.length)];
        ctx.fillRect(0, row * 16 + 3, 64, 10);
      }
    }, true)),
    roughness: 0.85, side: THREE.DoubleSide,
  });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xbdb8ab, roughness: 0.9, side: THREE.DoubleSide });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xd6d4cc, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });

  /** A ribbon along the lap behind the barrier on `side`; each profile point is (metres outward, metres up) from that line. */
  const ribbon = (a: number, count: number, side: Side, prof: Array<[number, number]>, mat: THREE.Material) => {
    const cols = prof.length, pos: number[] = [], uv: number[] = [], idx: number[] = [], len = circuit.totalLengthM / n;
    for (let r = 0; r <= count; r++) {
      const i = (a + r) % n, f = fine.frames[i], ox = f.right[0] * side, oz = f.right[2] * side, gap = gapAt(i, side);
      const base = ground(f.pos[0] + ox * gap, f.pos[2] + oz * gap).h; // sit on the terrain, not the track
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

  for (const s of STANDS) {
    const a0 = L.corner(s.from)?.progress, b0 = L.corner(s.to)?.progress;
    if (a0 === undefined || b0 === undefined) continue;
    const pad = 0.006, start = wrap(a0 - pad), span = wrap(b0 + pad - start);
    const a = Math.round(start * n), count = Math.max(2, Math.round(span * n)), side = sideOf(circuit, s.where, s.from);
    // Stepped terraces: a riser and a tread per tier, from the track edge back to the rear wall
    const tiers = Math.max(3, Math.round(s.height / 1.4)), step = s.depth / tiers, rise = s.height / tiers;
    const terraces: Array<[number, number]> = [[0, 0]];
    for (let k = 1; k <= tiers; k++) terraces.push([(k - 1) * step, k * rise], [k * step, k * rise]);
    terraces.push([s.depth, 0]);
    ribbon(a, count, side, terraces, seatMat);
    const top = s.height + (s.roof ? 3 : 1.5);
    ribbon(a, count, side, [[s.depth, 0], [s.depth + 0.8, 0], [s.depth + 0.8, top], [s.depth, top]], concrete);
    if (s.roof) ribbon(a, count, side, [[-1, s.height + 3], [s.depth + 4, s.height + 3], [s.depth + 4, s.height + 3.6], [-1, s.height + 3.6]], roofMat);
    for (let r = 0; r <= count; r += 2) {
      const f = fine.frames[(a + r) % n], gap = gapAt((a + r) % n, side);
      for (let u = -4; u <= s.depth + 6; u += 8) claim(f.pos[0] + f.right[0] * side * (gap + u), f.pos[2] + f.right[2] * side * (gap + u), 4);
    }
  }
// The old high-speed banking: the concrete wall of the 1955-69 oval still stands in the woods behind Curva Grande and
  // the Parabolica, weathered and mossy. It follows the bend it lies behind, so it moves with the turn numbers.
  const banking = new THREE.MeshStandardMaterial({
    map: keep(makeCanvasTex(128, 128, (ctx) => {
      ctx.fillStyle = "#b3b1a8"; ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(${60 + rand() * 50},${70 + rand() * 50},${50 + rand() * 30},${0.07 + rand() * 0.14})`; ctx.fillRect(rand() * 128, rand() * 128, 4 + rand() * 18, 3 + rand() * 12); }
      ctx.strokeStyle = "rgba(40,40,36,0.45)"; ctx.lineWidth = 1.2;
      for (let x = 0; x < 128; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke(); } // expansion joints
      const moss = ctx.createLinearGradient(0, 0, 0, 128);
      moss.addColorStop(0, "rgba(58,86,40,0.35)"); moss.addColorStop(0.35, "rgba(58,86,40,0)"); moss.addColorStop(0.85, "rgba(58,86,40,0)"); moss.addColorStop(1, "rgba(58,86,40,0.25)");
      ctx.fillStyle = moss; ctx.fillRect(0, 0, 128, 128);
    }, true)),
    roughness: 0.95, side: THREE.DoubleSide,
  });
  for (const k of [3, 11]) {
    const at = L.corner(k)?.progress;
    if (at === undefined) continue;
    const side = sideOf(circuit, "out", k), start = wrap(at - 0.014), a = Math.round(start * n), count = Math.round(0.03 * n);
    // Concave ramp, steeper towards the lip (about 30 degrees at the top), with a low back wall
    ribbon(a, count, side, [[44, -1], [50, 0.8], [58, 4], [66, 8.8], [73, 14.5], [77, 19.5], [78.2, 19.5], [78.2, -1]], banking);
    for (let r = 0; r <= count; r += 5) {
      const f = fine.frames[(a + r) % n], gap = gapAt((a + r) % n, side);
      for (const u of [46, 58, 70]) claim(f.pos[0] + f.right[0] * side * (gap + u), f.pos[2] + f.right[2] * side * (gap + u), 9);
    }
  }

  return { skip: ["stands"] };
}
