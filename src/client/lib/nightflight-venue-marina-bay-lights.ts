import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { VenueKit } from "./nightflight-scenery";
import { GLSL_NOISE, computeTrackside, makeBox, makeCanvasTex, mergeGeometries } from "./nightflight-scene-builders";

// ============================================================================
// Night over Marina Bay: the lamp line round the lap, its light on everything near the track, lit boards, and the skyline mirrored in the bay.
// The lamps are far too many for real lights. Their light is baked once into a map seen from above (the light field), and every material
// near the track reads it: road, walls, fences, people, trees and the car all stand in the same light.
// ============================================================================

export interface NightLightTools {
  fine: BuiltCircuit3D; sides: ReturnType<typeof computeTrackside>;
  /** Everything bright near the bay, mirrored in the water. */
  lights: Array<{ p: THREE.Vector3; color: string; size: number }>;
  bar: (a: THREE.Vector3, b: THREE.Vector3, r: number, r2?: number, sides?: number) => THREE.BufferGeometry;
  loft: (rows: THREE.Vector3[][]) => THREE.BufferGeometry;
}
interface Lamp { p: THREE.Vector3; inward: THREE.Vector3; reach: number }

const RIG_M = 10; // height of the lamps above the road
const FLOOD = 3.1; // light of the lamps on the road
const MOON = 0.3; // what is left of the ordinary night light near the track
const MOON_CAR = 0.55; // the car keeps more of it: its own shadow and shape come from that light
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const FLOOD_PARS = /* glsl */ `varying vec3 vLit;
uniform sampler2D tFlood; uniform vec4 uFloodRect; uniform float uFlood; uniform vec4 uCarAt; uniform vec3 uCarDir;`;
/** Shine of an endless row of lamps: GGX towards the point of the row nearest to the mirrored view. */
const ROW_SHINE = /* glsl */ `
vec3 rowShine(vec3 n, vec3 v, vec3 toRow, vec3 along, float alpha, vec3 f0, float f90) {
  vec3 r = reflect(-v, n); float ra = dot(r, along), t = clamp(dot(r, toRow) * ra / max(1.0 - ra * ra, 0.02), -70.0, 70.0);
  vec3 far = toRow + along * t, l = normalize(far), h = normalize(l + v); float nl = clamp(dot(n, l), 0.0, 1.0), nv = clamp(dot(n, v), 0.03, 1.0);
  return F_Schlick(f0, f90, clamp(dot(v, h), 0.0, 1.0)) * min(6.0, D_GGX(alpha, clamp(dot(n, h), 0.0, 1.0)) * V_GGX_SmithCorrelated(alpha, max(nl, 0.01), nv) * nl * ${(RIG_M * 0.9).toFixed(1)} / length(far));
}`;
/** Runs after three's own lights. MOON_FAR and FLOOD_CAR are set per material. */
const FLOOD_LIGHT = /* glsl */ `
if (uFlood > 0.0) {
  // x: light on level ground, y: height of the road, zw: metres to the lamp row
  vec4 field = texture2D(tFlood, (vLit.xz - uFloodRect.xy) * uFloodRect.zw);
  vec3 N = (vec4(normal, 0.0) * viewMatrix).xyz, V = normalize(cameraPosition - vLit);
  float rise = vLit.y - field.y, under = 1.0 - smoothstep(${(RIG_M - 3).toFixed(1)}, ${(RIG_M + 3).toFixed(1)}, rise);
  vec3 toRow = vec3(field.z, max(${RIG_M.toFixed(1)} - rise, 1.5), field.w), L = normalize(toRow);
  vec3 along = vec3(-field.w, 0.0, field.z) / max(1.0, length(field.zw));
  // How much of the only shadow map, the cars' own, falls here
  float seen = 1.0;
  #if NUM_DIR_LIGHTS > 0 && !defined(FLOOD_CAR)
    float facing = dot(normal, directionalLights[0].direction);
    if (facing > 0.2) seen = clamp(reflectedLight.directDiffuse.g / max(1e-5, RECIPROCAL_PI * material.diffuseContribution.g * directionalLights[0].color.g * facing), 0.0, 1.0);
  #endif
  float moon = mix(MOON_FAR, ${MOON.toFixed(2)}, smoothstep(0.0, 0.25, field.x));
  vec3 dim = moon * vec3(1.08, 1.0, 0.86);
  reflectedLight.directDiffuse *= dim; reflectedLight.indirectDiffuse *= dim; reflectedLight.directSpecular *= dim; reflectedLight.indirectSpecular *= dim;
  float open = mix(0.45, 1.0, seen); vec3 tail = vec3(0.0);
  #ifndef FLOOD_CAR
    vec2 away = vLit.xz - uCarAt.xz;
    if (dot(away, away) < 900.0 && abs(vLit.y - uCarAt.y) < 4.0) {
      // Lamps ahead and behind each throw a soft shadow of the car; both meet below it
      float low = 1.0 - smoothstep(0.1, 1.2, vLit.y - uCarAt.y);
      for (int k = -1; k <= 1; k++) {
        vec2 q = away + L.xz * 0.45 - along.xz * float(k) * 1.1, box = abs(vec2(dot(q, vec2(uCarDir.z, -uCarDir.x)), dot(q, uCarDir.xz))) - vec2(0.72, 2.2);
        float out1 = length(max(box, 0.0)) + min(max(box.x, box.y), 0.0);
        open *= 1.0 - (k == 0 ? 0.42 : 0.26) * low * (1.0 - smoothstep(-0.5, k == 0 ? 0.55 : 1.3, out1));
      }
      // The red light at the back of the car, drawn out towards the camera by the rough road
      vec3 toTail = uCarAt.xyz - uCarDir * 2.75 + vec3(0.0, 0.34, 0.0) - vLit; float d2 = dot(toTail, toTail); vec3 Lt = toTail / sqrt(max(d2, 1e-5)), Nr = normalize(N + vec3(0.0, 4.0, 0.0));
      float nl = max(dot(Nr, Lt), 0.0), behind = clamp(1.2 * dot(Lt.xz, uCarDir.xz) + 0.2, 0.0, 1.0);
      vec3 H = normalize(Lt + V); float nv = clamp(dot(Nr, V), 0.02, 1.0);
      tail = vec3(1.0, 0.03, 0.05) * (0.22 + 0.3 * uCarAt.w) * behind * nl / (d2 + 0.06) * (1.6 * D_GGX(0.2, clamp(dot(Nr, H), 0.0, 1.0)) * V_GGX_SmithCorrelated(0.2, max(nl, 0.02), nv) * (0.04 + 0.96 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0)) + 0.012);
    }
  #else
    open = mix(0.25, 1.0, clamp(smoothstep(0.02, 0.5, rise) + max(N.y, 0.0), 0.0, 1.0));
  #endif
  // Under the row the light is a little cooler: the tops of the walls catch it first
  vec3 white = mix(vec3(0.97, 0.955, 0.94), vec3(0.88, 0.97, 1.08), exp(-dot(field.zw, field.zw) / 9.0));
  float strength = ${FLOOD.toFixed(2)} * field.x * open, slant = 1.0 / max(L.y, 0.4);
  // A row of lamps also lights what looks along the road, and the bright road lights everything from below
  #ifdef FLOOD_CAR
    const float SIDE = 0.75, FILL = 0.3;
  #else
    const float SIDE = 0.42, FILL = 0.1;
  #endif
  float face = max(dot(N, L), 0.0) + SIDE * abs(dot(N, along)) * (1.0 - 0.5 * abs(dot(N, L))) + FILL;
  float bounce = 0.17 * (0.65 - 0.35 * N.y) * (1.0 - smoothstep(2.0, 18.0, rise));
  reflectedLight.directDiffuse += RECIPROCAL_PI * material.diffuseContribution * white * strength * (slant * face * under + bounce);
  // The row mirrored in the surface: the point of the line nearest to the mirrored view
  reflectedLight.directSpecular += white * strength * under * rowShine(N, V, toRow, along, pow2(max(material.roughness, 0.25)), material.specularColorBlended, material.specularF90);
  // Rough asphalt seen at a flat angle has a pale sheen
  reflectedLight.directSpecular += white * strength * 0.014 * pow(1.0 - clamp(V.y, 0.0, 1.0), 6.0) * smoothstep(0.7, 0.95, N.y) * material.specularF90 * smoothstep(0.5, 0.8, material.roughness);
  reflectedLight.directSpecular += tail;
  #ifdef FLOOD_CAR
    // The paint mirrors the lit road below and beside the car
    vec3 R = reflect(-V, N); vec3 road = vec3(0.055, 0.052, 0.047) * strength * (1.0 - smoothstep(-0.12, 0.12, R.y));
    reflectedLight.indirectSpecular += road * EnvironmentBRDF(N, V, material.specularColorBlended, material.specularF90, material.roughness);
    #ifdef USE_CLEARCOAT
      vec3 Nc = (vec4(geometryClearcoatNormal, 0.0) * viewMatrix).xyz;
      clearcoatSpecularDirect += white * strength * under * rowShine(Nc, V, toRow, along, pow2(max(material.clearcoatRoughness, 0.2)), material.clearcoatF0, material.clearcoatF90);
      clearcoatSpecularIndirect += road * (0.04 + 0.96 * pow(1.0 - clamp(dot(Nc, V), 0.0, 1.0), 5.0));
    #endif
  #endif
}`;

