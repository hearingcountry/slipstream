import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";
import { makeBox, mergeGeometries } from "./nightflight-scene-builders";
import { makeHoardingTex } from "./nightflight-barriers";
import { buildStandCrowd, type StandRow } from "./nightflight-people";
import { planBox, planRound, type Plan, type TowerLook, type createTowers } from "./nightflight-buildings";

// ============================================================================
// The sights of Marina Bay, on the same map as the rest of the venue: colonial district, wheel, hotel, museum, theatre, stage, gardens.
// ============================================================================

export type XZ = [x: number, z: number];
export interface MapFrame { toWorld: (x: number, z: number) => XZ; toMap: (x: number, z: number) => XZ; turn: number }

/** What the sights share with the rest of the venue. Parts pushed into the lists are merged there. */
export interface CityTools {
  map: MapFrame; street: number;
  V: (x: number, y: number, z: number) => THREE.Vector3; plan: (p: XZ[]) => Plan; boxAt: (x: number, z: number, w: number, d: number, deg?: number) => Plan; dirWorld: (dir: XZ) => XZ;
  onNight: Array<(night: number) => void>; towers: ReturnType<typeof createTowers>;
  claimPlan: (p: Plan, margin?: number) => void; block: (p: Plan, y0: number, y1: number, look: TowerLook, o?: object) => void;
  lights: Array<{ p: THREE.Vector3; color: string; size: number }>;
  std: typeof standard; lamp: (day: string, night: string, gain: number) => THREE.MeshBasicMaterial; add: (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow?: boolean) => void;
  column: THREE.Material; parts: ReturnType<typeof createParts>; whites: THREE.BufferGeometry[]; steels: THREE.BufferGeometry[]; concretes: THREE.BufferGeometry[]; warms: THREE.BufferGeometry[]; cools: THREE.BufferGeometry[];
}

export const rad = (deg: number) => (deg * Math.PI) / 180;
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Surface through rows of points; used for every curved shell. */
export function loft(rows: THREE.Vector3[][], closed = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], m = rows[0].length, cols = closed ? m + 1 : m;
  rows.forEach((row, i) => { for (let j = 0; j < cols; j++) { const p = row[j % m]; pos.push(p.x, p.y, p.z); uv.push(j / (cols - 1), i / (rows.length - 1)); } });
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
/** Straight bar between two points. */
export function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, r2 = r, sides = 6): THREE.BufferGeometry {
  const dir = b.clone().sub(a), len = dir.length();
  return new THREE.CylinderGeometry(r2, r, len, sides, 1, true)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
export const standard = (color: number, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** Small parts with colour and night glow per vertex. A colour like "~0.8" stands for 80% of the tint given when the thing is placed. */
export type Part = [geo: THREE.BufferGeometry, color: string, glow?: number];
export interface Prefab { pos: ArrayLike<number>; nor: ArrayLike<number>; tone: Float32Array; middle: THREE.Vector3 }
export const prefab = (parts: Part[]): Prefab => {
  const tone: number[] = [], c = new THREE.Color();
  for (const [g, color, glow = 0] of parts) {
    const own = color[0] !== "~" ? 1 : 0;
    if (own) c.set(color); else c.setScalar(Number(color.slice(1)));
    for (let i = (g.index ?? g.attributes.position).count; i > 0; i--) tone.push(c.r, c.g, c.b, glow, own);
  }
  const { position, normal } = mergeGeometries(parts.map((p) => p[0])).attributes;
  return { pos: position.array, nor: normal.array, tone: Float32Array.from(tone), middle: new THREE.Box3().setFromArray(position.array).getCenter(v3(0, 0, 0)) };
};
/** Collects placed things and draws all of them within 320 m as one mesh. `lamp` is the floodlight that falls on a thing at night. */
export function createParts(uNight: { value: number }, params: THREE.MeshStandardMaterialParameters = {}) {
  const blocks = new Map<string, Array<{ what: Prefab; m: THREE.Matrix4; tint: THREE.Color; lamp: number }>>(), p = v3(0, 0, 0), turn = new THREE.Matrix3();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, ...params });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aGlow; varying float vGlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uNight; varying float vGlow;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.4, smoothstep(0.55, 1.0, uNight));")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vColor.rgb * vGlow * uNight;");
  };
  material.customProgramCacheKey = () => "marina-parts";
  return {
    place(what: Prefab, m: THREE.Matrix4, tint = "#ffffff", lamp = 0) {
      p.copy(what.middle).applyMatrix4(m);
      const key = `${Math.floor(p.x / 320)},${Math.floor(p.z / 320)}`, list = blocks.get(key), one = { what, m, tint: new THREE.Color(tint), lamp };
      if (list) list.push(one); else blocks.set(key, [one]);
    },
    flush(parent: THREE.Group) {
      for (const list of blocks.values()) {
        const count = list.reduce((s, q) => s + q.what.pos.length / 3, 0), pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), glow = new Float32Array(count);
        let o = 0;
        for (const { what, m, tint, lamp } of list) {
          turn.getNormalMatrix(m);
          for (let i = 0, c = what.pos.length / 3; i < c; i++, o++) {
            const [r, g, b, g0, own] = what.tone.subarray(i * 5, i * 5 + 5);
            p.fromArray(what.pos, i * 3).applyMatrix4(m).toArray(pos, o * 3); p.fromArray(what.nor, i * 3).applyMatrix3(turn).normalize().toArray(nor, o * 3);
            col.set(own ? [r, g, b] : [r * tint.r, g * tint.g, b * tint.b], o * 3); glow[o] = g0 + lamp;
          }
        }
        const geo = new THREE.BufferGeometry();
        for (const [name, data, size] of [["position", pos, 3], ["normal", nor, 3], ["color", col, 3], ["aGlow", glow, 1]] as const) geo.setAttribute(name, new THREE.BufferAttribute(data, size));
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
      blocks.clear();
    },
  };
}

