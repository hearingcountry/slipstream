import * as THREE from "three";
import { GLSL_NOISE, clamp, makeCanvasTex } from "./nightflight-scene-builders";
import { TREE_SHAPES, type TreeShape } from "./nightflight-tree-data";

// ============================================================================
// Trees come in two versions made from the same scanned models: a cloud of leaf
// cards for the ones beside the camera, and one camera-facing picture (picked by
// how far above the tree the camera is) for everything else. They dissolve into
// each other leaf by leaf over a few metres, so nothing pops.
// ============================================================================

export type TreeKind = TreeShape["kind"];

const CARD_BYTES = 10, ATLAS_W = 2048, ATLAS_H = 768, LEAF_CELLS = 4;
// Shapes with branches down to the ground, for trees that stand in the open or at the edge of a wood
const LOW_BRANCHES = new Set([3, 4, 5, 7]);
const NOMINAL_HEIGHT: Record<TreeKind, number> = { conifer: 11.6, broadleaf: 8, palm: 9.2, shrub: 2.4 };

function unpackCards(shape: TreeShape): Int8Array {
  const raw = atob(shape.cards), out = new Int8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Leaf cards sit where the scanned foliage is densest, with outward normals, which reads as volume. */
function treeGeometry(shape: TreeShape, height: number, rand: () => number): { crown: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const cards = unpackCards(shape), count = cards.length / CARD_BYTES, palm = shape.kind === "palm";
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const at = (i: number, k: number) => new THREE.Vector3(cards[i * CARD_BYTES + k] / 90, cards[i * CARD_BYTES + k + 1] / 90, cards[i * CARD_BYTES + k + 2] / 90);
  const centre = new THREE.Vector3();
  for (let i = 0; i < count; i++) centre.addScaledVector(at(i, 0), 1 / count);
  for (let i = 0; i < count; i++) {
    const o = at(i, 0), u = at(i, 3), v = at(i, 6), shade = cards[i * CARD_BYTES + 9] / 120;
    const face = new THREE.Vector3().crossVectors(u, v).normalize();
    const n = o.clone().sub(centre).multiplyScalar(1.6 / shape.r);
    if (face.dot(n) < 0) face.negate();
    n.multiply(new THREE.Vector3(1, shape.r, 1)).addScaledVector(face, 0.35);
    n.y += palm ? 1.4 : 0.45;
    n.normalize();
    const cell = palm ? shape.clump : shape.clump + (i % 3), cu = cell % LEAF_CELLS, cv = LEAF_CELLS - 1 - Math.floor(cell / LEAF_CELLS);
    const fu = shape.kind !== "palm" && shape.kind !== "conifer" && rand() > 0.5, fv = !palm && rand() > 0.5;
    const corner = (a: number, b: number) => {
      const p = o.clone().addScaledVector(u, a * 2 - 1).addScaledVector(v, b * 2 - 1).multiplyScalar(height);
      const s = palm ? ((i % 4) + a) / 4 : fu ? 1 - a : a, t = fv ? 1 - b : b;
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(shade, shade, shade);
      uv.push((cu + 0.005 + s * 0.99) / LEAF_CELLS, (cv + 0.005 + t * 0.99) / LEAF_CELLS);
    };
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) corner(a, b);
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  crown.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  crown.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));

  // Trunk along the measured line, then on into the crown; broadleaves fork towards their biggest leaf clusters
  const wPos: number[] = [], wUv: number[] = [];
  const tube = (path: Array<[p: THREE.Vector3, r: number]>) => {
    const ring = (k: number, a: number) => {
      const [p, r] = path[k], t = (a / 6) * Math.PI * 2;
      wPos.push((p.x + Math.cos(t) * r) * height, p.y * height, (p.z + Math.sin(t) * r) * height);
      wUv.push(a / 3, p.y * 4);
    };
    for (let k = 0; k + 1 < path.length; k++) for (let a = 0; a < 6; a++) for (const [dk, da] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) ring(k + dk, a + da);
  };
  if (shape.trunk.length > 0) {
    const thick = clamp(shape.trunk[0][3], 0.007, 0.045);
    const path = shape.trunk.map(([y, x, z], i): [THREE.Vector3, number] =>
      [new THREE.Vector3(shape.kind === "conifer" ? 0 : x, i ? y : -0.03, shape.kind === "conifer" ? 0 : z), thick * (palm ? 1 : 1.25 - y * 1.1)]);
    const fork = path[path.length - 1];
    if (!palm) path.push([new THREE.Vector3(shape.kind === "conifer" ? 0 : centre.x, shape.kind === "conifer" ? 0.94 : 0.8, shape.kind === "conifer" ? 0 : centre.z), 0.002]);
    tube(path);
    if (shape.kind === "broadleaf") for (let i = 0; i < 7; i++) {
      const tip = at(i * 5, 0);
      tube([[fork[0].clone(), fork[1] * 0.6], [fork[0].clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.04, 0)), fork[1] * 0.35], [tip, 0.002]]);
    }
  }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute("position", new THREE.Float32BufferAttribute(wPos, 3));
  trunk.setAttribute("uv", new THREE.Float32BufferAttribute(wUv, 2));
  trunk.computeVertexNormals();
  return { crown, trunk };
}

