import * as THREE from "three";
import type { StraightZone3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { GLSL_NOISE, computeTrackside, densifyCircuit, makeBox, makeCanvasTex, mergeGeometries } from "./nightflight-scene-builders";
import { createTowers, planBox, planRound } from "./nightflight-buildings";
import { loadMap } from "./nightflight-map";
import { buildPeople } from "./nightflight-people";
import { buildMapTown } from "./nightflight-town";

// ============================================================================
// Las Vegas Strip, 20:00 start, dark for the whole race: night only, no daylight build.
// Layout comes from the 2026 telemetry: 17 corners, 6.136 km. The longest straight (1,734 m here) is found by progress;
// every hotel, sign, walk and lamp hangs off the track's own edge lines. Hotel and sign names are invented.
// Nothing is in fixed world coordinates.
//
// Signature features, each with its named source. Corner numbers are the 2026 telemetry's:
//  1. The lap encircles the Sphere arena, after the first sections on Koval Lane. Source: Wikipedia "Las Vegas Strip Circuit".
//     The LED dome (a Sphere-style orb with an LED skin: spinning planet, eye, neon waves) is placed by search beside the
//     infield loop, off corner 8. Which corner it sits beside is UNVERIFIED.
//  2. The 1.2 mi flat-out section starts at the Venetian; turn 13 is a slight sweeping left on it. Source: same article.
//     No Venetian model: the Strip hotels are generic.
//  3. Turns 14-16, a tight series of three slow corners onto Harmon Avenue at Planet Hollywood. Source: same article.
//     The towers there are generic; no name is shown.
//  4. Turns 10-11 on Sands Avenue are high-speed bends, turn 12 a slow left onto Las Vegas Boulevard, turn 17 a fast left.
//     Source: same article.
//  5. Hotels on both sides of the Strip with blade signs, a glass pyramid with a sky beam, gold towers, a needle tower with
//     a pod ring, an observation wheel and a fountain lake. UNVERIFIED: placed by eye. The article names Caesars Palace,
//     Bellagio, Flamingo, Paris and the Cosmopolitan on the southbound stretch, but shows none of them here.
// Layout: telemetry 6.136 km, 1,734 m longest straight. Wikipedia gives 6.201 km, 17 corners and a 1.9 km straight.
// Sources read (checked 27 December 2026): en.wikipedia.org/wiki/Las_Vegas_Grand_Prix (no Sphere, no corner numbers for landmarks) and en.wikipedia.org/wiki/Las_Vegas_Strip_Circuit (items 1-4).
// Filler: low blocks with lit windows on both sides every ~240 m outside the Strip, so the outside is never bare desert. These are
// generic placeholders, not copies of any real building. Their positions are UNVERIFIED. The real town (OpenStreetMap) is built
// after the hotels and before the fillers, so a filler that would stand on a house of the town is skipped by `clear`.
// Town map: © OpenStreetMap contributors (ODbL), shown at the bottom edge of the screen.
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

const BLADES: Array<[label: string, ink: string]> = [["CASINO", "#ff4fa3"], ["LUCKY 7", "#ffd23f"], ["SHOWS", "#4fd8ff"], ["BUFFET", "#ff8a3d"], ["VEGAS NIGHTS", "#b66bff"]];
const bladeTexture = (label: string, ink: string) => makeCanvasTex(128, 512, (g) => {
  g.fillStyle = "#06050b"; g.fillRect(0, 0, 128, 512);
  g.strokeStyle = ink; g.lineWidth = 7; g.shadowColor = ink; g.shadowBlur = 14; g.strokeRect(10, 10, 108, 492);
  g.translate(64, 256); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = ink; g.font = "bold 62px sans-serif"; g.fillText(label, 0, 0);
});

/** The dome's skin: a grid of LED dots, three programmes (planet, eye, neon waves) that cross-fade every 12 s. */
const DOME_VERT = /* glsl */ `varying vec3 vN; void main() { vN = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DOME_FRAG = /* glsl */ `
  uniform float uTime, uNight; uniform vec3 uEye; varying vec3 vN;
  ${GLSL_NOISE}
  vec3 planet(vec3 n, float t) {
    float a = t * 0.07, c = cos(a), s = sin(a); vec3 q = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
    float land = fbm2(vec2(q.x * 2.6 + q.z * 1.7, q.y * 3.1 - q.z * 1.2)) + 0.5 * vnoise(vec2(q.z * 5.0 - q.x, q.y * 5.0));
    vec3 col = mix(vec3(0.02, 0.16, 0.55), vec3(0.04, 0.3, 0.7), vnoise(q.xy * 6.0 + q.z));
    col = mix(col, mix(vec3(0.18, 0.5, 0.2), vec3(0.62, 0.5, 0.28), smoothstep(0.78, 1.0, land)), smoothstep(0.68, 0.72, land));
    col = mix(col, vec3(0.95), smoothstep(0.82, 0.92, abs(q.y)));
    float cl = fbm2(vec2(q.x * 3.2 - q.z * 2.0 + t * 0.03, q.y * 4.0 + q.z * 1.5));
    return mix(col, vec3(0.8), smoothstep(0.6, 0.85, cl) * 0.6) * 0.8;
  }
  vec3 eye(vec3 n, float t) {
    vec3 t1 = normalize(cross(uEye, vec3(0.0, 1.0, 0.0))), t2 = cross(t1, uEye);
    vec2 q = vec2(dot(n, t1), dot(n, t2)) * (dot(n, uEye) > 0.0 ? 1.0 : 9.0);
    float open = smoothstep(0.0, 0.06, abs(fract(t / 9.0) - 0.5) - 0.44);
    float r = length(q * vec2(0.55, 1.0 / max(open, 0.08))), th = atan(q.y, q.x), rr = length(q);
    vec3 sclera = mix(vec3(0.95, 0.88, 0.85), vec3(0.85, 0.35, 0.3), smoothstep(0.5, 0.95, rr) * vnoise(vec2(th * 6.0, rr * 9.0)));
    vec3 iris = mix(vec3(0.0, 0.55, 0.65), vec3(0.95, 0.65, 0.12), smoothstep(0.12, 0.34, rr)) * (0.55 + 0.7 * vnoise(vec2(th * 24.0, rr * 3.0)));
    vec3 col = mix(sclera, iris, smoothstep(0.37, 0.34, rr));
    col = mix(col, vec3(0.0), smoothstep(0.11, 0.095, rr));
    return mix(vec3(0.02), col, smoothstep(0.62, 0.55, r)) * 1.2;
  }
  vec3 waves(vec3 n, float t) {
    float v = n.y * 4.0 + sin(atan(n.z, n.x) * 3.0 + t * 0.6) * 0.5 + t * 0.35;
    vec3 col = 0.5 + 0.5 * cos(6.2832 * (v * 0.3 + vec3(0.0, 0.33, 0.67)));
    return col * smoothstep(0.1, 0.5, abs(fract(v) - 0.5)) * 1.5 + vec3(0.04, 0.0, 0.08);
  }
  void main() {
    vec3 n = normalize(vN);
    vec2 cells = vec2(260.0, 130.0), g = vec2(atan(n.z, n.x) / 6.2832 + 0.5, asin(clamp(n.y, -1.0, 1.0)) / 3.1416 + 0.5) * cells;
    vec2 id = floor(g) + 0.5, f = fract(g) - 0.5;
    float lo = (id.x / cells.x - 0.5) * 6.2832, la = (id.y / cells.y - 0.5) * 3.1416;
    vec3 nc = vec3(cos(la) * cos(lo), sin(la), cos(la) * sin(lo));
    float ph = mod(uTime / 12.0, 3.0), k = floor(ph), fade = smoothstep(0.88, 1.0, fract(ph));
    vec3 a = k < 0.5 ? planet(nc, uTime) : k < 1.5 ? eye(nc, uTime) : waves(nc, uTime);
    vec3 b = k < 0.5 ? eye(nc, uTime) : k < 1.5 ? waves(nc, uTime) : planet(nc, uTime);
    vec3 col = mix(a, b, fade);
    float w = clamp((length(dFdx(n)) + length(dFdy(n))) * 41.0, 0.0, 1.0), led = mix(smoothstep(0.5, 0.3, length(f)), 0.72, w);
    col *= led * mix(0.45, 1.0, uNight) * 0.7;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function build(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, group, arch, rand, keep, instance, facing, clear, claim, ground, uTime, cx: lapX, cz: lapZ } = kit;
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
  let domeMat: THREE.ShaderMaterial | null = null;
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
  // Jets rise and fall out of step: the height is scaled in the vertex shader from the instance's own position
  const jetMat = new THREE.MeshBasicMaterial({ color: "#e8f6ff", fog: false, transparent: true, opacity: 0.85 });
  jetMat.onBeforeCompile = (sh) => {
    sh.uniforms.uJ = uTime;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uJ;")
      .replace("#include <begin_vertex>", "vec3 transformed = position; transformed.y *= 0.55 + 0.45 * sin(uJ * 1.7 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.53);");
  };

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
  // Coloured lamps under the water, one beneath every second jet
  const lamps: THREE.Matrix4[] = [], lampCols: THREE.Color[] = [], hues = ["#ff5fa8", "#5fd8ff", "#ffd45f", "#a07bff"];
  for (let a = -48, n = 0; a <= 48; a += 8) for (let v = -24; v <= 24; v += 8, n++) {
    const [x, z] = PT(a, v), h = 5 + rand() * 24 * (1 - Math.abs(v) / 40);
    jets.push(new THREE.Matrix4().compose(jetPos.set(x, py + 0.6, z), jetQ, jetScale.set(1, h, 1)));
    if (n % 2) { lamps.push(new THREE.Matrix4().makeTranslation(x, py + 0.7, z)); lampCols.push(new THREE.Color(hues[(n >> 1) % 4])); }
  }
  instance(new THREE.CylinderGeometry(0.12, 0.5, 1, 8, 1, true).translate(0, 0.5, 0), jetMat, jets, arch);
  instance(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), glow, lamps, arch, lampCols);

  // --- Themed landmarks on arcs of the Strip, placed before the hotels so those keep clear of them ---
  const reserve = (arc: number, k: Side, depth: number) => {
    const i = at(arc), [x, z] = off(i, k, wallAt(i, k) + FACADE + depth);
    return { i, x, z, y: ground(x, z).h, rot: rotAt(i), ok: clear(x, z, 4) };
  };
  const pyr = reserve(stripLen * 0.3, 0, 70);
  if (pyr.ok) {
    // A black glass pyramid whose tip throws a beam of light into the sky
    towers.volume(planBox(pyr.x, pyr.z, 132, 132, pyr.rot), pyr.y - 3, pyr.y + 7, "plain", { tint: "#3b3a38" });
    towers.volume(planBox(pyr.x, pyr.z, 120, 120, pyr.rot), pyr.y + 6, pyr.y + 118, "glass", { tint: "#161e25", top: planBox(pyr.x, pyr.z, 4, 4, pyr.rot), lit: 0.15 });
    towers.volume(planBox(pyr.x, pyr.z, 3.2, 3.2, pyr.rot), pyr.y + 117, pyr.y + 123, "glow", { tint: "#ffe7a8", lit: 6 });
    claim(pyr.x, pyr.z, 90);
    for (const [r0, r1, o] of [[1.6, 9, 0.5], [0.7, 4, 0.9]] as const) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 1100, 20, 1, true).translate(0, 550, 0), new THREE.MeshBasicMaterial({ color: "#bfe4ff", transparent: true, opacity: o * 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
      beam.position.set(pyr.x, pyr.y + 122, pyr.z);
      beam.frustumCulled = false; beam.castShadow = false;
      arch.add(beam);
    }
  }
  for (const [frac, k] of [[0.12, 1], [0.8, 0]] as const) {
    const g = reserve(stripLen * frac, k, 36);
    if (g.ok) { towers.tower(g.x, g.y, g.z, 62, 46, 190 + rand() * 20, g.rot, rand, 2, "#c29a45", true); claim(g.x, g.z, 48); }
  }
  const nd = reserve(stripLen * 0.93, 1, 70);
  if (nd.ok) {
    // Needle tower: concrete shaft, a lit pod ring near the top, a mast above it
    const shaft = new THREE.CylinderGeometry(3.2, 7.5, 200, 16).translate(0, 100, 0), mast = new THREE.CylinderGeometry(0.4, 1.2, 55, 8).translate(0, 228, 0);
    const pod = mergeGeometries([new THREE.CylinderGeometry(20, 12, 7, 24).translate(0, 170, 0), new THREE.CylinderGeometry(22, 22, 3, 24).translate(0, 175, 0), new THREE.CylinderGeometry(9, 14, 20, 20).translate(0, 160, 0)]);
    const base = new THREE.CylinderGeometry(26, 30, 6, 24).translate(0, 2, 0);
    for (const [geo, mat] of [[mergeGeometries([shaft, mast, base]), coping], [pod, steel]] as const) {
      const m = new THREE.Mesh(geo, mat); m.position.set(nd.x, nd.y - 1, nd.z); m.castShadow = true; arch.add(m);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(21, 0.9, 6, 40).rotateX(Math.PI / 2).translate(0, 173.5, 0), new THREE.MeshBasicMaterial({ color: "#ff5fa8", fog: false }));
    ring.position.set(nd.x, nd.y - 1, nd.z); arch.add(ring);
    claim(nd.x, nd.z, 40);
  }

  // --- Observation wheel beside the pit-straight run, facing the road ---
  for (const k of [0, 1] as Side[]) {
    const i = frames.findIndex((f) => wrap1(f.progress - 0.9) < 0.002), [x, z] = off(i, k, wallAt(i, k) + 120), y = ground(x, z).h;
    if (!clear(x, z, 60)) continue;
    const [ix, iz] = inward(i, k), R = 62, hubY = R + 6;
    const wheel = new THREE.Group();
    const spokes = mergeGeometries(Array.from({ length: 24 }, (_, a) => new THREE.BoxGeometry(R, 0.22, 0.22).translate(R / 2, 0, 0).rotateZ((a / 24) * Math.PI * 2)));
    const pods = mergeGeometries(Array.from({ length: 28 }, (_, a) => new THREE.BoxGeometry(3.2, 3.2, 3.8).translate(R + 2, 0, 0).rotateZ(((a + 0.5) / 28) * Math.PI * 2)));
    const legs = mergeGeometries([-1, 1].map((q) => new THREE.BoxGeometry(1.6, hubY / Math.cos(0.3), 1.6).rotateZ(q * 0.3).translate(q * hubY * Math.tan(0.3) * 0.5, -hubY / 2, 0)));
    const rim = new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false });
    rim.onBeforeCompile = (sh) => {
      sh.uniforms.uW = uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uW; varying vec3 vP;")
        .replace("#include <color_fragment>", "float an = atan(vP.y, vP.x); diffuseColor.rgb = (0.55 + 0.45 * cos(6.2832 * (an / 6.2832 * 3.0 - uW * 0.08 + vec3(0.0, 0.33, 0.67)))) * (0.6 + 0.4 * step(0.0, sin(an * 56.0 - uW * 3.0)));");
    };
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.9, 6, 72), rim), new THREE.Mesh(new THREE.TorusGeometry(R - 7, 0.5, 6, 72), rim), new THREE.Mesh(spokes, steel), new THREE.Mesh(pods, lampHead), new THREE.Mesh(legs, steel));
    wheel.position.set(x, y + hubY, z);
    wheel.lookAt(x + ix, y + hubY, z + iz);
    arch.add(wheel);
    claim(x, z, 70);
    break;
  }

  // --- The dome: an LED orb beside the infield loop (corner 8, the chicane before the north bend), on a dark podium ---
  const c8 = circuit.corners.find((c) => c.number === 8) ?? circuit.corners[Math.floor(circuit.corners.length * 0.33)];
  const toward = Math.hypot(lapX - c8.x, lapZ - c8.z) || 1, dx = (lapX - c8.x) / toward, dz = (lapZ - c8.z) / toward;
  for (let r = 200; r < 1100; r += 25) {
    const x = c8.x + dx * r, z = c8.z + dz * r, g = ground(x, z);
    if (g.d < 150 || !clear(x, z, 125, 135)) continue;
    const R = 74, y = g.h;
    domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, fog: false,
      uniforms: { uTime, uNight: { value: 0 }, uEye: { value: new THREE.Vector3(c8.x - x, 0, c8.z - z).normalize().multiplyScalar(0.95).setY(0.2).normalize() } },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 72, 48), domeMat);
    dome.position.set(x, y + R * 0.72, z);
    arch.add(dome);
    towers.volume(planRound(x, z, 96, 96, 48), y - 3, y + 9, "glass", { tint: "#2a2d33", lit: 0.7 });
    const halo = new THREE.Mesh(new THREE.RingGeometry(98, 128, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffd9a0", transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.position.set(x, y + 0.5, z);
    arch.add(halo);
    claim(x, z, 135);
    break;
  }

  // --- Hotels on both sides of the Strip: podium, shaft, own names on the facade ---

  const signTex = SIGNS.map(([l, s, c]) => keep(signTexture(l, s, c)));
  const signMats = signTex.map((t) => new THREE.MeshBasicMaterial({ map: t, fog: false }));
  const signAt: THREE.Matrix4[][] = SIGNS.map(() => []), bladeAt: THREE.Matrix4[][] = BLADES.map(() => []);
  const bladeMats = BLADES.map(([l, c]) => new THREE.MeshBasicMaterial({ map: keep(bladeTexture(l, c)), side: THREE.DoubleSide, fog: false }));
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
          if (h > 80 && rand() < 0.55) {
            const j = Math.floor(rand() * BLADES.length), s = rand() < 0.5 ? -1 : 1, [bx, bz] = off(i, k, wallAt(i, k) + FACADE - 3);
            bladeAt[j].push(facing(bx + frames[i].tangent[0] * s * (w / 2 - 3), frames[i].pos[1] + 26 + rand() * 10, bz + frames[i].tangent[2] * s * (w / 2 - 3), -frames[i].tangent[0], -frames[i].tangent[2])); // front faces the cars coming down the Strip
          }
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
  bladeAt.forEach((mats, j) => instance(new THREE.PlaneGeometry(6, 24), bladeMats[j], mats, arch));
  signAt.forEach((mats, j) => instance(new THREE.PlaneGeometry(SIGN_W, SIGN_H), signMats[j], mats, arch));

  // --- The real town, from OpenStreetMap: houses and streets fill the lap where the map has them. Built after the Strip, so it keeps off the hotels ---
  const town = buildMapTown(kit, { id: "las-vegas", townStyle: "night" }); // null when the map is missing
  if (town) buildPeople(kit, town.people, arch);

  // --- Filler for the rest of the lap: low blocks on both sides every ~240 m, so no stretch of outside is bare desert.
  // Generic placeholders, not copies of any real building (see the header). Where the town stands, `clear` refuses them ---
  // Space plots by lap distance, including the gap across the finish line.
  const plotCount = Math.max(1, Math.round(L / 240));
  for (let plot = 0, i = 0; plot < plotCount; plot++) {
    const target = plot * L / plotCount;
    while (i + 1 < frames.length && frames[i].sMeters < target) i++;
    if (wrap1(frames[i].progress - s0) <= span) continue;
    for (const k of [0, 1] as Side[]) {
      const [x, z] = off(i, k, wallAt(i, k) + 26 + rand() * 10);
      const w = 30 + rand() * 14, d = 24 + rand() * 10;
      const radius = Math.hypot(w, d) / 2;
      if (!clear(x, z, radius)) continue;
      const y = ground(x, z).h;
      towers.volume(planBox(x, z, w, d, rotAt(i)), y - 0.5, y + 10 + rand() * 16, "grid", { tint: "#8a8478", lit: 0.35 });
      claim(x, z, radius);
    }
  }

  // --- Night: the lamps and signs are the light; the hemisphere fill only lifts the asphalt a little ---
  const fill = new THREE.HemisphereLight(0xc7d3ff, 0x3a3440, 0);
  group.add(fill);
  towers.flush(arch);

  return {
    skip,
    update: town?.update,
    planHeli: !!town,
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : 0;
      towers.setNight(night);
      town?.setNight(night);
      if (domeMat) domeMat.uniforms.uNight.value = night;
      for (const f of onNight) f(night);
      fill.intensity = night ? 0.6 : 0;
    },
  };
}

export const lasVegas: Venue = {
  load: () => loadMap("las-vegas"), // made by: node scripts/circuit-3d.mjs map las-vegas
  build,
};
