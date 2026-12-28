import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";
import { NightFlightAudioEngine } from "@/lib/nightflight-audio";
import {
  createGhostCarVisual, createRealF1CarVisual, preloadF1CarModels, type F1CarVisual, type GhostCarVisual,
} from "@/lib/nightflight-car";
import { buildTrackMeshes } from "@/lib/nightflight-scene-builders";
import { mapOf } from "@/lib/nightflight-map";
import { buildNightEnvironment, loadScenery, sceneryFor } from "@/lib/nightflight-scenery";
import { INVALID_GLSL, LensPass } from "@/lib/nightflight-lens";
import { SUN_DIR, createSky } from "@/lib/nightflight-sky";
import {
  crankRpm, findNextCorner, lapTimeAtProgress, runUpSec, sampleDriverAtTime, sampleFrameAtProgress, type SampledDriverState3D,
} from "@/lib/nightflight-track";
import { lapLabel } from "@/lib/nightflight-duel";
import type { TourStop } from "@/lib/nightflight-tour";
import { DEFAULT_RENDER_QUALITY, RENDER_QUALITY, type RenderQuality } from "@/lib/nightflight-quality";
import {
  HELI_CAM, type BuiltCircuit3D, type MiniMapCarDot, type NightFlightAtmosphere, type NightFlightAudioMode, type NightFlightCameraMode,
  type NightFlightDriverLap, type NightFlightEngineHandle, type NightFlightFrameSnapshot, type NightFlightLayers,
} from "@/lib/nightflight-types";

export interface NightFlightCanvasProps {
  circuitId: string;
  circuit: BuiltCircuit3D;
  /** The selected car; null when the round has no telemetry. */
  activeLap: NightFlightDriverLap | null;
  /** Every other car on track, drawn as a ghost. */
  rivals: NightFlightDriverLap[];
  /** True when the one rival is a direct opponent with a live gap. */
  isDuel: boolean;
  cameraMode: NightFlightCameraMode;
  /** The corner the guided tour is showing; null when no tour is running. */
  tourStop?: TourStop | null;
  atmosphere: NightFlightAtmosphere;
  audioMode: NightFlightAudioMode;
  layers: NightFlightLayers;
  isPaused: boolean;
  playbackSpeed: number;
  onSnapshot: (snapshot: NightFlightFrameSnapshot) => void;
  /** Loading progress for the page: the track meshes are built, the first picture is drawn, an asset failed to load. */
  onTrackReady?: () => void;
  onFirstFrame?: () => void;
  onLoadError?: (message: string) => void;
  /** The GPU context was lost: the lap time at the moment of loss. A restore calls onContextRestored. */
  onContextLost?: (lapTimeSec: number) => void;
  onContextRestored?: () => void;
  /** Time between two frames in ms, reported only while the picture moves. The page decides on a step-down from it. */
  onFrameGap?: (gapMs: number) => void;
  /** Where a remounted canvas picks the lap up again, after a context loss or a quality change. */
  resumeAtSec?: number;
  /** Set at mount: a change needs a remount (the key on the page), since the MSAA target and shadow map are made once. */
  quality?: RenderQuality;
  onRecordingStateChange?: (recording: boolean) => void;
  engineRef: React.MutableRefObject<NightFlightEngineHandle | null>;
}

declare global {
  interface Window {
    __slipstreamHyperframe?: {
      seek: (timeSec: number) => void;
      getDuration: () => number;
      setCamera: (mode: NightFlightCameraMode) => void;
    };
  }
}

type BuiltTrackMeshes = ReturnType<typeof buildTrackMeshes>;
type BuiltNightEnvironment = ReturnType<typeof buildNightEnvironment>;
type F1CarUpdateParams = Parameters<F1CarVisual["update"]>[0];

interface AtmospherePreset {
  fog: number; fogD: number; envInt: number; bloomStr: number; exp: number;
  hSky: number; hGnd: number; hInt: number;
  kCol: number; kInt: number;
}

const ATMO_CONFIG: Record<NightFlightAtmosphere, AtmospherePreset> = {
  midnight: {
    fog: 0x0b0c11, fogD: 0.00022, envInt: 1.4, bloomStr: 0.2, exp: 1.0,
    hSky: 0xb4bccb, hGnd: 0x22222a, hInt: 0.4, kCol: 0xf2f3ff, kInt: 2.1,
  },
  dusk: {
    fog: 0xa58478, fogD: 0.0002, envInt: 0.85, bloomStr: 0.2, exp: 1.0,
    hSky: 0xf2c3a4, hGnd: 0x3a3040, hInt: 0.35, kCol: 0xffb676, kInt: 2.9,
  },
  daylight: {
    fog: 0xbfd2e4, fogD: 0.00017, envInt: 0.75, bloomStr: 0.05, exp: 0.94,
    hSky: 0xdcecff, hGnd: 0x7c7a62, hInt: 0.3, kCol: 0xffecd0, kInt: 4.1,
  },
};

interface CarEntry {
  visual: F1CarVisual; lap: NightFlightDriverLap | null;
  lastProgress: number; lastSpeedKph: number | null; smoothLongG: number; showTrail: boolean;
}
interface CarPose {
  pos: [number, number, number]; tangent: [number, number, number];
  right: [number, number, number]; up: [number, number, number];
  speedKph: number; lateralG: number; longG: number; progress: number;
}
interface OverlayTag {
  label: string; speedKph: number; color: string;
  x: number; y: number; z: number; rank: number; isPrimary: boolean;
}
interface EngineRuntime {
  scene: THREE.Scene; carsRoot: THREE.Group; audio: NightFlightAudioEngine;
  track: BuiltTrackMeshes | null; env: BuiltNightEnvironment | null;
  car: CarEntry | null; ghosts: Map<string, GhostCarVisual>; playbackTimeSec: number; snapCamera: boolean;
  cameraOverride: NightFlightCameraMode | null; lookYaw: number; lookPitch: number;
  isDraggingLook: boolean; orbitAutoAfterMs: number;
  applyAtmosphere: (a: NightFlightAtmosphere) => void; turnSky: (degrees: number) => void;
  resetOrbitView: () => void; resetAllTrails: () => void; requestFrame: () => void;
  tour: TourFlight | null; flyTour: (stop: TourStop | null) => void;
  /** S07: the scenery is built only after the first picture of road and car; each gate opens once. */
  firstFrame: Promise<void>; carSettled: Promise<void>; settleCar: () => void;
}
/** One camera flight of the guided tour, from where the camera was to the stop. */
interface TourFlight {
  fromPos: THREE.Vector3; fromTarget: THREE.Vector3; toPos: THREE.Vector3; toTarget: THREE.Vector3;
  startMs: number; durMs: number;
}

const HUD_INTERVAL_MS = 41.6;
const EDGE_INSET = 48;
const MIN_TAG_DIST_SQ = 42 * 42;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrap01 = (u: number) => ((u % 1) + 1) % 1;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function circuitCenter(circuit: BuiltCircuit3D) {
  const cx = (circuit.bounds.minX + circuit.bounds.maxX) * 0.5;
  const cz = (circuit.bounds.minZ + circuit.bounds.maxZ) * 0.5;
  let sumY = 0;
  for (let i = 0; i < circuit.frames.length; i++) sumY += circuit.frames[i].pos[1];
  const cy = circuit.frames.length > 0 ? sumY / circuit.frames.length : 0;
  return { cx, cy, cz, radius: Math.max(100, circuit.bounds.radius || 300) };
}

