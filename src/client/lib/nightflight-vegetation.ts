import * as THREE from "three";
import { GLSL_NOISE, clamp } from "./nightflight-scene-builders";
import { mulberry } from "./nightflight-noise";
import { SHEET_GLSL, TREE_SHAPES, paintSheet } from "./nightflight-tree-data";

// ============================================================================
// Trees come in two versions of the same model: leaf cards for the ones beside the camera, and one camera-facing picture
// for everything else. The pictures are taken from the leaf-card model itself on the first frame (colour and surface
// direction, from all sides), so both have the same outline and take the light the same way. They dissolve into each
// other leaf by leaf over a few metres, so nothing pops.
// ============================================================================

export type TreeKind = (typeof TREE_SHAPES)[number]["kind"];

const ATLAS_W = 2048, TURNS = 8;
// Seen from the side, from 45 degrees up and from straight above; pixels per tree height
const VIEWS = [{ up: 0.09, px: 184 }, { up: Math.PI / 4, px: 128 }, { up: Math.PI / 2, px: 112 }];

export interface TreeSpot {
  kind: TreeKind; x: number; y: number; z: number; height: number;
  open?: boolean; // stands alone or at the edge: branches down to the ground
  shade?: number; // brightness of the whole stand, around 1
}

/** Leaves scatter light: soft on the shaded side, and glowing when the sun is behind them. They have no sheen at this scale. */
const softLeaves = (shader: string) => shader
  .replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment
    .replace("float dotNL = saturate( dot( geometryNormal, directLight.direction ) );", /* glsl */ `
      float facing = dot(geometryNormal, directLight.direction), dotNL = saturate(mix(facing, facing * 0.72 + 0.28, leafK));
      vec3 through = leafK * vec3(1.0, 0.95, 0.4) * (0.14 * saturate(0.4 - facing) + 0.7 * pow(saturate(-dot(geometryViewDir, directLight.direction)), 4.0));`)
    .replace("vec3 irradiance = dotNL * directLight.color;", "vec3 irradiance = (dotNL + through) * directLight.color;"))
  .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.0); material.specularF90 = 0.0;")
  // With specular at zero the reflected-sky lookup is multiplied by zero: leave it out (a second environment sample per pixel)
  .replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );", "vec3 iblRadiance = vec3(0.0);"));

/** A tree reads the shadow map a crown's width nearer to the sun, clear of the picture that casts its own shadow. */
const BESIDE_SHADOW = (height: string) => /* glsl */ `
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    worldPosition.xyz -= normalize(vec3(directionalShadowMatrix[0][0].z, directionalShadowMatrix[0][1].z, directionalShadowMatrix[0][2].z)) * 0.5 * ${height};
  #endif
  #include <shadowmap_vertex>`;

interface Strip { at: THREE.Vector4; half: THREE.Vector2; px: number } // first cell in pixels, half its size in tree heights, pixels per tree height

const FAR_VERTEX = (shapes: number) => /* glsl */ `
  attribute vec4 aSpot, aLook; attribute vec3 aTint;
  uniform vec4 uStrips[${shapes * 3}]; uniform vec2 uHalf[${shapes * 3}]; uniform float uNearM;
  varying vec2 vP; varying float vCover; varying vec3 vTint, vPick;
  flat varying vec4 vLow, vHigh, vHalf, vTurn; flat varying vec3 vBack;
  vec3 farPoint() {
    int id = int(aLook.x + 0.5) * 3;
    vec3 c = aSpot.xyz + vec3(0.0, 0.5 * aSpot.w, 0.0);
    #ifdef TREE_SHADOW
      vBack = vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z);
      vCover = 1.0;
    #else
      vBack = cameraPosition - c;
      vCover = smoothstep(uNearM - 24.0, uNearM - 13.0, length(vBack));
    #endif
    vBack = normalize(vBack);
    vec3 right = normalize(vec3(vBack.z, 0.0, -vBack.x) + vec3(1e-4, 0.0, 0.0)), up = cross(vBack, right);
    bool high = vBack.y > 0.64;
    int a = id + (high ? 1 : 0);
    vLow = uStrips[a]; vHigh = uStrips[a + 1]; vHalf = vec4(uHalf[a], uHalf[a + 1]);
    // Which of the ${TURNS} sides faces us; the pictures swap over a narrow band half way between two of them
    float around = atan(vBack.x, vBack.z) - aLook.y, turn = fract(around / 6.2831853) * ${TURNS}.0, side = floor(turn);
    vPick = vec3(smoothstep(0.38, 0.62, turn - side), high ? smoothstep(0.86, 0.94, vBack.y) : smoothstep(0.34, 0.52, vBack.y), high ? 1.0 : 0.0);
    vTurn = vec4(side, mod(side + 1.0, ${TURNS}.0), cos(around), sin(around));
    vP = position.xy * 2.0 * max(vHalf.xy, vPick.y > 0.0 ? vHalf.zw : vHalf.xy);
    vTint = aTint;
    vec3 p = c + aSpot.w * (right * vP.x * aLook.z + up * vP.y);
    #ifdef TREE_SHADOW
      p -= vBack * vHalf.x * aSpot.w; // Behind the tree as the sun sees it, so it shades its neighbours and not itself
      p += vBack * max(0.0, (aSpot.y + 0.3 - p.y) / max(vBack.y, 0.2)); // but not below the ground: along the ray the shadow stays the same
    #else
      if (vCover <= 0.0) p = c; // Shown as leaf cards instead
    #endif
    return p;
  }
`;

