import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

// ============================================================================
// Public Interfaces
// ============================================================================

export interface F1CarUpdateParams {
  pos: [number, number, number];
  tangent: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  speedKph: number;
  throttle: number;
  brake: number;
  drs: boolean;
  steerAngle: number; // radians
  lateralG: number;
  longitudinalG: number;
  dt: number;
}

export interface F1CarVisual {
  group: THREE.Group;
  trailMesh: THREE.Mesh;
  sparksPoints: THREE.Points;
  smokeMesh: THREE.Mesh;
  marksMesh: THREE.Mesh;
  update: (params: F1CarUpdateParams) => void;
  resetTrail: () => void;
  setVisible: (v: boolean) => void;
  setShowTrail: (v: boolean) => void;
  /** Paints the car for a driver; the compound colours the tyre sidewall. */
  setLivery: (teamColorHex: string, compound: string | null, driverNumber?: string | null) => void;
  dispose: () => void;
}

/** See-through rival: one low-poly mesh, no moving parts, no shadow. */
export interface GhostCarVisual {
  group: THREE.Group;
  /** `opacity` 0..1 lets the caller thin the ghost out near the selected car. */
  update: (params: Pick<F1CarUpdateParams, "pos" | "tangent" | "up"> & { opacity: number }) => void;
  dispose: () => void;
}

export interface CreateRealF1CarOptions {
  seasonYear: number;
  teamColorHex: string;
}

// ============================================================================
// Constants & Helpers
// ============================================================================

const MODEL_URL_2026 = "/models/f226.glb";
const MODEL_URL_2022 = "/models/f222.glb";
const TWO_PI = Math.PI * 2;
const KPH_TO_MPS = 1 / 3.6;
const GRAVITY = 9.81;
const SUSPENSION_PIVOT_Y = 0.26;
// Braking dive is a damped spring, so a hard stop overshoots and rings back (omega rad/s, zeta damping ratio).
const BRAKE_SPRING_W = 8.5, BRAKE_SPRING_ZETA = 0.25;
const BRAKE_HEAVE_M = 0.0035; // body drop per 1 g of braking
const CARBON_TILES_PER_M = 8.0;

const WHEEL_DEFS = [
  { name: "front-left-wheel", isFront: true },
  { name: "front-right-wheel", isFront: true },
  { name: "rear-left-wheel", isFront: false },
  { name: "rear-right-wheel", isFront: false },
] as const;

const PRIMARY_MATS = new Set(["BodyLivery", "FrontWingLivery", "RearWingLivery", "AeroLivery", "livery-pearl"]);
const ENDPLATE_MATS = new Set(["FrontEndplateLivery", "RearEndplateLivery"]);
const TYRE_MATS = new Set(["Tyre", "livery-tyre"]);
const METAL_MATS = new Set(["Cover", "Metal", "showroom-Cover", "showroom-Metal"]);
const SCREEN_MATS = new Set(["Screen"]);
const RAINLIGHT_MATS = new Set(["Redlight", "showroom-Redlight"]);

const ENDPLATE_TINT = new THREE.Color("#141821");

const TRAIL_BRAKE_COLOR = new THREE.Color("#ef4444");
const TRAIL_THROTTLE_COLOR = new THREE.Color("#34d399");
const TRAIL_COAST_COLOR = new THREE.Color("#fbbf24");

/** Colour for a racing-line ribbon vertex from pedal telemetry: braking red, full-throttle emerald, else coasting amber. */
export function racingLineColor(throttle: number, brake: number): THREE.Color {
  if (brake > 15) return TRAIL_BRAKE_COLOR;
  if (throttle > 60) return TRAIL_THROTTLE_COLOR;
  return TRAIL_COAST_COLOR;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const damp = (cur: number, target: number, lambda: number, dt: number): number =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));
/** One semi-implicit Euler step of a damped spring pulled toward `target`; stable while omega * dt < 2. */
export interface Spring { x: number; v: number }
export const stepSpring = (s: Spring, target: number, omega: number, zeta: number, dt: number): void => {
  s.v += (omega * omega * (target - s.x) - 2 * zeta * omega * s.v) * dt;
  s.x += s.v * dt;
};

/** Tyre smoke strength 0..1 from hard braking or a slide; 0 below the thresholds. */
export const smokeStrength = (brake: number, lateralG: number, speedKph: number): number => {
  if (speedKph < 50) return 0;
  const b = clamp((brake - 55) / 35, 0, 1), s = clamp((Math.abs(lateralG) - 2.4) / 1.6, 0, 1);
  return Math.max(b, s);
};
/** Puff opacity: fades in quickly, out over its life; 0 at spawn and at death. */
export const smokeAlpha = (age: number, life: number, strength: number): number => {
  const t = age / life;
  return t <= 0 || t >= 1 ? 0 : clamp(age / 0.12, 0, 1) * (1 - t) * (1 - t) * 0.42 * strength;
};
/** Puff diameter in metres: grows over its life. */
export const smokeSize = (age: number, life: number): number => 0.9 + 2.4 * clamp(age / life, 0, 1);

/** Rear tyres leave a mark at speed when sliding or braking hard. */
export const tyreMarkOn = (brake: number, lateralG: number, speedKph: number): boolean =>
  speedKph >= 60 && (Math.abs(lateralG) >= 1.6 || brake >= 70);
/** Mark opacity: full when laid, fading to 0 over its life. */
export const tyreMarkAlpha = (age: number, life: number): number => (age >= life ? 0 : 0.6 * Math.pow(1 - age / life, 1.5));
const getModelUrl = (year: number): string => (year >= 2026 ? MODEL_URL_2026 : MODEL_URL_2022);
const isCarbonName = (name: string): boolean =>
  name.startsWith("Carbon") || name === "livery-satin" || name === "material_0";

function normalizeTeamColor(hex: string): THREE.Color {
  try {
    const clean = hex?.trim();
    if (clean && clean.length >= 4) return new THREE.Color(clean.startsWith("#") ? clean : `#${clean}`);
  } catch { /* fallback below */ }
  return new THREE.Color("#0ea5e9");
}

/** Number plate: dark panel, light digits, a border in the livery's accent colour. Canvas is 208x256, the tail's proportions. No number, no plate. */
function drawCarNumber(ctx: CanvasRenderingContext2D, text: string | null, trim: string): void {
  ctx.clearRect(0, 0, 208, 256);
  if (!text) return;
  ctx.fillStyle = trim; ctx.fillRect(4, 4, 200, 248);
  ctx.fillStyle = "#0b0f1a"; ctx.fillRect(16, 16, 176, 224);
  ctx.fillStyle = "#f4f5f7"; ctx.font = "italic 900 110px 'Arial Black', Impact, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, 104, 128);
}

// ============================================================================
// Shared Cached Procedural Textures (Never Disposed Per Car)
// ============================================================================

let sharedCarbonTex: THREE.CanvasTexture | null | undefined;
let sharedSlipstreamTex: THREE.CanvasTexture | null | undefined;
let sharedSparkTex: THREE.CanvasTexture | null | undefined;
let sharedSmokeTex: THREE.CanvasTexture | null | undefined;
let sharedContactTex: THREE.CanvasTexture | null | undefined;

function buildCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  configure?: (tex: THREE.CanvasTexture) => void,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  configure?.(tex);
  tex.needsUpdate = true;
  return tex;
}