type Part = [geo: THREE.BufferGeometry, color: string];
/** Merged parts with a colour of their own each. */
function painted(parts: Part[]): THREE.BufferGeometry {
  const c = new THREE.Color(), colors = parts.flatMap(([g, hex]) => { const { r, g: green, b } = c.set(hex); return Array.from({ length: (g.index ?? g.attributes.position).count }, () => [r, green, b]).flat(); }), geo = mergeGeometries(parts.map((p) => p[0]));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/** The lamps' light on level ground, seen from above, 2 m to a texel: light (1 on the road), road height, and metres to the lamp row. */
function bakeField(lamps: Lamp[], circuit: BuiltCircuit3D) {
  const { minX, maxX, minZ, maxZ } = circuit.bounds, CELL = 2, PAD = 70, R = 60, w = Math.ceil((maxX - minX + PAD * 2) / CELL), h = Math.ceil((maxZ - minZ + PAD * 2) / CELL), sum = new Float32Array(w * h * 4);
  for (const { p, inward, reach } of lamps) {
    const u = (p.x - minX + PAD) / CELL, v = (p.z - minZ + PAD) / CELL, r = R / CELL, aim = Math.hypot(reach, RIG_M);
    for (let j = Math.max(0, Math.ceil(v - r)); j < Math.min(h, v + r); j++) for (let i = Math.max(0, Math.ceil(u - r)); i < Math.min(w, u + r); i++) {
      const x = (i + 0.5 - u) * CELL, z = (j + 0.5 - v) * CELL, d2 = x * x + z * z, d = Math.sqrt(d2 + RIG_M * RIG_M), edge = 1 - d2 / (R * R);
      if (edge <= 0) continue;
      const cos = Math.max(0, ((x * inward.x + z * inward.z) * reach + RIG_M * RIG_M) / (d * aim)), e = ((cos * cos * RIG_M) / d ** 3) * edge * edge, o = (j * w + i) * 4;
      sum[o] += e; sum[o + 1] += e * p.y; sum[o + 2] -= e * x; sum[o + 3] -= e * z;
    }
  }
  const at = (x: number, z: number) => (Math.min(h - 1, Math.floor((z - minZ + PAD) / CELL)) * w + Math.min(w - 1, Math.floor((x - minX + PAD) / CELL))) * 4;
  const road = circuit.frames.reduce((s, f) => s + sum[at(f.pos[0], f.pos[2])], 0) / circuit.frames.length, data = new Uint16Array(w * h * 4);
  for (let o = 0; o < sum.length; o += 4) {
    const e = sum[o];
    if (e <= 0) continue;
    // Many lamps, bounced light and spill even the road out more than single cones would
    data[o] = THREE.DataUtils.toHalfFloat(Math.min(2, (e / road) ** 0.5));
    for (let k = 1; k < 4; k++) data[o + k] = THREE.DataUtils.toHalfFloat(sum[o + k] / e);
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  return { map, rect: new THREE.Vector4(minX - PAD, minZ - PAD, 1 / (w * CELL), 1 / (h * CELL)) };
}

/** Puts a material into the light field. `moonFar`: what it keeps of the ordinary night light far from the track. */
function floodLit(m: THREE.Material, uniforms: Record<string, THREE.IUniform>, moonFar: number, car = false) {
  const before = m.onBeforeCompile, cacheKey = m.customProgramCacheKey, key = cacheKey.call(m);
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLit;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvLit = cameraPosition + mvPosition.xyz * mat3(viewMatrix);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n#define MOON_FAR ${moonFar.toFixed(2)}\n${car ? "#define FLOOD_CAR\n" : ""}${FLOOD_PARS}`)
      .replace("void main() {", `${ROW_SHINE}\nvoid main() {`).replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${FLOOD_LIGHT}`)
      // One broken pixel would turn the whole picture black through the bloom
      .replace("#include <opaque_fragment>", "outgoingLight = min(max(outgoingLight, vec3(0.0)), vec3(40.0));\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `${key}|marina-flood ${moonFar} ${car}`;
  m.needsUpdate = true;
  return () => {
    m.onBeforeCompile = before;
    m.customProgramCacheKey = cacheKey;
    m.needsUpdate = true;
  };
}

export function buildNightLights(kit: VenueKit, tools: NightLightTools): (night: number) => void {
  const { circuit, group, arch, seaY, instance, facing, keep, ground } = kit, { fine, sides, lights, bar } = tools, frames = fine.frames, n = frames.length;
  const uHalfPx = { value: 400 }, setPx = (renderer: THREE.WebGLRenderer) => { uHalfPx.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 2; };
  const lamps: Lamp[] = [], rig = buildRig(), boards = buildBoards(), bay = buildReflections(), { map, rect } = bakeField(lamps, circuit);
  const field = { tFlood: { value: keep(map) as THREE.Texture | null }, uFloodRect: { value: rect }, uFlood: { value: 0 }, uCarAt: { value: new THREE.Vector4(0, -1e4, 0, 0) }, uCarDir: { value: v3(0, 0, 1) } };
  const lit = new WeakSet<THREE.Material>();
  const restoreCarMaterials: Array<() => void> = [];
  let currentCar: THREE.Object3D | undefined, rainLight: THREE.MeshStandardMaterial | undefined;
  const light = (o: THREE.Object3D, moonFar: number, car = false) => {
    for (const m of o instanceof THREE.Mesh ? [o.material as THREE.Material | THREE.Material[]].flat() : []) {
      if (!(m instanceof THREE.MeshStandardMaterial) || o.name === "Water" || lit.has(m)) continue;
      lit.add(m);
      const restore = floodLit(m, field, moonFar, car);
      if (car) {
        restoreCarMaterials.push(() => { restore(); lit.delete(m); });
        if (m.name === "RainLight") rainLight = m;
      }
    }
  };
  const resetCar = () => {
    currentCar = undefined;
    rainLight = undefined;
    for (const restore of restoreCarMaterials.splice(0)) restore();
  };
  // The first thing drawn in every picture, so what it sets holds for all the others: where the car is, and the size of a pixel
  boards.led.onBeforeRender = (renderer, scene) => {
    setPx(renderer);
    if (!field.uFlood.value) return;
    const car = scene.getObjectByName("RealF1Car");
    if (car !== currentCar) {
      resetCar();
      currentCar = car;
      car?.traverse((o) => light(o, MOON_CAR, true));
    }
    if (!car?.visible) { field.uCarAt.value.set(0, -1e4, 0, 0); return; }
    const e = car.matrixWorld.elements;
    field.uCarAt.value.set(e[12], e[13], e[14], rainLight?.emissiveIntensity ?? 0);
    field.uCarDir.value.set(e[8], e[9], e[10]).normalize();
  };
  // The car outlives this circuit: without the lamps it goes back to ordinary light
  boards.led.geometry.addEventListener("dispose", () => {
    field.uFlood.value = 0;
    field.tFlood.value = null;
    resetCar();
  });

  // The only real light added: soft, shadowless fill for the city behind
  const fill = new THREE.HemisphereLight(0xfff4e4, 0x96918a, 0);
  group.add(fill);
  let casters: THREE.Object3D[] | null = null;
  return (night) => {
    const scene = group.parent;
    rig(night); boards.night(night); bay(night);
    fill.intensity = night === 1 ? 0.7 : 0;
    field.uFlood.value = night === 1 ? 1 : 0;
    if (!scene) return;
    if (!casters) {
      casters = [];
      const inArch = new Set<THREE.Object3D>();
      arch.traverse((o) => inArch.add(o));
      for (const root of scene.children) if (root.name !== "SlipstreamCarsRoot") root.traverse((o) => {
        if (o.castShadow && !(o instanceof THREE.Light)) casters!.push(o);
        light(o, inArch.has(o) || (o instanceof THREE.Mesh && (o.material as THREE.Material).customProgramCacheKey?.() === "marina-floor") ? 1 : MOON);
      });
    }
    // At midnight the lamps light the lap from above the cars: only the cars throw a shadow then
    for (const o of casters) o.castShadow = night < 1;
    if (night < 1) return;
    // A tropical night under city lights: no blue moonlight, no stars, a warm haze low down
    const { fog } = scene as THREE.Scene, sky = (scene.getObjectByName("AtmosphericSkyDome") as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
    if (fog instanceof THREE.FogExp2) fog.color.set("#14110f");
    if (sky) { sky.uniforms.uZenith.value.set("#17171a"); sky.uniforms.uHorizon.value.set("#302824"); sky.uniforms.uStars.value = 0; }
  };

  /** Side of the lap the light rig stands on. */
  function rigSide(i: number): 0 | 1 { return sides[1].gap[i] || sides[1].pit[i] > 0.05 ? 0 : 1; }

  // One box truss at 10 m along the whole lap on lattice masts, a lamp on a short arm every 4 m
  function buildRig() {
    const OUT = 1.9, ARM = 1.45, modules: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], masts: THREE.Matrix4[] = [], spots: THREE.Vector3[] = [], aims: THREE.Vector3[] = [];
    const at = (s: number) => {
      const u = (((s / fine.totalLengthM) % 1) + 1) % 1 * n, i = Math.floor(u) % n, t = u % 1, f = frames[i], q = frames[(i + 1) % n], side = rigSide(i), sign = side ? 1 : -1, wall = sides[side].wall, mix = (a: number, b: number) => a + (b - a) * t;
      const reach = mix(wall[i], wall[(i + 1) % n]), off = (reach + OUT) * sign, rx = mix(f.right[0], q.right[0]), rz = mix(f.right[2], q.right[2]);
      return { p: v3(mix(f.pos[0], q.pos[0]) + rx * off, mix(f.pos[1], q.pos[1]), mix(f.pos[2], q.pos[2]) + rz * off), side, inward: v3(-rx * sign, 0, -rz * sign).normalize(), gap: sides[side].gap[i] === 1, reach };
    };
    const mast = ({ p, inward }: ReturnType<typeof at>) => {
      const h = ground(p.x, p.z).h, foot = p.y - h > 1.2 ? p.y : Math.min(p.y, h) - 0.05; // over the river it stands on the deck
      masts.push(facing(p.x, foot, p.z, inward.x, inward.z, 1, (p.y + RIG_M - foot) / RIG_M, 1));
    };
    const count = Math.round(fine.totalLengthM / 4), step = fine.totalLengthM / count;
    let run: Array<ReturnType<typeof at>> = [];
    const finish = () => {
      if (run.length > 5) {
        for (let k = 0; k + 1 < run.length; k++) {
          const a = run[k], b = run[k + 1], dir = b.p.clone().sub(a.p), mid = a.p.clone().add(b.p).multiplyScalar(0.5), up = v3(0, 0, 0).crossVectors(a.inward, dir).normalize();
          if (up.y < 0) up.negate();
          const x = v3(0, 0, 0).crossVectors(up, dir).normalize();
          if (x.dot(a.inward) < 0) x.negate();
          const base = new THREE.Matrix4().makeBasis(x, up, v3(0, 0, 0).crossVectors(x, up)).setPosition(mid.x, mid.y + RIG_M, mid.z);
          heads.push(base); modules.push(base.clone().scale(v3(1, 1, dir.length() / 4)));
          spots.push(v3(ARM, -0.2, 0).applyMatrix4(base)); aims.push(x);
        }
        const bays = Math.max(1, Math.round((run.length - 1) / 8));
        for (let k = 0; k <= bays; k++) mast(run[Math.round((k / bays) * (run.length - 1))]);
      }
      run = [];
    };
    for (let k = 0; k <= count; k++) {
      const a = at(k * step), last = run[run.length - 1], gap = last ? last.p.distanceTo(a.p) : 2;
      // The light itself has no holes: where the truss has to stop, spill from its neighbours fills in
      if (k < count) lamps.push({ p: a.p.clone().addScaledVector(a.inward, ARM), inward: a.inward, reach: a.reach });
      if (a.gap || gap > 7 || gap < 1 || (last && last.side !== a.side)) finish();
      if (!a.gap) run.push(a);
    }
    finish();

    const S = 0.27, corner = (k: number, z: number) => v3(k & 1 ? S : -S, k & 2 ? S : -S, z), ALU = "#8b8d91", DARK = "#26282b", truss: Part[] = [];
    for (let k = 0; k < 4; k++) truss.push([bar(corner(k, -2), corner(k, 2), 0.036, 0.036, 4), ALU]);
    for (let z = -2; z < 2; z++) for (const [a, b] of z & 1 ? [[0, 2], [3, 1], [1, 0], [2, 3]] : [[2, 0], [1, 3], [0, 1], [3, 2]]) truss.push([bar(corner(a, z), corner(b, z + 1), 0.018, 0.018, 3), ALU]);
    // Arm with its stay, the lamp's housing, and the power cable that sags from clip to clip
    truss.push([bar(v3(S, S, 0), v3(ARM, -0.08, 0), 0.022, 0.022, 3), ALU], [bar(v3(S, -S, 0), v3(ARM, -0.12, 0), 0.022, 0.022, 3), ALU], [makeBox(0.44, 0.16, 0.56).rotateZ(0.35).translate(ARM, -0.13, 0), DARK]);
    for (const e of [-1, 1]) truss.push([bar(v3(-S - 0.04, -S, e * 2), v3(-S - 0.04, -S - 0.2, 0), 0.016, 0.016, 3), DARK]);
    const post: Part[] = [], M = 0.21, leg = (k: number, y: number) => v3(k === 1 || k === 2 ? M : -M, y, k > 1 ? M : -M), TOP = RIG_M - S;
    for (let k = 0; k < 4; k++) {
      post.push([bar(leg(k, 0), leg(k, TOP), 0.036, 0.036, 4), ALU]);
      for (let y = 0; y < 12; y++) post.push([bar(leg(y & 1 ? k : (k + 1) & 3, 0.7 + (y * (TOP - 0.7)) / 12), leg(y & 1 ? (k + 1) & 3 : k, 0.7 + ((y + 1) * (TOP - 0.7)) / 12), 0.018, 0.018, 3), ALU]);
    }
    for (const e of [-1, 1]) post.push([bar(v3(e * M, TOP - 1.5, 0), v3(e * 1.7, TOP, 0), 0.03, 0.03, 4), ALU]);
    post.push([makeBox(0.62, 0.05, 0.62, 0, TOP - 0.02, 0), ALU], [makeBox(1.15, 0.75, 1.15, 0, 0.375, 0), "#8d8b86"], [bar(v3(M, 0.7, M + 0.06), v3(M, TOP, M + 0.06), 0.022, 0.022, 3), DARK]);
    const alu = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 });
    // Thin bars never get narrower than a pixel, so the lattice melts into a steady band far away instead of flickering
    alu.onBeforeCompile = (sh) => {
      sh.uniforms.uHalfPx = uHalfPx;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uHalfPx;").replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed += objectNormal * max(0.0, 0.6 * distance(cameraPosition, (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz) / (projectionMatrix[1][1] * uHalfPx) - 0.018);`);
    };
    alu.customProgramCacheKey = () => "marina-truss";
    const rig = new THREE.Group(); // the light comes from here, so it throws no shadow
    arch.add(rig);
    const face = new THREE.MeshBasicMaterial({ fog: false }), faceOff = new THREE.Color("#d8dcde"), faceOn = new THREE.Color("#fffaf0").multiplyScalar(2.6);
    instance(painted(truss), alu, modules, rig); instance(painted(post), alu, masts, rig);
    instance(new THREE.PlaneGeometry(0.42, 0.54).rotateX(Math.PI / 2).rotateZ(0.35).translate(ARM + 0.03, -0.22, 0), face, heads, rig);
    rig.traverse((o) => { o.castShadow = false; });

    // Glare around every lamp: a white point in a tight halo, never under a few pixels, so far lamps join into one steady line
    const quad = new THREE.PlaneGeometry(2, 2), glareGeo = new THREE.InstancedBufferGeometry();
    glareGeo.index = quad.index; glareGeo.setAttribute("position", quad.attributes.position); glareGeo.instanceCount = spots.length;
    glareGeo.setAttribute("aLamp", new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((p) => p.toArray())), 3));
    glareGeo.setAttribute("aAim", new THREE.InstancedBufferAttribute(new Float32Array(aims.flatMap((p) => [p.x, p.z])), 2));
    const glare = new THREE.Mesh(glareGeo, new THREE.ShaderMaterial({
      uniforms: { uHalfPx }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec3 aLamp; attribute vec2 aAim; uniform float uHalfPx; varying vec2 vP; varying float vK, vCore;
        void main() {
          vec3 e = cameraPosition - aLamp; float far = length(e); e /= far;
          // Drawn a little in front of the lamp, so its housing does not cut it; from above and behind next to nothing of it shows
          vec4 c = viewMatrix * vec4(aLamp + e * min(0.5, far * 0.3), 1.0); float px = projectionMatrix[1][1] * uHalfPx / max(0.5, -c.z), r = clamp(0.7 * px, 3.5, 24.0);
          vK = mix(0.05, 1.0, smoothstep(-0.36, 0.05, dot(vec3(aAim.x * 0.34, -0.94, aAim.y * 0.34), e))) * smoothstep(2.0, 24.0, far) * exp(-far / 1100.0) * min(1.0, 1.1 * px / r);
          vCore = max(0.14 * px, 0.9) / r; vP = position.xy; c.xy += position.xy * r / px;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */ `varying vec2 vP; varying float vK, vCore;
        void main() { float d = dot(vP, vP); if (d > 1.0) discard; float rim = 1.0 - sqrt(d); gl_FragColor = vec4(vec3(1.0, 0.985, 0.95) * vK * (2.6 * exp(-d / (vCore * vCore)) + 0.2 * rim * rim), 0.0); }`,
    }));
    glare.frustumCulled = false; glare.renderOrder = 3;
    glare.onBeforeRender = () => { (glare.material as THREE.ShaderMaterial).uniformsNeedUpdate = true; };
    arch.add(glare);
    return (k: number) => { glare.visible = k === 1; face.color.copy(k ? faceOn : faceOff); };
  }

  // Marshals' light panels on the walls, LED screens of our own outside the big corners, distance boards before the braking zones
  function buildBoards() {
    const LEDS = [["SLIPSTREAM", "#c8102e", "#ffffff"], ["NIGHT FLIGHT", "#0a1b4d", "#7fd4ff"], ["PIT WALL", "#00614f", "#e9fff4"]], tex = keep(makeCanvasTex(1024, 1024, (ctx) => {
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      LEDS.forEach(([text, bg, ink], i) => {
        ctx.fillStyle = bg; ctx.fillRect(0, i * 280, 1024, 280); ctx.fillStyle = ink; ctx.globalAlpha = 0.14;
        for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.moveTo(k * 190 - 160, i * 280 + 280); ctx.lineTo(k * 190 - 60, i * 280); ctx.lineTo(k * 190 + 10, i * 280); ctx.lineTo(k * 190 - 90, i * 280 + 280); ctx.fill(); }
        ctx.globalAlpha = 1; ctx.font = "italic 900 142px Arial, sans-serif"; ctx.fillText(text, 512, i * 280 + 148, 940);
      });
      ["#00d84a", "#ffb400"].forEach((c, i) => { ctx.fillStyle = "#050605"; ctx.fillRect(i * 204, 840, 204, 184); ctx.fillStyle = c; for (let x = 0; x < 18; x++) for (let y = 0; y < 14; y++) { ctx.beginPath(); ctx.arc(i * 204 + 11 + x * 10.7, 858 + y * 11.4, 4.9, 0, 7); ctx.fill(); } });
      ["150", "100", "50"].forEach((t, i) => { const x = 410 + i * 204; ctx.fillStyle = "#f4f2ea"; ctx.fillRect(x, 840, 204, 184); ctx.fillStyle = "#111417"; ctx.fillRect(x, 840, 204, 14); ctx.fillRect(x, 1010, 204, 14); ctx.font = "900 112px Arial, sans-serif"; ctx.fillText(t, x + 102, 938, 188); });
    }));
    const glow: THREE.BufferGeometry[] = [], signs: THREE.BufferGeometry[] = [], frame: THREE.BufferGeometry[] = [];
    const sheet = (list: THREE.BufferGeometry[], m: THREE.Matrix4, w: number, h: number, y: number, [u0, u1, v0, v1]: number[]) => {
      const g = new THREE.PlaneGeometry(w, h).translate(0, y, 0.02), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
      list.push(g.applyMatrix4(m)); frame.push(makeBox(w + 0.12, h + 0.12, 0.12, 0, y, -0.07).applyMatrix4(m));
    };
    const cell = (k: number) => [(k * 204 + 4 + (k > 1 ? 2 : 0)) / 1024, (k * 204 + 200 + (k > 1 ? 2 : 0)) / 1024, 4 / 1024, 180 / 1024], index = (s: number) => Math.floor((((s / fine.totalLengthM) % 1) + 1) % 1 * n);
    /** On top of the wall, looking at the cars that come. */
    const onWall = (s: number, side: 0 | 1) => {
      const i = index(s), f = frames[i], off = (sides[side].wall[i] + 0.22) * (side ? 1 : -1);
      return sides[side].gap[i] || sides[side].pit[i] > 0.05 ? null : facing(f.pos[0] + f.right[0] * off, f.pos[1], f.pos[2] + f.right[2] * off, -f.tangent[0], -f.tangent[2]);
    };
    const post = (m: THREE.Matrix4, h: number, w = 0.07) => frame.push(makeBox(w, h, w, 0, h / 2, -0.16).applyMatrix4(m));
    for (let k = 0; k * 260 + 150 < fine.totalLengthM; k++) {
      const s = k * 260 + 150, m = onWall(s, k & 1 ? 1 : 0) ?? onWall(s, k & 1 ? 0 : 1);
      if (m) { sheet(glow, m, 1.05, 0.72, 2.45, cell(k % 7 === 4 ? 1 : 0)); post(m, 2.2); }
    }
    // Braking zones: a real bend after at least 170 m without one
    let bend = -1e9, shown = 0;
    for (let k = 0; k < n * 2; k++) {
      const f = frames[k % n], s = f.sMeters + (k < n ? 0 : fine.totalLengthM), c = Math.abs(f.curvature);
      if (c > 0.011 && s - bend > 170 && k >= n) {
        const outer = f.curvature > 0 ? 1 : 0;
        [150, 100, 50].forEach((d, i) => { const m = onWall(s - d, outer); if (m && d + 20 < s - bend) { sheet(signs, m, 1.0, 0.86, 1.95, cell(2 + i)); post(m, 1.6); } });
        // The screen stands behind the outer wall, square to the straight
        const a = frames[index(s - 45)], face = [-a.tangent[0], -a.tangent[2]];
        for (const [ahead, back] of [[24, 6], [34, 7], [14, 7], [44, 9], [30, 13]]) {
          const i = index(s + ahead), g = frames[i], off = (sides[outer].wall[i] + back) * (outer ? 1 : -1), x = g.pos[0] + g.right[0] * off, z = g.pos[2] + g.right[2] * off, h = ground(x, z).h;
          if ([-4, 0, 4].some((e) => !kit.clear(x - face[1] * e, z + face[0] * e, 3, 9)) || Math.abs(h - g.pos[1]) > 2) continue;
          const m = facing(x, h - 0.2, z, face[0], face[1]), v = 1 - ((shown % 3) * 280) / 1024;
          sheet(glow, m, 8, 2.2, 6.2, [0, 1, v - 279 / 1024, v]); kit.claim(x, z, 5); shown++;
          for (const e of [-3.2, 3.2]) frame.push(makeBox(0.2, 7.2, 0.2, e, 3.6, -0.22).applyMatrix4(m), bar(v3(e, 4.6, -0.3), v3(e, 0, -2), 0.05, 0.05, 4).applyMatrix4(m));
          break;
        }
      }
      if (c > 0.006) bend = s;
    }
    const lamp = new THREE.MeshBasicMaterial({ map: tex }), led = new THREE.Mesh(mergeGeometries(glow), lamp);
    led.frustumCulled = false; led.renderOrder = -200;
    group.add(led);
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b2e32, roughness: 0.6, metalness: 0.3 });
    arch.add(new THREE.Mesh(mergeGeometries(signs), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })), new THREE.Mesh(mergeGeometries(frame), steel));
    return { led, night: (k: number) => { lamp.color.setScalar(k === 1 ? 1.25 : 0.8); } };
  }

  // Night lights mirrored in the bay as long streaks
  function buildReflections() {
    const uNight = { value: 0 }, quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry(), tint = new THREE.Color();
    geo.index = quad.index; geo.setAttribute("position", quad.attributes.position); geo.instanceCount = lights.length;
    geo.setAttribute("aLight", new THREE.InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => [l.p.x, l.p.y, l.p.z, l.size])), 4));
    geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(lights.flatMap((l) => tint.set(l.color).toArray())), 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uNight, uTime: kit.uTime, uSea: { value: seaY + 0.06 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aLight; attribute vec3 aTint; uniform float uSea; varying vec2 vQ; varying vec3 vTint; varying float vSeed;
        void main() {
          // Where the eye sees the lamp in still water; waves smear that point along the line of sight
          vec3 cam = cameraPosition; float up = max(0.1, cam.y - uSea), high = max(0.1, aLight.y - uSea);
          vec2 to = aLight.xz - cam.xz; float dist = max(1.0, length(to)); vec2 dir = to / dist, side = vec2(-dir.y, dir.x);
          float len = dist * mix(0.1, 0.5, smoothstep(0.35, 0.02, up / dist)) * (0.5 + 0.5 * smoothstep(0.0, 60.0, high));
          // Narrower the nearer it lies, as in perspective
          vec2 p = cam.xz + to * up / (up + high) + dir * position.y * len + side * position.x * aLight.w * 2.6 * up / (up + high);
          vQ = position.xy * 2.0; vTint = aTint / (1.0 + 0.45 * aLight.w); vSeed = fract(aLight.x * 0.137 + aLight.z * 0.071) * 90.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uSea, p.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform float uNight, uTime; varying vec2 vQ; varying vec3 vTint; varying float vSeed; ${GLSL_NOISE}
        void main() {
          // Waves break the streak into flat glints that wander sideways
          float y = vQ.y * 26.0 + vSeed, x = vQ.x + (vnoise(vec2(y * 0.8, uTime * 0.7)) - 0.5) * 0.9;
          float body = exp(-x * x * 5.0) * pow(max(0.0, 1.0 - vQ.y * vQ.y), 1.5);
          float rip = smoothstep(0.3, 0.75, vnoise(vec2(x * 1.5 + vSeed, y * 1.6 - uTime * 1.3)));
          gl_FragColor = vec4(vTint * body * rip * 0.8 * smoothstep(0.3, 1.0, uNight), 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 2;
    // The bay itself goes nearly black at night, so the streaks carry it
    const bay = (group.getObjectByName("Water") as THREE.Mesh).material as THREE.MeshStandardMaterial, day = bay.color.clone(), shine = bay.envMapIntensity;
    arch.add(mesh);
    return (k: number) => { uNight.value = k; mesh.visible = k > 0; bay.color.copy(day).multiplyScalar(k === 1 ? 0.4 : 1); bay.envMapIntensity = shine * (k === 1 ? 0.4 : 1); };
  }
}