const FAR_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor, uShape; uniform vec2 uAtlas;
  varying vec2 vP; varying float vCover; varying vec3 vTint, vPick;
  flat varying vec4 vLow, vHigh, vHalf, vTurn; flat varying vec3 vBack;
  /** Coverage of the tree here; the spot in the atlas comes out in uv. Between two pictures each leaf-sized patch picks one. */
  float farTree(out vec4 color, out vec4 shape) {
    float patch1 = vnoise(vP * 26.0) * 0.98 + 0.01;
    bool upper = patch1 < vPick.y, top = upper && vPick.z > 0.5;
    vec4 cell = upper ? vHigh : vLow; vec2 half2 = upper ? vHalf.zw : vHalf.xy, scale = cell.zw * 0.5 / half2;
    vec2 q = (top ? vec2(vP.x * vTurn.z - vP.y * vTurn.w, vP.x * vTurn.w + vP.y * vTurn.z) : vP) / half2;
    float side = top ? 0.0 : (1.0 - patch1 < vPick.x ? vTurn.y : vTurn.x);
    vec2 dx = dFdx(vP) * scale / uAtlas, dy = dFdy(vP) * scale / uAtlas, uv = (cell.xy + vec2(side * cell.z, 0.0) + (q * 0.5 + 0.5) * cell.zw) / uAtlas;
    float level = max(0.0, 0.5 * log2(max(max(dot(dx * uAtlas, dx * uAtlas), dot(dy * uAtlas, dy * uAtlas)), 1e-6)));
    color = textureGrad(uColor, uv, dx, dy); shape = textureGrad(uShape, uv, dx, dy);
    return color.a * step(max(abs(q.x), abs(q.y)), 1.0) * (1.0 + level * 0.14); // Smaller mip levels thin a crown out; give that back
  }
`;

/** Takes the pictures: every model from every side in one draw at double size, then halved, so leaf edges come out as true coverage. */
function takePictures(renderer: THREE.WebGLRenderer, models: THREE.BufferGeometry[], strips: Strip[], sheet: THREE.Texture | null, atlas: THREE.WebGLRenderTarget) {
  const scene = new THREE.Scene(), W = atlas.width, H = atlas.height, camera = new THREE.OrthographicCamera(0, W, H, 0, -1000, 1000);
  const outs = "layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oShape;";
  const paint = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uSheet: { value: sheet } },
    vertexShader: "in vec3 color; out vec3 vC, vN; out vec2 vU; void main() { vC = color; vU = uv; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `${outs} in vec3 vC, vN; in vec2 vU; uniform sampler2D uSheet;\n${SHEET_GLSL}
      void main() { vec4 t = readSheet(uSheet, vU); if (t.a < 0.45) discard; oColor = vec4(t.rgb * vC * 0.8, 1.0); oShape = vec4(normalize(vN) * 0.5 + 0.5, leafK); }`,
  });
  models.forEach((geo, m) => VIEWS.forEach(({ up }, k) => {
    const { at, px } = strips[m * 3 + k];
    for (let i = 0; i < (k === 2 ? 1 : TURNS); i++) {
      const a = (i / TURNS) * Math.PI * 2, back = new THREE.Vector3(Math.cos(up) * Math.sin(a), Math.sin(up), Math.cos(up) * Math.cos(a)), right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      const mesh = new THREE.Mesh(geo, paint);
      mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
      mesh.matrix.makeBasis(right, new THREE.Vector3().crossVectors(back, right), back).transpose().premultiply(new THREE.Matrix4().makeScale(px, px, px))
        .setPosition(0, 0, 0).multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0)).premultiply(new THREE.Matrix4().makeTranslation(at.x + (i + 0.5) * at.z, at.y + at.w / 2, 0));
      scene.add(mesh);
    }
  }));
  const big = new THREE.WebGLRenderTarget(W * 2, H * 2, { count: 2, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  big.textures[0].colorSpace = THREE.SRGBColorSpace;
  const halve = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, uniforms: { a: { value: big.textures[0] }, b: { value: big.textures[1] } },
    vertexShader: "out vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }",
    fragmentShader: `${outs} in vec2 vU; uniform sampler2D a, b; void main() { oColor = texture(a, vU); oShape = texture(b, vU); }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), halve), flat = new THREE.Scene();
  quad.frustumCulled = false; flat.add(quad);
  const target = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.setClearColor(0, 0); renderer.autoClear = true;
  renderer.setRenderTarget(big); renderer.render(scene, camera);
  renderer.setRenderTarget(atlas); renderer.render(flat, camera);
  renderer.setRenderTarget(target); renderer.setClearColor(clear, alpha); renderer.autoClear = auto;
  big.dispose(); paint.dispose(); halve.dispose(); quad.geometry.dispose();
}

