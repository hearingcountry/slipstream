import * as THREE from "three";
import { clamp, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { fbm, smooth } from "./nightflight-noise";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";

// ============================================================================
// Spa-Francorchamps. The lap runs clockwise, so right is the inside of the loop.
// Everything is anchored to lap progress (0 at the line) and metres from the
// centreline, because the layout is rebuilt from each season's telemetry.
// Layout: 2026 telemetry, 6.929 km, 19 corners. Wikipedia gives 7.004 km and 19 turns for the layout used since 2007.
//
// Signature features. Corner numbers are the 2026 telemetry's; matching a name to a number is by position, not from a source.
// Source read (27 December 2026):
// en.wikipedia.org/wiki/Circuit_de_Spa-Francorchamps (names only; it gives no corner numbers).
//  1. La Source hairpin, corner 1, named by the article. The convent range above it and its slate roof are UNVERIFIED:
//     the article does not mention a convent. The old pit lane beside the plunge is UNVERIFIED too.
//  2. Eau Rouge and Raidillon, corners 2-3 and the climb after them. The article names the "Eau Rouge creek valley" and
//     Raidillon. The cutting, the hillside and the terrace are shaped from the telemetry height. The campers on the
//     hill above the plunge are UNVERIFIED.
//  3. Kemmel, the long straight from 0.19 to 0.34 of the lap. The article names the Kemmel curves. The service road, gantries
//     and marshal posts along it are generic.
//  4. Blanchimont, corner 17, a fast left. The article names it. There is no stand here, only trees.
//  5. Bus Stop chicane, corners 18-19. The article names it. The glass-bay shelter on the infield is UNVERIFIED: the article
//     does not describe one. The flags along the climb are UNVERIFIED.
// Named in the article but not modelled: Les Combes, Stavelot, Pouhon (Pouhon only from a summary of the article).
//
// Known shared fault, not in this file: "3D clearance" reports a SlipstreamTrackGroup verge at 6711 m (96.9%),
// up to 0.48 m, 19.5 m from the middle on the left. origin/main fails the same way with this file unchanged.
// ============================================================================

type Side = -1 | 1; // left, right

/** Where a point lies along the lap: progress of the nearest track frame, its height and metres to its right. */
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
/** 1 inside from..to (which may run over the line), fading over `soft` of a lap at both ends. */
const during = (p: number, from: number, to: number, soft = 0.008) => {
  const q = p < from - 0.2 ? p + 1 : p;
  return smooth(from - soft, from + soft, q) * smooth(to + soft, to - soft, q);
};

// Open ground beside the lap as [from, to, side, metres]: car parks, paddock, spectator banks. The rest is forest.
const OPEN: Array<[number, number, Side, number]> = [
  [0.96, 1.055, 1, 130], [0.95, 1.05, -1, 85], [0.045, 0.08, -1, 45], [0.05, 0.148, 1, 135], [0.08, 0.145, -1, 120],
  [0.14, 0.2, -1, 66], [0.15, 0.198, 1, 58], [0.2, 0.33, -1, 29], [0.2, 0.33, 1, 21],
  [0.33, 0.352, -1, 70], [0.352, 0.45, -1, 190], [0.36, 0.42, 1, 34], [0.42, 0.485, 1, 44], [0.45, 0.53, -1, 38],
  [0.53, 0.6, 1, 78], [0.545, 0.585, -1, 95], [0.6, 0.64, 1, 30], [0.63, 0.68, -1, 46], [0.655, 0.7, 1, 40],
  [0.69, 0.775, -1, 52], [0.71, 0.79, 1, 165], [0.79, 0.93, -1, 24], [0.8, 0.93, 1, 27], [0.925, 0.965, -1, 60], [0.93, 0.965, 1, 60],
];
// Tarmac as [from, to, side, near, far]
const PAVED: Array<[number, number, Side, number, number]> = [
  [0.965, 1.05, 1, 18, 128], [0.056, 0.142, 1, 17, 128], [0.955, 1.02, -1, 46, 84], [0.092, 0.128, -1, 58, 118],
  [0.36, 0.41, -1, 60, 120], [0.735, 0.765, 1, 70, 130],
];

const within = <T extends [number, number, Side, ...number[]]>(list: T[], p: number, right: number) =>
  list.filter(([from, to, side]) => side === Math.sign(right) && ((p >= from && p <= to) || (p + 1 >= from && p + 1 <= to)));

export const spa: Venue = {
  // The track climbs out of a narrow valley: forest hills rise outside the lap, the stream lies inside it
  shape: (x, z, h, d, circuit) => {
    const { progress: p, right, y } = trackside(circuit, x, z), roll = fbm(x / 420 + 7, z / 420);
    if (right > 0) {
      const flat = Math.max(during(p, 0.06, 0.142), during(p, 0.97, 1.045)) * smooth(75, 30, d); // Both pit lanes stand level with the track
      const cut = during(p, 0.16, 0.2, 0.01) * smooth(16, 40, d) * 6; // Raidillon climbs out of a cutting on its inside
      return h + (y - 0.55 - h) * flat + smooth(60, 240, d) * (roll - 0.55) * 34 + cut;
    }
    const terrace = during(p, 0.084, 0.14) * smooth(18, 52, d) * 8; // Spectator bank above the plunge
    // Shelf for the stand, then the hill; from Raidillon's crest the hill rises well above the road
    const hillside = during(p, 0.15, 0.2, 0.012) * (smooth(30, 48, d) * 6 + smooth(56, 96, d) * 15 + smooth(100, 180, d) * 16);
    return h + smooth(34, 620, d) * (26 + 78 * roll) + terrace + hillside;
  },
  woods: (x, z, d, circuit) => {
    const { progress: p, right } = trackside(circuit, x, z), rag = (fbm(x / 34, z / 34) - 0.5) * 22;
    const room = Math.max(13, ...within(OPEN, p, right).map(([, , , metres]) => metres));
    const felled = smooth(0.665, 0.69, fbm(x / 240 + 31, z / 240 + 12)) * smooth(60, 130, d);
    const spruce = smooth(0.46, 0.49, fbm(x / 230 + 3, z / 230 + 60) + (p > 0.15 && p < 0.33 && d < 200 ? 0.08 : 0));
    const paved = within(PAVED, p, right).some(([, , , near, far]) => d > near && d < far) ? 1 : 0;
    return { wood: clamp(smooth(room - 4, room + 6, d + rag * smooth(20, 60, room)) - felled, 0, 1) * (1 - paved), conifer: spruce, paved };
  },
  build: buildSpa,
};

function buildSpa(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, arch, group, ground, claim, clear, facing, instance, keep, rand } = kit;
  const fine = densifyCircuit(circuit, 3), sides = computeTrackside(fine, false), n = fine.frames.length, hw = fine.trackHalfWidthM;
  const frame = (p: number) => sampleFrame(circuit.frames, p);
  /** A spot `beyondWall` metres behind the barrier, and the direction from there to the track. */
  const spot = (p: number, side: Side, beyondWall: number) => {
    const f = frame(p), wall = sides[side < 0 ? 0 : 1].wall[Math.round((((p % 1) + 1) % 1) * n) % n], off = (wall + beyondWall) * side, len = Math.hypot(f.right[0], f.right[2]);
    const rx = f.right[0] / len, rz = f.right[2] / len;
    return { x: f.pos[0] + rx * off, y: f.pos[1], z: f.pos[2] + rz * off, inX: -rx * side, inZ: -rz * side };
  };
  const std = (color: number | string, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const concrete = std(0x9c9b96, 0.95), steel = std(0x59616a, 0.5, { metalness: 0.5 }), dark = std(0x23272c, 0.7), white = std(0xd9dcdd, 0.7), red = std(0x9e231d, 0.65);
  // Some offices keep the light on, some draw the blind, some have gone home
  const glass = std(0x2c3f4a, 0.12, { metalness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0, emissiveMap: keep(makeCanvasTex(256, 32, (ctx) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = `hsl(${30 + rand() * 25},30%,${[6, 30, 55, 90][Math.floor(rand() * 4)]}%)`; ctx.fillRect(i * 16, 0, 16, 32);
      ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(i * 16, 0, 1, 32); ctx.fillRect(i * 16, 22, 16, 10);
    }
  }, true)) });
  const lamp = std(0xf2f2ee, 0.4, { emissive: 0xfff1d0, emissiveIntensity: 0 });

  /** A ribbon along the track: `profile` gives metres from the centreline and height for each point across. */
  const sweep = (from: number, to: number, side: Side, profile: (i: number, t: number) => Array<[off: number, y: number]>, mat: THREE.Material, uvLen = 0) => {
    const a = Math.round(from * n), b = Math.round(to * n), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = a; i <= b; i++) {
      const fi = ((i % n) + n) % n, f = fine.frames[fi], t = (i - a) / (b - a), pts = profile(fi, t), cols = pts.length;
      pts.forEach(([off, y], k) => {
        for (let c = 0; c < 3; c++) pos.push(f.pos[c] + f.right[c] * off * side + f.up[c] * y);
        uv.push(uvLen ? ((i - a) * circuit.totalLengthM) / n / uvLen : t, k / (cols - 1));
      });
      if (i < b) for (let k = 0; k < cols - 1; k++) {
        const v = (i - a) * cols + k;
        if (side > 0) idx.push(v, v + 1, v + cols, v + 1, v + cols + 1, v + cols); else idx.push(v, v + cols, v + 1, v + 1, v + cols, v + cols + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const speckle = (ctx: CanvasRenderingContext2D, w: number, h: number, count: number, alpha: number) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? "20,20,22" : "200,200,196"},${rand() * alpha})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 2);
    }
  };

  // --- Painted run-off: the long red and yellow sweeps outside Raidillon, smaller ones over the crest and at La Source ---
  const RED = "#b3333a", YELLOW = "#dfa722", WHITE = "#dcdbd4", GREEN = "#1f9465";
  const paint = (bands: Array<[colour: string, from: number, to: number, inner: number, outer: number]>) => makeCanvasTex(2048, 512, (ctx) => {
    ctx.fillStyle = "#5b5c5e"; ctx.fillRect(0, 0, 2048, 512);
    speckle(ctx, 2048, 512, 9000, 0.16);
    for (const [colour, from, to, inner, outer] of bands) {
      // Each band swells out of the track edge and tapers off again, like the arcs on the real run-off
      const swell = (t: number) => Math.sin(clamp((t - from) / (to - from), 0, 1) * Math.PI) ** 0.62;
      ctx.fillStyle = colour; ctx.beginPath();
      for (let k = 0; k <= 60; k++) { const t = from + ((to - from) * k) / 60; ctx.lineTo(t * 2048, 512 * (1 - outer * swell(t))); }
      for (let k = 60; k >= 0; k--) { const t = from + ((to - from) * k) / 60; ctx.lineTo(t * 2048, 512 * (1 - inner * swell(t))); }
      ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      const x = rand() * 1700, y = 130 + rand() * 370;
      ctx.strokeStyle = `rgba(22,22,24,${0.1 + rand() * 0.2})`; ctx.lineWidth = 3 + rand() * 5;
      ctx.beginPath(); ctx.moveTo(x, 512); ctx.quadraticCurveTo(x + 200, y, x + 500 + rand() * 300, y - 40); ctx.stroke();
    }
    speckle(ctx, 2048, 512, 5000, 0.2);
  });
  const runoff = (from: number, to: number, side: Side, tex: THREE.Texture | null) => {
    const wall = sides[side < 0 ? 0 : 1].wall;
    // From behind the kerb to the tyre wall; the ends ease into the track edge
    sweep(from, to, side, (i, t) => {
      const near = hw + 1.35, far = near + Math.max(0.05, wall[i] - 1.3 - near) * smooth(0, 0.12, t) * smooth(1, 0.9, t);
      return [0, 0.25, 0.5, 0.75, 1].map((k): [number, number] => [near + (far - near) * k, 0.012]);
    }, std(0xffffff, 0.9, { map: keep(tex), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  };
  runoff(0.139, 0.194, -1, paint([
    [YELLOW, 0.0, 0.82, 0.62, 0.9], [WHITE, 0.02, 0.84, 0.57, 0.62], [WHITE, 0.05, 0.8, 0.72, 0.75], [RED, 0.06, 0.8, 0.2, 0.47], [WHITE, 0.1, 0.72, 0.3, 0.325], [GREEN, 0.8, 1, 0.3, 0.95],
  ]));
  runoff(0.171, 0.212, 1, paint([[RED, 0.05, 0.6, 0.35, 0.8], [WHITE, 0.05, 0.6, 0.3, 0.35], [GREEN, 0.5, 0.98, 0.3, 0.9]]));
  runoff(0.045, 0.078, -1, paint([[YELLOW, 0.04, 0.7, 0.55, 0.85], [RED, 0.08, 0.75, 0.2, 0.45]]));

  // Red and yellow foam blocks in front of the tyres
  const blocks = std(0xffffff, 0.6, { side: THREE.DoubleSide, map: keep(makeCanvasTex(128, 32, (ctx) => {
    for (let i = 0; i < 2; i++) { ctx.fillStyle = i ? "#e0a800" : "#b8231f"; ctx.fillRect(i * 64, 0, 64, 32); ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(i * 64, 0, 2, 32); }
  }, true)) });
  for (const [from, to, side] of [[0.146, 0.188, -1], [0.048, 0.082, -1], [0.174, 0.2, 1], [0.348, 0.372, -1], [0.955, 0.975, -1], [0.54, 0.598, 1], [0.885, 0.93, 1]] as Array<[number, number, Side]>) {
    const wall = sides[side < 0 ? 0 : 1].wall;
    sweep(from, to, side, (i) => [[wall[i] - 1.25, 0], [wall[i] - 1.25, 0.95], [wall[i] - 0.6, 0.95]], blocks, 6).castShadow = true;
  }

  // --- The old pit lane beside the plunge, with its red line ---
  const laneTex = keep(makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = "#4b4c4e"; ctx.fillRect(0, 0, 256, 256); speckle(ctx, 256, 256, 2600, 0.18);
    ctx.fillStyle = "#c4c3bd"; ctx.fillRect(0, 118, 256, 4); ctx.fillRect(0, 144, 256, 4); ctx.fillRect(0, 246, 256, 4);
    ctx.fillStyle = "#a92a26"; ctx.fillRect(0, 122, 256, 22);
  }, true));
  const edge = sides[1].edge;
  sweep(0.066, 0.142, 1, (i) => [[edge[i] - 0.1, -0.03], [edge[i] + 9, -0.1], [edge[i] + 18, -0.16], [edge[i] + 18.3, -1.6]], std(0xffffff, 0.9, { map: laneTex }), 16);

  for (let p = 0.064; p < 0.144; p += 0.001) { const s = spot(p, 1, 9); claim(s.x, s.z, 9); }
  // Two storeys: garages below, glass offices behind black frames above, a terrace rail on the roof
  const oldPits: THREE.Matrix4[] = [], newPits: THREE.Matrix4[] = [];
  for (let p = 0.0765; p < 0.134; p += 13.6 / circuit.totalLengthM) {
    const s = spot(p, 1, 26.5);
    oldPits.push(facing(s.x, s.y - 0.1, s.z, s.inX, s.inZ));
    claim(s.x, s.z, 12);
  }
  instance(mergeGeometries([makeBox(13.6, 0.7, 11, 0, 4, 0), makeBox(13.6, 1.1, 11.4, 0, 8.4, 0.2), makeBox(13.6, 9, 0.4, 0, 4, -5.6), makeBox(0.7, 4, 11, -6.6, 2, 0), makeBox(13.6, 5, 11, 0, -2.6, 0)]), std(0x8d8b84, 0.95), oldPits, arch);
  instance(makeBox(13.6, 3.6, 10.2, 0, 6.1, 0), glass, oldPits, arch);
  const bars: THREE.BufferGeometry[] = [makeBox(12.6, 3.7, 0.2, 0, 1.9, -1.5), makeBox(13.6, 0.12, 0.3, 0, 6.2, 5.3), makeBox(13.6, 0.1, 0.1, 0, 10, 5.4), makeBox(13.6, 0.1, 0.1, 0, 9.5, 5.4)];
  for (const x of [-6.6, 6.6]) bars.push(makeBox(0.5, 9.6, 0.4, x, 4.8, 5.5));
  for (const x of [-2.3, 2.3]) bars.push(makeBox(0.14, 3.6, 0.3, x, 6.1, 5.3));
  instance(mergeGeometries(bars), dark, oldPits, arch);
  const tower = spot(0.1195, 1, 28), towerAt = [facing(tower.x, tower.y, tower.z, tower.inX, tower.inZ)];
  instance(mergeGeometries([makeBox(11, 22, 10, 0, 8, -9), makeBox(0.3, 12, 0.3, 3, 28, -9), makeBox(0.3, 9, 0.3, -3, 27, -9)]), concrete, towerAt, arch);
  instance(makeBox(13, 0.6, 13, 0, 22.6, -8), dark, towerAt, arch);
  instance(mergeGeometries([makeBox(13, 3.4, 12.6, 0, 20.4, -8), makeBox(9, 2.4, 0.3, 0, 13, -3.9), makeBox(9, 2.4, 0.3, 0, 9.6, -3.9)]), glass, towerAt, arch);

  // --- Main pit building: charcoal, with a run of white canopies on the roof ---
  const pit = circuit.pitLanePoints;
  for (let p = 0.979; p < 1.034; p += 14 / circuit.totalLengthM) {
    const f = frame(p);
    let q: [number, number, number] = [f.pos[0] + f.right[0] * 21, 0, f.pos[2] + f.right[2] * 21]; // Older seasons come without a pit lane
    if (pit.length > 2) q = pit[0];
    for (const c of pit) if ((c[0] - f.pos[0]) ** 2 + (c[2] - f.pos[2]) ** 2 < (q[0] - f.pos[0]) ** 2 + (q[2] - f.pos[2]) ** 2) q = c;
    const lane = (q[0] - f.pos[0]) * f.right[0] + (q[2] - f.pos[2]) * f.right[2];
    if (lane < 11 || lane > 45) continue;
    const x = f.pos[0] + f.right[0] * (lane + 15), z = f.pos[2] + f.right[2] * (lane + 15);
    newPits.push(facing(x, f.pos[1], z, -f.right[0], -f.right[2]));
    claim(x, z, 14);
  }
  instance(mergeGeometries([makeBox(14, 1.1, 14, 0, 4.6, 0), makeBox(14, 10.5, 0.5, 0, 5, -6.8), makeBox(0.8, 4.2, 13, -6.7, 2, 0), makeBox(14, 1.3, 14.6, 0, 9.6, 0.2), makeBox(14, 5, 14, 0, -2.6, 0)]), std(0x4b4f54, 0.85), newPits, arch);
  instance(makeBox(14, 3.9, 12.4, 0, 7.1, 0), glass, newPits, arch);
  instance(mergeGeometries([makeBox(12.4, 4, 0.2, 0, 2, -1), makeBox(0.3, 4.2, 0.5, 6.9, 7.1, 6.6), makeBox(0.14, 4, 0.4, -2.3, 7.1, 6.3), makeBox(0.14, 4, 0.4, 2.3, 7.1, 6.3), makeBox(14, 0.1, 0.1, 0, 11.2, 7.2)]), dark, newPits, arch);
  const vault = new THREE.Shape();
  vault.moveTo(-6.6, 0); vault.quadraticCurveTo(0, 5.6, 6.6, 0); vault.lineTo(6.6, -0.3); vault.lineTo(-6.6, -0.3);
  instance(new THREE.ExtrudeGeometry(vault, { depth: 13.2, bevelEnabled: false, curveSegments: 8 }).rotateY(Math.PI / 2).translate(-6.6, 12, 0), std(0xe6e8e6, 0.6), newPits, arch);
  const ends = (list: THREE.Matrix4[], x: number) => [list[0], list[list.length - 1]].filter(Boolean).flatMap((m) => [-x, x].map((dx) => m.clone().multiply(new THREE.Matrix4().makeTranslation(dx, 0, 0))));
  instance(makeBox(0.4, 9.1, 11.2, 0, 4.5, 0), concrete, ends(oldPits, 6.7), arch);
  instance(makeBox(0.4, 10.2, 14, 0, 5.1, 0), dark, ends(newPits, 6.9), arch);
  instance(mergeGeometries([-4, 0, 4].map((x) => makeBox(2.2, 0.08, 0.3, x, 3.6, 5.4))), lamp, [...newPits, ...oldPits], arch);

  // --- Half-timbered inn and stone houses ---
  const timber = keep(makeCanvasTex(256, 128, (ctx) => {
    ctx.fillStyle = "#e5e0d3"; ctx.fillRect(0, 0, 256, 128); speckle(ctx, 256, 128, 600, 0.06);
    ctx.fillStyle = "#26221f";
    for (const y of [0, 58, 120]) ctx.fillRect(0, y, 256, 8);
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 6, 128);
    ctx.lineWidth = 6; ctx.strokeStyle = "#26221f";
    for (const x of [6, 134]) { ctx.beginPath(); ctx.moveTo(x, 58); ctx.lineTo(x + 26, 8); ctx.moveTo(x + 122, 58); ctx.lineTo(x + 96, 8); ctx.stroke(); }
    ctx.fillStyle = "#39454c"; for (const x of [42, 74, 170, 202]) { ctx.fillRect(x, 16, 18, 32); ctx.fillRect(x, 74, 18, 32); }
  }, true));
  const gable = (w: number, h: number, d: number, y: number) => new THREE.ExtrudeGeometry(
    new THREE.Shape([new THREE.Vector2(-d / 2 - 0.7, 0), new THREE.Vector2(d / 2 + 0.7, 0), new THREE.Vector2(0, h)]), { depth: w + 1.2, bevelEnabled: false },
  ).rotateY(Math.PI / 2).translate(-w / 2 - 0.6, y, 0);
  const houses = ([[0.1395, 1, 46, 0.25, 1], [0.128, 1, 78, 0.6, 0.85], [0.137, 1, 88, -0.4, 0.8], [0.062, -1, 34, 0.1, 0.9], [0.345, -1, 52, 0.3, 0.8], [0.743, 1, 95, 0.4, 1]] as Array<[number, Side, number, number, number]>)
    .map(([p, side, off, turn, size]) => {
      const s = spot(p, side, off), c = Math.cos(turn), k = Math.sin(turn);
      claim(s.x, s.z, 13);
      return facing(s.x, ground(s.x, s.z).h, s.z, s.inX * c - s.inZ * k, s.inX * k + s.inZ * c, size, size, size);
    });
  instance(makeBox(18, 9, 10, 0, 3.4, 0), std(0xffffff, 0.9, { map: timber }), houses, arch);
  instance(mergeGeometries([gable(18, 5.2, 10, 7.9), makeBox(1.2, 4, 1.2, 5, 12, 1.5)]), std(0x33363a, 0.9), houses, arch);

  // --- Grandstands ---
  const shirts = ["#a8322f", "#d6d4cf", "#c8742c", "#2f4c7c", "#1c1d20", "#c4ab4c", "#34363b", "#e07a1f", "#56694a", "#9ea3aa", "#28324a"], skin = ["#e9c09a", "#d3a078", "#9c6a45", "#6b4529"];
  const any = (list: string[]) => list[Math.floor(rand() * list.length)];
  const crowdMat = std(0xffffff, 0.95, { alphaTest: 0.4, side: THREE.DoubleSide, map: keep(makeCanvasTex(1024, 256, (ctx) => {
    ctx.clearRect(0, 0, 1024, 256);
    for (let r = 0; r < 4; r++) for (let x = 4; x < 1000; x += 25) {
      if (rand() > 0.86) continue;
      const px = x + rand() * 6, py = r * 64 + 7 + rand() * 8;
      ctx.fillStyle = any(shirts); ctx.fillRect(px, py + 17, 19, 64 * (r + 1) - py - 17);
      ctx.fillStyle = any(skin); ctx.beginPath(); ctx.arc(px + 9.5, py + 10, 7, 0, 7); ctx.fill();
      ctx.fillStyle = rand() > 0.55 ? any(shirts) : "#2a1f18"; ctx.beginPath(); ctx.arc(px + 9.5, py + 8, 7.4, Math.PI, 0); ctx.fill();
    }
  }, true)) });
  // All stands share a mesh per material
  const standParts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const blue = std(0x274f96, 0.7), greySeat = std(0x7b8288, 0.8), greyRoof = std(0x8b9299, 0.55, { metalness: 0.35 });
  /** One straight stand: rows step up and back from the front edge at z = 0; `lift` is the plinth below row one, `full` how much of it is taken. */
  const stand = (p: number, side: Side, beyond: number, len: number, rows: number, seats: THREE.Material, o: { lift?: number; roof?: THREE.Material; deck?: boolean; full?: number } = {}) => {
    const s = spot(p, side, beyond), at = facing(s.x, s.y, s.z, s.inX, s.inZ), { lift = 1.6, full = 1 } = o, rise = 0.46, going = 0.84, depth = rows * going, top = lift + rows * rise;
    const put = (parts: THREE.BufferGeometry[], mat: THREE.Material) => standParts.set(mat, [...(standParts.get(mat) ?? []), mergeGeometries(parts).applyMatrix4(at)]);
    for (let a = -len / 2; a <= len / 2; a += 9) for (let b = -2; b <= depth + 6; b += 8) claim(s.x - s.inX * b - s.inZ * a, s.z - s.inZ * b + s.inX * a, 8);
    const body: THREE.BufferGeometry[] = [], bench: THREE.BufferGeometry[] = [], people: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [];
    for (let r = 0; r < rows; r++) {
      const y = lift + r * rise, z = -r * going, w = (len - 1.4) * full;
      body.push(makeBox(len, 0.3, going, 0, y, z - going / 2));
      bench.push(makeBox(len - 1, 0.34, 0.1, 0, y + 0.5, z - going + 0.18), makeBox(len - 1, 0.07, 0.42, 0, y + 0.34, z - going / 2 - 0.1));
      const row = new THREE.PlaneGeometry(w, 0.98).translate((rand() - 0.5) * (len - w - 1), y + 0.74, z - going / 2 - 0.05), a = row.attributes.uv, shift = rand();
      for (let k = 0; k < a.count; k++) a.setXY(k, a.getX(k) * (w / 24) + shift, (a.getY(k) + (r % 4)) / 4);
      people.push(row);
    }
    // Solid ends, front and back, down into the hillside
    const end = new THREE.Shape([new THREE.Vector2(0, -9), new THREE.Vector2(depth, -9), new THREE.Vector2(depth, top), new THREE.Vector2(0, lift)]);
    for (const x of [-len / 2, len / 2 - 0.35]) body.push(new THREE.ExtrudeGeometry(end, { depth: 0.35, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x, 0, 0));
    body.push(makeBox(len, top + 9, 0.35, 0, (top - 9) / 2, -depth), makeBox(len, lift + 9, 0.35, 0, (lift - 9) / 2, 0));
    metal.push(makeBox(len, 0.07, 0.07, 0, lift + 1.1, 0.1), makeBox(len, 0.07, 0.07, 0, lift + 0.6, 0.1), makeBox(len, 0.07, 0.07, 0, top + 1.1, -depth));
    if (o.roof) {
      const bays = Math.max(2, Math.round(len / 13)), high = top + 5.2;
      for (let b = 0; b <= bays; b++) {
        const x = -len / 2 + 0.3 + (b / bays) * (len - 0.6);
        metal.push(makeBox(0.45, high + 9, 0.55, x, (high - 9) / 2, -depth - 0.6), makeBox(0.3, 0.75, depth + 4, x, high + 0.5, -depth / 2 + 0.9, -0.09));
      }
      put([makeBox(len + 2, 0.35, depth + 6, 0, high + 1.1, -depth / 2 + 1.2, -0.09), makeBox(len + 2, 0.9, 0.25, 0, high + 1 + 0.09 * (depth / 2 + 3), 4.1)], o.roof);
    }
    if (o.deck) {
      // Hospitality floors hung under the front rows, as on the hillside at Raidillon
      put([makeBox(len - 2, 2.9, 4, 0, lift - 2.1, 1.2), makeBox(len * 0.6, 2.7, 4, -len * 0.18, lift - 5.6, 0.6)], glass);
      body.push(makeBox(len + 1, 0.5, 5.4, 0, lift - 0.4, 1.5), makeBox(len + 1, 0.5, 5, 0, lift - 3.8, 1.3), makeBox(len * 0.64, 3, 3.4, len * 0.17, lift - 5.6, 0.3));
      metal.push(makeBox(len + 1, 0.08, 0.08, 0, lift + 0.8, 4.1));
      for (let x = -len / 2 + 2; x < len / 2; x += 6) metal.push(makeBox(0.25, 7, 0.25, x, lift - 3.6, 3.4));
    }
    put(body, concrete);
    put(bench, seats);
    put(people, crowdMat);
    put(metal, steel);
  };
  stand(0.1665, -1, 12, 124, 24, greySeat, { lift: 9.5, roof: greyRoof, deck: true });
  stand(0.1735, 1, 15, 34, 11, blue, { roof: white, lift: 1.2 });
  stand(0.1115, -1, 24, 92, 22, greySeat, { lift: 6.5, roof: greyRoof, deck: true });
  stand(0.0935, -1, 17, 70, 14, concrete, { lift: 2.4, full: 0.7 });
  stand(0.985, -1, 9, 96, 20, red, { roof: red, lift: 2.4 });
  stand(0.0125, -1, 9, 70, 12, blue);
  stand(0.061, -1, 8, 44, 11, blue, { roof: blue }); stand(0.0685, -1, 9, 40, 11, blue, { roof: blue });
  stand(0.3465, -1, 9, 56, 14, blue); stand(0.359, -1, 12, 40, 12, blue);
  stand(0.451, 1, 10, 44, 12, blue);
  stand(0.553, 1, 16, 58, 16, blue, { lift: 2.6 }); stand(0.5665, 1, 15, 58, 16, blue, { lift: 2.6 }); stand(0.5805, 1, 13, 50, 14, blue, { lift: 2.4 });
  stand(0.71, -1, 9, 44, 11, blue); stand(0.953, -1, 9, 52, 14, blue, { roof: white });

  for (const [mat, parts] of standParts) instance(mergeGeometries(parts), mat, [new THREE.Matrix4()], arch);

  // --- Paddocks and car parks: lorries, marquees and cars in rows, all plain ---
  const lorry: THREE.Matrix4[] = [], lorryTint: THREE.Color[] = [], tent: THREE.Matrix4[] = [], cars: THREE.Matrix4[] = [], carTint: THREE.Color[] = [];
  const liveries = ["#d8dadb", "#c9cccf", "#2b2f36", "#7f1f22", "#24406e", "#d5d2c8", "#3f4348", "#e0e1e0", "#b8862a", "#1f5a50"].map((c) => new THREE.Color(c));
  const rows = (from: number, to: number, side: Side, beyond: number[], gap: number, fill: number, mats: THREE.Matrix4[], tint?: THREE.Color[]) => {
    for (const b of beyond) for (let p = from; p < to; p += gap / circuit.totalLengthM) {
      const s = spot(p, side, b);
      if (rand() > fill || !clear(s.x, s.z, 4, 12)) continue;
      if (mats === tent && tent.some((m) => Math.hypot(m.elements[12] - s.x, m.elements[14] - s.z) < 17)) continue;
      mats.push(facing(s.x, ground(s.x, s.z).h, s.z, s.inX, s.inZ));
      claim(s.x, s.z, 6);
      tint?.push(liveries[Math.floor(rand() * liveries.length)]);
    }
  };
  rows(0.984, 1.03, 1, [48, 70], 5.2, 0.88, lorry, lorryTint); rows(0.078, 0.128, 1, [46, 68], 5.4, 0.85, lorry, lorryTint);
  rows(0.98, 1.026, 1, [92], 15, 1, tent); rows(0.082, 0.112, 1, [90], 17, 1, tent); rows(0.373, 0.4, -1, [44], 20, 1, tent);
  rows(0.094, 0.126, -1, [51, 57, 68, 74, 85], 2.7, 0.8, cars, carTint); rows(0.362, 0.408, -1, [52, 58, 69, 75, 86, 92], 2.7, 0.8, cars, carTint);
  rows(0.737, 0.763, 1, [64, 70, 82, 88], 2.7, 0.75, cars, carTint); rows(0.958, 1.015, -1, [42, 48, 58], 2.7, 0.8, cars, carTint);
  instance(mergeGeometries([makeBox(2.6, 3, 11.4, 0, 2.5, -1.2), makeBox(2.5, 2.7, 2.2, 0, 1.9, 6), makeBox(2.2, 0.9, 12, 0, 0.6, 0)]), std(0xffffff, 0.5), lorry, arch, lorryTint);
  instance(mergeGeometries([makeBox(12, 3.4, 9, 0, 1.3, 0), gable(12, 2.6, 9, 3)]), std(0xdedfda, 0.7), tent, arch);
  instance(mergeGeometries([makeBox(1.8, 0.75, 4.3, 0, 0.72, 0), makeBox(1.6, 0.55, 2.2, 0, 1.32, -0.2)]), std(0xffffff, 0.35, { metalness: 0.3 }), cars, arch, carTint);

  // --- Spectators standing on the banks, in knots rather than evenly spread ---
  const folkMat = std(0xffffff, 0.95, { alphaTest: 0.5, side: THREE.DoubleSide, map: keep(makeCanvasTex(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    for (let i = 0; i < 8; i++) {
      const x = i * 64 + 32;
      ctx.fillStyle = ["#2b3442", "#3b3a38", "#6d6a5f", "#1f2024"][i % 4]; ctx.fillRect(x - 11, 74, 10, 54); ctx.fillRect(x + 1, 74, 10, 54);
      ctx.fillStyle = ["#e4e4e2", "#b9342f", "#e58a2a", "#dcdcda", "#3a5d93", "#d9b53a", "#8f959b", "#e9e9e6"][i];
      ctx.beginPath(); ctx.roundRect(x - 15, 30, 30, 48, 8); ctx.fill();
      if (i % 3 === 0) { ctx.fillRect(x - 19, 8, 7, 34); ctx.fillRect(x + 12, 8, 7, 34); }
      ctx.fillStyle = skin[i % 3]; ctx.beginPath(); ctx.arc(x, 19, 10, 0, 7); ctx.fill();
      ctx.fillStyle = i % 2 ? "#30241c" : "#c9a23a"; ctx.beginPath(); ctx.arc(x, 16, 10.5, Math.PI, 0); ctx.fill();
    }
  })) });
  const folk: THREE.BufferGeometry[] = [];
  for (const [from, to, side, near, deep, count] of [
    [0.147, 0.158, -1, 3, 9, 90], [0.176, 0.196, -1, 3, 12, 170], [0.084, 0.106, -1, 5, 10, 130], [0.2, 0.33, -1, 9.5, 3, 260], [0.535, 0.6, 1, 4, 9, 260],
    [0.355, 0.41, -1, 5, 16, 200], [0.42, 0.448, -1, 5, 14, 110], [0.7, 0.76, -1, 5, 12, 150], [0.935, 0.965, -1, 4, 5, 90], [0.045, 0.06, -1, 4, 5, 50],
  ] as Array<[number, number, Side, number, number, number]>) for (let i = 0; i < count; i++) {
    const knots = count * 0.22, knot = Math.floor(rand() * knots) / knots, s = spot(from + (to - from) * clamp(knot + (rand() - 0.5) * 0.05, 0, 1), side, near + rand() ** 1.6 * deep);
    if (!clear(s.x, s.z, 1.5, 10)) continue;
    const k = 0.9 + rand() * 0.18, who = Math.floor(rand() * 8), g = new THREE.PlaneGeometry(0.88, 1.76).translate(0, 0.88, 0), a = g.attributes.uv;
    for (let v = 0; v < a.count; v++) a.setX(v, (a.getX(v) + who) / 8);
    folk.push(g.applyMatrix4(facing(s.x, ground(s.x, s.z).h - 0.05, s.z, s.inX + rand() * 0.5 - 0.25, s.inZ, k, k, k)));
  }
  const folkMesh = new THREE.Mesh(mergeGeometries(folk), folkMat);
  folkMesh.castShadow = true;
  // No tree may stand between the bottom of the hill and the stand above Raidillon
  for (let p = 0.134; p < 0.18; p += 0.001) for (const b of [6, 14, 22, 30, 38]) { const s = spot(p, -1, b); claim(s.x, s.z, 9); }
  arch.add(folkMesh);

  // --- Service road along Kemmel, slim gantries, marshal posts, floodlights around the pits ---
  sweep(0.2, 0.332, -1, (i) => { const w = sides[0].wall[i] + 3.6; return [[w, -0.9], [w + 0.4, -0.22], [w + 4.4, -0.22], [w + 4.8, -1.2]]; }, std(0x5f5e5a, 0.95));
  const gantries = [0.1155, 0.302, 0.5, 0.688, 0.93].map((p) => { const f = frame(p); return facing(f.pos[0], f.pos[1], f.pos[2], -f.tangent[0], -f.tangent[2]); }), span = 17.5;
  const truss: THREE.BufferGeometry[] = [];
  for (const x of [-span, span]) truss.push(makeBox(0.5, 9.4, 0.5, x, 3.6, 0));
  for (const y of [7.4, 8.3]) for (const z of [-0.5, 0.5]) truss.push(makeBox(span * 2, 0.12, 0.12, 0, y, z));
  for (let x = -span; x <= span; x += 1.75) truss.push(makeBox(0.08, 0.95, 1.1, x, 7.85, 0));
  instance(mergeGeometries(truss), steel, gantries, arch);
  instance(makeBox(11, 1.5, 0.12, 0, 7.9, 0.65), std(0x23405e, 0.6), gantries, arch);
  const posts: THREE.Matrix4[] = [], masts: THREE.Matrix4[] = [];
  for (let p = 0.07, k = 0; p < 0.95; p += 0.041, k++) {
    const s = spot(p, k % 2 ? 1 : -1, 2.6);
    if (clear(s.x, s.z, 0.9, 8)) { posts.push(facing(s.x, s.y - 0.5, s.z, s.inX, s.inZ)); claim(s.x, s.z, 4); }
  }
  instance(mergeGeometries([makeBox(2.6, 0.15, 2.2, 0, 3.4, 0), makeBox(2.4, 1.1, 0.1, 0, 1.6, 0.95), makeBox(0.1, 3.4, 2, -1.2, 1.7, 0), makeBox(0.1, 3.4, 2, 1.2, 1.7, 0), makeBox(2.5, 1.2, 2.2, 0, 0.4, 0)]), std(0xc96a1e, 0.8), posts, arch);
  for (const [p, side] of [[0.972, -1], [0.99, -1], [0.006, -1], [0.024, -1], [0.04, -1], [0.058, 1], [0.08, 1], [0.1, 1], [0.12, 1], [0.142, 1], [0.158, 1], [0.18, 1], [0.94, 1], [0.955, 1]] as Array<[number, Side]>) {
    const s = spot(p, side, 2);
    if (clear(s.x, s.z, 0.8, 5)) masts.push(facing(s.x, s.y, s.z, s.inX, s.inZ));
  }
  instance(mergeGeometries([makeBox(0.34, 27, 0.34, 0, 11.5, 0), makeBox(4.2, 1.9, 0.3, 0, 25, 0.3, 0.35)]), steel, masts, arch);
  instance(mergeGeometries(Array.from({ length: 8 }, (_, k) => makeBox(0.8, 0.7, 0.12, -1.55 + (k % 4) * 1.03, k < 4 ? 25.4 : 24.5, k < 4 ? 0.7 : 0.38, 0.35))), lamp, masts, arch);

  // --- Signature spots: the convent above La Source, camping on the Raidillon hill, the Bus Stop shelter, flags along the crest ---
  const cornerAt = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress;
  const stone = std(0xb9b1a0, 0.92), slate = std(0x3b3f45, 0.9);
  {
    // Convent: long stone range with a slate roof and a square bell tower, in the loop of the hairpin
    const p = cornerAt(1) ?? 0.03, s = spot(p + 0.004, 1, 44);
    if (clear(s.x, s.z, 14, 20)) {
      const m = [facing(s.x, ground(s.x, s.z).h, s.z, s.inX, s.inZ)];
      instance(mergeGeometries([makeBox(30, 8, 11, 0, 3.4, 0), makeBox(9, 8, 9, -10, 3.4, 8), makeBox(5.5, 20, 5.5, 14, 10, 4)]), stone, m, arch);
      instance(mergeGeometries([gable(30, 4, 11, 7.4), gable(9, 3.6, 9, 7.4).translate(-10, 0, 8), new THREE.ConeGeometry(4.1, 6, 4).rotateY(Math.PI / 4).translate(14, 23, 4)]), slate, m, arch);
      instance(mergeGeometries([-10, -4, 2, 8].flatMap((x) => [makeBox(1.1, 1.8, 0.2, x, 4, 5.6), makeBox(1.1, 1.8, 0.2, x, 7, 5.6)])), glass, m, arch);
      claim(s.x, s.z, 18);
    }
  }
  {
    // Camping on the hill above the plunge: dome tents and caravans in loose rows, lit from inside at night
    const domes: THREE.Matrix4[] = [], tints: THREE.Color[] = [], vans: THREE.Matrix4[] = [], vanTints: THREE.Color[] = [];
    const nylon = ["#d8552f", "#e8b53a", "#2f7fb8", "#6e9a3c", "#c9c6bd", "#7a4aa0", "#d9852b"].map((c) => new THREE.Color(c));
    for (const [from, to, side, back] of [[0.158, 0.205, -1, 66], [0.158, 0.205, -1, 84], [0.74, 0.79, 1, 100], [0.36, 0.41, 1, 44]] as Array<[number, number, Side, number]>) {
      for (let p = from; p < to; p += (7 + rand() * 6) / circuit.totalLengthM) {
        const o = spot(p, side, back + rand() * 14);
        if (rand() > 0.8 || !clear(o.x, o.z, 3, 12)) continue;
        const k = 0.85 + rand() * 0.5, tilt = rand() * 2 - 1, at = facing(o.x, ground(o.x, o.z).h - 0.05, o.z, o.inX + tilt, o.inZ - tilt, k, k, k);
        if (rand() < 0.28) { vans.push(at); vanTints.push(liveries[Math.floor(rand() * liveries.length)]); } else { domes.push(at); tints.push(nylon[Math.floor(rand() * nylon.length)]); }
        claim(o.x, o.z, 3);
      }
    }
    instance(new THREE.SphereGeometry(1.5, 10, 6, 0, 6.3, 0, 1.5708).scale(1, 0.75, 1.1), std(0xffffff, 0.8, { side: THREE.DoubleSide }), domes, arch, tints);
    instance(mergeGeometries([makeBox(2.3, 2.3, 6.4, 0, 1.5, 0), makeBox(1.6, 0.08, 6.2, 0, 2.7, 0), makeBox(0.4, 0.5, 1.2, 0, 0.4, 2.6)]), std(0xffffff, 0.55), vans, arch, vanTints);
  }
  {
    // Bus Stop: the chicane takes its name from the shelter on the infield, with a glass bay and a timetable board
    const p = cornerAt(18) ?? 0.955;
    for (const side of [1, -1] as Side[]) {
      const s = spot(p, side, 6.5);
      if (!clear(s.x, s.z, 2.5, 8)) continue;
      const m = [facing(s.x, ground(s.x, s.z).h, s.z, s.inX, s.inZ)];
      instance(mergeGeometries([makeBox(4.4, 0.18, 2.1, 0, 2.7, 0), makeBox(0.12, 2.7, 0.12, -2, 1.35, 0.9), makeBox(0.12, 2.7, 0.12, 2, 1.35, 0.9), makeBox(4.2, 1.2, 0.08, 0, 1.7, -0.9), makeBox(4.4, 0.3, 1.2, 0, 0.5, -0.2)]), steel, m, arch);
      instance(makeBox(4.1, 1.5, 0.05, 0, 1.6, -0.94), glass, m, arch);
      instance(makeBox(0.9, 1.6, 0.06, 0, 1.2, 1.1, 0), red, m, arch);
      claim(s.x, s.z, 5);
      break;
    }
  }
  {
    // Flags above the climb: cloth hangs from short arms on poles along the fence, facing the road
    const colours = ["#1c1c1e", "#f0c419", "#c8262b"], flag = std(0xffffff, 0.85, { side: THREE.DoubleSide, map: keep(makeCanvasTex(24, 24, (ctx) => { colours.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * 8, 0, 8, 24); }); })) });
    const poles: THREE.Matrix4[] = [];
    for (const [from, to] of [[0.165, 0.2], [0.348, 0.372]]) for (let p = from; p < to; p += 11 / circuit.totalLengthM) {
      const s = spot(p, -1, 3.2);
      if (clear(s.x, s.z, 0.8, 6)) poles.push(facing(s.x, s.y, s.z, s.inX, s.inZ));
    }
    instance(makeBox(0.07, 7.5, 0.07, 0, 3.75, 0), steel, poles, arch);
    instance(new THREE.PlaneGeometry(2.4, 1.5).translate(1.25, 6.4, 0), flag, poles, arch);
  }

  // --- Mist lying in the woods, well away from any camera path ---
  const mistMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.32, map: keep(makeCanvasTex(256, 128, (ctx) => {
    for (let i = 0; i < 26; i++) {
      const x = 50 + rand() * 156, y = 64 + (rand() - 0.5) * 42, g = ctx.createRadialGradient(x, y, 0, x, y, 18 + rand() * 22);
      g.addColorStop(0, "rgba(255,255,255,.11)"); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
    }
  })) });
  mistMat.onBeforeCompile = (sh) => {
    // Upright cards that turn to the camera about their own centre (kept in the normal)
    sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `
      vec2 toCam = normalize(cameraPosition.xz - normal.xz);
      // They lie down to nothing when seen from high above, where a card would show as a streak
      float level = 1.0 - smoothstep(0.2, 0.5, (cameraPosition.y - normal.y) / distance(cameraPosition, normal));
      vec3 transformed = normal + level * vec3(toCam.y * position.x, position.y, -toCam.x * position.x);`);
  };
  const mistPos: number[] = [], mistUv: number[] = [], mistAt: number[] = [];
  for (let tries = 0, k = 0; tries < 900 && k < 34; tries++) {
    const a = rand() * 6.283, r = Math.sqrt(rand()) * (kit.radius + 700), x = kit.cx + Math.cos(a) * r, z = kit.cz + Math.sin(a) * r, g = ground(x, z);
    if (g.d < 210) continue;
    const w = 150 + rand() * 190, h = 34 + rand() * 30;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { mistPos.push((u - 0.5) * w, (v - 0.5) * h, 0); mistUv.push(u, v); mistAt.push(x, g.h + 20, z); }
    k++;
  }
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute("position", new THREE.Float32BufferAttribute(mistPos, 3));
  mistGeo.setAttribute("normal", new THREE.Float32BufferAttribute(mistAt, 3));
  mistGeo.setAttribute("uv", new THREE.Float32BufferAttribute(mistUv, 2));
  const mist = new THREE.Mesh(mistGeo, mistMat);
  mist.frustumCulled = false; mist.renderOrder = 1;
  group.add(mist);

  return {
    skip: ["pit", "stands", "masts", "bridges"],
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      glass.emissiveIntensity = night * 0.7;
      lamp.emissiveIntensity = night * 5;
      mistMat.color.set(a === "midnight" ? 0x1b2536 : a === "dusk" ? 0x94888f : 0xd3dde2);
      // Ardennes air is damp: slightly thicker haze than the shared setting, which the canvas puts back on every change
      const fog = (group.parent as THREE.Scene | null)?.fog;
      if (fog instanceof THREE.FogExp2) { fog.density *= 1.1; if (a !== "midnight") fog.color.set(a === "dusk" ? 0x7a6d74 : 0xbfccd2); }
    },
  };
}
