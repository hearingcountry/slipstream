import * as THREE from "three";
import type { NightFlightAtmosphere } from "./nightflight-types";
import { C, GLSL_NOISE } from "./nightflight-scene-builders";

// Sun azimuths match the two photographed skies (Poly Haven, CC0); the dusk key light is lifted off the horizon.
export const SUN_DIR: Record<NightFlightAtmosphere, THREE.Vector3> = {
  daylight: new THREE.Vector3(0.567, 0.727, -0.386),
  dusk: new THREE.Vector3(0.61, 0.27, -0.745).normalize(),
  midnight: new THREE.Vector3(0.43, 0.82, 0.36).normalize(),
};

const GROUND_BOUNCE: Record<NightFlightAtmosphere, string> = { daylight: "#5d6650", dusk: "#4a3f3c", midnight: "#0b0e14" };

export interface NightFlightSky {
  applyAtmosphere: (a: NightFlightAtmosphere) => void;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/** Sky dome plus the image-based light made from it. Photo skies load on first use; a gradient stands in until then. */
export function createSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene): NightFlightSky {
  const uniforms = {
    uTime: { value: 0 }, uMap: { value: null as THREE.Texture | null }, uPhoto: { value: 0 }, uGain: { value: 1 },
    uZenith: { value: C("#02040a") }, uHorizon: { value: C("#101a2c") }, uGround: { value: C("#0b0e14") }, uStars: { value: 1 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir; varying float vU;
        void main() {
          vDir = position; vU = uv.x;
          vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * (position * 100.0), 1.0);
          gl_Position = vec4(clip.xy, clip.w * 0.99998, clip.w);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime, uPhoto, uGain, uStars; uniform sampler2D uMap; uniform vec3 uZenith, uHorizon, uGround;
        varying vec3 vDir; varying float vU;
        ${GLSL_NOISE}
        void main() {
          vec3 dir = normalize(vDir); float elev = dir.y;
          vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, elev));
          if (uPhoto > 0.5) col = texture2D(uMap, vec2(vU, clamp(asin(clamp(elev, 0.0, 1.0)) / 1.5707963, 0.004, 0.996))).rgb * uGain;
          if (uStars > 0.5 && elev > 0.04) {
            vec2 suv = vec2(atan(dir.z, dir.x) * 46.0, asin(clamp(elev, -1.0, 1.0)) * 92.0);
            vec2 cell = floor(suv), f = fract(suv) - vec2(0.5);
            float rnd = hash21(cell);
            if (rnd > 0.978) {
              vec2 j = vec2(hash21(cell + vec2(17.3, 5.1)), hash21(cell + vec2(43.1, 19.7))) - vec2(0.5);
              col += vec3(0.85, 0.9, 1.0) * smoothstep(0.13, 0.015, length(f - j * 0.48)) * (0.78 + 0.22 * sin(uTime * (1.2 + rnd * 2.4) + rnd * 60.0)) * smoothstep(0.04, 0.28, elev) * 0.5;
            }
          }
          col = mix(col, uGround, smoothstep(0.0, -0.08, elev));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide, depthWrite: false, fog: false,
    }),
  );
  dome.name = "AtmosphericSkyDome";
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  scene.add(dome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const photos = new Map<NightFlightAtmosphere, THREE.Texture>();
  // Keyed by what was baked, so the stand-in gradient and the photo each bake once
  const lights = new Map<string, THREE.WebGLRenderTarget>();
  let active: NightFlightAtmosphere = "daylight", disposed = false;

  const show = (a: NightFlightAtmosphere) => {
    const photo = photos.get(a) ?? null, key = `${a}${photo ? "-photo" : ""}`;
    uniforms.uMap.value = photo;
    uniforms.uPhoto.value = photo ? 1 : 0;
    uniforms.uGain.value = a === "daylight" ? 1.35 : 1.15;
    uniforms.uStars.value = a === "midnight" ? 1 : 0;
    uniforms.uZenith.value.set(a === "midnight" ? "#02040a" : a === "dusk" ? "#3b3f6b" : "#3f7fc4");
    uniforms.uHorizon.value.set(a === "midnight" ? "#131d30" : a === "dusk" ? "#c98d6d" : "#bcd4e6");
    uniforms.uGround.value.set(GROUND_BOUNCE[a]);
    let light = lights.get(key);
    if (!light) {
      const bake = new THREE.Scene();
      bake.add(dome);
      light = pmrem.fromScene(bake, 0, 0.1, 100);
      scene.add(dome);
      lights.set(key, light);
    }
    scene.environment = light.texture;
  };

  return {
    applyAtmosphere: (a) => {
      active = a;
      show(a);
      if (a === "midnight" || photos.has(a)) return;
      new THREE.TextureLoader().load(`/textures/sky-${a === "dusk" ? "dusk" : "day"}.webp`, (tex) => {
        if (disposed || photos.has(a)) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        photos.set(a, tex);
        if (active === a) show(a);
      });
    },
    update: (elapsedSec) => { uniforms.uTime.value = elapsedSec; },
    dispose: () => {
      disposed = true;
      scene.environment = null;
      photos.forEach((t) => t.dispose());
      lights.forEach((l) => l.dispose());
      pmrem.dispose(); dome.geometry.dispose(); dome.material.dispose();
    },
  };
}
