import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { C, makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, facadeTextures, planBox } from "./nightflight-buildings";
import { fbm, smooth } from "./nightflight-noise";

// ============================================================================
// Baku City Circuit, Azerbaijan. The race starts at 15:00, so this is a daylight build only.
// What makes it Baku: a street circuit along the Caspian with the walled Old City (Icherisheher) on the land side.
// The Castle section (turns 8-12) runs along the old stone walls, the Old City rises behind them, the Maiden Tower
// stands at the walls' end, the Flame Towers sit on the hill beyond, and cream limestone blocks line the seafront.
// Layout 2026: corners are read from kit.circuit by number, so nothing is in fixed world coordinates.
// Sources (checked 2026): formula1.com circuit guide; Honda and Mercedes previews (Castle section, Turn 8 at 7.6 m
// wide); Red Bull circuit guide (Turns 1 and 3 are 90° left-handers at the end of the DRS zones); bakucitycircuit.com
// track changes (2025 barrier moves at Turns 1, 2, 3, 5, 8, 15); Icherisheher and landmark guides (Maiden Tower in the
// south-east corner of the walls; Flame Towers 2007-2012 on the hillside above the Old City). I could not verify the
// 2026 corner positions against the walls turn by turn, so the wall run is placed by the Turn 7 to 12 span.
// ============================================================================

/** Caspian Sea direction from the circuit centre (waterDeg 90 in scenery.ts). Keep the two in step. */
const SEA: [number, number] = [1, 0];
const wrap = (p: number) => ((p % 1) + 1) % 1;

interface Anchors {
  castle: [number, number]; // turns 7 to 12: the walls run beside the lap
  mid: number; // progress midway along the walls
  centre: [number, number] | null; // middle of the Old City, inland of the walls
  seaEdge: number; // the furthest the lap reaches towards the sea (projection on SEA)
}

const memo = new WeakMap<BuiltCircuit3D, Anchors>();
/** Read from this season's corner numbers. NaN where the data lacks one: that feature is then left out. */
function anchors(circuit: BuiltCircuit3D): Anchors {
  const hit = memo.get(circuit);
  if (hit) return hit;
  const at = (num: number) => (circuit.corners.find((c) => c.number === num && !c.letter) ?? circuit.corners.find((c) => c.number === num))?.progress ?? NaN;
  const castle: [number, number] = [at(7), at(12)];
  const span = wrap(castle[1] - castle[0]);
  const mid = wrap(castle[0] + span / 2);
  let seaEdge = -Infinity;
  for (const f of circuit.frames) seaEdge = Math.max(seaEdge, f.pos[0] * SEA[0] + f.pos[2] * SEA[1]);
  const out: Anchors = { castle, mid, centre: null, seaEdge };
  if (Number.isFinite(mid)) {
    const { f, dir } = inland(circuit, mid);
    out.centre = [f.pos[0] + dir[0] * 260, f.pos[2] + dir[1] * 260];
  }
  memo.set(circuit, out);
  return out;
}

/** The frame at progress p, the unit direction from the track towards the land side, and which barrier is on that side. */
function inland(circuit: BuiltCircuit3D, p: number) {
  const f = sampleFrame(circuit.frames, p), len = Math.hypot(f.right[0], f.right[2]) || 1;
  const rx = f.right[0] / len, rz = f.right[2] / len;
  const g = rx * SEA[0] + rz * SEA[1] > 0 ? -1 : 1; // right points at the sea: land is to the left
  return { f, dir: [rx * g, rz * g] as [number, number], side: (g < 0 ? 0 : 1) as 0 | 1, seaSide: (g < 0 ? 1 : 0) as 0 | 1, g };
}

export const baku: Venue = {
  // The Old City rises gently behind the walls; the flat ground stays level with the road next to the track
  shape: (x, z, h, d, circuit) => {
    const c = anchors(circuit).centre;
    if (!c) return h;
    return h + 26 * smooth(330, 110, Math.hypot(x - c[0], z - c[1])) * smooth(40, 160, d);
  },
  build: buildBaku,
};