function getCarbonWeaveTexture(): THREE.CanvasTexture | null {
  if (sharedCarbonTex !== undefined) return sharedCarbonTex;
  return (sharedCarbonTex = buildCanvasTexture(
    128,
    128,
    (ctx) => {
      // High-contrast neutral 2x2 diagonal twill weave (multiplied by #181c26 satin tint)
      ctx.fillStyle = "#5c6474";
      ctx.fillRect(0, 0, 128, 128);
      for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
          const x = col * 8, y = row * 8, warp = ((col + row) & 3) < 2;
          const g = warp ? ctx.createLinearGradient(x, y, x + 8, y) : ctx.createLinearGradient(x, y, x, y + 8);
          g.addColorStop(0, warp ? "#7c8598" : "#505868");
          g.addColorStop(0.5, warp ? "#e6ecfa" : "#9da8bc");
          g.addColorStop(1, warp ? "#687082" : "#464d5c");
          ctx.fillStyle = g;
          ctx.fillRect(x, y, 8, 8);
          ctx.strokeStyle = "rgba(18, 22, 30, 0.45)";
          ctx.lineWidth = 0.75;
          ctx.strokeRect(x + 0.35, y + 0.35, 7.3, 7.3);
        }
      }
    },
    (tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      tex.colorSpace = THREE.SRGBColorSpace;
    },
  ));
}