// Foliage has no sheen at this scale; the default 4% of sky on every card turns it grey
const MATT = ["#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor = material.specularColorBlended = vec3(0.0); material.specularF90 = 0.0;"] as const;
// With specular at zero the reflected-sky lookup is multiplied by zero: leave it out (a second environment sample per pixel, ~1.5 ms on the far trees)
const NO_SKY_SHINE = ["#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );", "vec3 iblRadiance = vec3(0.0);")] as const;

const loadTexture = (name: string, done?: () => void) => {
  const tex = new THREE.TextureLoader().load(`/textures/${name}.webp`, done);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

/** Lights cards by their crown normal on both sides, otherwise half of them go black. */
function softLeaf(params: THREE.MeshStandardMaterialParameters, fade: string, uniforms: Record<string, THREE.IUniform>, key: string) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.8, ...params });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vNear; uniform float uNearM;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vNear = 1.0 - smoothstep(uNearM - 12.0, uNearM, distance(cameraPosition, instanceMatrix[3].xyz + vec3(0.0, 0.5 * length(instanceMatrix[1].xyz), 0.0)));`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${GLSL_NOISE}\nvarying float vNear;`)
      .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"))
      .replace("#include <alphatest_fragment>", fade).replace(...MATT).replace(...NO_SKY_SHINE);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export interface TreeSpot {
  kind: TreeKind; x: number; y: number; z: number; height: number;
  open?: boolean; // stands alone or at the edge: branches down to the ground
  shade?: number; // brightness of the whole stand, around 1
}

const FAR_VERTEX = /* glsl */ `
  attribute vec4 aSpot, aLook; attribute vec3 aTint;
  uniform vec4 uCells[${TREE_SHAPES.length * 2}]; uniform vec3 uSizes[${TREE_SHAPES.length}]; uniform float uNearM;
  varying vec2 vP; varying float vMix, vCover, vLift; varying vec3 vTint;
  flat varying vec4 vCellA, vCellB, vHalf;
  vec3 farBack, farNormal;
  vec3 farPoint() {
    int id = int(aLook.x + 0.5);
    vec3 size = uSizes[id], c = aSpot.xyz + vec3(0.0, 0.5 * aSpot.w, 0.0);
    #ifdef TREE_SHADOW
      farBack = normalize(vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z));
      vCover = 1.0;
    #else
      farBack = cameraPosition - c;
      vCover = smoothstep(uNearM - 24.0, uNearM - 13.0, length(farBack));
      farBack = normalize(farBack);
    #endif
    vec3 right = normalize(vec3(farBack.z, 0.0, -farBack.x) + vec3(1e-4, 0.0, 0.0)), up = cross(farBack, right);
    float sinE = clamp(farBack.y, 0.0, 1.0), cosE = sqrt(1.0 - sinE * sinE);
    vec4 sides = uCells[id * 2], tops = uCells[id * 2 + 1];
    // Heights of the three stored views: from the side, 40 and 75 degrees up
    float h40 = 0.383 + 0.643 * size.x, h75 = 0.129 + 0.966 * size.x;
    bool low = sinE < 0.6;
    vec4 cellLow = vec4(aLook.y > 0.5 ? sides.zw : sides.xy, size.yz);
    vCellA = low ? cellLow : vec4(tops.xy, 128.0, 128.0);
    vCellB = low ? vec4(tops.xy, 128.0, 128.0) : vec4(tops.zw, 128.0, 128.0);
    vHalf = vec4(size.x, low ? 0.52 : h40, size.x, low ? h40 : h75);
    vMix = low ? smoothstep(0.2, 0.52, sinE) : smoothstep(0.68, 0.92, sinE);
    vec2 q = position.xy * 2.0, half2 = vec2(size.x, max(vHalf.y, vHalf.w)) * 1.02;
    vP = q * half2;
    farNormal = normalize(right * q.x * 0.85 + up * q.y * 0.55 + farBack * 0.55 + vec3(0.0, 0.5, 0.0));
    vLift = mix(1.0, smoothstep(-0.55, 0.25, vP.y), aLook.w * (1.0 - vMix * (low ? 0.6 : 0.0)));
    vTint = aTint;
    vec3 p = c + aSpot.w * (right * vP.x * abs(aLook.z) + up * vP.y);
    if (aLook.z < 0.0) vP.x = -vP.x;
    #ifdef TREE_SHADOW
      p -= farBack * size.x * aSpot.w; // Behind the tree as the sun sees it, so it shades its neighbours and not itself
    #else
      if (vCover <= 0.0) p = c; // Shown as leaf cards instead
    #endif
    return p;
  }
`;