function buildBaku(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, ground, claim, clear, facing, instance, keep, rand, arch, sides, uTime } = kit;
  const { frames } = circuit, n = frames.length, L = circuit.totalLengthM;
  const A = anchors(circuit);
  const wallsOk = Number.isFinite(A.castle[0]) && Number.isFinite(A.castle[1]);
  const castleSpan = wallsOk ? wrap(A.castle[1] - A.castle[0]) * L : 0;
  const idx = (p: number) => Math.round(wrap(p) * n) % n;
  const seafront = (x: number, z: number) => x * SEA[0] + z * SEA[1] > A.seaEdge - 160;

  // Stone is one procedural ashlar texture, tinted per house; limestone and glass are plain colours
  const stoneTex = keep(makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = "#c8b898"; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      for (let x = -(rand() * 64); x < 256; x += 64) {
        ctx.fillStyle = `hsl(${40 + rand() * 12} ${18 + rand() * 10}% ${66 + rand() * 12}%)`;
        ctx.fillRect(x + 2, y + 2, 60, 28);
      }
    }
    for (let k = 0; k < 420; k++) {
      ctx.fillStyle = rand() < 0.5 ? "rgba(90,70,50,0.12)" : "rgba(255,250,240,0.12)";
      ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 3, 2 + rand() * 3);
    }
  }, true));
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x3c5566, roughness: 0.15, metalness: 0.5 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0x5f8f86, roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e7e1, roughness: 0.7 });
  const facades = facadeTextures("riviera", rand);
  keep(facades.map); keep(facades.emissiveMap);
  const facadeMat = new THREE.MeshStandardMaterial({ ...facades, roughness: 0.6, metalness: 0.05 });

  // Every piece goes into one merged mesh per material, placed in its own frame first
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    if (at) geo.applyMatrix4(at);
    const list = parts.get(mat) ?? [];
    list.push(geo); parts.set(mat, list);
  };
  const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

  // --- Old City walls: stone run on the land side of the Castle section, with merlons and round bastions ---
  if (wallsOk) for (let s = 0, k = 0; s <= castleSpan; s += 3, k++) {
    const p = wrap(A.castle[0] + s / L), { f, dir, side } = inland(circuit, p), off = sides[side].wall[idx(p)] + 2.2;
    const x = f.pos[0] + dir[0] * off, z = f.pos[2] + dir[1] * off;
    const h = 8.5 + (fbm(x / 60 + 3, z / 60) - 0.5) * 4, base = ground(x, z).h - 0.6;
    put(stoneMat, makeBox(2.2, h + 0.6, 3.1, 0, (h + 0.6) / 2, 0), facing(x, base, z, f.tangent[0], f.tangent[2]));
    if (k % 2 === 0) put(stoneMat, makeBox(0.8, 1.3, 1.1, 0, 0.65, 0), facing(x, base + h + 0.6, z, f.tangent[0], f.tangent[2]));
    if (k % 15 === 0) put(stoneMat, new THREE.CylinderGeometry(3, 3.3, h + 3, 10).translate(0, (h + 3) / 2, 0), at(x + dir[0] * 1.5, base, z + dir[1] * 1.5));
    claim(x, z, 2.5);
  }

  // --- Maiden Tower at the end of the walls: a cylinder with a flared cap ---
  if (wallsOk) {
    const { f, dir, side } = inland(circuit, A.castle[1]), off = sides[side].wall[idx(A.castle[1])] + 9;
    const x = f.pos[0] + dir[0] * off, z = f.pos[2] + dir[1] * off, base = ground(x, z).h;
    put(stoneMat, new THREE.CylinderGeometry(6.8, 7.6, 30, 16).translate(0, 15, 0), at(x, base, z));
    put(stoneMat, new THREE.ConeGeometry(7.9, 6, 16).translate(0, 33, 0), at(x, base, z));
    claim(x, z, 9);
  }

  // --- Old City roofs: domes, minarets and the houses packed behind the walls ---
  if (A.centre) {
    const [cx, cz] = A.centre;
    for (const [dx, dz, r] of [[0, 0, 11], [58, 36, 8], [-52, 40, 7]]) {
      const x = cx + dx, z = cz + dz, base = ground(x, z).h;
      if (!clear(x, z, r + 6)) continue;
      put(stoneMat, new THREE.CylinderGeometry(r * 0.9, r, 4, 16).translate(0, 2, 0), at(x, base, z));
      put(domeMat, new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), at(x, base + 4, z));
      claim(x, z, r + 2);
    }
    for (const [dx, dz] of [[-20, 22], [30, -30]]) {
      const x = cx + dx, z = cz + dz, base = ground(x, z).h;
      if (!clear(x, z, 4)) continue;
      put(stoneMat, new THREE.CylinderGeometry(1.1, 1.6, 28, 10).translate(0, 14, 0), at(x, base, z));
      put(stoneMat, new THREE.ConeGeometry(1.6, 5, 10).translate(0, 30.5, 0), at(x, base, z));
      claim(x, z, 2);
    }
  }
  const houses: THREE.Matrix4[] = [], tints: THREE.Color[] = [];
  const palette = ["#d8c9a6", "#c9b893", "#e2d5b8", "#bfae8c", "#d1bfa0"].map(C);
  if (wallsOk) for (let t = 0, placed = 0; t < 1400 && placed < 420; t++) {
    const p = wrap(A.castle[0] + (rand() * castleSpan) / L), { f, dir, side } = inland(circuit, p);
    const dist = sides[side].wall[idx(p)] + 10 + rand() ** 1.3 * 130;
    const x = f.pos[0] + dir[0] * dist, z = f.pos[2] + dir[1] * dist;
    const w = 6 + rand() * 6, d = 6 + rand() * 6, r = Math.hypot(w, d) / 2;
    if (!clear(x, z, r + 1.5, r + 3)) continue;
    claim(x, z, r);
    // Lanes run either along the track or across it, the way the Old City's streets do
    const face = rand() < 0.5 ? f.tangent : [dir[0], dir[1]];
    houses.push(facing(x, ground(x, z).h, z, face[0], face[1], w, 6 + rand() * 9, d));
    tints.push(palette[Math.floor(rand() * palette.length)]);
    placed++;
  }
  instance(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), stoneMat, houses, arch, tints);

  // --- Seafront: cream limestone blocks on the land side of the lap, and a promenade rail on the sea side ---
  const slab = (w: number, h: number, d: number) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), uv = g.attributes.uv, nrm = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.98);
      else uv.setXY(i, (uv.getX(i) * (Math.abs(nrm.getX(i)) > 0.5 ? d : w)) / 14, (uv.getY(i) * h) / 14);
    }
    return g;
  };
  const blocks = [[34, 46, 22], [26, 62, 24], [44, 28, 26]] as const;
  const blockMats = blocks.map(() => [] as THREE.Matrix4[]), blockCols = blocks.map(() => [] as THREE.Color[]);
  const cream = ["#e9dcc3", "#f0e4cf", "#d9c7a6", "#e6d3b3"].map(C);
  if (wallsOk) for (let t = 0, placed = 0; t < 900 && placed < 48; t++) {
    const p = rand(), i = idx(p), f = frames[i];
    if (!seafront(f.pos[0], f.pos[2])) continue;
    const { dir, side } = inland(circuit, p), k = Math.floor(rand() * blocks.length), [w, h, d] = blocks[k];
    const off = sides[side].wall[i] + 30 + d / 2 + rand() * 35;
    const x = f.pos[0] + dir[0] * off, z = f.pos[2] + dir[1] * off, r = Math.hypot(w, d) / 2;
    if (!clear(x, z, r + 2, r + 8)) continue;
    claim(x, z, r + 4);
    // Faces the track: local +z points back at the lap
    blockMats[k].push(facing(x, ground(x, z).h, z, -dir[0], -dir[1]));
    blockCols[k].push(cream[Math.floor(rand() * cream.length)]);
    placed++;
  }
  blocks.forEach(([w, h, d], k) => instance(slab(w, h, d), facadeMat, blockMats[k], arch, blockCols[k]));

  if (wallsOk) for (let s = 0; s < L; s += 5) {
    const p = s / L, i = idx(p), f = frames[i], { seaSide, g } = inland(circuit, p);
    if (!seafront(f.pos[0], f.pos[2])) continue;
    const off = sides[seaSide].wall[i] + 2.5, len = Math.hypot(f.right[0], f.right[2]) || 1;
    const x = f.pos[0] - (g * f.right[0] * off) / len, z = f.pos[2] - (g * f.right[2] * off) / len, base = ground(x, z).h;
    put(white, makeBox(0.12, 0.12, 5, 0, 1, 0), facing(x, base, z, f.tangent[0], f.tangent[2]));
    put(white, makeBox(0.18, 1, 0.18, 0, 0.5, 0), facing(x, base, z, 1, 0));
  }

  // --- Flame Towers: three glass blades on the hill above the Old City, each one a turned profile ---
  if (A.centre) {
    const { f, dir } = inland(circuit, A.mid), [cx, cz] = A.centre;
    for (const [k, scaleY] of [[-150, 1], [0, 0.86], [150, 0.7]] as const) {
      const x = cx + f.tangent[0] * k + dir[0] * 100, z = cz + f.tangent[2] * k + dir[1] * 100;
      if (!clear(x, z, 30)) continue;
      const flame = new THREE.LatheGeometry([
        new THREE.Vector2(0, 0), new THREE.Vector2(20, 0), new THREE.Vector2(20, 60), new THREE.Vector2(16, 120),
        new THREE.Vector2(8.4, 165), new THREE.Vector2(2.4, 186), new THREE.Vector2(0, 192),
      ], 6).scale(1, scaleY, 1);
      put(glass, flame, at(x, ground(x, z).h, z));
      claim(x, z, 22);
    }
  }

  // --- Government House: a long neoclassical block with a colonnade and a central drum and dome, inland of turns 1 and 2 ---
  const towers = createTowers(), corner = (num: number) => circuit.corners.find((c) => c.number === num && !c.letter)?.progress ?? NaN;
  const gp = (corner(1) + corner(2)) / 2;
  if (Number.isFinite(gp)) {
    const { f, dir, side } = inland(circuit, gp), off = sides[side].wall[idx(gp)] + 46, x = f.pos[0] + dir[0] * off, z = f.pos[2] + dir[1] * off, y = ground(x, z).h;
    const rot = Math.atan2(-f.tangent[2], f.tangent[0]), wing = (u: number, w: number, h: number) => planBox(x + f.tangent[0] * u, z + f.tangent[2] * u, w, 34, rot);
    if (clear(x, z, 30, 40)) {
      towers.volume(wing(0, 120, 0), y - 3, y + 26, "stone", { tint: "#e3d9c3", base: y });
      for (const u of [-70, 70]) towers.volume(wing(u, 28, 0), y - 3, y + 34, "stone", { tint: "#e8dfca", base: y });
      towers.volume(planBox(x, z, 30, 30, rot), y + 25, y + 38, "stone", { tint: "#e3d9c3", base: y });
      for (let c = -8; c <= 8; c++) put(white, new THREE.CylinderGeometry(0.7, 0.8, 22, 10).translate(0, 11, 0), at(x - dir[0] * 18 + f.tangent[0] * c * 3.4, y, z - dir[1] * 18 + f.tangent[2] * c * 3.4));
      put(domeMat, new THREE.SphereGeometry(10, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 38, 0), at(x, y, z));
      put(white, new THREE.CylinderGeometry(0.5, 0.5, 9, 6).translate(0, 52, 0), at(x, y, z));
      claim(x, z, 70);
    }
  }

  // --- Fountain Square: a paved plaza with a ring of jets round a tall one, inland of turn 5 ---
  const fp = corner(5);
  if (Number.isFinite(fp)) {
    const { f, dir, side } = inland(circuit, fp), off = sides[side].wall[idx(fp)] + 60, x = f.pos[0] + dir[0] * off, z = f.pos[2] + dir[1] * off, y = ground(x, z).h;
    if (clear(x, z, 40, 50)) {
      put(white, new THREE.CylinderGeometry(36, 36, 0.5, 40).translate(0, 0.2, 0), at(x, y, z));
      put(stoneMat, new THREE.CylinderGeometry(15, 15.6, 1.4, 32).translate(0, 0.9, 0), at(x, y, z));
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 0.2, 32).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x2c8aa6, roughness: 0.05, metalness: 0.3 }));
      pool.position.set(x, y, z); arch.add(pool);
      const jetMat = new THREE.MeshBasicMaterial({ color: "#f4fbff", transparent: true, opacity: 0.8 });
      jetMat.onBeforeCompile = (sh) => {
        sh.uniforms.uJ = uTime;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uJ;")
          .replace("#include <begin_vertex>", "vec3 transformed = position; transformed.y *= 0.6 + 0.4 * sin(uJ * 1.9 + instanceMatrix[3].x * 0.5 + instanceMatrix[3].z * 0.7);");
      };
      const jets = [new THREE.Matrix4().compose(new THREE.Vector3(x, y + 1.6, z), new THREE.Quaternion(), new THREE.Vector3(1, 22, 1))];
      for (let a = 0; a < 16; a++) jets.push(new THREE.Matrix4().compose(new THREE.Vector3(x + Math.cos(a * 0.3927) * 10, y + 1.6, z + Math.sin(a * 0.3927) * 10), new THREE.Quaternion(), new THREE.Vector3(1, 7 + (a % 3) * 2, 1)));
      instance(new THREE.CylinderGeometry(0.1, 0.38, 1, 8, 1, true).translate(0, 0.5, 0), jetMat, jets, arch);
      claim(x, z, 42);
    }
  }

  // --- Caspian boulevard: a mast with a streaming pennant at the seafront end of the long straight ---
  const mp = 0.995, mf = inland(circuit, mp), mo = sides[mf.seaSide].wall[idx(mp)] + 70;
  const mx = mf.f.pos[0] - mf.dir[0] * mo, mz = mf.f.pos[2] - mf.dir[1] * mo, my = ground(mx, mz).h;
  if (clear(mx, mz, 6, 10)) {
    put(white, new THREE.CylinderGeometry(0.35, 1.1, 150, 10).translate(0, 75, 0), at(mx, my, mz));
    put(white, new THREE.CylinderGeometry(4, 4.6, 1.5, 16).translate(0, 0.7, 0), at(mx, my, mz));
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(36, 18, 24, 1).translate(18.4, 0, 0), new THREE.MeshBasicMaterial({
      map: keep(makeCanvasTex(128, 64, (g) => { g.fillStyle = "#19a7b8"; g.fillRect(0, 0, 128, 21); g.fillStyle = "#f4f2ea"; g.fillRect(0, 21, 128, 22); g.fillStyle = "#e0702e"; g.fillRect(0, 43, 128, 21); g.fillStyle = "#f4f2ea"; g.beginPath(); g.arc(64, 32, 9, 0, 7); g.fill(); })), side: THREE.DoubleSide,
    }));
    const wave = flag.material as THREE.MeshBasicMaterial;
    wave.onBeforeCompile = (sh) => {
      sh.uniforms.uF = uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uF;").replace("#include <begin_vertex>", "vec3 transformed = position; transformed.z += sin(position.x * 0.35 - uF * 3.2) * 2.4 * smoothstep(0.0, 24.0, position.x);");
    };
    flag.position.set(mx, my + 138, mz);
    flag.rotation.y = Math.atan2(mf.dir[0], mf.dir[1]);
    arch.add(flag);
    claim(mx, mz, 8);
  }

  // --- Mid-rise limestone blocks: the city round the walls, none on the sea side or in the Old City ---
  const blockTints = ["#e6dcc6", "#dccfb6", "#ece6d8", "#d3c3a6", "#e0d8c8"];
  for (let tries = 0, placed = 0; tries < 1400 && placed < 150; tries++) {
    const p = rand(), i = idx(p), f = frames[i], side = rand() > 0.5 ? 1 : 0, sg = side ? 1 : -1, w = 20 + rand() * 14, d = 18 + rand() * 8, h = 16 + rand() * 34;
    const off = sides[side].wall[i] + 16 + d / 2 + rand() ** 1.6 * 240, x = f.pos[0] + f.right[0] * sg * off, z = f.pos[2] + f.right[2] * sg * off;
    if (seafront(x, z) || (A.centre && Math.hypot(x - A.centre[0], z - A.centre[1]) < 260) || !clear(x, z, Math.max(w, d) * 0.6, 20)) continue;
    towers.tower(x, ground(x, z).h, z, w, d, h, Math.atan2(-f.tangent[2], f.tangent[0]), rand, [1, 3, 1, 3, 0][placed % 5], blockTints[placed % 5], false);
    claim(x, z, Math.max(w, d) * 0.6);
    placed++;
  }
  towers.flush(arch);

  for (const [mat, geos] of parts) instance(mergeGeometries(geos), mat, [new THREE.Matrix4()], arch);

  return { skip: ["city", "bridges"] };
}