function buildCarParams(
  s: SampledDriverState3D, carDt: number, frameDt: number, entry?: CarEntry, wrapped = false,
): F1CarUpdateParams {
  const vMps = s.speed / 3.6;
  const steerAngle = clamp(s.curvature * 14, -0.42, 0.42);
  const lateralG = clamp((vMps * vMps * s.curvature) / 9.81, -5.5, 5.5);
  let longitudinalG = clamp(s.throttle * 0.015 - s.brake * 0.046, -5.2, 1.8);
  if (entry) {
    if (!wrapped && carDt > 1e-4 && entry.lastSpeedKph !== null) {
      const rawG = clamp(((s.speed - entry.lastSpeedKph) / 3.6) / carDt / 9.81, -5.5, 2.2);
      entry.smoothLongG = lerp(entry.smoothLongG, rawG, 1 - Math.exp(-10 * frameDt));
      longitudinalG = entry.smoothLongG;
    } else {
      entry.smoothLongG = longitudinalG;
    }
    entry.lastSpeedKph = s.speed;
  }
  return {
    pos: [s.x, s.y, s.z], tangent: s.tangent, right: s.right, up: s.up,
    speedKph: s.speed, throttle: s.throttle, brake: s.brake, drs: s.drs,
    steerAngle, lateralG, longitudinalG, dt: carDt,
  };
}

const assetError = (err: unknown) => (err instanceof Error ? err.message : t("hud.assetFail", useSlipstreamStore.getState().language));

function chamferRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number) {
  const c = Math.min(cut, w * 0.35, h * 0.35);
  ctx.beginPath();
  ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c);
  ctx.closePath();
}