function getSlipstreamTexture(): THREE.CanvasTexture | null {
  if (sharedSlipstreamTex !== undefined) return sharedSlipstreamTex;
  return (sharedSlipstreamTex = buildCanvasTexture(
    128,
    64,
    (ctx) => {
      const img = ctx.createImageData(128, 64);
      const d = img.data;
      for (let y = 0; y < 64; y++) {
        const across = Math.pow(Math.sin((Math.PI * (y + 0.5)) / 64), 1.45);
        for (let x = 0; x < 128; x++) {
          const u = x / 127;
          const alpha = clamp(u / 0.06, 0, 1) * Math.pow(1 - u, 1.85) * across;
          const i = (y * 128 + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = 255;
          d[i + 3] = Math.round(clamp(alpha, 0, 1) * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    (tex) => {
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    },
  ));
}

/** Soft dark patch under the floor and the four tyres; the sun's shadow alone leaves the car floating. */
function getContactTexture(): THREE.CanvasTexture | null {
  if (sharedContactTex !== undefined) return sharedContactTex;
  return (sharedContactTex = buildCanvasTexture(128, 256, (ctx) => {
    ctx.filter = "blur(9px)";
    ctx.fillStyle = "rgba(0,0,0,.85)";
    ctx.fillRect(38, 44, 52, 168);
    for (const x of [16, 90]) { ctx.fillRect(x, 34, 22, 36); ctx.fillRect(x, 176, 22, 40); }
  }));
}

function getSmokeTexture(): THREE.CanvasTexture | null {
  if (sharedSmokeTex !== undefined) return sharedSmokeTex;
  return (sharedSmokeTex = buildCanvasTexture(64, 64, (ctx) => {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 0.9)");
    grad.addColorStop(0.45, "rgba(255, 255, 255, 0.4)");
    grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }));
}

function getSparkTexture(): THREE.CanvasTexture | null {
  if (sharedSparkTex !== undefined) return sharedSparkTex;
  return (sharedSparkTex = buildCanvasTexture(64, 64, (ctx) => {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0.0, "rgba(255, 245, 210, 1.0)");
    grad.addColorStop(0.35, "rgba(255, 184, 64, 0.85)");
    grad.addColorStop(0.75, "rgba(255, 112, 24, 0.22)");
    grad.addColorStop(1.0, "rgba(255, 80, 10, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }));
}

// ============================================================================
// Cached GLB Fetch & Parsed Base Scene (Shared BufferGeometries)
// ============================================================================

interface CachedBaseModel {
  scene: THREE.Group;
  minY: number;
  rearX: number;
  is2026: boolean;
}

const bufferCache = new Map<string, Promise<ArrayBuffer>>();
const baseModelCache = new Map<string, Promise<CachedBaseModel>>();

function fetchModelBuffer(url: string): Promise<ArrayBuffer> {
  const existing = bufferCache.get(url);
  if (existing) return existing;
  const promise = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Failed to fetch F1 model ${url} (${res.status})`);
    return res.arrayBuffer();
  });
  promise.catch(() => bufferCache.delete(url));
  bufferCache.set(url, promise);
  return promise;
}

/** Generates uniform car-space box UVs once on cached carbon meshes missing TEXCOORD_0. */
function ensureCarbonModelSpaceUVs(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const vPos = new THREE.Vector3(), vNorm = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matName = Array.isArray(obj.material) ? obj.material[0]?.name ?? "" : obj.material?.name ?? "";
    const geo = obj.geometry;
    if (!isCarbonName(matName) || !geo || geo.attributes.uv || !geo.attributes.position) return;
    const pos = geo.attributes.position, norm = geo.attributes.normal;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      vPos.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(obj.matrixWorld);
      if (norm) vNorm.set(norm.getX(i), norm.getY(i), norm.getZ(i)).transformDirection(obj.matrixWorld);
      else vNorm.set(0, 1, 0);
      const ax = Math.abs(vNorm.x), ay = Math.abs(vNorm.y), az = Math.abs(vNorm.z);
      uvs[i * 2] = (ay >= ax && ay >= az ? vPos.x : az >= ax ? vPos.x : vPos.z) * CARBON_TILES_PER_M;
      uvs[i * 2 + 1] = (ay >= ax && ay >= az ? vPos.z : vPos.y) * CARBON_TILES_PER_M;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  });
}

function loadCachedBaseModel(url: string): Promise<CachedBaseModel> {
  const existing = baseModelCache.get(url);
  if (existing) return existing;
  const promise = (async (): Promise<CachedBaseModel> => {
    const [buf] = await Promise.all([fetchModelBuffer(url), MeshoptDecoder.ready]);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf.slice(0), "");
    const scene = gltf.scene;
    ensureCarbonModelSpaceUVs(scene);
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(scene);
    return {
      scene,
      minY: Number.isFinite(bounds.min.y) ? bounds.min.y : 0,
      rearX: Number.isFinite(bounds.max.x) ? bounds.max.x : 2.45,
      is2026: url === MODEL_URL_2026,
    };
  })();
  promise.catch(() => baseModelCache.delete(url));
  baseModelCache.set(url, promise);
  return promise;
}

export function preloadF1CarModels(seasonYear: number): void {
  if (typeof fetch === "undefined") return;
  const url = getModelUrl(seasonYear);
  void fetchModelBuffer(url).catch(() => {});
  void loadCachedBaseModel(url).catch(() => {});
}

// ============================================================================
// Per-Team PBR Materials, Wheel / DRS Rigging & Fallback Silhouette
// ============================================================================

/** Invented two-tone paint: no team's real livery, but the car stops looking like one moulded piece of plastic. */
interface LiveryUniforms { uWorldToCar: { value: THREE.Matrix4 }; uAccent: { value: THREE.Color }; [key: string]: THREE.IUniform }

function paintLivery(material: THREE.Material, uniforms: LiveryUniforms): void {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uWorldToCar; varying vec3 vCar;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCar = (uWorldToCar * modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uAccent; uniform sampler2D uNumTex; const vec3 uHalo = vec3(-1.25, 0.12, 0.7); varying vec3 vCar;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        // Car space in metres: x runs nose (-) to tail (+), y up, z across
        float sweep = vCar.y - (0.34 + 0.13 * smoothstep(-0.9, 1.6, vCar.x) - 0.16 * smoothstep(-1.0, -2.6, vCar.x));
        float edge = max(fwidth(sweep), 0.002);
        float lower = 1.0 - smoothstep(-edge, edge, sweep);
        float pin = smoothstep(-edge, edge, sweep) * (1.0 - smoothstep(0.022 - edge, 0.022 + edge, sweep));
        float spine = (1.0 - smoothstep(0.05 - edge, 0.05 + edge, abs(vCar.z))) * step(0.62, vCar.y) * step(-0.1, vCar.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.014, 0.018), lower);
        diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, max(pin, spine));
        // Racing number on the tail face, the one part the default chase camera sees square-on; a box decal, no extra mesh
        vec2 tailUv = vec2((0.2 - vCar.z) / 0.4, (vCar.y - 0.2) / 0.52);
        float onTail = step(1.1, vCar.x) * step(0.0, tailUv.x) * step(tailUv.x, 1.0) * step(0.0, tailUv.y) * step(tailUv.y, 1.0);
        vec4 num = texture2D(uNumTex, tailUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, num.rgb, onTail * num.a);
        // The halo and the cockpit rim stay carbon, as on the real cars
        float halo = step(uHalo.x, vCar.x) * step(vCar.x, uHalo.y) * smoothstep(uHalo.z, uHalo.z + 0.01, vCar.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.013, 0.015), halo);`);
  };
  material.customProgramCacheKey = () => "f1-livery";
}

const COMPOUND_COLORS: Record<string, string> = { SOFT: "#e3202b", MEDIUM: "#f2c414", HARD: "#e9ebee", INTERMEDIATE: "#2fa84a", WET: "#1f6fd0" };

interface TeamMaterialKit {
  primary: THREE.MeshPhysicalMaterial;
  endplate: THREE.MeshPhysicalMaterial;
  carbon: THREE.MeshPhysicalMaterial;
  tyre: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshPhysicalMaterial;
  screen: THREE.MeshPhysicalMaterial;
  rainLight: THREE.MeshStandardMaterial;
  all: THREE.Material[];
}

interface WheelRig {
  steerPivot: THREE.Group | null;
  spinPivot: THREE.Group;
  radius: number;
  outerZ: number; // tyre's outer face, from the wheel centre
}

function createTeamMaterials(teamColor: THREE.Color): TeamMaterialKit {
  const carbonTex = getCarbonWeaveTexture();
  const primary = new THREE.MeshPhysicalMaterial({
    color: teamColor.clone(), metalness: 0.16, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.05,
  });
  const endplate = new THREE.MeshPhysicalMaterial({
    color: teamColor.clone().lerp(ENDPLATE_TINT, 0.56),
    metalness: 0.22, roughness: 0.28, clearcoat: 0.85, clearcoatRoughness: 0.1,
  });
  const carbon = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#181c26"), map: carbonTex, bumpMap: carbonTex, bumpScale: 0.003,
    roughness: 0.48, metalness: 0.25, clearcoat: 0.3, clearcoatRoughness: 0.24,
  });
  const tyre = new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#111318"), roughness: 0.94, metalness: 0, clearcoat: 0 });
  const metal = new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#7b8494"), metalness: 0.78, roughness: 0.28 });
  const screen = new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#0b1120"), roughness: 0.08, metalness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.04 });
  const rainLight = new THREE.MeshStandardMaterial({ name: "RainLight", color: 0x330404, emissive: 0xff1a1a, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.1 });
  return { primary, endplate, carbon, tyre, metal, screen, rainLight, all: [primary, endplate, carbon, tyre, metal, screen, rainLight] };
}

function applyTeamMaterials(root: THREE.Object3D, mats: TeamMaterialKit): void {
  const pick = (name: string): THREE.Material => {
    if (PRIMARY_MATS.has(name)) return mats.primary;
    if (ENDPLATE_MATS.has(name)) return mats.endplate;
    if (TYRE_MATS.has(name)) return mats.tyre;
    if (METAL_MATS.has(name)) return mats.metal;
    if (SCREEN_MATS.has(name)) return mats.screen;
    if (RAINLIGHT_MATS.has(name)) return mats.rainLight;
    return mats.carbon;
  };
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = obj.receiveShadow = true;
    obj.material = Array.isArray(obj.material)
      ? obj.material.map((m) => pick(m?.name ?? ""))
      : pick(obj.material?.name ?? "");
  });
}

function rigWheelAssembly(root: THREE.Object3D, wheelName: string, isFront: boolean, tyreMat: THREE.Material): WheelRig | null {
  const wheelNode = root.getObjectByName(wheelName);
  if (!wheelNode || wheelNode.children.length === 0) return null;

  root.updateMatrixWorld(true);
  const invWheel = wheelNode.matrixWorld.clone().invert();
  const axleBox = new THREE.Box3(), tmpBox = new THREE.Box3();
  wheelNode.traverse((c) => {
    if (c instanceof THREE.Mesh && c.material === tyreMat) axleBox.union(tmpBox.setFromObject(c).applyMatrix4(invWheel));
  });
  if (axleBox.isEmpty()) axleBox.setFromObject(wheelNode).applyMatrix4(invWheel);
  if (axleBox.isEmpty()) return null;

  const center = axleBox.getCenter(new THREE.Vector3());
  const radius = Math.max(0.28, axleBox.getSize(new THREE.Vector3()).y * 0.5);
  const children = [...wheelNode.children];
  const steerPivot = isFront ? new THREE.Group() : null;
  const spinPivot = new THREE.Group();

  if (steerPivot) { steerPivot.position.copy(center); wheelNode.add(steerPivot); steerPivot.add(spinPivot); }
  else { spinPivot.position.copy(center); wheelNode.add(spinPivot); }

  const childCenter = new THREE.Vector3();
  for (const child of children) {
    tmpBox.setFromObject(child).applyMatrix4(invWheel).getCenter(childCenter);
    const coaxial = Math.hypot(childCenter.x - center.x, childCenter.y - center.y) < 0.03
      && Math.abs(childCenter.z) >= Math.abs(center.z) - 0.14;
    if (coaxial) { child.position.sub(center); spinPivot.add(child); }
    else if (steerPivot) { child.position.sub(center); steerPivot.add(child); }
  }
  const outerZ = Math.sign(center.z) * axleBox.getSize(new THREE.Vector3()).z * 0.5;
  return { steerPivot, spinPivot, radius, outerZ };
}

function rigDrsFlap(root: THREE.Object3D, is2026: boolean): THREE.Group | null {
  const rearWing = root.getObjectByName("rear-wing");
  const flap = rearWing?.getObjectByName(is2026 ? "Object_7" : "Object_22");
  if (!rearWing || !flap || flap.parent !== rearWing) return null;

  root.updateMatrixWorld(true);
  const flapBox = new THREE.Box3().setFromObject(flap).applyMatrix4(rearWing.matrixWorld.clone().invert());
  if (flapBox.isEmpty()) return null;

  const hinge = new THREE.Vector3(flapBox.max.x, flapBox.max.y, 0);
  const pivot = new THREE.Group();
  pivot.position.copy(hinge);
  rearWing.add(pivot);
  flap.position.sub(hinge);
  pivot.add(flap);
  return pivot;
}

/** Sleek low-poly tapered fallback F1 silhouette (-X forward, +Y up) if GLB fetch fails. */
function buildFallbackCarScene(mats: TeamMaterialKit, ownedGeos: THREE.BufferGeometry[]): THREE.Group {
  const track = <T extends THREE.BufferGeometry>(g: T): T => (ownedGeos.push(g), g);
  const scene = new THREE.Group();
  const parts: Array<[THREE.BufferGeometry, THREE.Material, number, number, number, number?]> = [
    [new THREE.BoxGeometry(4.4, 0.06, 1.48), mats.carbon, 0.1, 0.12, 0],
    [new THREE.BoxGeometry(2.1, 0.42, 0.62), mats.primary, 0.15, 0.38, 0],
    [new THREE.CylinderGeometry(0.08, 0.25, 1.85, 6).rotateZ(Math.PI / 2).scale(1, 0.58, 1), mats.primary, -1.82, 0.27, 0, 0.08],
    [new THREE.BoxGeometry(1.7, 0.3, 0.44), mats.primary, 0.25, 0.34, 0.52],
    [new THREE.BoxGeometry(1.7, 0.3, 0.44), mats.primary, 0.25, 0.34, -0.52],
    [new THREE.BoxGeometry(0.4, 0.04, 1.86), mats.endplate, -2.6, 0.14, 0],
    [new THREE.BoxGeometry(0.36, 0.05, 1.04), mats.endplate, 2.3, 0.84, 0],
    [new THREE.BoxGeometry(0.05, 0.14, 0.07), mats.rainLight, 2.4, 0.36, 0],
  ];
  for (const [geo, mat, x, y, z, rz = 0] of parts) {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z);
    m.rotation.z = rz;
    scene.add(m);
  }
  const tyreGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.36, 16).rotateX(Math.PI / 2));
  for (const [name, wx, wz] of [
    ["front-left-wheel", -1.7, 0.77], ["front-right-wheel", -1.7, -0.77],
    ["rear-left-wheel", 1.7, 0.74], ["rear-right-wheel", 1.7, -0.74],
  ] as const) {
    const wg = new THREE.Group();
    wg.name = name;
    const tyre = new THREE.Mesh(tyreGeo, mats.tyre);
    tyre.position.set(wx, 0.36, wz);
    wg.add(tyre);
    scene.add(wg);
  }
  return scene;
}

