import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
import { createTowers, planBox, planRound } from "./nightflight-buildings";
import { smooth } from "./nightflight-noise";
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
import { buildWater } from "./nightflight-water";
import { makeHoardingTex } from "./nightflight-barriers";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Jeddah Corniche Circuit, Saudi Arabia. Night race (20:00 start): night-only build, lamps and signs are the light.
// Signature features (corner = where we place it on the lap; the real position relative to the track is not checked):
// 1. King Fahd's Fountain: a 312 m jet in the sea, built 1980-83 and launched 1985. In the sea off turn 20.
// 2. Al-Rahma mosque: on stilts over the Red Sea at the northern edge of the Corniche, built 1985. Off turn 16.
// 3. The Corniche: the lap runs along the Red Sea, with a paved promenade, palms and lamps on the shore side. Lap-wide.
// Not sourced, our own placeholder: the lit inland towers and the tall spire off turn 21, the pit block on the main straight.
// Layout: the shoreline is derived from the lap itself (80 m west of the westernmost barrier in every 280 m window,
// smoothed). Nothing is in fixed world coordinates. The sea lies to -x, as in the 2025 telemetry map; true bearings
// are not verified.
// Sources: en.wikipedia.org/wiki/Jeddah_Corniche_Circuit ("adjoining the Red Sea"); en.wikipedia.org/wiki/King_Fahd%27s_Fountain
// (312 m, built 1980-1983, launched 1985); Arab News, arabnews.com/node/1434186 (mosque built 1985 on the edge of the
// Corniche); saudipedia.com/en/al-rahma-mosque (Red Sea coast).
// ============================================================================

const COAST_GAP = 80; // from the westernmost barrier to the waterline
const PROM_W = 15, WALL_H = 1.1;
const memo = new WeakMap<BuiltCircuit3D, { coast: (z: number) => number; seaY: number }>();

function shoreOf(circuit: BuiltCircuit3D) {
  const known = memo.get(circuit);
  if (known) return known;
  const { frames, bounds } = circuit, BIN = 24, z0 = bounds.minZ - 400, n = Math.ceil((bounds.maxZ + 400 - z0) / BIN) + 1;
  const low = new Float64Array(n).fill(Infinity);
  for (const f of frames) for (let b = Math.max(0, Math.floor((f.pos[2] - z0 - 140) / BIN)); b <= Math.min(n - 1, Math.ceil((f.pos[2] - z0 + 140) / BIN)); b++) low[b] = Math.min(low[b], f.pos[0]);
  let prev = bounds.minX; // Bins nobody reaches keep the last known edge
  for (let b = 0; b < n; b++) low[b] = Number.isFinite(low[b]) ? (prev = low[b]) : prev;
  for (let b = n - 1; b >= 0; b--) if (!Number.isFinite(low[b])) low[b] = low[b + 1];
  const soft = low.map((_, b) => { let s = 0, c = 0; for (let k = -5; k <= 5; k++) if (low[b + k] !== undefined) { s += low[b + k]; c++; } return Math.min(low[b], s / c); });
  const seaY = Math.min(...frames.map((f) => f.pos[1])) - 3;
  const coast = (z: number) => { const t = Math.max(0, Math.min(n - 1.001, (z - z0) / BIN)), i = Math.floor(t); return soft[i] + (soft[i + 1] - soft[i]) * (t - i) - COAST_GAP; };
  const shore = { coast, seaY };
  memo.set(circuit, shore);
  return shore;
}

export const jeddah: Venue = {
  load: () => loadMap("jeddah"), // made by: node scripts/circuit-3d.mjs map jeddah
  // Flat promenade at the waterline, rising to the generic ground inland; below the sea bed beyond it
  shape: (x, z, h, _d, circuit) => {
    const { coast, seaY } = shoreOf(circuit), s = x - coast(z), prom = seaY + 1.6;
    const land = prom + (h - prom) * smooth(PROM_W + 8, PROM_W + 70, s);
    return s >= 0 ? land : prom + (seaY - 5 - prom) * smooth(0, -26, s);
  },
  build: buildJeddah,
};

