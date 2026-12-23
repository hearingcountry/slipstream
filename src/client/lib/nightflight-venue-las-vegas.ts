import * as THREE from "three";
import type { StraightZone3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { computeTrackside, densifyCircuit, makeBox, makeCanvasTex } from "./nightflight-scene-builders";
import { createTowers, planBox } from "./nightflight-buildings";

// ============================================================================
// Las Vegas Strip, 20:00 start, dark for the whole race: night only, no daylight build.
// Layout comes from the 2026 telemetry. The Strip is the longest straight (found by progress) and every hotel,
// sign, walk and lamp hangs off the track's own edge lines. Hotel and sign names are invented.
// ============================================================================

type Side = 0 | 1; // 0 = left, 1 = right, the order computeTrackside returns them in

const SIGNS: Array<[label: string, sub: string, ink: string]> = [
  ["AURORA CROWN", "SHOWROOM", "#ffd27a"],
  ["NOVA MERIDIAN", "TABLE GAMES", "#6fe3ff"],
  ["VELVET DUNE", "OPEN 24 HOURS", "#ff6fb4"],
  ["HALCYON", "LOUNGE", "#ffb36b"],
  ["SOLARA PALACE", "SUITES", "#b59cff"],
  ["CORAL STAR", "BUFFET", "#ff7f7f"],
  ["ORBITA", "SKY BAR", "#7dffd0"],
];
const SIGN_W = 26, SIGN_H = 6.5; // metres
const WALK_IN = 1.2, WALK_OUT = 13; // sidewalk, metres from the centreline
const FACADE = 16; // hotel near face, metres from the centreline
const POOL_SIDE = 1; // fountain plaza on the right-hand side, in front of the hotels

const wrap1 = (v: number) => ((v % 1) + 1) % 1;
const longest = (zones: StraightZone3D[]) => zones.reduce<StraightZone3D | null>((best, z) => (!best || z.lengthM > best.lengthM ? z : best), null);

function signTexture(label: string, sub: string, ink: string) {
  return makeCanvasTex(512, 128, (g) => {
    g.fillStyle = "#07060c"; g.fillRect(0, 0, 512, 128);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = ink; g.shadowBlur = 18; g.fillStyle = ink; g.font = "bold 54px sans-serif";
    g.fillText(label, 256, 56);
    g.shadowBlur = 6; g.fillStyle = "#f4f1ea"; g.font = "600 24px sans-serif";
    g.fillText(sub, 256, 104);
  });
}

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, rand, keep, instance, facing, clear, claim } = kit;
  const skip: Array<"pit" | "stands" | "masts" | "bridges" | "city" | "trees"> = ["city", "masts", "bridges", "trees"];
  const zone = longest(circuit.straightZones);
  if (!zone) return { skip };

  // --- Frames: the Strip as a run of fine frames, arc length counted from its first frame ---
  const fine = densifyCircuit(circuit, 3), frames = fine.frames, sides = computeTrackside(fine, true);
  const s0 = zone.startProgress, span = wrap1(zone.endProgress - s0), L = circuit.totalLengthM;
  const strip = frames.flatMap((f, i) => (wrap1(f.progress - s0) <= span ? [i] : []));
  if (strip.length < 2) return { skip };
  const arc0 = frames[strip[0]].sMeters, stripLen = (frames[strip[strip.length - 1]].sMeters - arc0 + L) % L;
  const arcOf = (i: number) => (frames[i].sMeters - arc0 + L) % L;
  const at = (arc: number) => strip.find((i) => arcOf(i) >= arc) ?? strip[strip.length - 1];
  const stations = (step: number, from: number) => { const out: number[] = []; for (let a = from; a <= stripLen; a += step) out.push(at(a)); return out; };
  const sgn = (k: Side) => (k === 0 ? -1 : 1);
  /** World x, z of a point d metres from the centreline on side k at frame i. */
  const off = (i: number, k: Side, d: number): [number, number] => {
    const f = frames[i], s = sgn(k) * d;
    return [f.pos[0] + f.right[0] * s, f.pos[2] + f.right[2] * s];
  };
  const wallAt = (i: number, k: Side) => sides[k].wall[i];
  const inward = (i: number, k: Side): [number, number] => [-sgn(k) * frames[i].right[0], -sgn(k) * frames[i].right[2]];
  /** Turns a plan's first axis onto the track direction. */
  const rotAt = (i: number) => Math.atan2(-frames[i].tangent[2], frames[i].tangent[0]);

  // --- Materials: lit surfaces stay bright at night, the rest drop to a third of their day tone ---
  const onNight: Array<(night: number) => void> = [], towers = createTowers();
  const std = (color: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, ...extra }), day = m.color.clone();
    onNight.push((night) => m.color.copy(day).multiplyScalar(night ? 0.34 : 1));
    return m;
  };
  const steel = std(0x3b3f44, 0.5, { metalness: 0.5 });
  const lampHead = new THREE.MeshBasicMaterial({ color: "#ffe2b5", fog: false });
  const glowTex = keep(makeCanvasTex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,214,150,1)"); grd.addColorStop(1, "rgba(255,214,150,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  }));
  const glow = new THREE.MeshBasicMaterial({ map: glowTex, color: "#ffc98a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const paveTex = keep(makeCanvasTex(256, 256, (g) => {
    g.fillStyle = "#8d8a83"; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 160; k++) {
      g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(30,28,25,0.08)";
      g.fillRect(rand() * 256, rand() * 256, 6 + rand() * 18, 2 + rand() * 6);
    }
    g.strokeStyle = "rgba(40,38,34,0.45)"; g.lineWidth = 2;
    for (let p = 0; p <= 256; p += 64) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke(); }
  }, true));
  if (paveTex) paveTex.wrapT = THREE.RepeatWrapping;
  const pave = std(0xffffff, 0.92, { map: paveTex, side: THREE.DoubleSide });
  const coping = std(0xd8d2c4, 0.7);
  const water = new THREE.MeshStandardMaterial({ color: "#0f3d4f", roughness: 0.06, metalness: 0.4, emissive: "#0a2a36", emissiveIntensity: 1 });
  const jetMat = new THREE.MeshBasicMaterial({ color: "#e8f6ff", fog: false });

  // --- Sidewalks: a paved walk from just past the barrier to the hotel line, both sides of the Strip ---
  for (const k of [0, 1] as Side[]) {
    const p: number[] = [], uv: number[] = [];
    const put = (i: number, d: number) => { const [x, z] = off(i, k, d); p.push(x, frames[i].pos[1] + 0.12, z); uv.push(arcOf(i) / 4, d / 4); };
    for (let j = 1; j < strip.length; j++) {
      const a = strip[j - 1], b = strip[j];
      put(a, wallAt(a, k) + WALK_IN); put(a, wallAt(a, k) + WALK_OUT); put(b, wallAt(b, k) + WALK_IN);
      put(b, wallAt(b, k) + WALK_IN); put(a, wallAt(a, k) + WALK_OUT); put(b, wallAt(b, k) + WALK_OUT);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, pave);
    mesh.receiveShadow = true;
    arch.add(mesh);
    for (const i of strip) for (let d = WALK_IN; d <= WALK_OUT; d += 8) claim(...off(i, k, wallAt(i, k) + d), 0);
  }

  // --- Lamp posts every 30 m along each walk: steel pole, warm head, pool of light on the paving ---
  const poles: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], glows: THREE.Matrix4[] = [];
  for (const k of [0, 1] as Side[]) for (const i of stations(30, 14)) {
    const [px, pz] = off(i, k, wallAt(i, k) + WALK_OUT - 0.6), y = frames[i].pos[1] + 0.12;
    const [hx, hz] = off(i, k, wallAt(i, k) + WALK_OUT - 1.8), [ix, iz] = inward(i, k);
    poles.push(new THREE.Matrix4().makeTranslation(px, y, pz));
    heads.push(facing(hx, y + 7.9, hz, ix, iz));
    glows.push(new THREE.Matrix4().makeTranslation(px, y + 0.3, pz));
  }
  instance(makeBox(0.28, 8, 0.28, 0, 4, 0), steel, poles, arch);
  instance(makeBox(0.5, 0.22, 1.6, 0, 0, 0), lampHead, heads, arch);
  instance(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), glow, glows, arch);

  // --- Fountain plaza: a walled basin on the right-hand side, centred on the middle of the Strip ---
  const pi = at(stripLen / 2), py = frames[pi].pos[1], [cx, cz] = off(pi, POOL_SIDE, wallAt(pi, POOL_SIDE) + FACADE + 33);
  const rot = rotAt(pi), tx = frames[pi].tangent[0], tz = frames[pi].tangent[2], rx = frames[pi].right[0] * sgn(POOL_SIDE), rz = frames[pi].right[2] * sgn(POOL_SIDE);
  const PT = (u: number, v: number): [number, number] => [cx + tx * u + rx * v, cz + tz * u + rz * v];
  for (const [u, v, w, d] of [[0, -35, 116, 6], [0, 35, 116, 6], [-55, 0, 6, 76], [55, 0, 6, 76]] as const) {
    const [x, z] = PT(u, v);
    towers.volume(planBox(x, z, w, d, rot), py - 0.3, py + 0.9, "plain", { tint: "#d8d2c4" });
  }
  const basin = new THREE.PlaneGeometry(104, 64).rotateX(-Math.PI / 2).rotateY(rot).translate(cx, py + 0.5, cz);
  group.add(new THREE.Mesh(basin, water));
  for (let u = -62; u <= 62; u += 8) for (let v = -40; v <= 40; v += 8) claim(...PT(u, v), 0);
  const jets: THREE.Matrix4[] = [], jetPos = new THREE.Vector3(), jetScale = new THREE.Vector3(), jetQ = new THREE.Quaternion();
  for (const u of [-44, -22, 0, 22, 44]) for (const v of [-20, -7, 7, 20]) {
    const [x, z] = PT(u, v), h = 8 + rand() * 24;
    jets.push(new THREE.Matrix4().compose(jetPos.set(x, py + 0.6, z), jetQ, jetScale.set(1, h, 1)));
  }
  instance(new THREE.CylinderGeometry(0.22, 0.22, 1, 6).translate(0, 0.5, 0), jetMat, jets, arch);

  // --- Hotels on both sides of the Strip: podium, shaft, own names on the facade ---
  const signTex = SIGNS.map(([l, s, c]) => keep(signTexture(l, s, c)));
  const signMats = signTex.map((t) => new THREE.MeshBasicMaterial({ map: t, fog: false }));
  const signAt: THREE.Matrix4[][] = SIGNS.map(() => []);
  const pool = { arc: stripLen / 2, half: 62 };
  for (const k of [0, 1] as Side[]) {
    let arc = 10 + rand() * 20;
    while (arc < stripLen - 30) {
      const i = at(arc), w = 44 + rand() * 20, d = 40 + rand() * 18;
      const blocked = k === POOL_SIDE && Math.abs(arc - pool.arc) < pool.half + w / 2;
      if (!blocked) {
        const [x, z] = off(i, k, wallAt(i, k) + FACADE + d / 2);
        const h = rand() < 0.18 ? 40 + rand() * 18 : 95 + rand() * 110;
        if (clear(x, z, 4)) {
          towers.tower(x, frames[i].pos[1], z, w, d, h, rotAt(i), rand);
          claim(x, z, Math.max(w, d) * 0.5);
          if (h > 60 && rand() < 0.85) {
            const j = Math.floor(rand() * SIGNS.length), [sx, sz] = off(i, k, wallAt(i, k) + FACADE - 0.5);
            const [ix, iz] = inward(i, k);
            signAt[j].push(facing(sx, frames[i].pos[1] + 15 + rand() * 4, sz, ix, iz));
          }
        }
      }
      arc += w + 6 + rand() * 10;
    }
  }
  signAt.forEach((mats, j) => instance(new THREE.PlaneGeometry(SIGN_W, SIGN_H), signMats[j], mats, arch));

  // --- Night: the lamps and signs are the light; the hemisphere fill only lifts the asphalt a little ---
  const fill = new THREE.HemisphereLight(0xc7d3ff, 0x3a3440, 0);
  group.add(fill);
  towers.flush(arch);

  return {
    skip,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : 0;
      towers.setNight(night);
      for (const f of onNight) f(night);
      fill.intensity = night ? 0.6 : 0;
    },
  };
}

export const lasVegas: Venue = { build };
