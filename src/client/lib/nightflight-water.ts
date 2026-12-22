import * as THREE from "three";
import { GLSL_NOISE } from "./nightflight-scene-builders";

/** Open water out to the horizon. Every wave octave fades out before it gets smaller than a pixel, so nothing shimmers from above. */
export function buildWater(cx: number, cz: number, seaY: number, uTime: { value: number }): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({ color: 0x0a4152, roughness: 0.1, metalness: 0, envMapIntensity: 1.15 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        varying vec3 vWPos; uniform float uTime;
        ${GLSL_NOISE}
        // Slope of one drifting noise octave; two layers slide across each other so it never reads as a scrolling texture
        vec2 ripple(vec2 p, float size, float amp, float foot) {
          float keep = 1.0 - smoothstep(0.18, 0.55, foot / size);
          if (keep <= 0.0) return vec2(0.0);
          float t = uTime * 1.6 / sqrt(size), e = 0.12;
          mat2 turn = mat2(0.6, 0.8, -0.8, 0.6);
          vec2 a = p / size + vec2(0.31, 0.17) * t, b = turn * p / size - vec2(0.12, 0.27) * t;
          float h = vnoise(a) + vnoise(b);
          return vec2(vnoise(a + vec2(e, 0.0)) + vnoise(b + turn[0] * e) - h, vnoise(a + vec2(0.0, e)) + vnoise(b + turn[1] * e) - h) / e * amp * keep;
        }`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        vec2 wp = vWPos.xz, fpx = dFdx(wp), fpy = dFdy(wp);
        float foot = sqrt(max(dot(fpx, fpx), dot(fpy, fpy)));
        float gust = fbm2(wp * 0.006 + uTime * 0.004); // Calm and ruffled patches
        diffuseColor.rgb *= 0.75 + 0.5 * fbm2(wp * 0.013 + 4.0);`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `
        // Waves too small to draw still blur the reflection
        float roughnessFactor = mix(roughness, 0.3, smoothstep(0.1, 3.0, foot)) + 0.08 * gust;`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        vec2 sl = (ripple(wp, 13.0, 0.05, foot) + ripple(wp, 4.7, 0.055, foot) + ripple(wp, 1.7, 0.05, foot) + ripple(wp, 0.55, 0.035, foot)) * (0.45 + 1.1 * gust);
        normal = normalize((viewMatrix * vec4(normalize(vec3(-sl.x, 1.0, -sl.y)), 0.0)).xyz);`);
  };
  mat.customProgramCacheKey = () => "water";
  const water = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), mat);
  water.name = "Water";
  water.position.set(cx, seaY, cz);
  water.receiveShadow = true;
  return water;
}