// ============================================================================
// Main Factory: Real 3D F1 Car + Slipstream Ribbon + Titanium Skid Sparks
// ============================================================================

interface SparkParticle {
  alive: boolean; age: number; life: number;
  px: number; py: number; pz: number;
  vx: number; vy: number; vz: number;
  floorY: number;
}

export async function createRealF1CarVisual(options: CreateRealF1CarOptions): Promise<F1CarVisual> {
  const teamColor = normalizeTeamColor(options.teamColorHex);
  const mats = createTeamMaterials(teamColor);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [...mats.all];

  let carScene: THREE.Group, minY = 0, rearX = 2.45, is2026 = options.seasonYear >= 2026;
  try {
    const base = await loadCachedBaseModel(getModelUrl(options.seasonYear));
    carScene = base.scene.clone(true);
    minY = base.minY;
    rearX = base.rearX;
    is2026 = base.is2026;
    applyTeamMaterials(carScene, mats);
  } catch {
    carScene = buildFallbackCarScene(mats, ownedGeos);
  }

  const wheels = WHEEL_DEFS.map((d) => rigWheelAssembly(carScene, d.name, d.isFront, mats.tyre))
    .filter((w): w is WheelRig => w !== null);
  const drsPivot = rigDrsFlap(carScene, is2026);

  // One small canvas per car, redrawn only when the driver changes (never per frame)
  const numTex = buildCanvasTexture(208, 256, () => {}, (tex) => { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; });
  const livery: LiveryUniforms = {
    uWorldToCar: { value: new THREE.Matrix4() }, uAccent: { value: new THREE.Color(0xffffff) }, uNumTex: { value: numTex },
  };
  paintLivery(mats.primary, livery);
  const bandMat = new THREE.MeshStandardMaterial({ color: COMPOUND_COLORS.SOFT, roughness: 0.8, side: THREE.DoubleSide });
  ownedMats.push(bandMat);
  for (const w of wheels) {
    // Two arcs, like the real sidewall print: the gaps make the wheel visibly turn
    for (const start of [0.35, 0.35 + Math.PI]) {
      const band = new THREE.Mesh(new THREE.RingGeometry(w.radius * 0.76, w.radius * 0.84, 28, 1, start, Math.PI - 0.7), bandMat);
      ownedGeos.push(band.geometry);
      band.position.z = w.outerZ * 1.01;
      w.spinPivot.add(band);
    }
  }

  // Root car group (+Z forward, +Y up, +X left, tyres resting precisely at y = 0)
  const group = new THREE.Group();
  group.name = "RealF1Car";

  const chassisPivot = new THREE.Group();
  chassisPivot.position.set(0, SUSPENSION_PIVOT_Y, 0);
  group.add(chassisPivot);

  const modelMount = new THREE.Group();
  modelMount.rotation.y = Math.PI / 2;
  modelMount.position.set(0, -SUSPENSION_PIVOT_Y - minY, 0);
  modelMount.add(carScene);
  chassisPivot.add(modelMount);

  const contactMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: getContactTexture(), transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 6.6).rotateX(-Math.PI / 2), contactMat);
  contact.position.y = 0.015;
  contact.renderOrder = 1;
  ownedGeos.push(contact.geometry);
  ownedMats.push(contactMat);
  group.add(contact);

  // Steering wheel display; the model only has a blank panel there
  const dashTex = buildCanvasTexture(160, 72, () => {}, (tex) => { tex.colorSpace = THREE.SRGBColorSpace; });
  const dash = dashTex && new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.04).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false }));
  if (dash) {
    dash.position.set(is2026 ? -0.641 : -0.705, 0.6615, 0);
    carScene.add(dash);
    ownedGeos.push(dash.geometry);
    ownedMats.push(dash.material);
  }
  let dashSpeed = 0, dashDrawn = -1, dashAtMs = 0;
  const drawDash = (): void => {
    const ctx = (dashTex?.image as HTMLCanvasElement | undefined)?.getContext("2d"), nowMs = performance.now(), speed = dashSpeed;
    if (!dashTex || !ctx || speed === dashDrawn || nowMs - dashAtMs < 100) return;
    dashDrawn = speed; dashAtMs = nowMs;
    ctx.fillStyle = "#05080c"; ctx.fillRect(0, 0, 160, 72);
    for (let i = 0; i < 12; i++) { ctx.fillStyle = i * 29 < speed ? (i < 5 ? "#25d366" : i < 9 ? "#ff3b30" : "#4c7dff") : "#1b222b"; ctx.fillRect(5 + i * 12.7, 5, 9, 8); }
    ctx.fillStyle = "#f3f6f9"; ctx.textAlign = "center"; ctx.font = "700 44px Arial, sans-serif"; ctx.fillText(String(speed), 80, 58);
    dashTex.needsUpdate = true;
  };

  // A texture upload every frame costs visible stutter, so only the driver's own view pays for it
  const dashAt = new THREE.Vector3();
  if (dash) dash.onBeforeRender = (_r, _s, camera) => { if (dashAt.setFromMatrixPosition(dash.matrixWorld).distanceTo(camera.position) < 1.1) drawDash(); };

  // --- Thin Broadcast Slipstream Ribbon (0.22m wide, opacity <= 0.36) ---
  const TRAIL_SEGS = 28, TRAIL_PTS = TRAIL_SEGS + 1, TRAIL_HALF_W = 0.11;
  const TRAIL_MAX_OPACITY = 0.34;
  const trailPos = new Float32Array(TRAIL_PTS * 6), trailCol = new Float32Array(TRAIL_PTS * 6), trailUVs = new Float32Array(TRAIL_PTS * 4);
  const trailIdx: number[] = [];
  for (let i = 0; i < TRAIL_PTS; i++) {
    const u = i / TRAIL_SEGS;
    trailUVs[i * 4] = u; trailUVs[i * 4 + 1] = 0; trailUVs[i * 4 + 2] = u; trailUVs[i * 4 + 3] = 1;
    if (i < TRAIL_SEGS) { const a = i * 2; trailIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }

  const trailGeo = new THREE.BufferGeometry();
  const trailPosAttr = new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage);
  const trailColAttr = new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute("position", trailPosAttr);
  trailGeo.setAttribute("color", trailColAttr);
  trailGeo.setAttribute("uv", new THREE.BufferAttribute(trailUVs, 2));
  trailGeo.setIndex(trailIdx);
  ownedGeos.push(trailGeo);

  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, map: getSlipstreamTexture(), blending: THREE.NormalBlending,
    transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
  });
  ownedMats.push(trailMat);

  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.frustumCulled = false;
  trailMesh.name = "F1SlipstreamTrail";
  const trailHistory: Array<{ pos: THREE.Vector3; side: THREE.Vector3; r: number; g: number; b: number }> = [];
  let trailInit = false;

  // --- Subtle Titanium Skid Sparks (18 amber-gold particles at >275 kph) ---
  const SPARK_COUNT = 18;
  const sparkPos = new Float32Array(SPARK_COUNT * 3), sparkCol = new Float32Array(SPARK_COUNT * 3);
  const sparks: SparkParticle[] = Array.from({ length: SPARK_COUNT }, (_, i) => {
    sparkPos[i * 3 + 1] = -9999;
    return { alive: false, age: 0, life: 0.18, px: 0, py: -9999, pz: 0, vx: 0, vy: 0, vz: 0, floorY: 0 };
  });

  const sparksGeo = new THREE.BufferGeometry();
  const sparkPosAttr = new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage);
  const sparkColAttr = new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage);
  sparksGeo.setAttribute("position", sparkPosAttr);
  sparksGeo.setAttribute("color", sparkColAttr);
  ownedGeos.push(sparksGeo);

  const sparksMat = new THREE.PointsMaterial({
    size: 0.16, map: getSparkTexture(), vertexColors: true, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0.7, depthWrite: false, sizeAttenuation: true,
  });
  ownedMats.push(sparksMat);

  const sparksPoints = new THREE.Points(sparksGeo, sparksMat);
  sparksPoints.frustumCulled = false;
  sparksPoints.name = "F1TitaniumSparks";

  // --- Tyre smoke behind the rear wheels: 36 billboard puffs in one mesh (one draw call) ---
  const SMOKE_COUNT = 36, SMOKE_VERTS = SMOKE_COUNT * 6;
  const smokeCorner = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const smokePos = new Float32Array(SMOKE_VERTS * 3), smokeUv = new Float32Array(SMOKE_VERTS * 2);
  const smokeCenter = new Float32Array(SMOKE_VERTS * 3), smokeSizeArr = new Float32Array(SMOKE_VERTS), smokeAlphaArr = new Float32Array(SMOKE_VERTS);
  for (let i = 0; i < SMOKE_VERTS; i++) {
    const c = smokeCorner[i % 6];
    smokePos[i * 3] = c[0]; smokePos[i * 3 + 1] = c[1];
    smokeUv[i * 2] = c[0] + 0.5; smokeUv[i * 2 + 1] = c[1] + 0.5;
  }
  type Puff = { alive: boolean; age: number; life: number; strength: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number };
  const puffs: Puff[] = Array.from({ length: SMOKE_COUNT }, () => ({ alive: false, age: 0, life: 1, strength: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0 }));
  let smokeCursor = 0, smokeAccum = 0, smokeHadLive = false;

  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute("uv", new THREE.BufferAttribute(smokeUv, 2));
  const smokeCenterAttr = new THREE.BufferAttribute(smokeCenter, 3).setUsage(THREE.DynamicDrawUsage);
  const smokeSizeAttr = new THREE.BufferAttribute(smokeSizeArr, 1).setUsage(THREE.DynamicDrawUsage);
  const smokeAlphaAttr = new THREE.BufferAttribute(smokeAlphaArr, 1).setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute("center", smokeCenterAttr);
  smokeGeo.setAttribute("size", smokeSizeAttr);
  smokeGeo.setAttribute("alpha", smokeAlphaAttr);
  ownedGeos.push(smokeGeo);

  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: getSmokeTexture() }, color: { value: new THREE.Color(0.62, 0.64, 0.68) } },
    vertexShader: `
      attribute vec3 center; attribute float size; attribute float alpha;
      varying vec2 vUv; varying float vAlpha;
      void main() {
        vUv = uv; vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(center, 1.0);
        mv.xy += position.xy * size;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform vec3 color;
      varying vec2 vUv; varying float vAlpha;
      void main() {
        float a = texture2D(map, vUv).a * vAlpha;
        if (a < 0.003) discard;
        gl_FragColor = vec4(color, a);
      }`,
    transparent: true, depthWrite: false,
  });
  ownedMats.push(smokeMat);

  const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
  smokeMesh.frustumCulled = false;
  smokeMesh.name = "F1TyreSmoke";

  // --- Tyre marks: rear tyres lay dark ribbon segments on the road, 30 per second per side, each fading over 6 s ---
  const MARK_SEGS = 180, MARK_LIFE = 6, MARK_HALF_W = 0.17, MARK_STEP_S = 1 / 30;
  const MARK_VERTS = 2 * MARK_SEGS * 6;
  const markPos = new Float32Array(MARK_VERTS * 3), markCol = new Float32Array(MARK_VERTS * 4);
  for (let i = 0; i < MARK_VERTS; i++) { markCol[i * 4] = 0.05; markCol[i * 4 + 1] = 0.05; markCol[i * 4 + 2] = 0.055; }
  const markAge = new Float32Array(2 * MARK_SEGS).fill(-1); // -1 = empty slot
  const markCursor = [0, 0], markPrevOk = [false, false];
  const markPrevC = [new THREE.Vector3(), new THREE.Vector3()], markPrevL = [new THREE.Vector3(), new THREE.Vector3()];
  let markAccum = 0, markHadLive = false;
  const vMarkC = new THREE.Vector3();

  const markGeo = new THREE.BufferGeometry();
  const markPosAttr = new THREE.BufferAttribute(markPos, 3).setUsage(THREE.DynamicDrawUsage);
  const markColAttr = new THREE.BufferAttribute(markCol, 4).setUsage(THREE.DynamicDrawUsage);
  markGeo.setAttribute("position", markPosAttr);
  markGeo.setAttribute("color", markColAttr);
  ownedGeos.push(markGeo);
  const markMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  });
  ownedMats.push(markMat);
  const marksMesh = new THREE.Mesh(markGeo, markMat);
  marksMesh.frustumCulled = false;
  marksMesh.name = "F1TyreMarks";

  // --- Zero-GC Scratch Math & State ---
  const vPos = new THREE.Vector3(), vFwd = new THREE.Vector3(), vUp = new THREE.Vector3();
  const vLeft = new THREE.Vector3(), vOrthoUp = new THREE.Vector3();
  const vTail = new THREE.Vector3(), vSparkOrigin = new THREE.Vector3(), lastPos = new THREE.Vector3();
  const mBasis = new THREE.Matrix4(), qTarget = new THREE.Quaternion();
  const pitchSpring: Spring = { x: 0, v: 0 }, heaveSpring: Spring = { x: 0, v: 0 };
  let curRoll = 0, curSteer = 0, curDrs = 0, curBrakeGlow = 0;
  let sparkAccum = 0, sparkCursor = 0, carVisible = true, showTrail = true;

  const clearTrail = (): void => {
    trailHistory.length = 0; trailInit = false; trailPos.fill(0); trailCol.fill(0);
    trailPosAttr.needsUpdate = true; trailColAttr.needsUpdate = true; trailMat.opacity = 0;
  };
  const clearSparks = (): void => {
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparks[i].alive = false;
      sparkPos[i * 3] = sparkPos[i * 3 + 2] = 0; sparkPos[i * 3 + 1] = -9999;
      sparkCol[i * 3] = sparkCol[i * 3 + 1] = sparkCol[i * 3 + 2] = 0;
    }
    sparkPosAttr.needsUpdate = sparkColAttr.needsUpdate = true;
  };

  const clearSmoke = (): void => {
    for (const p of puffs) p.alive = false;
    smokeSizeArr.fill(0); smokeAlphaArr.fill(0);
    smokeSizeAttr.needsUpdate = smokeAlphaAttr.needsUpdate = true;
    smokeHadLive = false;
  };

  const clearMarks = (): void => {
    markAge.fill(-1); markPrevOk[0] = markPrevOk[1] = false;
    for (let i = 0; i < MARK_VERTS; i++) markCol[i * 4 + 3] = 0;
    markColAttr.needsUpdate = true;
    markHadLive = false;
  };

  const spawnSpark = (speedMps: number, lateralG: number): void => {
    const p = sparks[sparkCursor];
    sparkCursor = (sparkCursor + 1) % SPARK_COUNT;
    const jSide = (Math.random() - 0.5) * 0.36, jBack = (Math.random() - 0.5) * 0.18;
    const carry = speedMps * (0.28 + Math.random() * 0.22);
    const spray = (Math.random() - 0.5) * 2.6 - clamp(lateralG, -4, 4) * 0.35;
    const kick = 1.2 + Math.random() * 2.1;
    p.alive = true; p.age = 0; p.life = 0.12 + Math.random() * 0.14;
    p.px = vSparkOrigin.x + vLeft.x * jSide + vFwd.x * jBack;
    p.py = vSparkOrigin.y + vOrthoUp.y * (0.02 + Math.random() * 0.03);
    p.pz = vSparkOrigin.z + vLeft.z * jSide + vFwd.z * jBack;
    p.floorY = vPos.y + 0.02;
    p.vx = vFwd.x * carry + vLeft.x * spray + vOrthoUp.x * kick;
    p.vy = vFwd.y * carry + vLeft.y * spray + vOrthoUp.y * kick;
    p.vz = vFwd.z * carry + vLeft.z * spray + vOrthoUp.z * kick;
  };

  const updateTrail = (speedKph: number, throttle: number, brake: number): void => {
    const col = racingLineColor(throttle, brake);
    vTail.copy(vPos).addScaledVector(vFwd, -(rearX + 0.08)).addScaledVector(vOrthoUp, 0.42);
    if (!trailInit) {
      trailHistory.length = 0;
      for (let i = 0; i < TRAIL_PTS; i++) trailHistory.push({ pos: vTail.clone(), side: vLeft.clone(), r: col.r, g: col.g, b: col.b });
      trailInit = true;
    } else {
      const head = trailHistory[0], dist = head.pos.distanceTo(vTail);
      if (dist > 35) {
        for (let i = 0; i < TRAIL_PTS; i++) {
          trailHistory[i].pos.copy(vTail); trailHistory[i].side.copy(vLeft);
          trailHistory[i].r = col.r; trailHistory[i].g = col.g; trailHistory[i].b = col.b;
        }
      } else if (dist > 0.55) {
        const tail = trailHistory.pop()!;
        tail.pos.copy(vTail); tail.side.copy(vLeft);
        tail.r = col.r; tail.g = col.g; tail.b = col.b;
        trailHistory.unshift(tail);
      } else {
        head.pos.copy(vTail); head.side.copy(vLeft);
        head.r = col.r; head.g = col.g; head.b = col.b;
      }
    }
    trailMat.opacity = TRAIL_MAX_OPACITY * clamp((speedKph - 40) / 240, 0, 1);
    for (let i = 0; i < TRAIL_PTS; i++) {
      const s = trailHistory[i], hw = TRAIL_HALF_W * (1 - (i / TRAIL_SEGS) * 0.65);
      const sx = s.side.x * hw, sy = s.side.y * hw, sz = s.side.z * hw, idx = i * 6;
      trailPos[idx] = s.pos.x - sx; trailPos[idx + 1] = s.pos.y - sy; trailPos[idx + 2] = s.pos.z - sz;
      trailPos[idx + 3] = s.pos.x + sx; trailPos[idx + 4] = s.pos.y + sy; trailPos[idx + 5] = s.pos.z + sz;
      trailCol[idx] = s.r; trailCol[idx + 1] = s.g; trailCol[idx + 2] = s.b;
      trailCol[idx + 3] = s.r; trailCol[idx + 4] = s.g; trailCol[idx + 5] = s.b;
    }
    trailPosAttr.needsUpdate = true;
    trailColAttr.needsUpdate = true;
  };

  const update = (params: F1CarUpdateParams): void => {
    const dt = clamp(params.dt, 0, 0.05);
    vPos.set(params.pos[0], params.pos[1], params.pos[2]);
    vFwd.set(params.tangent[0], params.tangent[1], params.tangent[2]);
    if (vFwd.lengthSq() < 1e-8) vFwd.set(0, 0, 1); else vFwd.normalize();
    vUp.set(params.up[0], params.up[1], params.up[2]);
    if (vUp.lengthSq() < 1e-8) vUp.set(0, 1, 0); else vUp.normalize();
    vLeft.crossVectors(vUp, vFwd);
    if (vLeft.lengthSq() < 1e-6) {
      vLeft.set(-params.right[0], -params.right[1], -params.right[2]);
      if (vLeft.lengthSq() < 1e-6) vLeft.set(1, 0, 0);
    }
    vLeft.normalize();
    vOrthoUp.crossVectors(vFwd, vLeft).normalize();

    const jumped = trailInit && lastPos.distanceTo(vPos) > 35;
    lastPos.copy(vPos);
    group.position.copy(vPos);
    group.quaternion.copy(qTarget.setFromRotationMatrix(mBasis.makeBasis(vLeft, vOrthoUp, vFwd)));

    if (jumped) { pitchSpring.v = 0; heaveSpring.v = 0; }
    stepSpring(pitchSpring, clamp(-params.longitudinalG * 0.0085, -0.028, 0.042), BRAKE_SPRING_W, BRAKE_SPRING_ZETA, dt);
    stepSpring(heaveSpring, -clamp(-params.longitudinalG, 0, 5) * BRAKE_HEAVE_M, BRAKE_SPRING_W, BRAKE_SPRING_ZETA, dt);
    curRoll = damp(curRoll, clamp(params.lateralG * 0.008, -0.036, 0.036), 13, dt);
    chassisPivot.rotation.set(pitchSpring.x, 0, curRoll);
    chassisPivot.position.y = SUSPENSION_PIVOT_Y + heaveSpring.x;

    const speedMps = Math.max(0, params.speedKph * KPH_TO_MPS);
    curSteer = damp(curSteer, clamp(params.steerAngle, -0.48, 0.48), 18, dt);
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      w.spinPivot.rotation.z = (w.spinPivot.rotation.z + (speedMps / (w.radius || 0.36)) * dt) % TWO_PI;
      if (w.steerPivot) w.steerPivot.rotation.y = curSteer;
    }

    modelMount.updateWorldMatrix(true, false);
    livery.uWorldToCar.value.copy(modelMount.matrixWorld).invert();

    if (drsPivot) {
      curDrs = damp(curDrs, params.drs ? -0.34 : 0, 16, dt);
      drsPivot.rotation.z = curDrs;
    }
    const brakeTarget = params.brake > 12 ? clamp((params.brake - 12) / 68, 0, 1) : 0;
    curBrakeGlow = damp(curBrakeGlow, brakeTarget, 18, dt);
    mats.rainLight.emissiveIntensity = lerp(0.25, 1.6, curBrakeGlow);

    if (jumped) { clearSparks(); clearSmoke(); clearMarks(); }
    if (showTrail && carVisible) updateTrail(params.speedKph, params.throttle, params.brake);
    dashSpeed = Math.round(params.speedKph);

    vSparkOrigin.copy(vPos).addScaledVector(vFwd, -(rearX - 0.35)).addScaledVector(vOrthoUp, 0.05);
    if (carVisible && params.speedKph > 275 && dt > 0) {
      sparkAccum += (24 + clamp((params.speedKph - 275) / 75, 0, 1) * 42) * dt;
      while (sparkAccum >= 1) { sparkAccum -= 1; spawnSpark(speedMps, params.lateralG); }
    } else {
      sparkAccum = 0;
    }

    let dirty = false;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const p = sparks[i];
      if (!p.alive) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false; sparkPos[i * 3 + 1] = -9999;
        sparkCol[i * 3] = sparkCol[i * 3 + 1] = sparkCol[i * 3 + 2] = 0;
        continue;
      }
      p.vy -= GRAVITY * dt;
      const drag = Math.exp(-3.2 * dt);
      p.vx *= drag; p.vz *= drag;
      p.px += p.vx * dt; p.py += p.vy * dt; p.pz += p.vz * dt;
      if (p.py < p.floorY) { p.py = p.floorY; p.vy = Math.abs(p.vy) * 0.32; }
      const fade = 1 - p.age / p.life;
      sparkPos[i * 3] = p.px; sparkPos[i * 3 + 1] = p.py; sparkPos[i * 3 + 2] = p.pz;
      sparkCol[i * 3] = fade; sparkCol[i * 3 + 1] = lerp(0.42, 0.78, fade) * fade; sparkCol[i * 3 + 2] = 0.14 * fade * fade;
    }
    if (dirty) sparkPosAttr.needsUpdate = sparkColAttr.needsUpdate = true;

    // Smoke: emit from both rear tyres while braking hard or sliding, then drift up and back
    const strength = carVisible ? smokeStrength(params.brake, params.lateralG, params.speedKph) : 0;
    if (strength > 0 && dt > 0) {
      smokeAccum += (18 + 26 * strength) * dt;
      while (smokeAccum >= 1) {
        smokeAccum -= 1;
        const p = puffs[smokeCursor];
        smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
        const side = Math.random() < 0.5 ? -0.8 : 0.8, back = 0.5 + Math.random() * 1.5;
        p.alive = true; p.age = 0; p.life = 1.4 + Math.random() * 0.8; p.strength = strength;
        p.px = vPos.x - vFwd.x * (rearX - 0.55) + vOrthoUp.x * 0.18 + vLeft.x * side;
        p.py = vPos.y - vFwd.y * (rearX - 0.55) + vOrthoUp.y * 0.18 + vLeft.y * side;
        p.pz = vPos.z - vFwd.z * (rearX - 0.55) + vOrthoUp.z * 0.18 + vLeft.z * side;
        p.vx = -vFwd.x * back + vOrthoUp.x * (0.6 + Math.random() * 0.8) + vLeft.x * (Math.random() - 0.5) * 0.8;
        p.vy = -vFwd.y * back + vOrthoUp.y * (0.6 + Math.random() * 0.8) + vLeft.y * (Math.random() - 0.5) * 0.8;
        p.vz = -vFwd.z * back + vOrthoUp.z * (0.6 + Math.random() * 0.8) + vLeft.z * (Math.random() - 0.5) * 0.8;
      }
    } else {
      smokeAccum = 0;
    }
    let smokeLive = false;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const p = puffs[i];
      if (p.alive) {
        p.age += dt;
        if (p.age >= p.life) p.alive = false;
        else {
          const drag = Math.exp(-1.2 * dt);
          p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + 0.35 * dt;
          p.px += p.vx * dt; p.py += p.vy * dt; p.pz += p.vz * dt;
        }
      }
      const a = p.alive ? smokeAlpha(p.age, p.life, p.strength) : 0, sz = p.alive ? smokeSize(p.age, p.life) : 0;
      if (a > 0) smokeLive = true;
      for (let k = 0; k < 6; k++) {
        const v = i * 6 + k;
        smokeCenter[v * 3] = p.px; smokeCenter[v * 3 + 1] = p.py; smokeCenter[v * 3 + 2] = p.pz;
        smokeSizeArr[v] = sz; smokeAlphaArr[v] = a;
      }
    }
    if (smokeLive || smokeHadLive) {
      smokeCenterAttr.needsUpdate = smokeSizeAttr.needsUpdate = smokeAlphaAttr.needsUpdate = true;
      smokeHadLive = smokeLive;
    }

    // Tyre marks: sample the rear contact patches every 1/30 s; each side links to its previous sample
    let markPosDirty = false;
    markAccum += dt;
    if (carVisible && dt > 0 && markAccum >= MARK_STEP_S) {
      markAccum = 0;
      const on = tyreMarkOn(params.brake, params.lateralG, params.speedKph);
      for (let s = 0; s < 2; s++) {
        if (!on) { markPrevOk[s] = false; continue; }
        const side = s === 0 ? -0.8 : 0.8;
        const c = vMarkC.set(
          vPos.x - vFwd.x * (rearX - 0.55) + vLeft.x * side,
          vPos.y + 0.02,
          vPos.z - vFwd.z * (rearX - 0.55) + vLeft.z * side,
        );
        if (markPrevOk[s]) {
          const seg = s * MARK_SEGS + markCursor[s];
          markCursor[s] = (markCursor[s] + 1) % MARK_SEGS;
          const p0 = markPrevC[s], l0 = markPrevL[s], p1 = c, l1 = vLeft;
          const ax0 = p0.x - l0.x * MARK_HALF_W, ay0 = p0.y - l0.y * MARK_HALF_W, az0 = p0.z - l0.z * MARK_HALF_W;
          const bx0 = p0.x + l0.x * MARK_HALF_W, by0 = p0.y + l0.y * MARK_HALF_W, bz0 = p0.z + l0.z * MARK_HALF_W;
          const ax1 = p1.x - l1.x * MARK_HALF_W, ay1 = p1.y - l1.y * MARK_HALF_W, az1 = p1.z - l1.z * MARK_HALF_W;
          const bx1 = p1.x + l1.x * MARK_HALF_W, by1 = p1.y + l1.y * MARK_HALF_W, bz1 = p1.z + l1.z * MARK_HALF_W;
          // two triangles: a0 b0 a1, b0 b1 a1
          const v = seg * 6, o = v * 3;
          const tri = [ax0, ay0, az0, bx0, by0, bz0, ax1, ay1, az1, bx0, by0, bz0, bx1, by1, bz1, ax1, ay1, az1];
          for (let k = 0; k < 18; k++) markPos[o + k] = tri[k];
          markAge[seg] = 0;
          markPosDirty = true;
        }
        markPrevC[s].copy(c); markPrevL[s].copy(vLeft); markPrevOk[s] = true;
      }
    }

    let markLive = false;
    for (let i = 0; i < 2 * MARK_SEGS; i++) {
      if (markAge[i] >= 0) {
        markAge[i] += dt;
        if (markAge[i] >= MARK_LIFE) markAge[i] = -1;
      }
      const a = markAge[i] >= 0 ? tyreMarkAlpha(markAge[i], MARK_LIFE) : 0;
      if (a > 0) markLive = true;
      for (let k = 0; k < 6; k++) markCol[(i * 6 + k) * 4 + 3] = a;
    }
    if (markPosDirty) markPosAttr.needsUpdate = true;
    if (markLive || markHadLive || markPosDirty) {
      markColAttr.needsUpdate = true;
      markHadLive = markLive;
    }
  };

  return {
    group, trailMesh, sparksPoints, smokeMesh, marksMesh, update,
    resetTrail: () => { clearTrail(); clearSparks(); clearSmoke(); clearMarks(); },
    setVisible: (v: boolean) => { carVisible = v; group.visible = v; sparksPoints.visible = v; smokeMesh.visible = v; marksMesh.visible = v; trailMesh.visible = v && showTrail; },
    setShowTrail: (v: boolean) => { if (v && !showTrail) clearTrail(); showTrail = v; trailMesh.visible = carVisible && showTrail; },
    setLivery: (hex, compound, driverNumber) => {
      const color = normalizeTeamColor(hex);
      mats.primary.color.copy(color);
      mats.endplate.color.copy(color).lerp(ENDPLATE_TINT, 0.56);
      // White pinstripe, unless the car itself is nearly white
      livery.uAccent.value.set(color.getHSL({ h: 0, s: 0, l: 0 }).l > 0.55 ? 0xc8102e : 0xf4f5f7);
      bandMat.color.set(COMPOUND_COLORS[compound?.toUpperCase() ?? ""] ?? COMPOUND_COLORS.SOFT);
      const numCtx = (numTex?.image as HTMLCanvasElement | undefined)?.getContext("2d");
      if (numTex && numCtx) {
        drawCarNumber(numCtx, driverNumber ?? null, `#${livery.uAccent.value.getHexString()}`);
        numTex.needsUpdate = true;
      }
    },
    dispose: () => { dashTex?.dispose(); numTex?.dispose(); for (const g of ownedGeos) g.dispose(); for (const m of ownedMats) m.dispose(); },
  };
}

