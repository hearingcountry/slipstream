import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import type { NightFlightAtmosphere } from "./nightflight-types";

const SHUTTER_SEC = 1 / 100;
const MAX_CARS = 24;

/** Reads the bits, because Direct3D drops comparisons and isnan() that only matter for invalid numbers. */
export const INVALID_GLSL = (x: string) => `(floatBitsToUint(${x}) & 0x7f800000u) == 0x7f800000u`;

/** Tints of the dark and the bright half, contrast, colour, vignette: applied to the finished exposure. */
const GRADES: Record<NightFlightAtmosphere, { shade: number[]; light: number[]; contrast: number; colour: number; vignette: number }> = {
  daylight: { shade: [0.9, 0.98, 1.12], light: [1.05, 1.0, 0.93], contrast: 0.3, colour: 1.1, vignette: 0.3 },
  dusk: { shade: [0.96, 0.96, 1.08], light: [1.04, 1.0, 0.95], contrast: 0.2, colour: 1.05, vignette: 0.35 },
  midnight: { shade: [1.0, 1.0, 1.0], light: [1.02, 1.0, 0.97], contrast: 0.12, colour: 1.08, vignette: 0.4 },
};

/**
 * The last pass, in place of the plain output pass: shutter blur, tone curve, light grade and dither in one draw.
 * The blur follows the camera through the depth buffer. Alpha of the picture says what rides along: 1 stands still, 0 is a car.
 */