const FAR_FRAGMENT = /* glsl */ `
  ${GLSL_NOISE}
  uniform sampler2D uAtlas;
  varying vec2 vP; varying float vMix, vCover, vLift; varying vec3 vTint;
  flat varying vec4 vCellA, vCellB, vHalf;
  vec4 farCell(vec4 cell, vec2 halfSize) {
    vec2 q = vP / halfSize, uv = cell.xy + (vec2(q.x, -q.y) * 0.5 + 0.5) * cell.zw;
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    float level = max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-6)));
    uv = clamp(uv, cell.xy + 1.0, cell.xy + cell.zw - 1.0) / vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
    vec4 t = textureGrad(uAtlas, vec2(uv.x, 1.0 - uv.y), dx / vec2(${ATLAS_W}.0, ${ATLAS_H}.0), -dy / vec2(${ATLAS_W}.0, ${ATLAS_H}.0));
    t.a *= step(max(abs(q.x), abs(q.y)), 1.0) * (1.0 + level * 0.16); // Mip levels thin a crown out; give that back
    return t;
  }
  vec4 farTree() {
    // Most cards sit entirely on one of the two stored views: the blend then needs one fetch, not two (same result)
    if (vMix <= 0.0) return farCell(vCellA, vHalf.xy);
    if (vMix >= 1.0) return farCell(vCellB, vHalf.zw);
    vec4 a = farCell(vCellA, vHalf.xy), b = farCell(vCellB, vHalf.zw);
    float wa = a.a * (1.0 - vMix), wb = b.a * vMix, w = wa + wb;
    return vec4((a.rgb * wa + b.rgb * wb) / max(w, 1e-4), w);
  }
`;