// ============================================================================
// Ghost Rivals
// ============================================================================

const GHOST_CELL_M = 0.045;
const ghostGeometryCache = new Map<string, Promise<THREE.BufferGeometry>>();

/** Welds the whole car into one mesh on a 4.5 cm grid: a rival costs two draw calls instead of 58. */
function loadGhostGeometry(url: string): Promise<THREE.BufferGeometry> {
  const existing = ghostGeometryCache.get(url);
  if (existing) return existing;
  const promise = loadCachedBaseModel(url).then(({ scene, minY }) => {
    const toCar = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, -minY, 0);
    const cells = new Map<string, number>(), positions: number[] = [], index: number[] = [];
    const v = new THREE.Vector3(), m = new THREE.Matrix4();
    scene.updateMatrixWorld(true);
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const pos = obj.geometry.attributes.position, idx = obj.geometry.index;
      m.multiplyMatrices(toCar, obj.matrixWorld);
      const corner = (i: number) => {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m);
        const key = `${Math.round(v.x / GHOST_CELL_M)},${Math.round(v.y / GHOST_CELL_M)},${Math.round(v.z / GHOST_CELL_M)}`;
        let id = cells.get(key);
        if (id === undefined) { id = positions.length / 3; cells.set(key, id); positions.push(v.x, v.y, v.z); }
        return id;
      };
      for (let i = 0, n = idx ? idx.count : pos.count; i + 2 < n; i += 3) {
        const a = corner(i), b = corner(i + 1), c = corner(i + 2);
        if (a !== b && b !== c && c !== a) index.push(a, b, c);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
  promise.catch(() => ghostGeometryCache.delete(url));
  ghostGeometryCache.set(url, promise);
  return promise;
}

const GHOST_VERTEX = /* glsl */ `
  varying vec3 vNormalW; varying vec3 vToEye;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = mat3(modelMatrix) * normal; vToEye = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
// Smoked glass in the team colour, lit from above; melts away when the camera runs into it
const GHOST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; varying vec3 vNormalW; varying vec3 vToEye;
  void main() {
    vec3 n = normalize(vNormalW), eye = normalize(vToEye);
    n *= sign(dot(n, eye));
    float light = 0.1 + 0.42 * smoothstep(-0.4, 1.0, n.y), rim = pow(1.0 - dot(n, eye), 4.0);
    float near = smoothstep(2.0, 6.0, length(vToEye));
    gl_FragColor = vec4(uColor * (light + 0.25 * rim), 0.58 * near * uOpacity);
    #include <colorspace_fragment>
  }`;

export async function createGhostCarVisual(options: CreateRealF1CarOptions): Promise<GhostCarVisual> {
  const geo = await loadGhostGeometry(getModelUrl(options.seasonYear));
  const uniforms = { uColor: { value: normalizeTeamColor(options.teamColorHex) }, uOpacity: { value: 1 } };
  const shared = { vertexShader: GHOST_VERTEX, fragmentShader: GHOST_FRAGMENT, uniforms, transparent: true };
  // Depth first, colour second: only the outer skin shows, not every part inside the car
  const depthMat = new THREE.ShaderMaterial({ ...shared, colorWrite: false });
  const skinMat = new THREE.ShaderMaterial({ ...shared, depthWrite: false });
  const depth = new THREE.Mesh(geo, depthMat), skin = new THREE.Mesh(geo, skinMat);
  depth.renderOrder = 5; skin.renderOrder = 6;
  const group = new THREE.Group();
  group.name = "GhostCar";
  group.add(depth, skin);

  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), left = new THREE.Vector3(), basis = new THREE.Matrix4();
  return {
    group,
    update: (p) => {
      group.position.set(...p.pos);
      uniforms.uOpacity.value = p.opacity;
      fwd.set(...p.tangent).normalize();
      left.crossVectors(up.set(...p.up), fwd).normalize();
      group.quaternion.setFromRotationMatrix(basis.makeBasis(left, up.crossVectors(fwd, left), fwd));
    },
    dispose: () => { depthMat.dispose(); skinMat.dispose(); },
  };
}