export function buildLandmarks(kit: VenueKit, tools: CityTools): void {
  const { arch, seaY, rand, keep, instance, facing } = kit, { map, street, V, plan, boxAt, dirWorld, onNight, towers, claimPlan, block, lights, std, lamp, add, column, parts, whites, steels, concretes, warms, cools } = tools;
  const white = std(0xe6e6e2, 0.55), whiteTwo = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide }), violet = lamp("#c8cbd0", "#6a5cff", 3);
  buildColonial();
  buildWheel();
  buildHotel();
  buildLotus();
  buildDomes();
  buildFloat();
  buildGardens();

  // The Padang and its white colonial buildings
  function buildColonial() {
    // s runs along St Andrew's Road from the straight's middle towards corner 10, t away from the field
    const along: XZ = [-0.514, 0.858], out: XZ = [0.858, 0.514], deg = 180 - THREE.MathUtils.radToDeg(Math.atan2(along[1], along[0]));
    const p = (s: number, t: number): XZ => [-637 + along[0] * s - out[0] * t, 1 + along[1] * s - out[1] * t];
    const stone = { tint: "#c6d3e8", lit: 0.35 }, copper = std(0x6f9f8c, 0.6, 0.2);
    const hall = (s: number, len: number, front: number, deep: number, h: number) => {
      const [x, z] = p(s, front + deep / 2), body = boxAt(x, z, len, deep, deg), [ex, ez] = p(s, front - 2.4);
      block(body, street - 3, street + 4, "plain", { tint: "#cfc9bb" });
      towers.volume(boxAt(x, z, len - 1, deep - 1, deg), street + 4, street + h, "stone", stone);
      towers.volume(boxAt(x, z, len + 1.6, deep + 1.6, deg), street + h, street + h + 1.6, "plain", { tint: "#ded8ca" });
      towers.volume(boxAt(x, z, len - 6, deep - 6, deg), street + h + 1.6, street + h + 5, "stone", stone);
      // Giant order of columns carrying the cornice, steps in front
      const cols: THREE.Matrix4[] = [], bays = Math.round((len - 22) / 4.6), ch = h - 5;
      for (let i = 0; i <= bays; i++) cols.push(new THREE.Matrix4().setPosition(V(...((q) => [q[0], street, q[1]] as const)(p(s - (len - 22) / 2 + (i * (len - 22)) / bays, front - 2.6)))));
      instance(mergeGeometries([new THREE.CylinderGeometry(0.62, 0.72, ch - 1.4, 12, 1, true).translate(0, 4 + (ch - 1.4) / 2, 0), makeBox(1.9, 0.7, 1.9, 0, 4 + ch - 1.1, 0), makeBox(1.9, 0.6, 1.9, 0, 4.2, 0)]), column, cols, arch);
      towers.volume(boxAt(ex, ez, len - 18, 3.4, deg), street + h - 1.7, street + h, "plain", { tint: "#ded8ca" });
      towers.volume(boxAt(ex, ez, len - 16, 5, deg), street - 3, street + 4, "plain", { tint: "#cfc9bb" });
      for (let i = 1; i < 6; i++) towers.volume(boxAt(...p(s, front - 4.8 - i * 0.7), 40, 0.75, deg), street - 3, street + 4 - i * 0.66, "plain", { tint: "#d8d3c6" });
    };
    hall(36, 104, 21, 48, 25);
    hall(134, 72, 21, 50, 23);
    // Green copper dome on a drum, a pediment below it
    const [dx, dz] = map.toWorld(...p(134, 38)), drumY = street + 28, [gx, gz] = map.toWorld(...p(134, 19));
    towers.volume(planRound(dx, dz, 9.5, 9.5, 8, 0.4), drumY - 6, drumY, "stone", stone);
    towers.volume(planRound(dx, dz, 7.6, 7.6, 24), drumY, drumY + 9, "stone", stone);
    towers.volume(planRound(dx, dz, 8.6, 8.6, 24), drumY + 9, drumY + 9.9, "plain", { tint: "#ded8ca" });
    const profile = Array.from({ length: 11 }, (_, i) => new THREE.Vector2(Math.cos((i / 10) * 1.48) * 7.9, Math.sin((i / 10) * 1.48) * 9.6)).reverse();
    whites.push(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-13, 0), new THREE.Vector2(13, 0), new THREE.Vector2(0, 5)]), { depth: 4, bevelEnabled: false }).applyMatrix4(facing(gx, street + 23, gz, ...dirWorld(out))));

    // Clubhouses at both ends of the field: verandahs under red tile roofs
    const tiles: THREE.BufferGeometry[] = [];
    const club = (x: number, z: number, w: number, d: number, a: number) => {
      block(boxAt(x, z, w, d, a), street - 2, street + 8, "stone", { tint: "#efece2", lit: 0.7 });
      const m = new THREE.Matrix4().makeRotationY(rad(a) - map.turn).setPosition(V(x, street + 8.3, z)), posts: THREE.Matrix4[] = [];
      for (const [rw, rd, rh, y] of [[w + 7, d + 7, 2.6, -4.4], [w + 2, d + 2, 5.4, 0]]) {
        const ring = (hw: number, hd: number, h: number) => [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a1, b1]) => v3(a1, h, b1));
        const roof = loft([ring(rw / 2, rd / 2, y), ring((rw - rd * 0.9) / 2, 0.1, y + rh)], true).toNonIndexed().applyMatrix4(m);
        roof.computeVertexNormals();
        tiles.push(roof);
      }
      for (let i = 0; i <= 12; i++) for (const e of [-1, 1]) posts.push(m.clone().multiply(new THREE.Matrix4().setPosition((i / 12 - 0.5) * (w + 4), -8.3, (e * (d + 4)) / 2)));
      instance(new THREE.CylinderGeometry(0.16, 0.16, 4.2, 6, 1, true).translate(0, 2, 0), white, posts, arch);
    };
    club(-663, 176, 46, 16, deg); club(-474, -158, 44, 14, -28);
    add(tiles, std(0xa4492f, 0.85, 0, { side: THREE.DoubleSide }));
    // Cricket square and boundary rope
    const [cx, cz] = map.toWorld(-575, 5);
    add([new THREE.PlaneGeometry(3, 22).rotateX(-Math.PI / 2).rotateY(0.54).translate(cx, street + 0.06, cz)], std(0xb9a878, 0.95), false);
    whites.push(new THREE.TorusGeometry(58, 0.12, 4, 72).rotateX(Math.PI / 2).translate(cx, street + 0.15, cz));
    // Cathedral: white nave, tall spire
    const nave: XZ = [-641, -196], [tx, tz] = map.toWorld(-666, -187), gothic = { tint: "#f0eee8", lit: 0.5 };
    block(boxAt(...nave, 52, 17, 20), street - 2, street + 15, "stone", gothic);
    towers.volume(boxAt(...nave, 53, 16, 20), street + 15, street + 22, "plain", { tint: "#8b6d5a", top: boxAt(...nave, 52, 0.8, 20) });
    towers.volume(planBox(tx, tz, 10, 10, rad(20)), street - 2, street + 32, "stone", gothic);
    towers.volume(planRound(tx, tz, 5, 5, 8, rad(22)), street + 32, street + 64, "plain", { tint: "#f3f1ec", top: planRound(tx, tz, 0.15, 0.15, 8, rad(22)) });
    for (const [a, b] of [[-4.4, -4.4], [4.4, -4.4], [4.4, 4.4], [-4.4, 4.4]]) whites.push(new THREE.ConeGeometry(0.9, 8, 6).translate(tx + a, street + 35, tz + b));
    // Four tapering memorial pillars
    for (const [a, b] of [[-3, 0], [3, 0], [0, 3], [0, -3]]) towers.volume(boxAt(-366 + a, -248 + b, 2.6, 2.6), street - 1, street + 67, "plain", { tint: "#f4f3ef", top: boxAt(-366 + a * 0.45, -248 + b * 0.45, 1.1, 1.1) });
    kit.claim(...map.toWorld(-366, -248), 14);
    // The great grey hotel at the river mouth
    const hotel: XZ[] = [[-590, 436], [-540, 430], [-516, 490], [-556, 566], [-600, 545]], cols: THREE.Matrix4[] = [];
    block(plan(hotel), street - 2, street + 31, "stone", { tint: "#b4c2d6", lit: 0.55 });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 0.8, 496 + (z - 496) * 0.8])), street + 31, street + 37, "stone", { tint: "#b4c2d6" });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 1.05, 496 + (z - 496) * 1.04])), street - 2, street + 7, "plain", { tint: "#c9c4b7" });
    towers.volume(plan(hotel.map(([x, z]) => [-560 + (x + 560) * 1.05, 496 + (z - 496) * 1.04])), street + 26, street + 27.6, "plain", { tint: "#ddd8cc" });
    hotel.forEach((a, i) => {
      const b = hotel[(i + 1) % hotel.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      for (let t = 5; t < len - 4; t += 5.2) cols.push(new THREE.Matrix4().setPosition(V(a[0] + ux * t + uz * 0.6, street + 7, a[1] + uz * t - ux * 0.6)));
    });
    instance(new THREE.CylinderGeometry(0.75, 0.85, 19, 10, 1, true).translate(0, 9.5, 0), column, cols, arch);
    // Theatre with a clock tower across the water
    const [kx, kz] = map.toWorld(-668, 286);
    block(boxAt(-682, 292, 50, 24, 60), street - 2, street + 15, "stone", { tint: "#efebe0", lit: 0.5 });
    towers.volume(boxAt(-682, 292, 51, 23, 60), street + 15, street + 20, "plain", { tint: "#9a5540", top: boxAt(-682, 292, 34, 1, 60) });
    towers.volume(planBox(kx, kz, 7, 7, rad(60)), street - 2, street + 44, "stone", { tint: "#f1eee6", lit: 0.2 });
    towers.volume(planBox(kx, kz, 7.6, 7.6, rad(60)), street + 44, street + 45, "plain", { tint: "#e0dbcf" });
    add([0, 1, 2, 3].map((i) => new THREE.CircleGeometry(2.1, 20).translate(0, 0, 3.56).rotateY(rad(60) + (i * Math.PI) / 2).translate(kx, street + 39, kz)), lamp("#e8e6dd", "#fff0d0", 0.85), false);
    add([
      new THREE.LatheGeometry(profile, 28).translate(dx, drumY + 9.9, dz), new THREE.CylinderGeometry(1.1, 1.3, 3, 10).translate(dx, drumY + 20.6, dz), new THREE.ConeGeometry(1.3, 2.6, 10).translate(dx, drumY + 23.4, dz),
      new THREE.SphereGeometry(3, 14, 8, 0, 7, 0, 1.57).translate(kx, street + 45, kz), new THREE.ConeGeometry(0.4, 5, 6).translate(kx, street + 50, kz),
    ], copper);
  }

  // Observation wheel behind the pits
  function buildWheel() {
    const c = V(581, street + 88, 130), R = 75, [ux, uz] = dirWorld([0.707, 0.707]), u = v3(ux, 0, uz).normalize(), w = v3(-u.z, 0, u.x), basis = new THREE.Matrix4().makeBasis(u, v3(0, 1, 0), w).setPosition(c);
    const at = (a: number, r: number, z: number) => v3(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(basis), pods: THREE.Matrix4[] = [], cables: THREE.Vector3[] = [], N = 112;
    for (const z of [-1.7, 1.7]) steels.push(new THREE.TorusGeometry(R, 0.42, 6, N).translate(0, 0, z).applyMatrix4(basis));
    steels.push(new THREE.TorusGeometry(R - 3, 0.3, 5, N).applyMatrix4(basis));
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      for (const z of [-1.7, 1.7]) steels.push(bar(at(a, R - 3, 0), at(b, R, z), 0.13, 0.13, 4));
      if (i % 2 === 0) cables.push(at(a + 0.9, 1.6, i % 4 ? 5 : -5), at(a, R - 3, 0));
      if (i % 4 === 0) pods.push(basis.clone().multiply(new THREE.Matrix4().setPosition(Math.cos(a) * (R + 3.6), Math.sin(a) * (R + 3.6), 0)));
      if (i % 8 === 0) lights.push({ p: at(a, R, 0), color: "#7a6cff", size: 3 });
    }
    instance(new THREE.CapsuleGeometry(1.9, 3.2, 4, 12).rotateX(Math.PI / 2), std(0x8ba0ac, 0.15, 0.5), pods, arch);
    instance(mergeGeometries([1.2, -1.2].map((z) => new THREE.TorusGeometry(2.05, 0.16, 5, 18).translate(0, 0, z))), white, pods, arch);
    add([new THREE.TorusGeometry(R - 1.2, 0.34, 5, N * 2).applyMatrix4(basis)], violet, false);
    whites.push(bar(at(0, 0, -13), at(0, 0, 13), 1.6, 1.6, 16));
    for (const s of [-1, 1]) {
      const top = at(0, 0, s * 12);
      whites.push(bar(at(0, 0, s * 16).setY(street), top, 1.7, 1.3, 14));
      for (const e of [-1, 1]) for (let k = 0; k < 2; k++) cables.push(top, at(0, 0, s * (34 + k * 9)).addScaledVector(u, e * (22 + k * 12)).setY(street));
    }
    const wire = new THREE.LineBasicMaterial({ color: 0xb8c0c8, transparent: true });
    onNight.push((k) => { wire.color.set(k === 1 ? 0x8f6cff : 0xb8c0c8); wire.opacity = k === 1 ? 0.3 : 0.45; });
    arch.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cables), wire));
    // Terminal: glass floors under the wheel
    for (const [r, y0, y1] of [[42, -2, 5], [46, 5, 6], [40, 6, 11], [45, 11, 12]]) towers.volume(planRound(c.x, c.z, r, r * 0.72, 40, 0, rad(-45)), street + y0, street + y1, y1 - y0 > 2 ? "glass" : "plain", { tint: y1 - y0 > 2 ? "#9fb4bd" : "#e4e4df", lit: 0.8 });
    kit.claim(c.x, c.z, 52);
  }

  // Three leaning towers under one long boat of a roof
  function buildHotel() {
    const spine = new THREE.CatmullRomCurve3([V(204, 0, 938), V(243, 0, 880), V(293, 0, 783), V(328, 0, 682), V(344, 0, 600), V(347, 0, 545)]), H = 191, y0 = street, deckY = y0 + H + 4;
    /** t along the deck from south to north, lat metres towards the sea (east) */
    const at = (t: number, lat: number, along = 0): XZ => { const p = spine.getPointAt(t), d = spine.getTangentAt(t), l = Math.hypot(d.x, d.z); return [p.x + (d.x * along - d.z * lat) / l, p.z + (d.z * along + d.x * lat) / l]; };
    const slab = (t: number, a: number, b: number, half: number, mid = 0): Plan => [at(t, a, mid - half), at(t, a, mid + half), at(t, b, mid + half), at(t, b, mid - half)];
    // spread: how far the eastern leg stands off at the foot
    for (const [t, spread, half] of [[0.17, 30, 33], [0.415, 22, 34], [0.655, 16, 33]]) {
      const look = { tint: "#a8bcc0", base: y0, lit: 0.42, seed: 20 + t }, rows = [[0, 1], [0.2, 0.62], [0.4, 0.32], [0.62, 0.05], [1, 0]];
      for (let i = 1; i < rows.length; i++) {
        const [h0, s0] = rows[i - 1], [h1, s1] = rows[i], ya = y0 + H * h0 - (i === 1 ? 3 : 0), yb = y0 + H * h1;
        const west = (s: number) => -13 - s * 5, east = (s: number) => 13 + s * spread;
        towers.volume(slab(t, west(s0), west(s0) + 12.5, half), ya, yb, "glass", { ...look, top: slab(t, west(s1), west(s1) + 12.5, half) });
        towers.volume(slab(t, east(s0) - 12.5, east(s0), half), ya, yb, "bands", { ...look, tint: "#cfd3cd", top: slab(t, east(s1) - 12.5, east(s1), half) });
        // White edge fins make the split legs readable from the side
        for (const e of [-half, half]) for (const edge of [west, east]) towers.volume(slab(t, edge(s0) - 0.5, edge(s0) + 0.5, 0.6, e), ya, yb, "plain", { tint: "#e8e8e4", top: slab(t, edge(s1) - 0.5, edge(s1) + 0.5, 0.6, e) });
      }
      towers.volume(slab(t, 0, spread, half * 0.94), y0, y0 + 24, "glass", { tint: "#8fa7ad", lit: 0.8 });
      for (let k = -1; k <= 1; k++) { const [x, z] = at(t, -14, k * 24); lights.push({ p: v3(x, y0 + 90, z), color: "#ffcf96", size: 7 }, { p: v3(x, y0 + 150, z), color: "#cfe2ff", size: 6 }); }
      claimPlan(slab(t, -18, 13 + spread, half));
    }
    const rows: THREE.Vector3[][] = [], rail: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, w = 19.5 * Math.min(1, (0.16 + 2.6 * t) ** 0.6, (0.05 + 3.4 * (1 - t)) ** 0.7), depth = 7 * Math.min(1, 0.35 + 4.8 * Math.min(t, 1 - t)), lift = 2.2 * (2 * t - 1) ** 2;
      const q = (lat: number, y: number) => { const [x, z] = at(t, lat); return v3(x, deckY + y + lift, z); };
      rows.push([q(-w, depth * 0.2), q(-w * 0.86, -depth * 0.35), q(-w * 0.45, -depth * 0.8), q(0, -depth), q(w * 0.45, -depth * 0.8), q(w * 0.86, -depth * 0.35), q(w, depth * 0.2), q(w, 2.6), q(w - 0.6, 2.6), q(w - 0.6, 1.6), q(0.6 - w, 1.6), q(0.6 - w, 2.6), q(-w, 2.6)]);
      if (w > 4) rail.push(q(-w - 0.15, 2.2));
    }
    const hull = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide, emissive: 0xffe2bd, emissiveIntensity: 0 });
    onNight.push((k) => { hull.emissiveIntensity = k * 0.13; });
    add([loft(rows, true)], hull);
    // Infinity pool along the middle of the roof deck, and a warm lit canopy walk beside it
    const pool = loft(Array.from({ length: 13 }, (_, i) => { const t = 0.47 + (i / 12) * 0.11, w = 19.5 * 0.5, lift = 2.2 * (2 * t - 1) ** 2; return [-w, w].map((lat) => { const [x, z] = at(t, lat); return v3(x, deckY + 1.75 + lift, z); }); }));
    const water = std(0x1a9fd0, 0.05, 0.1, { side: THREE.DoubleSide, emissive: 0x23c8ff, emissiveIntensity: 0 });
    onNight.push((k) => { water.emissiveIntensity = k * 0.9; });
    add([pool], water, false);
    rail.forEach((p, i) => { if (i) warms.push(bar(rail[i - 1], p, 0.3, 0.3, 4)); });
    for (const [t, lat, w, d, h, look] of [[0.17, 2, 24, 14, 11, "glass"], [0.42, 5, 40, 8, 6, "glass"], [0.62, 5, 30, 9, 7, "glass"], [0.7, -3, 16, 12, 12, "plain"], [0.84, 0, 22, 14, 6, "glass"]] as const) {
      const dir = spine.getTangentAt(t);
      towers.volume(planBox(...at(t, lat), w, d, Math.atan2(-dir.z, dir.x)), deckY + 1, deckY + h, look, { tint: "#d5d9d8", lit: 0.8 });
    }
    const crowns: THREE.Matrix4[] = [];
    for (let i = 0; i < 46; i++) { const t = 0.1 + rand() * 0.72, lat = (rand() > 0.5 ? 1 : -1) * (6 + rand() * 9); if (t > 0.455 && t < 0.595) continue; const [x, z] = at(t, lat), s = 0.8 + rand() * 0.6; crowns.push(facing(x, deckY + 1.4, z, rand() - 0.5, 1, s, s, s)); }
    instance(mergeGeometries([new THREE.IcosahedronGeometry(2.1, 1).scale(1, 0.75, 1).translate(0, 4, 0), new THREE.CylinderGeometry(0.14, 0.18, 3, 5).translate(0, 1.5, 0)]), std(0x35502a, 0.95), crowns, arch);
    // Shopping galleries on the waterfront under curved shell roofs, convention hall behind, glass pavilions in the water
    const shells: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d, a] of [[150, 760, 150, 64, -58], [28, 922, 176, 64, -52]]) {
      block(boxAt(x, z, w, d, -a), street - 2, street + 15, "glass", { tint: "#a9bfc6", lit: 0.85 });
      const m = new THREE.Matrix4().makeRotationY(rad(-a) - map.turn).setPosition(V(x, street + 15, z));
      shells.push(loft(Array.from({ length: 15 }, (_, i) => Array.from({ length: 13 }, (_, j) => v3((i / 14 - 0.5) * (w + 10), 12 * Math.sin((j / 12) * 2.7) + 2.5 * Math.sin((i / 14) * Math.PI * 7), (0.5 - j / 12) * (d + 14))))).applyMatrix4(m));
      for (let k = 0; k < 7; k++) lights.push({ p: v3((k / 6 - 0.5) * w, -6, -d / 2).applyMatrix4(m), color: "#ffc98c", size: 5 });
    }
    add(shells, whiteTwo);
    block(boxAt(120, 1090, 130, 180, -30), street - 2, street + 32, "grid", { tint: "#c9c6bf", lit: 0.2 });
    block(planRound(...map.toWorld(-54, 818), 15, 15, 24), seaY - 2, street + 10, "glass", { tint: "#b6c9d2", lit: 0.9, crown: 1 });
    block(planRound(...map.toWorld(62, 622), 20, 14, 7), seaY - 2, street + 12, "glass", { tint: "#b6c9d2", lit: 0.9 });
  }

  // Lotus museum: ten petals around a bowl
  function buildLotus() {
    const c = V(132, street, 509), petals: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.35, tall = 0.5 + 0.5 * Math.cos(a + 0.6), reach = 27 + 9 * tall, H = 26 + 26 * tall, out = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-out.z, 0, out.x), rows: THREE.Vector3[][] = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14, r = 4 + reach * Math.sin(t * 1.5) ** 0.9 * (1 - 0.1 * t ** 6), y = 5 + H * t ** 1.75, w = 2.6 + 6.6 * Math.sin(Math.min(1, t * 1.15) * 1.6) * (1 - 0.12 * t), thick = 1 + 6.5 * Math.sin(t * Math.PI * 0.72);
        const q = (lat: number, o: number) => c.clone().addScaledVector(out, r + o).addScaledVector(side, lat).setY(c.y + y - o * 0.45);
        rows.push([q(-w, 0), q(-w * 0.72, thick * 0.55), q(0, thick * 0.85), q(w * 0.72, thick * 0.55), q(w, 0), q(0, -thick * 0.18)]);
      }
      petals.push(loft(rows, true));
      const last = rows[14], mid = last.reduce((s, p) => s.add(p), v3(0, 0, 0)).multiplyScalar(1 / 6);
      tips.push(loft([last, last.map(() => mid)], true));
      lights.push({ p: mid, color: "#e8ecff", size: 4 });
      const b = (i / 10) * Math.PI * 2;
      whites.push(bar(v3(c.x + Math.cos(b) * 15, street - 1, c.z + Math.sin(b) * 15), v3(c.x + Math.cos(b) * 9, street + 9, c.z + Math.sin(b) * 9), 0.6, 0.5));
    }
    const petal = std(0xe2e2de, 0.5, 0, { side: THREE.DoubleSide, emissive: 0xb9c4e6, emissiveIntensity: 0 });
    onNight.push((k) => { petal.emissiveIntensity = k * 0.24; });
    add(petals, petal); add(tips, std(0x33424c, 0.15, 0.6, { side: THREE.DoubleSide }));
    block(planRound(c.x, c.z, 13, 13, 20), street - 2, street + 8, "glass", { tint: "#93a7ae", lit: 0.9 });
    add([new THREE.CircleGeometry(38, 40).rotateX(-Math.PI / 2).translate(c.x, street + 0.3, c.z)], std(0x2f4a52, 0.1, 0.4), false);
  }

  // Twin domes under thousands of pointed sunshades
  function buildDomes() {
    const shells: THREE.BufferGeometry[] = [], spikes: THREE.Matrix4[] = [], glow = std(0x5c5d4c, 0.25, 0.4, { emissive: 0xffdc9a });
    onNight.push((k) => { glow.emissiveIntensity = k * 0.1; });
    for (const [x, z, rx, rz, h, a] of [[-300, 152, 44, 33, 27, 20], [-240, 92, 40, 32, 26, 40]]) {
      const [cx, cz] = map.toWorld(x, z), turn = rad(a), base = street + 9, local = new THREE.Matrix4().makeRotationY(turn).setPosition(cx, base, cz);
      shells.push(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(rx, h, rz).applyMatrix4(local));
      block(planRound(cx, cz, rx * 0.95, rz * 0.95, 36, 0, turn), street - 2, base, "glass", { tint: "#b6aa92", lit: 0.95 });
      towers.volume(planRound(cx, cz, rx + 2, rz + 2, 48, 0, turn), base - 1.2, base + 0.4, "plain", { tint: "#d8d6cd" });
      for (let i = 0; i < 17; i++) {
        const el = ((i + 0.4) / 17.6) * (Math.PI / 2), ring = Math.max(6, Math.round(66 * Math.cos(el) ** 0.9));
        for (let k = 0; k < ring; k++) {
          const t = ((k + (i % 2) / 2) / ring) * Math.PI * 2, p = v3(Math.cos(t) * Math.cos(el) * rx, Math.sin(el) * h, Math.sin(t) * Math.cos(el) * rz);
          const nrm = v3(p.x / rx ** 2, p.y / h ** 2, p.z / rz ** 2).normalize(), up = v3(0, 1, 0).addScaledVector(nrm, -nrm.y).normalize(), s = 0.75 + 0.35 * Math.cos(el);
          spikes.push(local.clone().multiply(new THREE.Matrix4().makeBasis(v3(0, 0, 0).crossVectors(up, nrm), up, nrm).scale(v3(s, s, s)).setPosition(p)));
        }
      }
      for (let k = 0; k < 5; k++) lights.push({ p: v3(cx + (k - 2) * 16, base + 12, cz + 30), color: "#ffd27a", size: 6 });
    }
    // Each shade is a folded beak that hangs open downwards
    const beak = new THREE.BufferGeometry();
    beak.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.7, 0.2, -2.2, 0, 0.1, 0, -0.5, 2.1, 2.2, 0, 0.1, 0, 1.7, 0.2, 0, -0.5, 2.1], 3));
    beak.computeVertexNormals();
    add(shells, glow); instance(beak, std(0xc6c1b2, 0.42, 0.45, { side: THREE.DoubleSide }), spikes, arch);
    // Low wing and the waterfront stage roof
    block(boxAt(-196, 150, 60, 40, 10), street - 2, street + 11, "stone", { tint: "#d5c8ae", lit: 0.6 });
    add([loft(Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => V(-226 + (i - 4) * 5.6, street + 9 + 5 * Math.cos((i - 4) * 0.36) + (j - 4) * 0.7, 206 + (j - 4) * 4))))], whiteTwo);
    for (const s of [-1, 1]) steels.push(bar(V(-226 + s * 24, street, 214), V(-226 + s * 21, street + 26, 200), 0.4, 0.2, 8));
  }

  // Floating stage and its big grandstand on the bay
  function buildFloat() {
    const [sx, sz] = map.toWorld(92, 158), len = 156, stamp = new THREE.Matrix4().makeRotationY(-map.turn).setPosition(sx, street, sz), crowd: StandRow[] = [], seats: Part[] = [], back: THREE.BufferGeometry[] = [];
    // Seats look south over the water, so the straight passes behind the stand
    const tints = ["#7b4f74", "#4c6596", "#b0a263", "#a05656", "#4f8a84", "#b3b8bc"], gap = len / 12, look = Math.atan2(stamp.elements[8], stamp.elements[10]);
    for (let r = 0; r < 26; r++) {
      const y = 1.6 + r * 0.66, z = 20 - r * 1.35;
      concretes.push(makeBox(len, 0.66, 1.35, 0, y - 0.33, z).applyMatrix4(stamp));
      for (let k = 0; k < 12; k++) {
        const x = (k - 5.5) * gap, half = gap / 2 - 0.7;
        seats.push([makeBox(half * 2, 0.08, 0.45, x, y + 0.42, z - 0.1), tints[k % 6]], [makeBox(half * 2, 0.4, 0.07, x, y + 0.66, z - 0.36), tints[k % 6]]);
        crowd.push({ from: v3(x - half, y + 0.45, z - 0.1).applyMatrix4(stamp), to: v3(x + half, y + 0.45, z - 0.1).applyMatrix4(stamp), look });
      }
    }
    parts.place(prefab(seats), stamp, "#fff", 0.1);
    buildStandCrowd(kit, crowd, arch, 0.8);
    back.push(makeBox(len, 1.2, 0.5, 0, 19, -15.6), makeBox(len, 5.4, 0.3, 0, 15.6, -15.2));
    for (let k = 0; k <= 26; k++) {
      const x = (k / 26 - 0.5) * len;
      back.push(makeBox(0.45, 19, 0.45, x, 9.5, -15.4), makeBox(0.3, 0.3, 34, x, 0.8, 3), bar(v3(x, 1, 14), v3(x, 17, -15), 0.18, 0.18, 4));
      if (k < 26) back.push(bar(v3(x, k % 2 ? 1 : 12.6, -15.4), v3(x + len / 26, k % 2 ? 12.6 : 1, -15.4), 0.12, 0.12, 4));
    }
    whites.push(...back.map((g) => g.applyMatrix4(stamp)));
    // The road runs along its back: a lit wall of boards up there, and lamps in the bays below
    const banner = new THREE.PlaneGeometry(len, 4).rotateY(Math.PI).translate(0, 15.6, -15.45), bu = banner.attributes.uv;
    for (let k = 0; k < bu.count; k++) bu.setX(k, bu.getX(k) * 1.25);
    const wall = standard(0xffffff, 0.6, 0, { map: keep(makeHoardingTex()), emissive: 0xffffff, emissiveIntensity: 0 });
    wall.emissiveMap = wall.map; onNight.push((k) => { wall.emissiveIntensity = k * 0.35; });
    add([banner.applyMatrix4(stamp)], wall, false);
    for (let k = 1; k < 26; k += 3) warms.push(makeBox(3.4, 0.12, 0.3, (k / 26 - 0.5) * len, 12.4, -15.7).applyMatrix4(stamp), makeBox(2.4, 0.12, 0.3, (k / 26 - 0.5) * len, 4.2, -13).applyMatrix4(stamp));
    claimPlan(boxAt(92, 158, len, 44), 4);
    // Platform, gangways, stage frame with a dark screen
    towers.volume(boxAt(97, 292, 124, 84), seaY - 1, seaY + 1.7, "plain", { tint: "#8f9394" });
    towers.volume(boxAt(97, 292, 112, 72), seaY + 1.7, seaY + 1.85, "plain", { tint: "#4c7a35" });
    // Pitch lines
    for (const [x, z, w, d] of [[97, 262, 104, 0.4], [97, 320, 104, 0.4], [45, 291, 0.4, 58], [149, 291, 0.4, 58], [97, 291, 0.4, 58]]) towers.volume(boxAt(x, z, w, d), seaY + 1.85, seaY + 1.9, "plain", { tint: "#dfe2dc" });
    const [px, pz] = map.toWorld(97, 291);
    whites.push(new THREE.TorusGeometry(9, 0.2, 4, 40).rotateX(Math.PI / 2).translate(px, seaY + 1.8, pz));
    for (const x of [45, 97, 149]) towers.volume(boxAt(x, 243, 6, 18), seaY + 0.8, seaY + 1.6, "plain", { tint: "#a4a7a8" });
    towers.volume(boxAt(97, 326, 46, 1.2), seaY + 5, seaY + 19, "plain", { tint: "#15181c" });
    for (const [x, y, w, h] of [[73, 11, 1, 22], [121, 11, 1, 22], [97, 21.6, 50, 1]]) { const p = V(x, seaY + y, 327); steels.push(makeBox(w, h, 1, p.x, p.y, p.z)); }
    for (let k = 0; k < 7; k++) { const p = V(97 + (k - 3) * 18, seaY + 2.6, 249); cools.push(makeBox(0.4, 1.6, 0.4, p.x, p.y, p.z)); lights.push({ p, color: "#a8c8ff", size: 1.6 }); }
  }

  // Glass garden domes and steel trees across the channel
  function buildGardens() {
    const glass = std(0x9fb9b4, 0.12, 0.35, { emissive: 0xbfe6c8, transparent: true, opacity: 0.85 }), bark = std(0x7d5270, 0.7, 0.2, { emissive: 0xa040ff }), planted = std(0x4d6239, 0.95, 0, { emissive: 0x4a2a70 }), shells: THREE.BufferGeometry[] = [];
    onNight.push((k) => { glass.emissiveIntensity = k * 0.35; bark.emissiveIntensity = k * 0.28; planted.emissiveIntensity = k * 0.25; });
    for (const [x, z, rx, rz, h, a] of [[752, 702, 84, 46, 38, -14], [894, 772, 50, 40, 52, -20]]) {
      const m = new THREE.Matrix4().makeRotationY(rad(a)).setPosition(V(x, street, z)), at = (el: number, t: number) => { const c = Math.cos(t) * Math.cos(el); return v3(c * rx, Math.sin(el) * h * (1 + 0.25 * c), Math.sin(t) * Math.cos(el) * rz).applyMatrix4(m); };
      shells.push(loft(Array.from({ length: 13 }, (_, i) => Array.from({ length: 36 }, (_, j) => at((1 - i / 12) * (Math.PI / 2), (j / 36) * Math.PI * 2))), true));
      for (let k = 0; k < 18; k++) for (let i = 0; i < 9; i++) whites.push(bar(at((i / 9) * 1.5, (k / 18) * Math.PI * 2), at(((i + 1) / 9) * 1.5, (k / 18) * Math.PI * 2), 0.35, 0.35, 4));
    }
    add(shells, glass);
    const trees = [[601, 930, 42], [640, 955, 50], [672, 985, 38], [625, 1000, 34], [588, 975, 30], [660, 930, 32], [700, 950, 36], [640, 1030, 30], [560, 1010, 26], [600, 1070, 28], [760, 850, 34], [700, 1040, 30]]
      .map(([x, z, h]) => new THREE.Matrix4().makeScale(h / 40, h / 40, h / 40).setPosition(V(x, street, z)));
    const ribs: THREE.BufferGeometry[] = [new THREE.TorusGeometry(13.6, 0.16, 4, 32).rotateX(Math.PI / 2).translate(0, 39.8, 0)];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, q = (r: number, y: number) => v3(Math.cos(a) * r, y, Math.sin(a) * r); ribs.push(bar(q(2.4, 27), q(6, 35), 0.16, 0.13, 4), bar(q(6, 35), q(14, 40), 0.13, 0.08, 4)); }
    instance(mergeGeometries(ribs), bark, trees, arch);
    instance(new THREE.CylinderGeometry(2, 3.4, 32, 12, 1, true).translate(0, 16, 0), planted, trees, arch);
  }
}