function buildJeddah(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, group, arch, rand, keep, instance, facing, clear, claim, ground, uTime, cx, cz } = kit;
  const { coast, seaY } = shoreOf(circuit), { frames, bounds } = circuit, n = frames.length;
  group.add(buildWater(cx, cz, seaY, uTime));
  const towers = createTowers(), turn = (num: number, fallback: number) => circuit.corners.find((c) => c.number === num && !c.letter) ?? { progress: fallback, x: 0, z: 0 };
  const std = (color: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const stone = std(0xb7b0a2, 0.85), steel = std(0x3b3f44, 0.5, { metalness: 0.5 }), white = std(0xe8e6df, 0.6);
  const lit = new THREE.MeshBasicMaterial({ color: "#ffe4b8", fog: false }), teal = new THREE.MeshBasicMaterial({ color: "#3fe0d0", fog: false });
  const glowTex = keep(makeCanvasTex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,214,150,1)"); grd.addColorStop(1, "rgba(255,214,150,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  }));
  const glow = new THREE.MeshBasicMaterial({ map: glowTex, color: "#ffc98a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const paveTex = keep(makeCanvasTex(256, 256, (g) => {
    g.fillStyle = "#9a958b"; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 200; k++) { g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.06)" : "rgba(30,28,25,0.09)"; g.fillRect(rand() * 256, rand() * 256, 8 + rand() * 20, 3 + rand() * 8); }
    g.strokeStyle = "rgba(40,38,34,0.4)"; g.lineWidth = 2;
    for (let p = 0; p <= 256; p += 64) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke(); }
  }, true));
  const pave = std(0xffffff, 0.92, { map: paveTex, side: THREE.DoubleSide });

  // --- Corniche: seawall, paved promenade, lamps every 32 m and palms between them, along the whole shoreline ---
  const zA = bounds.minZ - 60, zB = bounds.maxZ + 60, step = 16, run: number[] = [];
  for (let z = zA; z <= zB; z += step) run.push(z);
  const strip: number[] = [], uv: number[] = [], wall: THREE.BufferGeometry[] = [], y0 = seaY + 1.6;
  for (let i = 1; i < run.length; i++) {
    const za = run[i - 1], zb = run[i], xa = coast(za), xb = coast(zb);
    const put = (x: number, z: number, u: number, v: number) => { strip.push(x, y0 + 0.3, z); uv.push(u / 4, v / 4); };
    put(xa, za, za, 0); put(xa + PROM_W, za, za, PROM_W); put(xb, zb, zb, 0);
    put(xb, zb, zb, 0); put(xa + PROM_W, za, za, PROM_W); put(xb + PROM_W, zb, zb, PROM_W);
    const len = Math.hypot(xb - xa, zb - za);
    wall.push(makeBox(1.3, WALL_H + 3, len + 0.4, 0, 0, 0).rotateY(-Math.atan2(xb - xa, zb - za) + Math.PI).translate((xa + xb) / 2 - 0.2, y0 - 1.2, (za + zb) / 2));
  }
  const prom = new THREE.BufferGeometry();
  prom.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3)); prom.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); prom.computeVertexNormals();
  const walkway = new THREE.Mesh(prom, pave); walkway.receiveShadow = true; arch.add(walkway);
  arch.add(new THREE.Mesh(mergeGeometries(wall), stone));
  const poles: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], pools: THREE.Matrix4[] = [], palms: TreeSpot[] = [];
  for (let z = zA + 20, k = 0; z < zB; z += 32, k++) {
    const x = coast(z) + PROM_W - 2.5;
    poles.push(new THREE.Matrix4().makeTranslation(x, y0 + 0.3, z));
    heads.push(facing(x - 0.8, y0 + 8.2, z, -1, 0));
    pools.push(new THREE.Matrix4().makeTranslation(x, y0 + 0.6, z));
    palms.push({ kind: "palm", x: coast(z + 16) + 5, y: y0 + 0.2, z: z + 16, height: 9 + rand() * 4, open: true, shade: 1 });
    if (k % 2 === 0) palms.push({ kind: "palm", x: coast(z + 8) + PROM_W + 4, y: y0 + 0.2, z: z + 8, height: 8 + rand() * 4, open: true, shade: 1 });
  }
  instance(makeBox(0.28, 8.5, 0.28, 0, 4.25, 0), steel, poles, arch);
  instance(makeBox(1.7, 0.22, 0.5, 0, 0, 0), lit, heads, arch);
  instance(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), glow, pools, arch);
  group.add(buildForest(palms, rand, keep, 95));

  // --- Out in the water: the tall fountain jet (off turn 20) and the white pavilion mosque on piles (off turn 16) ---
  const jetTurn = turn(20, 0.62), jx = coast(jetTurn.z) - 260, jz = jetTurn.z;
  const column = (r0: number, r1: number, opacity: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 300, 16, 1, true).translate(0, 150, 0), new THREE.MeshBasicMaterial({ color: "#dff4ff", transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
    m.position.set(jx, seaY + 0.5, jz); m.frustumCulled = false; arch.add(m);
  };
  column(9, 0.8, 0.22); column(4, 0.3, 0.35); column(1.6, 0.15, 0.5);
  const cloud = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#c8e6ff", transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  cloud.position.set(jx, seaY + 0.5, jz); arch.add(cloud);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(15, 0.7, 6, 32).rotateX(Math.PI / 2), lit);
  rim.position.set(jx, seaY + 1, jz); arch.add(rim);
  claim(jx, jz, 30);

  const mq = turn(16, 0.5), mx = coast(mq.z) - 150, mz = mq.z, domes = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.5, emissive: 0xffe9c0, emissiveIntensity: 0 });
  const mosque = mergeGeometries([
    new THREE.CylinderGeometry(30, 30, 3, 28).translate(0, 1.5, 0), makeBox(30, 9, 30, 0, 7.5, 0),
    new THREE.SphereGeometry(12, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 12, 0),
    ...[[-15, -15], [15, -15], [-15, 15], [15, 15]].map(([x, z]) => new THREE.SphereGeometry(4.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 12, z)),
    ...[[-26, -26], [26, 26]].map(([x, z]) => new THREE.CylinderGeometry(1.6, 2.2, 42, 12).translate(x, 21, z)),
    ...[[-26, -26], [26, 26]].map(([x, z]) => new THREE.ConeGeometry(2.3, 7, 12).translate(x, 45, z)),
  ]);
  const mm = new THREE.Mesh(mosque, domes); mm.position.set(mx, seaY + 0.5, mz); mm.castShadow = true; mm.scale.setScalar(1.6); arch.add(mm);
  // Piles under the platform and a lit band round the drum
  const piles = mergeGeometries(Array.from({ length: 24 }, (_, i) => new THREE.CylinderGeometry(0.7, 0.7, 6, 6).translate(Math.cos(i / 24 * 6.2832) * 28, -1.5, Math.sin(i / 24 * 6.2832) * 28)));
  const pm = new THREE.Mesh(piles, stone); pm.position.set(mx, seaY, mz); pm.scale.setScalar(1.6); arch.add(pm);
  const band = new THREE.Mesh(new THREE.TorusGeometry(31, 0.5, 5, 40).rotateX(Math.PI / 2), lit);
  band.position.set(mx, seaY + 5.4, mz); band.scale.setScalar(1.6); arch.add(band);
  claim(mx, mz, 45);

  // --- Inland skyline: lit towers east of the lap, thicker towards the south bend, and one tall tapering spire ---
  const sp = turn(21, 0.65), spX = sp.x + 420, spZ = sp.z, spY = ground(spX, spZ).h;
  towers.volume(planBox(spX, spZ, 62, 62), spY - 3, spY + 12, "grid", { tint: "#cfcac0" });
  towers.volume(planBox(spX, spZ, 46, 46), spY + 10, spY + 430, "glass", { tint: "#7fa3b8", top: planBox(spX, spZ, 6, 6), crown: 1, lit: 0.5 });
  towers.volume(planBox(spX, spZ, 5, 5), spY + 430, spY + 447, "plain", { tint: "#8c9094" });
  towers.volume(planBox(spX, spZ, 1.6, 1.6), spY + 447, spY + 449, "glow", { tint: "#ff1a0d", lit: 4 });
  claim(spX, spZ, 60);
  for (let tries = 0, placed = 0; tries < 600 && placed < 34; tries++) {
    const f = frames[Math.floor(rand() * n)], x = f.pos[0] + 220 + rand() * 520, z = f.pos[2] + (rand() - 0.5) * 240, w = 26 + rand() * 20, d = 26 + rand() * 18;
    if (!clear(x, z, Math.max(w, d) * 0.7)) continue;
    const h = rand() < 0.3 ? 140 + rand() * 120 : 50 + rand() * 80;
    towers.tower(x, ground(x, z).h, z, w, d, h, Math.atan2(f.tangent[2], f.tangent[0]) + (rand() - 0.5) * 0.1, rand);
    claim(x, z, Math.max(w, d) * 0.7);
    placed++;
  }

  // --- Pit and paddock block on the main straight: garages, a glass paddock tower and a wavy lit roof ---
  const frame = (u: number) => sampleFrame(frames, u), pitLen = 190;
  for (const k of [1, 0] as const) {
    const s = k ? 1 : -1, a = frame(0.955), mid = frame(0.968), b = frame(0.982), wall0 = sides[k].wall[Math.floor(0.968 * n)];
    const off = wall0 + 24, px = mid.pos[0] + mid.right[0] * s * off, pz = mid.pos[2] + mid.right[2] * s * off;
    if (!clear(px, pz, 12, 14) || !clear(a.pos[0] + a.right[0] * s * off, a.pos[2] + a.right[2] * s * off, 8, 10) || !clear(b.pos[0] + b.right[0] * s * off, b.pos[2] + b.right[2] * s * off, 8, 10)) continue;
    const rot = Math.atan2(-mid.tangent[2], mid.tangent[0]), y = mid.pos[1];
    towers.volume(planBox(px, pz, pitLen, 16, rot), y - 3, y + 8.5, "grid", { tint: "#d6d2c8", lit: 0.7 });
    towers.volume(planBox(px, pz, 34, 24, rot), y - 3, y + 24, "glass", { tint: "#5f7b94", crown: 1, lit: 0.6 });
    // Garage doors facing the track, a roof of 14 wave segments edged with teal LED
    const inward = new THREE.Vector3(-mid.right[0] * s, 0, -mid.right[2] * s);
    const roofs: THREE.Matrix4[] = [], leds: THREE.Matrix4[] = [], doors: THREE.Matrix4[] = [];
    for (let q = -6; q <= 6; q++) {
      const t = q * 14, sf = frame(((0.968 + t / circuit.totalLengthM) % 1 + 1) % 1), [rx, rz] = [sf.pos[0] + sf.right[0] * s * off, sf.pos[2] + sf.right[2] * s * off];
      const lift = Math.sin(q * 0.9) * 1.6;
      roofs.push(new THREE.Matrix4().compose(new THREE.Vector3(rx - inward.x * 4, sf.pos[1] + 11.2 + lift, rz - inward.z * 4), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(sf.right[0] * s, sf.right[2] * s)), new THREE.Vector3(1, 1, 1)));
      leds.push(roofs[roofs.length - 1].clone());
      if (Math.abs(q) > 1) doors.push(facing(rx + inward.x * 8.2, sf.pos[1], rz + inward.z * 8.2, inward.x, inward.z));
    }
    instance(makeBox(13.8, 0.6, 26, 0, 0, 0), white, roofs, arch);
    instance(makeBox(13.8, 0.35, 0.5, 0, -0.1, 11.4), teal, leds, arch);
    instance(makeBox(10.5, 5.4, 0.3, 0, 2.7, 0), std(0x1a1d22, 0.5, { emissive: 0xffe6b8, emissiveIntensity: 0.25 }), doors, arch);
    claim(px, pz, 110);
    break;
  }

  // --- Night light, recipe I level 1: a pool every 20 m along the road, so the asphalt is bright and even at night ---
  const spotTex = keep(makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#fff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(0.7, "#222"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }));
  const roadPool = new THREE.MeshBasicMaterial({ map: spotTex, color: "#000000", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const roadPools: THREE.Matrix4[] = [];
  for (let s = 0; s < circuit.totalLengthM; s += 20) {
    const f = sampleFrame(frames, s / circuit.totalLengthM), along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right);
    roadPools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate()).setPosition(f.pos[0], f.pos[1] + 0.12, f.pos[2]));
  }
  instance(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), roadPool, roadPools, arch);

  // --- Our own boards on posts 4 m behind the barrier, one per 500 m step, so that no step of the lap is bare (recipe E) ---
  const boardMat = new THREE.MeshStandardMaterial({ map: keep(makeHoardingTex()), roughness: 0.6 });
  const boardPlane = (w: number, h: number, count: number) => {
    const g = new THREE.PlaneGeometry(w, h), a = g.attributes.uv;
    for (let q = 0; q < a.count; q++) a.setX(q, a.getX(q) * (count / 8));
    return g;
  };
  const boards: THREE.Matrix4[] = [];
  for (let b = 0; b < circuit.totalLengthM; b += 500) { // one board in the middle of each 500 m step; the last, short step gets one near its end
    const s = Math.min(b + 250, circuit.totalLengthM - 40), i = Math.round((s / circuit.totalLengthM) * n) % n, f = frames[i];
    for (const k of [0, 1] as const) {
      const sd = k ? 1 : -1, off = sides[k].wall[i] + 4, x = f.pos[0] + f.right[0] * sd * off, z = f.pos[2] + f.right[2] * sd * off;
      if (clear(x, z, 2, 6)) { boards.push(facing(x, ground(x, z).h, z, -f.right[0] * sd, -f.right[2] * sd)); break; }
    }
  }
  instance(makeBox(15, 3.4, 0.2, 0, 1.7, -0.12), steel, boards, arch);
  instance(boardPlane(14.6, 1.2, 3).translate(0, 2.6, 0), boardMat, boards, arch);

  const fill = new THREE.HemisphereLight(0xc7d3ff, 0x3a3440, 0);
  group.add(fill);

  // --- The real town, from OpenStreetMap (recipe L): houses and streets fill what the venue left free ---
  // No house within 6 m of the road or its barriers (as Sepang): without it the first run put facades on the road
  const town = buildMapTown(kit, { id: "jeddah", townStyle: "night", taken: (x, z) => kit.taken(x, z) || !clear(x, z, 6) }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  towers.flush(arch);
  return {
    skip: ["city"],
    update: town?.update,
    planHeli: !!town,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      town?.setNight(night);
      towers.setNight(night);
      domes.emissiveIntensity = 0.5 * night;
      fill.intensity = 0.55 * night;
      roadPool.color.set("#ffe2b8").multiplyScalar(0.16 * night);
    },
  };
}