export class LensPass extends Pass {
  /** Two box meshes that mark the cars; they belong in the scene and draw nothing visible. */
  readonly carMask = new THREE.Group();
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null }, tDepth: { value: null }, uToPrev: { value: new THREE.Matrix4() }, uToCar: { value: new THREE.Matrix4() }, uPlanes: { value: new THREE.Vector2() },
      uTanHalf: { value: new THREE.Vector2() }, uScale: { value: 0 }, uSeed: { value: 0 },
      uShade: { value: new THREE.Vector3() }, uLight: { value: new THREE.Vector3() }, uLook: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform mat4 uToPrev, uToCar; uniform vec2 uPlanes, uTanHalf; uniform float uScale, uSeed;
      uniform vec3 uShade, uLight, uLook;
      const vec2 MOST = vec2(0.075, 0.12); // Longest streak, as a share of the picture
      float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      // Whole pixels only: a blend of two would let a little of a brake light slip into the road
      vec4 pixel(vec2 uv, vec2 size) { return texelFetch(tColor, clamp(ivec2(uv * size), ivec2(0), ivec2(size) - 1), 0); }
      float metres(vec2 uv) { return uPlanes.y / (texture2D(tDepth, uv).r * 2.0 - 1.0 + uPlanes.x); }
      void main() {
        vec4 c = texture2D(tColor, vUv); vec3 col = c.rgb; float noise = ign(gl_FragCoord.xy + uSeed);
        if (uScale > 0.0) {
          vec2 size = vec2(textureSize(tColor, 0)); float still = smoothstep(0.15, 0.8, c.a), far = metres(vUv), turn = noise * 6.2831853;
          // The nearest thing within a few pixels leads, so thin posts smear past their own outline; cars never do
          vec2 o = vec2(cos(turn), sin(turn)) * (0.4 + 0.6 * fract(noise * 7.31)) * size.y * 0.009 / size;
          if (pixel(vUv + o, size).a > 0.97) far = min(far, metres(vUv + o));
          if (pixel(vUv - o, size).a > 0.97) far = min(far, metres(vUv - o));
          vec4 eye = vec4((vUv * 2.0 - 1.0) * uTanHalf * far, -far, 1.0), p = uToPrev * eye;
          // The road right beside the followed car holds its shadow, which rides along too
          vec2 beside = max(abs((uToCar * eye).xz) - vec2(1.0, 2.5), 0.0); still *= smoothstep(0.0, 0.7, length(beside));
          vec2 v = p.w > 0.05 ? (vUv - (p.xy / p.w * 0.5 + 0.5)) * uScale : vec2(0.0);
          v /= max(1.0, length(v / MOST));
          float run = length(v * size);
          if (still > 0.01 && run > 1.0) {
            float n = clamp(ceil(run / 3.0), 4.0, 14.0); vec3 sum = col; float w = 1.0;
            for (float i = 0.0; i < n; i++) {
              vec4 q = pixel(vUv + v * ((i + noise) / n - 0.5), size);
              float k = step(0.97, q.a); // What stands still never picks up a car, or cars would grow halos
              sum += min(q.rgb, vec3(12.0)) * k; w += k;
            }
            col = mix(col, sum / w, still * min(1.0, run - 1.0));
          }
        }
        gl_FragColor = vec4(${INVALID_GLSL("dot(col, col)")} ? vec3(0.0) : max(col, vec3(0.0)), 1.0);
        #include <tonemapping_fragment>
        col = gl_FragColor.rgb;
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, uLook.y) * mix(uShade, uLight, smoothstep(0.0, 0.45, l));
        col = mix(col, col * col * (3.0 - 2.0 * col), uLook.x); // In linear light the S-curve mostly deepens the shadows
        vec2 e = vUv - 0.5; col *= 1.0 - dot(e, e) * uLook.z;
        gl_FragColor.rgb = clamp(col, 0.0, 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb += (noise - 0.5) / 255.0; // Skies are smooth enough to show 8-bit steps
      }`,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  private readonly quad = new FullScreenQuad(this.mat);
  private readonly boxes: THREE.InstancedMesh[];
  private readonly previousViewProjection = new THREE.Matrix4();
  private readonly box = new THREE.Matrix4().makeScale(2.3, 1.36, 6.2).setPosition(0, 0.7, 0);
  private readonly one = new THREE.Vector3(1, 1, 1);
  private primed = false;

  constructor() {
    super();
    this.needsSwap = false; // Always reads the same target, so the composer's second one is never allocated
    // A pixel lies in a box when it is behind its front and before its back: count both in alpha, leave the colour alone
    const side = (back: boolean) => {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true, fog: false, toneMapped: false, depthWrite: false,
        side: back ? THREE.BackSide : THREE.FrontSide, depthFunc: back ? THREE.GreaterEqualDepth : THREE.GreaterDepth,
        blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
        blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, blendEquationAlpha: back ? THREE.ReverseSubtractEquation : THREE.AddEquation,
      });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, MAX_CARS);
      mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.name = "LensCarMask";
      return mesh;
    };
    this.boxes = [side(true), side(false)];
    this.carMask.add(...this.boxes);
    this.carMask.visible = false;
  }

  setGrade(a: NightFlightAtmosphere) {
    const g = GRADES[a], u = this.mat.uniforms;
    u.uShade.value.fromArray(g.shade); u.uLight.value.fromArray(g.light); u.uLook.value.set(g.contrast, g.colour, g.vignette);
  }

  /**
   * Call with the final camera of every frame. `dt` is the time since the last one, or 0 when the picture must stay sharp:
   * paused, scrubbing, orbiting, or the first frame after a cut. Returns whether this frame needs its depth.
   */
  expose(camera: THREE.PerspectiveCamera, dt: number, cars: THREE.Object3D[]): boolean {
    const u = this.mat.uniforms, on = dt > 0 && this.primed && cars.length > 0;
    camera.updateMatrixWorld();
    u.uScale.value = on ? SHUTTER_SEC / dt : 0;
    if (on) {
      const e = camera.projectionMatrix.elements;
      u.uToPrev.value.multiplyMatrices(this.previousViewProjection, camera.matrixWorld);
      u.uPlanes.value.set(e[10], e[14]); u.uTanHalf.value.set(1 / e[0], 1 / e[5]);
      u.uSeed.value = (u.uSeed.value + 5.588238) % 357;
      const count = Math.min(MAX_CARS, cars.length);
      u.uToCar.value.compose(cars[0].position, cars[0].quaternion, this.one).invert().multiply(camera.matrixWorld);
      for (const mesh of this.boxes) {
        for (let i = 0; i < count; i++) {
          mesh.instanceMatrix.array.set(mCar.compose(cars[i].position, cars[i].quaternion, this.one).multiply(this.box).elements, i * 16);
        }
        mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
      }
    }
    this.carMask.visible = on;
    this.previousViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.primed = true;
    return on;
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    this.mat.uniforms.tColor.value = read.texture; this.mat.uniforms.tDepth.value = read.depthTexture;
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose() {
    for (const mesh of this.boxes) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); }
    this.mat.dispose(); this.quad.dispose();
  }
}

const mCar = new THREE.Matrix4();