/** Every tree of a circuit: far pictures in blocks, plus leaf-card versions of those near the camera. */
export function buildForest(spots: TreeSpot[], rand: () => number, keep: (t: THREE.Texture) => unknown, nearM = 95): THREE.Group {
  const group = new THREE.Group();
  group.name = "Forest";
  if (spots.length === 0) return group;
  group.visible = false; // Until both pictures are in, they would draw as black squares
  let loading = 2;
  const ready = () => { if (--loading === 0) group.visible = true; };
  const atlas = loadTexture("trees", ready), leaves = loadTexture("leaves", ready), uNearM = { value: nearM };
  atlas.anisotropy = 1;
  keep(atlas); keep(leaves);

  // --- What each spot looks like ---
  const total = spots.length, look = new Float32Array(total * 4), tint = new Float32Array(total * 3), yaw = new Float32Array(total);
  const byKind = new Map<string, number[]>();
  TREE_SHAPES.forEach((s, id) => {
    for (const open of [true, false]) {
      if (open && (s.kind === "conifer" || s.kind === "broadleaf") && !LOW_BRANCHES.has(id)) continue;
      const key = `${s.kind}${open}`;
      byKind.set(key, [...(byKind.get(key) ?? []), id]);
    }
  });
  spots.forEach((s, i) => {
    const ids = byKind.get(`${s.kind}${Boolean(s.open)}`)!, id = ids[Math.floor(rand() * ids.length)];
    look.set([id, rand() > 0.5 ? 1 : 0, (0.88 + rand() * 0.3) * (rand() > 0.5 ? 1 : -1), s.open ? 0.25 : 0.62], i * 4);
    const lum = (s.shade ?? 1) * (0.78 + rand() * 0.42), warm = (rand() - 0.5) * (s.kind === "conifer" ? 0.2 : 0.34);
    tint.set([lum * (1 + warm), lum, lum * (1 - warm * 0.8)], i * 3);
    yaw[i] = rand() * 6.283;
  });

  // --- Far pictures ---
  const uniforms = {
    uAtlas: { value: atlas }, uNearM,
    uCells: { value: TREE_SHAPES.flatMap((s) => [new THREE.Vector4(...s.cells[0], ...s.cells[1]), new THREE.Vector4(...s.cells[2], ...s.cells[3])]) },
    uSizes: { value: TREE_SHAPES.map((s) => new THREE.Vector3(s.r, s.cellW, s.kind === "shrub" ? 128 : 256)) },
  };
  const farMat = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.8, alphaToCoverage: true, shadowSide: THREE.DoubleSide });
  farMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${FAR_VERTEX}`)
      .replace("#include <beginnormal_vertex>", "vec3 farP = farPoint(); vec3 objectNormal = farNormal;")
      .replace("#include <begin_vertex>", "vec3 transformed = farP;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${FAR_FRAGMENT}`).replace(...MATT).replace(...NO_SKY_SHINE)
      .replace("#include <map_fragment>", `
        vec4 tree = farTree();
        float cover = clamp((tree.a - 0.42) / max(fwidth(tree.a), 0.02) + 0.5, 0.0, 1.0);
        if (vCover < 0.999) cover *= step(vnoise(vP * 34.0), vCover); // Dissolves leaf by leaf: blended coverage shows as a grid
        if (cover < 0.06) discard;
        diffuseColor = vec4(tree.rgb * vTint * vLift, cover);`);
  };
  farMat.customProgramCacheKey = () => "tree-far";
  const farDepth = new THREE.MeshDepthMaterial();
  farDepth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n#define TREE_SHADOW\n${FAR_VERTEX}`)
      .replace("#include <begin_vertex>", "vec3 transformed = farPoint();");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${FAR_FRAGMENT}`)
      .replace("#include <map_fragment>", "if (farTree().a < 0.45) discard;");
  };
  farDepth.customProgramCacheKey = () => "tree-far-depth";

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
  const leafMat = softLeaf({ map: leaves, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true }, /* glsl */ `
    diffuseColor.a = clamp((diffuseColor.a - 0.4) / max(fwidth(diffuseColor.a), 0.02) + 0.5, 0.0, 1.0);
    if (vNear < 0.999) diffuseColor.a *= step(vnoise(vMapUv * 60.0), vNear);
    if (diffuseColor.a < 0.06) discard;`, { uNearM }, "tree-leaf");
  const barkTex = makeCanvasTex(64, 128, (ctx) => {
    ctx.fillStyle = "#6d6154"; ctx.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? "28,23,18" : "150,142,128"},${0.15 + rand() * 0.3})`;
      ctx.fillRect(rand() * 64, rand() * 128, 1 + rand() * 2, 5 + rand() * 22);
    }
  }, true);
  if (barkTex) { barkTex.wrapT = THREE.RepeatWrapping; keep(barkTex); }
  const barkMat = softLeaf({ map: barkTex }, "if (vnoise(vMapUv * 9.0) > vNear) discard;", { uNearM }, "tree-bark");
  const counts = new Array<number>(TREE_SHAPES.length).fill(0);
  for (let i = 0; i < total; i++) counts[look[i * 4]]++;
  const near = TREE_SHAPES.map((shape, id) => {
    if (counts[id] === 0) return null;
    const { crown, trunk } = treeGeometry(shape, 1, rand), cap = Math.min(counts[id], 420);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      return mesh;
    };
    const leaf = make(crown, leafMat);
    leaf.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    return { leaf, trunk: shape.trunk.length > 0 ? make(trunk, barkMat) : (trunk.dispose(), null) };
  });
  const at = new THREE.Vector3(Infinity), eye = new THREE.Vector3(), mat4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const refresh = (camera: THREE.Camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld);
    if (eye.distanceToSquared(at) < 25) return;
    at.copy(eye);
    const used = new Array<number>(TREE_SHAPES.length).fill(0), reach = nearM + 6, c = Math.ceil(reach / 32), ci = Math.floor(eye.x / 32), cj = Math.floor(eye.z / 32);
    for (let a = ci - c; a <= ci + c; a++) for (let b = cj - c; b <= cj + c; b++) for (const i of cells.get(`${a},${b}`) ?? []) {
      const s = spots[i], id = look[i * 4], slot = near[id];
      if (!slot || used[id] >= slot.leaf.instanceMatrix.count) continue;
      if ((s.x - eye.x) ** 2 + (s.y + s.height / 2 - eye.y) ** 2 + (s.z - eye.z) ** 2 > reach * reach) continue;
      const w = s.height * Math.abs(look[i * 4 + 2]), k = used[id]++;
      mat4.compose(new THREE.Vector3(s.x, s.y, s.z), quat.setFromAxisAngle(up, yaw[i]), new THREE.Vector3(w, s.height, w));
      slot.leaf.setMatrixAt(k, mat4);
      slot.trunk?.setMatrixAt(k, mat4);
      slot.leaf.instanceColor!.array.set(tint.subarray(i * 3, i * 3 + 3), k * 3);
    }
    near.forEach((slot, id) => {
      if (!slot) return;
      slot.leaf.count = used[id]; slot.leaf.instanceMatrix.needsUpdate = slot.leaf.instanceColor!.needsUpdate = true;
      if (slot.trunk) { slot.trunk.count = used[id]; slot.trunk.instanceMatrix.needsUpdate = true; }
    });
  };
  // Any mesh that is always drawn can report where the camera is
  near.find((slot) => slot)!.leaf.onBeforeRender = (_renderer, _scene, camera) => refresh(camera);
  return group;
}
