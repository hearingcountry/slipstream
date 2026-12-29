import * as THREE from "three";
import type { BuiltCircuit3D, CircuitCorner3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { densifyCircuit, makeCanvasTex } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import { buildPeople, buildStandCrowd, type StandRow } from "./nightflight-people";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Autodromo Nazionale Monza, inside the Parco di Monza. Daylight only.
// Every zone is named by corner number and placed by lap progress and metres
// from the centreline, because the layout is rebuilt from each season's telemetry.
// Corner table of `data` 2026/race/13 (metres from the start line): 1-2 Prima Variante (884 m), 3 Curva Grande or
// Biassono (1453), 4-5 Roggia (2098), 6-7 Lesmo (2509, 2827), 8-10 Ascari (3895 to 4087), 11 Alboreto or Parabolica (5173).
// Sources (read 2026-12-26):
// [W1] https://en.wikipedia.org/wiki/Autodromo_Nazionale_Monza : built in the Royal Villa of Monza park in a woodland
//      setting; stands reworked in 1997; the old oval and its banking survive and the oval shared the front straight.
// [F1] https://formula1.com/en/latest/article/explained-how-every-corner-at-monza-got-its-name.53lIthEwI2Ko9BC8YRnuZK :
//      Lesmo was Curva della Querce, "curve of the oaks", for the forest around it; Ascari was Curva del Platano, "plane
//      tree curve"; Alboreto is still often called Parabolica.
// [AF] https://forums.autosport.com/topic/53337-the-monza-banking : a visitor walked through the woods and climbed the
//      banking at the exit of the Parabolica, with a view down the pit straight. One 2003 anecdote, so the exact place is ours.
// Signature features. Each is built below with the recipe named; geometry, heights and colours are ours, not surveyed.
// 1. Main straight grandstand with roof and crowd, opposite the pit lane, from about 290 m after corner 11 to corner 1
//    (5460 m to 826 m; crowd within 160 m of the line). [W1] says the stands exist; their place is ours. Recipe A crowd (buildStandCrowd) on our own terrace ribbon (STANDS).
// 2. Old oval banking behind the exit of corner 11 (from 5173 m). [W1] and [AF]. Concrete ramp ribbon in the technique of
//    recipe B (a profile pulled along the lap); no recipe draws a bank. The weathered, mossy look is ours. The banking is
//    NOT built behind Curva Grande: no source puts it there.
// 3. Lesmo oaks, corners 6 to 7 (2509 m to 2827 m): a belt of tall broadleaf trees close behind the barrier on both sides,
//    after the old name in [F1]. Recipe G (buildForest) in BELTS, kind "oak".
// 4. Variante Ascari, corners 8 to 10 (3895 m to 4087 m): a plane tree row ([F1]) and a stand outside corners 8-9. Recipe G
//    in BELTS, kind "plane"; the stand is ours (STANDS). A thinner park belt (recipe G, kind "park") lines the rest of the
//    lap, so every 500 m of the lap has trees, a stand or boards behind the barrier (guide card 7).
// Not built, no source: gravel at the Parabolica (a 2016 plan to bring it back was not carried out, [W1]).
// Known shared fault: the barrier panels that shared code draws print other app names (ERA COMPARE, WORLD ATLAS, TELEMETRY LAB);
// this file draws no boards.
// The houses, streets and trees round the track are from OpenStreetMap (public/3d/monza.bin, made by circuit-3d.mjs map monza).
// Start time: day.
// ============================================================================

type Side = -1 | 1; // -1 left, +1 right of the direction of travel
type Where = "pit" | "opp" | "out" | "both";

/** Open ground beside the lap: corners from..to, which side, metres clear, tarmac car-park band [near, far]. */
const OPEN: Array<{ from: number; to: number; where: Where; open: number; paved?: [number, number] }> = [
  { from: 11, to: 1, where: "pit", open: 150, paved: [60, 150] }, // pit complex and paddock car parks
  { from: 11, to: 1, where: "opp", open: 72 }, // the far side of the main straight, clear of trees round the banking
  { from: 11, to: 11, where: "out", open: 170, paved: [55, 160] }, // car parks outside the Parabolica
  { from: 3, to: 3, where: "out", open: 50 },
  { from: 4, to: 5, where: "both", open: 40 },
  { from: 6, to: 7, where: "both", open: 22 }, // Lesmo bends run through close woodland
  { from: 8, to: 10, where: "both", open: 45 },
];

/** Stands: corners from..to, side, depth and height in metres; crowdM limits the crowd to that many metres either side of the line; after and before (lap fractions) trim the span. The main grandstand faces the pit straight from across the track. */
const STANDS: Array<{ from: number; to: number; where: "opp" | "out"; depth: number; height: number; roof?: boolean; crowdM?: number; after?: number; before?: number }> = [
  { from: 11, to: 1, where: "opp", depth: 16, height: 13, roof: true, crowdM: 160, after: 0.05, before: 0.01 }, // starts a lap fraction after corner 11 so the banking behind its exit stays in view; crowd only within crowdM of the start line, to keep the people count down
  { from: 11, to: 11, where: "out", depth: 12, height: 9 },
  { from: 3, to: 3, where: "out", depth: 8, height: 6 },
  { from: 8, to: 9, where: "out", depth: 8, height: 6 },
  { from: 4, to: 5, where: "out", depth: 7, height: 5 },
];

/** The old banking: starts BANK.from of a lap after corner 11, runs BANK.length of a lap; profile is (metres outward, metres up). */
const BANK = {
  from: 0.008, length: 0.03, claims: [26, 38, 50],
  profile: [[24, -1], [30, 0.8], [38, 4], [46, 8.8], [53, 14.5], [57, 19.5], [58.2, 19.5], [58.2, -1]] as Array<[number, number]>,
};

/** Tree belts between corners, both sides unless `opp` is set (then only opposite the pit lane): metres behind the barrier, metres between trees, tree height range, share of conifers. */
const BELTS: Array<{ from: number; to: number; off: number; step: number; h: [number, number]; conifer?: number; opp?: boolean }> = [
  { from: 6, to: 7, off: 4, step: 8, h: [17, 23] }, // Lesmo oaks: Curva della Querce
  { from: 8, to: 10, off: 4, step: 9, h: [15, 20] }, // Ascari plane trees: Curva del Platano
  { from: 1, to: 3, off: 8, step: 14, h: [12, 18], conifer: 0.2 },
  { from: 3, to: 4, off: 8, step: 14, h: [12, 18], conifer: 0.2 },
  { from: 5, to: 6, off: 8, step: 14, h: [12, 18], conifer: 0.2 },
  { from: 7, to: 8, off: 8, step: 14, h: [12, 18], conifer: 0.2 },
  { from: 10, to: 11, off: 8, step: 14, h: [12, 18], conifer: 0.2 },
  { from: 11, to: 1, off: 12, step: 30, h: [10, 14], opp: true }, // opposite the pits only, sparse so the banking stays in view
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
  load: () => loadMap("monza"), // made by: node scripts/circuit-3d.mjs map monza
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
  const { circuit, arch, ground, claim, clear, rand, keep, front } = kit;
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
    const pad = 0.006, start = wrap(a0 + (s.after ?? -pad)), span = wrap(b0 - (s.before ?? -pad) - start);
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
    // Recipe A: spectators, one row of seats per terrace, in 18 m runs so each run follows the bend
    const seat = (i: number, k: number) => {
      const f = fine.frames[i % n], gap = gapAt(i % n, side), u = (k - 0.5) * step, x = f.pos[0] + f.right[0] * side * (gap + u), z = f.pos[2] + f.right[2] * side * (gap + u);
      return new THREE.Vector3(x, ground(x, z).h + k * rise + 0.45, z); // the bench is 45 cm above the tread
    };
    const rows: StandRow[] = [];
    for (let r = 0; r < count; r += 6) {
      const i = a + r, f = fine.frames[i % n], line = Math.abs(wrap(f.progress + 0.5) - 0.5) * circuit.totalLengthM;
      if (s.crowdM !== undefined && line > s.crowdM) continue;
      const look = Math.atan2(-f.right[0] * side, -f.right[2] * side);
      for (let k = 1; k <= tiers; k++) rows.push({ from: seat(i, k), to: seat(Math.min(i + 6, a + count), k), look });
    }
    buildStandCrowd(kit, rows, arch);
  }
  // The old high-speed banking (feature 2): the weathered concrete ramp of the oval, in the woods behind the exit of the
  // Parabolica (sources in the header). It follows the bend it lies behind, so it moves with the turn numbers.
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
  const at11 = L.corner(11)?.progress;
  if (at11 !== undefined) {
    const side = sideOf(circuit, "out", 11), a = Math.round(wrap(at11 + BANK.from) * n), count = Math.round(BANK.length * n);
    // Concave ramp, steeper towards the lip (about 30 degrees at the top), with a low back wall
    ribbon(a, count, side, BANK.profile, banking);
    for (let r = 0; r <= count; r += 5) {
      const f = fine.frames[(a + r) % n], gap = gapAt((a + r) % n, side);
      for (const u of BANK.claims) claim(f.pos[0] + f.right[0] * side * (gap + u), f.pos[2] + f.right[2] * side * (gap + u), 9);
    }
  }

  // Features 3 and 4, and the park belt: recipe G, one list of chosen trees behind the barrier, built once. Placed after the
  // stands and the banking, which claim their ground, so no tree stands in them.
  const trees: TreeSpot[] = [];
  for (const belt of BELTS) {
    const pa = L.corner(belt.from)?.progress, pb = L.corner(belt.to)?.progress;
    if (pa === undefined || pb === undefined) continue;
    const a = Math.round(wrap(pa - 0.004) * n), count = Math.round(wrap(pb + 0.004 - (pa - 0.004)) * n), skip = Math.max(1, Math.round(belt.step / 3));
    for (let r = 0; r <= count; r += skip) {
      const i = (a + r) % n, f = fine.frames[i];
      for (const side of belt.opp ? [sideOf(circuit, "opp", belt.from)] : ([-1, 1] as const)) {
        const u = gapAt(i, side) + belt.off + rand() * belt.off * 0.5, x = f.pos[0] + f.right[0] * side * u, z = f.pos[2] + f.right[2] * side * u;
        if (!clear(x, z, 3, 12)) continue;
        trees.push({ kind: belt.conifer && rand() < belt.conifer ? "conifer" : "broadleaf", x, y: ground(x, z).h - 0.15, z, height: belt.h[0] + rand() * (belt.h[1] - belt.h[0]), open: rand() < 0.3 });
        claim(x, z, 3);
      }
    }
  }
  arch.add(buildForest(trees, rand, keep));

  // --- The real town, from OpenStreetMap: houses and streets fill whatever the landmarks above have left free ---
  // The park's own woods stay (trees are not skipped); the generic city blocks give way to the real houses
  const town = buildMapTown(kit, { id: "monza" });
  if (town) buildPeople(kit, town.people, arch);

  return { skip: town ? ["stands", "city"] : ["stands"], update: town?.update, planHeli: !!town };
}