/** Every tree of a circuit: far pictures in blocks, plus leaf-card versions of those near the camera. */
export function buildForest(spots: TreeSpot[], rand: () => number, keep: (t: THREE.Texture) => unknown, nearM = 95): THREE.Group {
  const group = new THREE.Group();
  group.name = "Forest";
  if (spots.length === 0) return group;
  const own = mulberry(4177), sheet = paintSheet(own), uNearM = { value: nearM };
  if (sheet) keep(sheet);

  // --- What each spot looks like; where palms grow the broadleaves spread out flat ---
  const warm = spots.some((s) => s.kind === "palm"), total = spots.length, look = new Float32Array(total * 4), tint = new Float32Array(total * 3);
  const used: number[] = [], choice = new Map<string, number[]>();
  const pick = (kind: TreeKind, open: boolean) => {
    const key = `${kind}${open}`, known = choice.get(key);
    if (known) return known;
    const fits = TREE_SHAPES.flatMap((s, id) => (s.kind === kind && (s.warm ?? warm) === warm && (warm || (s.open ?? open) === open) ? [id] : []));
    const slots = fits.map((id) => { if (!used.includes(id)) used.push(id); return used.indexOf(id); });
    choice.set(key, slots);
    return slots;
  };
  spots.forEach((s, i) => {
    const ids = pick(s.kind, Boolean(s.open));
    look.set([ids[Math.floor(rand() * ids.length)], rand() * Math.PI * 2, 0.88 + rand() * 0.26, 0], i * 4);
    const lum = (s.shade ?? 1) * (0.84 + rand() * 0.32), hue = (rand() - 0.5) * (s.kind === "conifer" ? 0.12 : 0.24);
    tint.set([lum * (1 + hue), lum, lum * (1 - hue * 0.7)], i * 3);
  });
  const models = used.map((id) => TREE_SHAPES[id].grow(mulberry(id * 97 + 11)));

  // --- Room for the pictures: strips of eight sides, laid out in rows ---
  const strips = models.flatMap((geo, m): Strip[] => {
    const pos = geo.attributes.position, small = TREE_SHAPES[used[m]].kind === "shrub" ? 0.4 : 1;
    let r = 0;
    for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)));
    return VIEWS.map(({ up, px }) => {
      const half = new THREE.Vector2(r * 1.02 + 0.01, (0.53 * Math.cos(up) + r * Math.sin(up)) * 1.02 + 0.01), scale = Math.min(px * small, ATLAS_W / TURNS / 2 / half.x);
      return { half, px: scale, at: new THREE.Vector4(0, 0, Math.floor(half.x * 2 * scale), Math.ceil(half.y * 2 * scale)) };
    });
  });
  let penX = 0, penY = 0, row = 0;
  const wide = (k: number) => strips[k].at.z * (k % 3 === 2 ? 1 : TURNS);
  for (const k of strips.map((_, i) => i).sort((a, b) => strips[b].at.w - strips[a].at.w || wide(b) - wide(a))) {
    if (penX + wide(k) > ATLAS_W) { penX = 0; penY += row; row = 0; }
    strips[k].at.setX(penX).setY(penY);
    penX += wide(k); row = Math.max(row, strips[k].at.w);
  }
  const atlas = new THREE.WebGLRenderTarget(ATLAS_W, penY + row, { count: 2, depthBuffer: false, generateMipmaps: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter });
  atlas.textures[0].colorSpace = THREE.SRGBColorSpace;
  atlas.textures[0].addEventListener("dispose", () => atlas.dispose());
  keep(atlas.textures[0]);

  // --- Far pictures ---
  const uniforms = {
    uColor: { value: atlas.textures[0] }, uShape: { value: atlas.textures[1] }, uAtlas: { value: new THREE.Vector2(atlas.width, atlas.height) }, uNearM,
    uStrips: { value: strips.map((s) => s.at) }, uHalf: { value: strips.map((s) => s.half) },
  };
  const farMat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.8, alphaToCoverage: true, shadowSide: THREE.DoubleSide });
  farMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${FAR_VERTEX(models.length)}`)
      .replace("#include <begin_vertex>", "vec3 transformed = farPoint();").replace("#include <shadowmap_vertex>", BESIDE_SHADOW("aSpot.w"));
    sh.fragmentShader = softLeaves(sh.fragmentShader)
      .replace("#include <common>", `#include <common>\n${GLSL_NOISE}\nfloat leafK = 1.0;\n${FAR_FRAGMENT}`)
      .replace("#include <map_fragment>", `
        vec4 leafColor, leafShape;
        float seen = farTree(leafColor, leafShape), cover = clamp((seen - 0.4) / max(fwidth(seen), 0.02) + 0.5, 0.0, 1.0), solid = max(leafColor.a, 0.02);
        if (vCover < 0.999) cover *= step(vnoise(vP * 34.0), vCover); // Dissolves leaf by leaf: blended coverage shows as a grid
        if (cover < 0.06) discard;
        leafK = min(1.0, leafShape.a / solid);
        diffuseColor = vec4(leafColor.rgb / solid * 1.25 * vTint, cover);`)
      .replace("#include <normal_fragment_maps>", `
        vec3 side = leafShape.rgb / solid * 2.0 - 1.0, across = normalize(vec3(vBack.z, 0.0, -vBack.x) + vec3(1e-4, 0.0, 0.0));
        side = dot(side, side) > 1e-4 ? normalize(side) : vec3(0.0, 0.0, 1.0); // Opposite leaves can cancel out
        normal = (viewMatrix * vec4(across * side.x + cross(vBack, across) * side.y + vBack * side.z, 0.0)).xyz;`);
  };
  farMat.customProgramCacheKey = () => `tree-far-${models.length}`;
  const farDepth = new THREE.MeshDepthMaterial();
  farDepth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n#define TREE_SHADOW\n${FAR_VERTEX(models.length)}`)
      .replace("#include <begin_vertex>", "vec3 transformed = farPoint();");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${GLSL_NOISE}\n${FAR_FRAGMENT}`)
      .replace("#include <map_fragment>", "vec4 a, b; if (farTree(a, b) < 0.45) discard;");
  };
  farDepth.customProgramCacheKey = () => `tree-far-depth-${models.length}`;

  const card = new THREE.PlaneGeometry(1, 1), blocks = new Map<string, number[]>(), cells = new Map<string, number[]>();
  const file = (map: Map<string, number[]>, key: string, i: number) => { const list = map.get(key); if (list) list.push(i); else map.set(key, [i]); };
  spots.forEach((s, i) => {
    file(blocks, `${Math.floor(s.x / 600)},${Math.floor(s.z / 600)}`, i);
    file(cells, `${Math.floor(s.x / 32)},${Math.floor(s.z / 32)}`, i);
  });
  for (const ids of blocks.values()) {
    const geo = new THREE.InstancedBufferGeometry(), m = ids.length;
    geo.setIndex(card.index);
    geo.setAttribute("position", card.attributes.position); geo.setAttribute("normal", card.attributes.normal); geo.setAttribute("uv", card.attributes.uv);
    const aSpot = new Float32Array(m * 4), aLook = new Float32Array(m * 4), aTint = new Float32Array(m * 3), box = new THREE.Box3(), p = new THREE.Vector3();
    let tallest = 0;
    ids.forEach((id, i) => {
      const s = spots[id];
      aSpot.set([s.x, s.y, s.z, s.height], i * 4);
      aLook.set(look.subarray(id * 4, id * 4 + 4), i * 4);
      aTint.set(tint.subarray(id * 3, id * 3 + 3), i * 3);
      box.expandByPoint(p.set(s.x, s.y + s.height * 0.5, s.z));
      tallest = Math.max(tallest, s.height);
    });
    geo.setAttribute("aSpot", new THREE.InstancedBufferAttribute(aSpot, 4));
    geo.setAttribute("aLook", new THREE.InstancedBufferAttribute(aLook, 4));
    geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(aTint, 3));
    geo.instanceCount = m;
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    geo.boundingSphere.radius += tallest;
    const mesh = new THREE.Mesh(geo, farMat);
    mesh.customDepthMaterial = farDepth;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  // --- Leaf-card trees around the camera ---
  const nearMat = new THREE.MeshStandardMaterial({ map: sheet, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true, roughness: 0.95, envMapIntensity: 0.8 });
  nearMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNearM = uNearM;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vNear; uniform float uNearM;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vNear = 1.0 - smoothstep(uNearM - 12.0, uNearM, distance(cameraPosition, instanceMatrix[3].xyz + vec3(0.0, 0.5 * length(instanceMatrix[1].xyz), 0.0)));`)
      .replace("#include <shadowmap_vertex>", BESIDE_SHADOW("length(instanceMatrix[1].xyz)"));
    sh.fragmentShader = softLeaves(sh.fragmentShader)
      .replace("#include <common>", `#include <common>\n${GLSL_NOISE}\n${SHEET_GLSL}\nvarying float vNear;`)
      .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")) // Both faces of a card take the light of the crown
      .replace("#include <map_fragment>", `
        vec4 leaf = readSheet(map, vMapUv);
        diffuseColor = vec4(diffuseColor.rgb * leaf.rgb, clamp((leaf.a - 0.4) / max(fwidth(leaf.a), 0.02) + 0.5, 0.0, 1.0));
        if (vNear < 0.999) diffuseColor.a *= step(vnoise(vMapUv * 60.0), vNear);
        if (diffuseColor.a < 0.06) discard;`);
  };
  nearMat.customProgramCacheKey = () => "tree-near";
  const near = models.map((geo, m) => {
    const mesh = new THREE.InstancedMesh(geo, nearMat, Math.min(420, look.reduce((k, id, i) => k + (i % 4 === 0 && id === m ? 1 : 0), 0)));
    mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.next = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
    group.add(mesh);
    return mesh;
  });
  const at = new THREE.Vector3(Infinity), eye = new THREE.Vector3(), ahead = new THREE.Vector3(), facing = new THREE.Vector3(), to = new THREE.Vector3();
  const mat4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3();
  const refresh = (camera: THREE.Camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(ahead);
    if (eye.distanceToSquared(at) < 16 && ahead.dot(facing) > 0.985) return;
    at.copy(eye); facing.copy(ahead);
    const reach = nearM + 5, c = Math.ceil(reach / 32), ci = Math.floor(eye.x / 32), cj = Math.floor(eye.z / 32), lens = camera.projectionMatrix.elements;
    const cone = Math.atan(Math.hypot(1 / lens[0], 1 / lens[5])) + 0.18; // corner of the picture, plus the turn allowed before the next refresh
    for (const mesh of near) mesh.userData.next = 0;
    for (let a = ci - c; a <= ci + c; a++) for (let b = cj - c; b <= cj + c; b++) for (const i of cells.get(`${a},${b}`) ?? []) {
      const s = spots[i], mesh = near[look[i * 4]], k: number = mesh.userData.next, d = to.set(s.x, s.y + s.height / 2, s.z).sub(eye).length();
      if (d > reach || k >= mesh.instanceMatrix.count) continue;
      if (Math.acos(clamp(to.dot(ahead) / d, -1, 1)) - Math.asin(Math.min(1, (s.height * 0.8 + 4) / d)) > cone) continue;
      const w = s.height * look[i * 4 + 2];
      mesh.setMatrixAt(k, mat4.compose(to.set(s.x, s.y, s.z), quat.setFromAxisAngle(up, look[i * 4 + 1]), size.set(w, s.height, w)));
      mesh.instanceColor!.array.set(tint.subarray(i * 3, i * 3 + 3), k * 3);
      mesh.userData.next = k + 1;
    }
    for (const mesh of near) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
  };
  // Drawn before everything else of the forest, so it can take the pictures and count for the others
  let pictures = false;
  near[0].renderOrder = -1;
  near[0].onBeforeRender = (renderer, _scene, camera) => {
    if (!pictures) { pictures = true; takePictures(renderer, models, strips, sheet, atlas); renderer.shadowMap.needsUpdate = true; }
    for (const mesh of near) mesh.count = mesh.userData.next; // What the last refresh wrote has reached the GPU by now
    refresh(camera);
  };
  return group;
}