export function NightFlightCanvas(props: NightFlightCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [credit, setCredit] = useState<string[] | null>(null);

  const stateRef = useRef(props);
  stateRef.current = props;
  const runtimeRef = useRef<EngineRuntime | null>(null);

  // 1. Mount WebGLRenderer, Sky + IBL, Sun Shadows, Bloom, Controls & 60fps Loop
  useEffect(() => {
    const container = containerRef.current, canvas = webglCanvasRef.current, overlayCanvas = overlayCanvasRef.current;
    if (!container || !canvas || !overlayCanvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas, antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false,
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : "WebGL 2 context unavailable on this device.");
      return;
    }

    const w0 = Math.max(1, container.clientWidth), h0 = Math.max(1, container.clientHeight);
    const preset = RENDER_QUALITY[stateRef.current.quality ?? DEFAULT_RENDER_QUALITY];
    const maxDpr = preset.maxDpr; // MSAA already cleans the edges; a full 2x costs almost twice the pixels
    const pr0 = Math.min(window.devicePixelRatio || 1, maxDpr);
    renderer.setPixelRatio(pr0);
    renderer.setSize(w0, h0, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xffffff);
    const sky = createSky(renderer, scene);

    // Far plane = 24000 eliminates horizon sky-dome black clipping across all circuits
    const camera = new THREE.PerspectiveCamera(44, w0 / h0, 0.25, 24000);
    const hemiLight = new THREE.HemisphereLight();
    const keyLight = new THREE.DirectionalLight();
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(preset.shadowPx, preset.shadowPx);
    const carsRoot = new THREE.Group();
    carsRoot.name = "SlipstreamCarsRoot";
    scene.add(hemiLight, keyLight, keyLight.target, carsRoot);

    // The composer renders off-screen, so canvas antialias does nothing: fences and trees need MSAA here
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w0 * pr0, h0 * pr0, {
      type: THREE.HalfFloatType, samples: preset.msaa, depthTexture: new THREE.DepthTexture(w0 * pr0, h0 * pr0, THREE.UnsignedIntType),
    }));
    composer.setPixelRatio(pr0);
    composer.setSize(w0, h0);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w0 * 0.5)), Math.max(1, Math.floor(h0 * 0.5))),
      0.22, 0.32, 0.94,
    );
    // One invalid pixel (a bad normal on a far mesh) would spread through the bloom and black out the whole picture
    const bright = bloomPass.materialHighPassFilter;
    bright.fragmentShader = bright.fragmentShader.replace(/(vec4 texel = texture2D\( tDiffuse, vUv \);)/, `$1 if (${INVALID_GLSL("dot(texel, texel)")}) texel = vec4(0.0);`);
    // Bloom adds light to the scene but must leave the lens pass's car mask in alpha intact.
    bloomPass.blendMaterial.blending = THREE.CustomBlending;
    bloomPass.blendMaterial.blendSrc = THREE.OneFactor;
    bloomPass.blendMaterial.blendDst = THREE.OneFactor;
    bloomPass.blendMaterial.blendSrcAlpha = THREE.ZeroFactor;
    bloomPass.blendMaterial.blendDstAlpha = THREE.OneFactor;
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
    const lens = new LensPass();
    composer.addPass(lens);
    scene.add(lens.carMask);
    // The depth is copied out for the blur only, and once: the bloom draws into the same target afterwards
    scene.onAfterRender = () => { composer.readBuffer.resolveDepthBuffer = false; };
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let blurOn = !window.matchMedia("(pointer: coarse)").matches; // Phones and tablets keep their milliseconds

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 20;
    controls.maxDistance = 4200;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.34;

    const audio = new NightFlightAudioEngine();
    const overlayCtx = overlayCanvas.getContext("2d");
    let cssW = w0, cssH = h0;
    const syncOverlay = (w: number, h: number) => {
      cssW = Math.max(1, w); cssH = Math.max(1, h);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      overlayCanvas.width = Math.max(1, Math.floor(cssW * dpr));
      overlayCanvas.height = Math.max(1, Math.floor(cssH * dpr));
      overlayCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncOverlay(w0, h0);

    const vPos = new THREE.Vector3(), vFwd = new THREE.Vector3(), vRight = new THREE.Vector3(), vUp = new THREE.Vector3();
    const vGoalPos = new THREE.Vector3(), vGoalLook = new THREE.Vector3();
    const vGoalOffset = new THREE.Vector3(), vGoalLookOffset = new THREE.Vector3();
    let rivalTailM = 0; // How far the battle rival sits behind the selected car, 0 when ahead or out of reach
    const vSmoothOffset = new THREE.Vector3(), vSmoothLookOffset = new THREE.Vector3();
    const vDir = new THREE.Vector3(), vSmoothDir = new THREE.Vector3(0, 0, 1);
    const vCamUp = new THREE.Vector3(0, 1, 0), vProj = new THREE.Vector3(), vSun = new THREE.Vector3();
    const qYaw = new THREE.Quaternion(), qPitch = new THREE.Quaternion(), qRoll = new THREE.Quaternion();
    // Paused, the picture only changes when something asks for it or the camera moves: see the gate in stepAndRender
    let frameDirty = true, firstFrameShown = false;
    const requestFrame = () => { frameDirty = true; };
    const poseSig = new Float64Array(11), lastPoseSig = new Float64Array(11);
    const readPoseSig = (o: Float64Array) => {
      const p = camera.position, q = camera.quaternion;
      o[0] = p.x; o[1] = p.y; o[2] = p.z; o[3] = q.x; o[4] = q.y; o[5] = q.z; o[6] = q.w;
      o[7] = camera.fov; o[8] = camera.near; o[9] = camera.aspect; o[10] = camera.zoom;
    };

    const applyAtmosphere = (a: NightFlightAtmosphere) => {
      requestFrame();
      const c = ATMO_CONFIG[a], dim = a === "midnight" ? sceneryFor(stateRef.current.circuitId).moon ?? 1 : 1;
      if (scene.fog instanceof THREE.FogExp2) { scene.fog.color.setHex(c.fog); scene.fog.density = c.fogD; }
      scene.environmentIntensity = c.envInt * dim;
      renderer.toneMappingExposure = c.exp;
      bloomPass.enabled = c.bloomStr > 0.1; // Invisible in daylight, yet a dozen full-screen passes
      bloomPass.strength = c.bloomStr; bloomPass.radius = 0.32; bloomPass.threshold = 0.94;
      hemiLight.color.setHex(c.hSky); hemiLight.groundColor.setHex(c.hGnd); hemiLight.intensity = c.hInt * dim;
      keyLight.color.setHex(c.kCol); keyLight.intensity = c.kInt * dim;
      sky.applyAtmosphere(a);
      lens.setGrade(a);
      renderer.shadowMap.needsUpdate = true;
      rt.env?.applyAtmosphere(a);
    };

    let tourOn = false; // The tour is on until a snap, a reset or Skip ends it
    const snapOrbit = (px: number, py: number, pz: number, cx: number, cy: number, cz: number, autoAfterMs: number) => {
      rt.tour = null; tourOn = false;
      camera.up.set(0, 1, 0); camera.fov = 44; camera.updateProjectionMatrix();
      camera.position.set(px, py, pz);
      controls.target.set(cx, cy, cz);
      controls.enableDamping = false; controls.update(); controls.enableDamping = true;
      rt.orbitAutoAfterMs = autoAfterMs;
    };

    const resetOrbitView = () => {
      const { cx, cy, cz, radius } = circuitCenter(stateRef.current.circuit);
      const dist = Math.max(120, radius * 1.42 * clamp(1.2 / camera.aspect, 1, 1.9)); // Step back on upright phones
      const elev = THREE.MathUtils.degToRad(29), azim = THREE.MathUtils.degToRad(28);
      controls.maxDistance = Math.max(3200, radius * 5.0);
      const { circuit, circuitId } = stateRef.current, hint = sceneryFor(circuitId).orbit;
      const a = circuit.corners.find((c) => c.number === hint?.from && !c.letter), b = circuit.corners.find((c) => c.number === hint?.to && !c.letter);
      if (hint && a && b) {
        // Low view from behind one turn up to the next (Spa: Eau Rouge and the Raidillon climb); the turntable waits a while
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1, el = THREE.MathUtils.degToRad(hint.elev);
        snapOrbit(
          a.x - ((b.x - a.x) / run) * Math.cos(el) * hint.dist, a.y + Math.sin(el) * hint.dist, a.z - ((b.z - a.z) / run) * Math.cos(el) * hint.dist,
          (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, performance.now() + 9000,
        );
        return;
      }
      snapOrbit(
        cx + Math.sin(azim) * Math.cos(elev) * dist,
        cy + Math.sin(elev) * dist,
        cz + Math.cos(azim) * Math.cos(elev) * dist,
        cx, cy, cz, 0,
      );
    };

    const setTopView = () => {
      const { cx, cy, cz, radius } = circuitCenter(stateRef.current.circuit);
      snapOrbit(cx, cy + radius * 1.65, cz + 0.05, cx, cy, cz, performance.now() + 6000);
    };

    // Guided tour: fly to the stop over its flight time, or cut to it when the reader asked for less motion
    const flyTour = (stop: TourStop | null) => {
      if (!stop) {
        // Ending the tour returns to the overview; a camera mode change ends it without moving the camera
        if (tourOn && stateRef.current.cameraMode === "orbit") resetOrbitView();
        tourOn = false;
        return;
      }
      const [px, py, pz] = stop.camera, [cx, cy, cz] = stop.target;
      if (calm.matches) { snapOrbit(px, py, pz, cx, cy, cz, Number.POSITIVE_INFINITY); tourOn = true; return; }
      rt.tour = {
        fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
        toPos: new THREE.Vector3(px, py, pz), toTarget: new THREE.Vector3(cx, cy, cz),
        startMs: performance.now(), durMs: stop.flightSec * 1000,
      };
      rt.orbitAutoAfterMs = Number.POSITIVE_INFINITY;
      tourOn = true;
      requestFrame();
    };

    const resetAllTrails = () => {
      if (rt.car) { rt.car.visual.resetTrail(); rt.car.lastProgress = -1; rt.car.lastSpeedKph = null; }
    };

    let settleFirstFrame = () => { /* Set below */ }, settleCar = () => { /* Set below */ };
    const firstFrame = new Promise<void>((r) => { settleFirstFrame = r; }), carSettled = new Promise<void>((r) => { settleCar = r; });
    const rt: EngineRuntime = {
      firstFrame, carSettled, settleCar,
      scene, carsRoot, audio, track: null, env: null, car: null, ghosts: new Map(),
      playbackTimeSec: stateRef.current.resumeAtSec ?? Number.NEGATIVE_INFINITY, snapCamera: true, // The first frame clamps it to the start of the run-up
      cameraOverride: null,
      lookYaw: 0, lookPitch: 0, isDraggingLook: false, orbitAutoAfterMs: 0,
      applyAtmosphere, turnSky: sky.turn, resetOrbitView, resetAllTrails, requestFrame,
      tour: null, flyTour,
    };
    runtimeRef.current = rt;
    applyAtmosphere(stateRef.current.atmosphere);

    const resolveCamMode = (): NightFlightCameraMode => rt.cameraOverride ?? stateRef.current.cameraMode;

    let shadowAge = 0;
    // Tight, sharp shadows around the car; the whole circuit when looking from above
    const updateSun = (car: CarPose | null, camMode: NightFlightCameraMode) => {
      const wide = camMode === "orbit" || !car;
      const { cx, cy, cz, radius } = circuitCenter(stateRef.current.circuit);
      const half = wide ? radius * 1.15 : camMode === "heli" ? 150 : 95;
      const cam = keyLight.shadow.camera, sunDist = half * 3;
      if (cam.right !== half) {
        cam.left = cam.bottom = -half; cam.right = cam.top = half;
        cam.near = half * 0.5; cam.far = half * 6;
        // Bias is a fraction of the depth range; one texel's worth keeps low cars grounded without acne
        keyLight.shadow.bias = -(half * 2 / preset.shadowPx) / (cam.far - cam.near);
        keyLight.shadow.normalBias = half * 2 / preset.shadowPx;
        cam.updateProjectionMatrix();
        renderer.shadowMap.needsUpdate = true;
      }
      // From above only the cars move and their shadows are a pixel wide: refresh that map now and then
      // The refresh draws every tree of the circuit (~6 ms): often when the camera is close enough to see a car's shadow lag, rarely (under 1% of frames, so p99 stays clean) from far away
      const closeToCar = !!car && camera.position.distanceToSquared(vSun.set(...car.pos)) < 500 * 500;
      if (!wide || ++shadowAge % (closeToCar ? 40 : 120) === 0) renderer.shadowMap.needsUpdate = true;
      if (wide) vSun.set(cx, cy, cz);
      else vSun.set(...car.pos).addScaledVector(vFwd.set(...car.tangent), half * 0.55);
      // Move in coarse steps so shadow edges do not crawl along with the car
      const step = half / 128;
      keyLight.target.position.set(Math.round(vSun.x / step) * step, Math.round(vSun.y / step) * step, Math.round(vSun.z / step) * step);
      keyLight.position.copy(keyLight.target.position).addScaledVector(SUN_DIR[stateRef.current.atmosphere], sunDist);
    };

    const updateCamera = (car: CarPose | null, camMode: NightFlightCameraMode, dt: number, nowMs: number) => {
      // Depth steps grow with distance and shrink with the near plane: at 0.25 m the ground flickers through the road from the air
      const near = camMode === "orbit" || !car ? clamp(camera.position.distanceTo(controls.target) * 0.02, 0.5, 20) : camMode === "heli" ? 1.5 : 0.25;
      if (Math.abs(camera.near / near - 1) > 0.1) { camera.near = near; camera.updateProjectionMatrix(); }
      if (camMode === "orbit" || !car) {
        if (rt.tour) {
          // The camera flies on its own: drag and auto-rotate wait until the tour ends
          const tour = rt.tour, t = clamp((nowMs - tour.startMs) / tour.durMs, 0, 1);
          const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // ease in and out, so the camera slows into the corner
          camera.position.lerpVectors(tour.fromPos, tour.toPos, e);
          controls.target.lerpVectors(tour.fromTarget, tour.toTarget, e);
          controls.enabled = false; controls.autoRotate = false;
          controls.enableDamping = false; controls.update(); controls.enableDamping = true;
          if (t >= 1) rt.tour = null;
          return;
        }
        controls.enabled = true;
        controls.autoRotate = !stateRef.current.isPaused && nowMs >= rt.orbitAutoAfterMs;
        camera.up.set(0, 1, 0);
        if (Math.abs(camera.fov - 44) > 0.05) {
          camera.fov = lerp(camera.fov, 44, 1 - Math.exp(-8 * dt));
          camera.updateProjectionMatrix();
        }
        controls.update();
        return;
      }

      controls.enabled = false;
      rt.tour = null;
      if (!rt.isDraggingLook) {
        const spring = Math.exp(-6.5 * dt);
        rt.lookYaw = Math.abs(rt.lookYaw * spring) < 0.001 ? 0 : rt.lookYaw * spring;
        rt.lookPitch = Math.abs(rt.lookPitch * spring) < 0.001 ? 0 : rt.lookPitch * spring;
      }

      vPos.set(car.pos[0], car.pos[1], car.pos[2]);
      vFwd.set(car.tangent[0], car.tangent[1], car.tangent[2]).normalize();
      vRight.set(car.right[0], car.right[1], car.right[2]).normalize();
      vUp.set(car.up[0], car.up[1], car.up[2]).normalize();
      const speedNorm = clamp((car.speedKph - 80) / 260, 0, 1);

      if (camMode === "tcam" || camMode === "cockpit") {
        // Rigid chassis mount eliminates high-speed 340 km/h lag into halo/airbox bodywork
        const isTcam = camMode === "tcam";
        vGoalPos.copy(vPos).addScaledVector(vUp, isTcam ? 1.35 : 0.77).addScaledVector(vFwd, isTcam ? -0.15 : 0.14);
        vGoalLook.copy(vPos).addScaledVector(vFwd, isTcam ? 45 : 42).addScaledVector(vUp, isTcam ? -9 : 0.2);
        vDir.copy(vGoalLook).sub(vGoalPos).normalize();
        if (rt.lookYaw !== 0) vDir.applyQuaternion(qYaw.setFromAxisAngle(vUp, rt.lookYaw));
        if (rt.lookPitch !== 0) vDir.applyQuaternion(qPitch.setFromAxisAngle(vRight, rt.lookPitch));
        vDir.normalize();

        const maxRoll = isTcam ? 0.0611 : 0.0436; // ±3.5° T-Cam / ±2.5° Cockpit
        const bankRoll = clamp(-car.lateralG * (isTcam ? 0.014 : 0.01), -maxRoll, maxRoll);
        vCamUp.copy(vUp).applyQuaternion(qRoll.setFromAxisAngle(vFwd, bankRoll)).normalize();
        const targetFov = isTcam ? lerp(60, 67, speedNorm) : lerp(66, 72, speedNorm);

        camera.position.copy(vGoalPos);
        if (rt.snapCamera) {
          vSmoothDir.copy(vDir); camera.up.copy(vCamUp); camera.fov = targetFov;
          camera.updateProjectionMatrix(); rt.snapCamera = false;
        } else {
          vSmoothDir.lerp(vDir, 1 - Math.exp(-24 * dt)).normalize();
          camera.up.lerp(vCamUp, 1 - Math.exp(-9 * dt)).normalize();
          if (Math.abs(camera.fov - targetFov) > 0.03) {
            camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-7 * dt));
            camera.updateProjectionMatrix();
          }
        }
        camera.lookAt(vGoalLook.copy(vGoalPos).addScaledVector(vSmoothDir, 45));
        return;
      }

      // External broadcast cameras ("chase" & "heli") damp relative offsets so framing stays tight at top speed
      const isChase = camMode === "chase";
      let reach = 0;
      if (isChase) {
        // Steps back for a rival on the gearbox, who would otherwise be behind the lens
        // and on upright screens, where the car would fill the width; closes up a little under braking
        const back = Math.min(rivalTailM, 14) * (1 - THREE.MathUtils.smoothstep(rivalTailM, 14, 26)) + Math.max(0, 3.6 / camera.aspect - 4);
        reach = 6 + 0.25 * speedNorm + back + clamp(car.longG * 0.08, -0.4, 0.12);
        vGoalOffset.copy(vFwd).multiplyScalar(-reach).addScaledVector(vUp, 1.7 + back * 0.2);
        vGoalLookOffset.copy(vFwd).multiplyScalar(5.5).addScaledVector(vUp, cssH < 500 ? -0.1 : 0.72); // Keeps the car above the telemetry dock
      } else {
        // A rival behind would slip under the dock: climb and aim between the two until the gap is too big for one picture
        const tail = Math.min(rivalTailM, 45) * (1 - THREE.MathUtils.smoothstep(rivalTailM, 45, 75));
        const at = rt.env?.heli?.(car.progress) ?? HELI_CAM;
        vGoalOffset.copy(vFwd).multiplyScalar(-at.back - tail * 0.7).addScaledVector(vUp, at.up + tail * 0.7).addScaledVector(vRight, at.right);
        vGoalLookOffset.copy(vFwd).multiplyScalar(8 - tail * 0.6).addScaledVector(vUp, 0.8); // The car sits in the middle, clear of the dock and the play button
      }
      if (rt.lookYaw !== 0) vGoalOffset.applyQuaternion(qYaw.setFromAxisAngle(WORLD_UP, rt.lookYaw));
      if (rt.lookPitch !== 0) vGoalOffset.y = Math.max(isChase ? 1.2 : 8.0, vGoalOffset.y + rt.lookPitch * (isChase ? 5.5 : 16));

      const targetFov = isChase ? lerp(50, 57, speedNorm) : 44;
      if (rt.snapCamera) {
        vSmoothOffset.copy(vGoalOffset); vSmoothLookOffset.copy(vGoalLookOffset);
        camera.up.copy(WORLD_UP); camera.fov = targetFov;
        camera.updateProjectionMatrix(); rt.snapCamera = false;
      } else {
        vSmoothOffset.lerp(vGoalOffset, 1 - Math.exp(-(isChase ? 5 : HELI_CAM.follow) * dt));
        vSmoothLookOffset.lerp(vGoalLookOffset, 1 - Math.exp(-(isChase ? 9 : 4) * dt));
        camera.up.lerp(WORLD_UP, 1 - Math.exp(-8 * dt)).normalize();
        if (Math.abs(camera.fov - targetFov) > 0.03) {
          camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-7 * dt));
          camera.updateProjectionMatrix();
        }
      }
      camera.position.copy(vPos).add(vSmoothOffset);
      if (isChase && rt.lookYaw === 0) {
        // Stays between the walls: over the road where the car just was, and round the bend with it when it hangs far back
        const { circuit } = stateRef.current, f = sampleFrameAtProgress(circuit, car.progress - reach / circuit.totalLengthM);
        vDir.set(...f.pos).sub(camera.position);
        const lat = -vDir.dot(vRight.set(...f.right)), room = circuit.trackHalfWidthM - 0.3;
        camera.position.addScaledVector(vRight, clamp(lat, -room, room) - lat).addScaledVector(vFwd.set(...f.tangent), vDir.dot(vFwd) * THREE.MathUtils.smoothstep(reach, 8, 13));
        camera.position.y = Math.max(camera.position.y, f.pos[1] + 0.9);
        if (!calm.matches) {
          const shake = 0.004 * speedNorm * speedNorm, t = rt.playbackTimeSec;
          camera.position.y += Math.sin(t * 63) * shake; camera.position.addScaledVector(vRight, Math.sin(t * 47) * shake * 0.7);
        }
      }
      camera.lookAt(vGoalLook.copy(vPos).add(vSmoothLookOffset));
    };

    const projectPoint = (x: number, y: number, z: number): [number, number] | null => {
      vProj.set(x, y, z).project(camera);
      if (vProj.z < -1 || vProj.z > 1) return null;
      return [(vProj.x * 0.5 + 0.5) * cssW, (-vProj.y * 0.5 + 0.5) * cssH];
    };

    const drawOverlay = (camMode: NightFlightCameraMode, car: CarPose | null, tags: OverlayTag[], maxTags: number) => {
      if (!overlayCtx) return;
      overlayCtx.clearRect(0, 0, cssW, cssH);
      const { circuit, layers } = stateRef.current;

      if (layers.turnNumbers && circuit.corners.length > 0) {
        const showAll = camMode === "orbit" || camMode === "heli";
        const placed: Array<[number, number]> = [];
        overlayCtx.font = '700 10.5px "Chakra Petch", ui-sans-serif, system-ui, sans-serif';
        overlayCtx.textAlign = "center";
        overlayCtx.textBaseline = "middle";

        for (const c of circuit.corners) {
          if (!showAll && car && (c.x - car.pos[0]) ** 2 + (c.z - car.pos[2]) ** 2 > 220 * 220) continue;
          const pt = projectPoint(c.x, c.y + 3.0, c.z);
          if (!pt || pt[0] < EDGE_INSET || pt[0] > cssW - EDGE_INSET || pt[1] < EDGE_INSET || pt[1] > cssH - EDGE_INSET) continue;
          if (placed.some(([px, py]) => (px - pt[0]) ** 2 + (py - pt[1]) ** 2 < 26 * 26)) continue;
          placed.push(pt);

          const label = `${c.number}${c.letter || ""}`;
          const bw = Math.max(20, overlayCtx.measureText(label).width + 10);
          chamferRectPath(overlayCtx, pt[0] - bw * 0.5, pt[1] - 9, bw, 18, 4);
          overlayCtx.fillStyle = "rgba(6, 10, 18, 0.82)"; overlayCtx.fill();
          overlayCtx.lineWidth = 1; overlayCtx.strokeStyle = "rgba(226, 232, 240, 0.26)"; overlayCtx.stroke();
          overlayCtx.fillStyle = "#f8fafc"; overlayCtx.fillText(label, pt[0], pt[1] + 0.5);
        }
      }

      // Active driver first, then by rank, with >42px spatial separation; close cameras only name the battle rival
      const wideShot = camMode === "orbit" || camMode === "heli";
      if (tags.length > 0 && (wideShot || stateRef.current.isDuel)) {
        const candidates = tags
          .filter((t) => wideShot || !t.isPrimary)
          .sort((a, b) => (a.isPrimary !== b.isPrimary ? (a.isPrimary ? -1 : 1) : a.rank - b.rank))
          .slice(0, maxTags);

        overlayCtx.font = '600 11px "Chakra Petch", ui-sans-serif, system-ui, sans-serif';
        overlayCtx.textBaseline = "middle";
        const placedTags: Array<{ ax: number; ay: number; cx: number; cy: number }> = [];
        const h = 22;

        for (const tag of candidates) {
          const pt = projectPoint(tag.x, tag.y + 2.4, tag.z);
          if (!pt || pt[0] < EDGE_INSET || pt[0] > cssW - EDGE_INSET || pt[1] < EDGE_INSET || pt[1] > cssH - EDGE_INSET) continue;

          const speedText = `${Math.round(tag.speedKph)} km/h`;
          const w = overlayCtx.measureText(`${tag.label}  ${speedText}`).width + 24;
          const tx = clamp(pt[0] + 12, EDGE_INSET, Math.max(EDGE_INSET, cssW - w - EDGE_INSET));
          const ty = clamp(pt[1] - 32, EDGE_INSET, Math.max(EDGE_INSET, cssH - h - EDGE_INSET));
          const cx = tx + w * 0.5, cy = ty + h * 0.5;

          if (placedTags.some((p) => (p.ax - pt[0]) ** 2 + (p.ay - pt[1]) ** 2 < MIN_TAG_DIST_SQ || (p.cx - cx) ** 2 + (p.cy - cy) ** 2 < MIN_TAG_DIST_SQ)) {
            continue;
          }
          placedTags.push({ ax: pt[0], ay: pt[1], cx, cy });

          overlayCtx.beginPath(); overlayCtx.moveTo(pt[0], pt[1]); overlayCtx.lineTo(tx + 6, ty + h);
          overlayCtx.strokeStyle = tag.isPrimary ? "rgba(248, 250, 252, 0.55)" : "rgba(203, 213, 225, 0.34)";
          overlayCtx.lineWidth = 1; overlayCtx.stroke();

          overlayCtx.beginPath(); overlayCtx.arc(pt[0], pt[1], 2.4, 0, Math.PI * 2);
          overlayCtx.fillStyle = tag.color; overlayCtx.fill();

          chamferRectPath(overlayCtx, tx, ty, w, h, 4);
          overlayCtx.fillStyle = tag.isPrimary ? "rgba(8, 12, 22, 0.90)" : "rgba(7, 11, 20, 0.80)"; overlayCtx.fill();
          overlayCtx.lineWidth = tag.isPrimary ? 1.25 : 1;
          overlayCtx.strokeStyle = tag.isPrimary ? tag.color : "rgba(255, 255, 255, 0.22)"; overlayCtx.stroke();

          overlayCtx.fillStyle = tag.color; overlayCtx.fillRect(tx + 5, ty + 5, 3, h - 10);
          overlayCtx.textAlign = "left"; overlayCtx.fillStyle = "#f8fafc";
          overlayCtx.fillText(tag.label, tx + 12, ty + h * 0.5 + 0.5);
          overlayCtx.textAlign = "right"; overlayCtx.fillStyle = tag.isPrimary ? "#38bdf8" : "#cbd5e1";
          overlayCtx.fillText(speedText, tx + w - 7, ty + h * 0.5 + 0.5);
        }
      }
    };

    let lastView: NightFlightCameraMode | null = null;
    let elapsedSec = 0, lastFrameMs = performance.now(), lastSnapshotMs = 0, contextLost = false;

    const stepAndRender = (dt: number, nowMs: number, forceSnapshot: boolean, advanceTime: boolean) => {
      if (contextLost) return;
      const s = stateRef.current;
      const camMode = resolveCamMode();
      let view = camMode, cut = !advanceTime || s.isPaused;
      let tunnel = 0;
      if (advanceTime && !s.isPaused) elapsedSec += dt;
      rt.track?.updateUniforms(elapsedSec);
      sky.update(elapsedSec);
      rt.env?.update(elapsedSec, camera);

      const primaryLap = s.activeLap;
      const totalLapSec = Math.max(1, primaryLap?.lapTimeSec ?? 90), startSec = -runUpSec(primaryLap);
      const shouldSnap = forceSnapshot || nowMs - lastSnapshotMs >= HUD_INTERVAL_MS;
      const showTrail = s.layers.racingLine || camMode === "orbit";

      if (advanceTime && !s.isPaused && primaryLap) {
        rt.playbackTimeSec += dt * s.playbackSpeed;
        if (rt.playbackTimeSec >= totalLapSec) {
          rt.playbackTimeSec += startSec - totalLapSec; cut = true;
          rt.resetAllTrails();
          if (startSec < 0) rt.snapCamera = true; // Jumps back to the run-up; without one the next lap follows on
        }
      }
      rt.playbackTimeSec = Math.max(startSec, rt.playbackTimeSec);

      let activeCar: CarPose | null = null;
      let primarySample: SampledDriverState3D | null = null;
      let rival: NightFlightFrameSnapshot["rival"] = null;
      rivalTailM = 0;
      const carDots: MiniMapCarDot[] = [];
      const tags: OverlayTag[] = [];
      let snapshot: NightFlightFrameSnapshot | null = null;
      const carDt = advanceTime && !s.isPaused ? dt * s.playbackSpeed : 0;
      const showSeason = s.rivals.some((r) => r.season !== primaryLap?.season);
      const place = (lap: NightFlightDriverLap, sampled: SampledDriverState3D, isPrimary: boolean) => {
        carDots.push({
          key: lap.key, teamColor: lap.teamColor, progress: sampled.progress,
          x: sampled.x, z: sampled.z, speedKph: sampled.speed, isPrimary,
        });
        tags.push({
          label: showSeason ? lapLabel(lap, true) : lap.rank === 1 ? `P1 ${lap.driverCode}` : lap.driverCode,
          speedKph: sampled.speed, color: lap.teamColor,
          x: sampled.x, y: sampled.y, z: sampled.z, rank: lap.rank, isPrimary,
        });
      };

      if (primaryLap) {
        const sampled = sampleDriverAtTime(primaryLap, rt.playbackTimeSec, s.circuit);
        const entry = rt.car ?? undefined;
        const wrapped = Boolean(entry && (entry.lap !== primaryLap
          || (entry.lastProgress >= 0 && Math.abs(sampled.progress - entry.lastProgress) > 0.35)));
        const params = buildCarParams(sampled, carDt, dt, entry, wrapped);
        if (entry) {
          if (entry.showTrail !== showTrail) { entry.showTrail = showTrail; entry.visual.setShowTrail(showTrail); }
          if (wrapped) entry.visual.resetTrail();
          if (entry.lap !== primaryLap) {
            entry.lap = primaryLap;
            entry.visual.setLivery(primaryLap.teamColor, primaryLap.compound, primaryLap.driverNumber);
          }
          entry.lastProgress = sampled.progress;
          entry.visual.update(params);
        }
        primarySample = sampled;
        activeCar = {
          pos: [sampled.x, sampled.y, sampled.z], tangent: sampled.tangent,
          right: sampled.right, up: sampled.up, speedKph: sampled.speed, progress: sampled.progress,
          lateralG: params.lateralG, longG: params.longitudinalG,
        };
        place(primaryLap, sampled, true);

        if (s.circuit.tunnel) {
          // A helicopter cannot see into a tunnel: cut to the chase camera until the car is out again
          const [from, to] = s.circuit.tunnel, m = (u: number) => (sampled.progress - u) * s.circuit.totalLengthM;
          if (camMode === "heli" && m(from) > 4 && m(to) < 14) view = "chase";
          tunnel = THREE.MathUtils.smoothstep(Math.min(m(from), -m(to)), -8, 16);
          // The eye opens up in the dark, so the exit glares white and settles once outside
          const dark = view === "orbit" || view === "heli" ? 0 : THREE.MathUtils.smoothstep(m(from), 0, 30) * (1 - THREE.MathUtils.smoothstep(m(to), 0, 45));
          renderer.toneMappingExposure = ATMO_CONFIG[s.atmosphere].exp * (1 + (s.atmosphere === "midnight" ? 0 : 0.75) * dark);
        }

        const inRunUp = rt.playbackTimeSec < 0;
        s.rivals.forEach((lap, i) => {
          const ghost = rt.ghosts.get(lap.key);
          // A rival without a run-up joins at the line
          const visible = !inRunUp || lap.runUp.length > 0;
          if (ghost) ghost.group.visible = visible;
          if (!visible) return;
          const g = sampleDriverAtTime(lap, rt.playbackTimeSec, s.circuit);
          // Laps start together, so ghosts would sit inside the selected car: ease them alongside when they are close
          if (s.isDuel) rivalTailM = Math.max(0, (sampled.x - g.x) * sampled.tangent[0] + (sampled.z - g.z) * sampled.tangent[2]);
          const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(g.x - sampled.x, g.z - sampled.z), 4, 16);
          const aside = near * (i % 2 ? 2.4 : -2.4);
          g.x += g.right[0] * aside; g.z += g.right[2] * aside;
          ghost?.update({
            pos: [g.x, g.y, g.z], tangent: g.tangent, up: g.up,
            opacity: s.isDuel ? 1 : 1 - near * 0.7,
          });
          place(lap, g, false);
          if (shouldSnap && s.isDuel) {
            const gapSec = lapTimeAtProgress(lap, sampled.progress) - rt.playbackTimeSec;
            // The one who finishes first starts the next lap: read the distance the short way round
            const lead = wrap01(sampled.progress - g.progress + 0.5) - 0.5;
            rival = { key: lap.key, speedKph: g.speed, gapSec, gapM: lead * s.circuit.totalLengthM };
          }
        });
      }

      if (shouldSnap) {
        if (primaryLap && primarySample) {
          const [s1End, s2End] = s.circuit.sectorBoundaries;
          const progress = rt.playbackTimeSec < 0 ? 0 : primarySample.progress;
          snapshot = {
            lapTimeSec: rt.playbackTimeSec, totalLapSec, runUpSec: -startSec, progress,
            speedKph: primarySample.speed, throttle: primarySample.throttle, brake: primarySample.brake,
            gear: primarySample.gear, rpm: crankRpm(primaryLap.gearRatios, primarySample), drsActive: primarySample.drs, sector: primarySample.sector,
            s1TimeSec: progress >= s1End ? primaryLap.s1Sec : null,
            s2TimeSec: progress >= s2End ? primaryLap.s2Sec : null,
            nextCorner: findNextCorner(s.circuit, primarySample.progress), carDots, rival,
          };
        } else {
          const f0 = sampleFrameAtProgress(s.circuit, 0);
          snapshot = {
            lapTimeSec: 0, totalLapSec: 90, runUpSec: 0, progress: 0, speedKph: 0, throttle: 0, brake: 0,
            gear: 1, rpm: 6200, drsActive: false, sector: f0.sector, s1TimeSec: null, s2TimeSec: null,
            nextCorner: findNextCorner(s.circuit, 0), carDots: [], rival: null,
          };
        }
      }

      if (view !== lastView) { rt.snapCamera = true; lastView = view; }
      cut ||= rt.snapCamera || view === "orbit" || !activeCar || !blurOn || calm.matches;
      updateCamera(activeCar, view, dt, nowMs);
      if (activeCar && primarySample && primaryLap && audio.getMode() !== "off") {
        audio.update({
          speedKph: primarySample.speed, rpm: crankRpm(primaryLap.gearRatios, primarySample), gear: primarySample.gear,
          throttle: primarySample.throttle, brake: primarySample.brake,
          camera: view, tunnel, team: primaryLap.teamName, ersBoosting: false, isPlaying: !s.isPaused,
        });
      }
      // Paused, a full GPU frame is drawn only when asked for (seek, asset ready, prop change, recording) or when the camera moved; the canvas keeps the last picture
      readPoseSig(poseSig);
      let needFrame = frameDirty || !advanceTime || !s.isPaused || recorder?.state === "recording";
      // The eased camera settles exponentially; below 2e-4 (a fraction of a pixel) the rest is not worth a frame
      for (let i = 0; i < poseSig.length && !needFrame; i++) needFrame = Math.abs(poseSig[i] - lastPoseSig[i]) > 2e-4;
      if (needFrame) {
        frameDirty = false; lastPoseSig.set(poseSig);
        updateSun(activeCar, view);
        composer.readBuffer.resolveDepthBuffer = lens.expose(camera, cut ? 0 : dt, cut ? [] : carsRoot.children.filter((o) => o instanceof THREE.Group && o.visible));
        composer.render();
        drawOverlay(view, activeCar, tags, showSeason ? tags.length : 4);
        if (!firstFrameShown && rt.track) { firstFrameShown = true; performance.mark("s07-first-frame"); settleFirstFrame(); s.onFirstFrame?.(); }
      }
      if (snapshot) { lastSnapshotMs = nowMs; s.onSnapshot(snapshot); }
    };

    // Imperative Engine Handle + 60fps Video Recorder + HyperFrames Hook
    let recorder: MediaRecorder | null = null, recChunks: Blob[] = [], recMime = "video/webm";
    let recStream: MediaStream | null = null, stopRecResolve: ((blob: Blob | null) => void) | null = null;

    const seekToTime = (timeSec: number) => {
      const totalSec = Math.max(1, stateRef.current.activeLap?.lapTimeSec ?? 90);
      rt.playbackTimeSec = timeSec <= totalSec ? timeSec : timeSec % totalSec; // Below zero is the run-up; the frame clamps it
      rt.resetAllTrails(); rt.snapCamera = true;
      stepAndRender(0.016, performance.now(), true, false);
    };
    const seekToProgress = (progress: number) => {
      const primary = stateRef.current.activeLap;
      if (primary) seekToTime(lapTimeAtProgress(primary, progress));
    };
    const jumpCorner = (delta: -1 | 1) => {
      const s = stateRef.current;
      if (s.circuit.corners.length === 0) return;
      const curU = s.activeLap && rt.playbackTimeSec >= 0 ? sampleDriverAtTime(s.activeLap, rt.playbackTimeSec, s.circuit).progress : -1;
      // A jump lands a little before the corner, so the next jump compares landing spots or it would find the same corner again
      const spots = s.circuit.corners.map((c) => Math.max(0, c.progress - 0.014)).sort((a, b) => a - b);
      const target = delta === 1 ? (spots.find((u) => u > curU + 0.002) ?? spots[0]) : spots.reverse().find((u) => u < curU - 0.008);
      // Back from the first corner is the start of the run-up
      if (target === undefined) seekToTime(Number.NEGATIVE_INFINITY);
      else seekToProgress(target);
    };

    const startRecording = (): boolean => {
      if (recorder?.state === "recording") return true;
      if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") return false;
      try {
        recMime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"]
          .find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
        recStream = canvas.captureStream(60); recChunks = [];
        recorder = recMime
          ? new MediaRecorder(recStream, { mimeType: recMime, videoBitsPerSecond: 10_000_000 })
          : new MediaRecorder(recStream);
        recorder.ondataavailable = (ev) => { if (ev.data.size > 0) recChunks.push(ev.data); };
        recorder.onstop = () => {
          const blob = recChunks.length > 0 ? new Blob(recChunks, { type: recMime || "video/webm" }) : null;
          recChunks = []; recStream?.getTracks().forEach((t) => t.stop()); recStream = null; recorder = null;
          stateRef.current.onRecordingStateChange?.(false);
          stopRecResolve?.(blob); stopRecResolve = null;
        };
        recorder.start(250);
        stateRef.current.onRecordingStateChange?.(true);
        return true;
      } catch {
        recStream?.getTracks().forEach((t) => t.stop()); recStream = null; recorder = null;
        return false;
      }
    };

    const stopRecording = (): Promise<Blob | null> => {
      if (!recorder || recorder.state === "inactive") {
        stateRef.current.onRecordingStateChange?.(false);
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        stopRecResolve = resolve;
        try { recorder?.stop(); } catch { stopRecResolve = null; stateRef.current.onRecordingStateChange?.(false); resolve(null); }
      });
    };

    const engineRefObj = stateRef.current.engineRef;
    engineRefObj.current = { resetOrbitView, setTopView, seekToProgress, seekToTime, jumpCorner, startRecording, stopRecording };

    window.__slipstreamHyperframe = {
      seek: seekToTime,
      getDuration: () => Math.max(1, stateRef.current.activeLap?.lapTimeSec ?? 90),
      setCamera: (mode) => {
        rt.cameraOverride = mode; rt.lookYaw = 0; rt.lookPitch = 0; rt.snapCamera = true;
        if (mode === "orbit") resetOrbitView();
        stepAndRender(0.016, performance.now(), false, false);
      },
    };

    // Input Listeners, ResizeObserver & 60fps Loop
    const ac = new AbortController();
    const { signal } = ac;
    const onOrbitStart = () => { rt.orbitAutoAfterMs = Number.POSITIVE_INFINITY; };
    const onOrbitEnd = () => { rt.orbitAutoAfterMs = performance.now() + 4500; };
    controls.addEventListener("start", onOrbitStart);
    controls.addEventListener("end", onOrbitEnd);

    let dragPtrId: number | null = null, lastX = 0, lastY = 0;
    canvas.addEventListener("pointerdown", (e) => {
      if (resolveCamMode() === "orbit" || e.button !== 0) return;
      dragPtrId = e.pointerId; lastX = e.clientX; lastY = e.clientY; rt.isDraggingLook = true;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      if (!rt.isDraggingLook || e.pointerId !== dragPtrId) return;
      rt.lookYaw = clamp(rt.lookYaw - (e.clientX - lastX) * 0.0055, -1.45, 1.45);
      rt.lookPitch = clamp(rt.lookPitch - (e.clientY - lastY) * 0.0042, -0.52, 0.72);
      lastX = e.clientX; lastY = e.clientY;
    }, { signal });
    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== dragPtrId) return;
      rt.isDraggingLook = false; dragPtrId = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    canvas.addEventListener("pointerup", endDrag, { signal });
    canvas.addEventListener("pointercancel", endDrag, { signal });
    // Keeps the canvas in place; the page shows Retry and "Back to 2D map", and a restore remounts this canvas (fresh resources, same lap)
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault(); contextLost = true;
      stateRef.current.onContextLost?.(rt.playbackTimeSec);
    }, { signal });
    // A canvas already replaced by Retry is detached: its late restore event must not remount the new one
    canvas.addEventListener("webglcontextrestored", () => { if (canvas.isConnected) stateRef.current.onContextRestored?.(); }, { signal });
    window.addEventListener("blur", () => { rt.isDraggingLook = false; }, { signal });
    // The first frame back from a hidden tab must not read as one slow frame
    document.addEventListener("visibilitychange", () => { lastFrameMs = performance.now(); }, { signal });

    let quality = 1;
    const resize = (w: number, h: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr) * quality;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      composer.setPixelRatio(dpr); composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      syncOverlay(w, h);
      requestFrame();
    };
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (!entry) return;
      resize(Math.max(1, Math.floor(entry.contentRect.width)), Math.max(1, Math.floor(entry.contentRect.height)));
    });
    resizeObserver.observe(container);

    let rafId = 0, slowMs = 0, slowFrames = 0;
    const loop = (nowMs: number) => {
      rafId = window.requestAnimationFrame(loop);
      // Below ~52 fps for 60 frames (a steady 60 Hz display averages 16.7 ms, so it must not trip): drop the motion blur, then to 2x MSAA; below ~45 fps: trade resolution for smoothness (gaps over 250 ms are tab switches or loading)
      // shortcut: quality never climbs back until the page reloads, add recovery if short GPU spikes prove common
      const gapMs = nowMs - lastFrameMs;
      if (!stateRef.current.isPaused) stateRef.current.onFrameGap?.(gapMs);
      if (gapMs < 250 && quality > 0.5) {
        slowMs += gapMs; slowFrames++;
        if (slowFrames === 60) {
          const mean = slowMs / 60, rts = [composer.renderTarget1, composer.renderTarget2];
          if (mean > 19 && blurOn) blurOn = false;
          else if (mean > 19 && rts[0].samples > 2) {
            // Cheapest first: 2x instead of 4x MSAA saves about 3 ms at 1440x810 on integrated GPUs, and costs less than a smaller picture
            for (const t of rts) { t.samples = 2; t.dispose(); }
          } else if (mean > 22) { quality = Math.max(0.5, quality * 0.8); resize(cssW, cssH); }
          slowMs = slowFrames = 0;
        }
      }
      const dt = clamp((nowMs - lastFrameMs) * 0.001, 0.001, 0.05);
      lastFrameMs = nowMs;
      if (document.hidden) return; // A background tab draws nothing; the first frame back clamps dt
      stepAndRender(dt, nowMs, false, true);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      ac.abort();
      controls.removeEventListener("start", onOrbitStart);
      controls.removeEventListener("end", onOrbitEnd);
      if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch { /* ignore */ } }
      recStream?.getTracks().forEach((t) => t.stop());
      delete window.__slipstreamHyperframe;
      engineRefObj.current = null;
      runtimeRef.current = null;
      sky.dispose(); keyLight.shadow.dispose();
      audio.dispose(); controls.dispose(); bloomPass.dispose(); lens.dispose(); composer.dispose(); renderer.dispose();
    };
  }, []);

  // 2. Road first, scenery after the first picture. The map downloads meanwhile, but only its build waits.
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const scenery = sceneryFor(props.circuitId);
    let cancelled = false, track: BuiltTrackMeshes | null = null, env: BuiltNightEnvironment | null = null;
    const loaded = loadScenery(props.circuitId);
    try {
      track = buildTrackMeshes(props.circuit, scenery);
      rt.turnSky(scenery.sunTurn ?? 0);
      rt.scene.add(track.group);
      rt.track = track; rt.playbackTimeSec = stateRef.current.resumeAtSec ?? Number.NEGATIVE_INFINITY; rt.snapCamera = true; rt.requestFrame();
      track.setLayers(stateRef.current.layers);
      rt.resetOrbitView();
      performance.mark("s07-track"); // the s07 marks are read by scripts/measure-switch.mjs
      stateRef.current.onTrackReady?.();
    } catch (err) { stateRef.current.onLoadError?.(assetError(err)); }
    void (async () => {
      // shortcut: a car that never answers delays the scenery by 5 s at most, then it comes anyway
      await Promise.all([loaded, rt.firstFrame, Promise.race([rt.carSettled, new Promise((r) => setTimeout(r, 5000))])]);
      await new Promise(requestAnimationFrame); // the first picture is on screen by the next frame; a timer starves behind slow frames
      if (cancelled || !track) return;
      performance.mark("s07-env-start");
      try {
        env = buildNightEnvironment(props.circuit, scenery, props.circuitId, stateRef.current.quality);
        rt.scene.add(env.group);
        rt.env = env;
        setCredit(mapOf(props.circuitId)?.credit ?? null);
        env.architectureGroup.visible = stateRef.current.layers.architecture;
        rt.applyAtmosphere(stateRef.current.atmosphere);
        rt.requestFrame();
        performance.mark("s07-env");
      } catch (err) { console.warn("3D scenery:", err); } // The road and the car stay: scenery is not worth the page
    })();
    return () => {
      cancelled = true;
      if (env) { rt.scene.remove(env.group); env.dispose(); if (rt.env === env) rt.env = null; }
      if (track) { rt.scene.remove(track.group); track.dispose(); if (rt.track === track) rt.track = null; }
    };
  }, [props.circuit, props.circuitId]);

  // 3. One detailed car for the selected driver; switching driver only repaints it
  const activeSeason = props.activeLap?.season ?? null;
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    if (activeSeason == null) { rt.settleCar(); return; }
    preloadF1CarModels(activeSeason);
    let cancelled = false, visual: F1CarVisual | null = null;
    void createRealF1CarVisual({ seasonYear: activeSeason, teamColorHex: "#ffffff" }).then((v) => {
      if (cancelled) { v.dispose(); return; }
      visual = v;
      const s = stateRef.current, showTrail = s.layers.racingLine || s.cameraMode === "orbit";
      v.setShowTrail(showTrail);
      rt.carsRoot.add(v.group, v.trailMesh, v.sparksPoints, v.smokeMesh, v.marksMesh);
      // Without a lap yet, the next frame paints and places it
      rt.car = { visual: v, lap: null, lastProgress: -1, lastSpeedKph: null, smoothLongG: 0, showTrail };
      rt.requestFrame();
      performance.mark("s07-car");
    }).catch((err: unknown) => { if (!cancelled) stateRef.current.onLoadError?.(assetError(err)); }).finally(rt.settleCar);
    return () => {
      cancelled = true;
      rt.car = null;
      if (visual) { rt.carsRoot.remove(visual.group, visual.trailMesh, visual.sparksPoints, visual.smokeMesh, visual.marksMesh); visual.dispose(); }
    };
  }, [activeSeason]);

  // 3b. A ghost for every rival, in the car shape of its own season
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    let cancelled = false;
    const ghosts = new Map<string, GhostCarVisual>();
    rt.ghosts = ghosts;
    for (const lap of props.rivals) {
      createGhostCarVisual({ seasonYear: lap.season, teamColorHex: lap.teamColor }).then((ghost) => {
        if (cancelled) { ghost.dispose(); return; }
        ghost.group.visible = false;
        rt.carsRoot.add(ghost.group);
        ghosts.set(lap.key, ghost);
        rt.requestFrame();
      }).catch(() => { /* No model, no ghost: the map, tags and gap still work */ });
    }
    return () => {
      cancelled = true;
      for (const ghost of ghosts.values()) { rt.carsRoot.remove(ghost.group); ghost.dispose(); }
      ghosts.clear();
    };
  }, [props.rivals]);

  // 4. Lightweight Reactive Sync Effects (Zero rAF Restarts)
  useEffect(() => { runtimeRef.current?.applyAtmosphere(props.atmosphere); }, [props.atmosphere]);
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.track?.setLayers(props.layers);
    if (rt.env) rt.env.architectureGroup.visible = props.layers.architecture;
  }, [props.layers]);
  useEffect(() => { runtimeRef.current?.audio.setMode(props.audioMode); }, [props.audioMode]);
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.cameraOverride = null; rt.lookYaw = 0; rt.lookPitch = 0; rt.snapCamera = true;
    rt.resetAllTrails();
    if (props.cameraMode === "orbit") rt.resetOrbitView();
  }, [props.cameraMode]);
  useEffect(() => {
    const rt = runtimeRef.current;
    if (rt) rt.snapCamera = true;
  }, [props.activeLap?.key]);
  useEffect(() => { runtimeRef.current?.flyTour(props.tourStop ?? null); }, [props.tourStop]);
  // Paused, these change the picture without moving the camera: draw the new state once
  useEffect(() => {
    runtimeRef.current?.requestFrame();
  }, [props.isPaused, props.activeLap, props.rivals, props.isDuel, props.cameraMode, props.layers]);

  if (webglError) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-surface-sunken p-6 text-center">
        <div className="max-w-md rounded-xl border border-white/10 bg-slate-950/90 p-6 shadow-2xl backdrop-blur-md">
          <p className="text-xs text-rose-400">WebGL Renderer Unavailable</p>
          <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          <p className="mt-3 text-xs text-slate-500">Ensure hardware acceleration is enabled in your browser settings and reload the page.</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} data-render-quality={props.quality ?? DEFAULT_RENDER_QUALITY} className="relative h-full w-full overflow-hidden bg-surface-sunken select-none">
      <canvas ref={webglCanvasRef} className="block h-full w-full touch-none" />
      <canvas ref={overlayCanvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      {credit && (
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" title={credit.join("\n")}
          className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap text-[9px] leading-[9px] text-white/75 [text-shadow:0_0_3px_#000] hover:text-white hover:underline">
          {credit[0]}
        </a>
      )}
    </div>
  );
}
