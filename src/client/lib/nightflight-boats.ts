import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";
import { C, makeBox, mergeGeometries } from "./nightflight-scene-builders";

// Procedural motor yachts and sailboats, and pontoons to moor them on. Shared by the marina venues (Yas Marina, Miami).

export type Part = [geo: THREE.BufferGeometry, color: string];
/** Merged geometry with one flat colour per part, so a whole boat is a single draw. */
export function bake(parts: Part[]): THREE.BufferGeometry {
  const counts = parts.map(([g]) => (g.index ? g.index.count : g.attributes.position.count)), geo = mergeGeometries(parts.map(([g]) => g));
  const col = new Float32Array(geo.attributes.position.count * 3);
  let at = 0;
  parts.forEach(([, hex], i) => { const c = C(hex); for (let k = 0; k < counts[i]; k++, at += 3) col.set([c.r, c.g, c.b], at); });
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

const beamAt = (t: number) => (t < 0.45 ? 0.92 + 0.18 * t : Math.max(0.02, 1 - ((t - 0.45) / 0.55) ** 2.1));
/** Hull lofted from stations, bow towards +z; returns the sides and the deck. */
function hull(len: number, beam: number, free: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const N = 9, ring = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N, half = (beam / 2) * beamAt(t), z = (t - 0.5) * len, top = free * (1 + 0.45 * t * t), rake = t * t * len * 0.035;
    return [[-half, top, z + rake], [-half * 0.86, -0.5, z - rake], [half * 0.86, -0.5, z - rake], [half, top, z + rake]];
  });
  const side: number[] = [], deck: number[] = [];
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) {
    const a = ring[i], b = ring[i + 1];
    quad(side, a[0], a[1], b[1], b[0]); quad(side, a[2], a[3], b[3], b[2]); quad(deck, a[0], b[0], b[3], a[3]);
  }
  quad(side, ring[0][3], ring[0][2], ring[0][1], ring[0][0]);
  const geo = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  return [geo(side), geo(deck)];
}

/** A motor yacht (decks stepped back, dark glazing band) or a sailboat (cabin, mast, boom); bow towards +z, waterline at y = 0. */
export function boat(len: number, sail: boolean): { body: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const beam = len * (sail ? 0.27 : len > 35 ? 0.19 : 0.27), free = sail ? 1.1 : 0.7 + len * 0.045, white = "#f4f5f4";
  const [side, deck] = hull(len, beam, free), body: Part[] = [[side, white], [deck, "#d8c9b0"]], glass: THREE.BufferGeometry[] = [];
  if (sail) {
    body.push([makeBox(beam * 0.55, 0.6, len * 0.34, 0, free + 0.3, len * 0.03), white], [makeBox(0.16, len * 1.25, 0.16, 0, free + len * 0.625, len * 0.1), "#dfe3e6"], [makeBox(0.3, 0.3, len * 0.42, 0, free + 1.7, -len * 0.12), "#28406b"]);
    glass.push(makeBox(beam * 0.57, 0.25, len * 0.22, 0, free + 0.4, len * 0.02));
  } else {
    const decks = len > 35 ? 3 : len > 18 ? 2 : 1, step = len > 35 ? 2.5 : len > 18 ? 2 : 1.5;
    for (let k = 0; k < decks; k++) {
      const l = len * (0.56 - k * 0.12), w = beam * (0.8 - k * 0.09), y = free + k * step, z = -len * (0.06 + k * 0.025);
      body.push([makeBox(w, step, l, 0, y + step / 2, z), white], [makeBox(w * 1.12, 0.14, l * 1.13, 0, y + step, z - l * 0.05), white]);
      glass.push(makeBox(w * 1.015, step * 0.42, l * 0.93, 0, y + step * 0.6, z + 0.12));
    }
    const top = free + decks * step;
    body.push([makeBox(beam * 0.5, 0.2, 0.9, 0, top + step * 0.6, -len * 0.14), white], [makeBox(0.2, step * 1.3, 0.3, 0, top + step * 0.6, -len * 0.14), "#dfe3e6"]);
  }
  return { body: bake(body), glass: mergeGeometries(glass) };
}

export interface Pier { x: number; z: number; dx: number; dz: number; len: number; width?: number }
/**
 * Pontoons with boats moored stern-to on both sides, plus a few boats at anchor. Pier ends and boat hulls must be in
 * open water (`wet`). Returns a function to light the cabins and the posts after dark (0..1).
 */
export function buildMarina(kit: VenueKit, seaY: number, piers: Pier[], wet: (x: number, z: number) => boolean, anchor: Array<[x: number, z: number]> = []): (k: number) => void {
  const { arch, rand, facing, instance, claim } = kit;
  const fleet = [[13, 0], [20, 0], [32, 0], [52, 0], [14, 1], [26, 1]].map(([len, sail]) => ({ len, ...boat(len, !!sail), mats: [] as THREE.Matrix4[], cols: [] as THREE.Color[] }));
  const paints = ["#ffffff", "#ffffff", "#ffffff", "#f3efe6", "#dfe5ea", "#c3ccd4", "#1d2a3a"].map(C), used: Array<[number, number, number]> = [];
  const moor = (k: number, x: number, z: number, dx: number, dz: number) => {
    const b = fleet[k], beam = b.len * (k > 3 ? 0.27 : b.len > 35 ? 0.19 : 0.27), s = 0.9 + rand() * 0.15;
    for (const a of [-0.5, 0, 0.5]) if (!wet(x + dx * a * b.len, z + dz * a * b.len)) return false;
    if (used.some(([qx, qz, r]) => (qx - x) ** 2 + (qz - z) ** 2 < (r + beam * 0.6) ** 2)) return false;
    used.push([x, z, Math.max(beam, b.len * 0.45) * 0.55]);
    b.mats.push(facing(x, seaY, z, dx, dz, s, s, s)); b.cols.push(paints[Math.floor(rand() * paints.length)]);
    return true;
  };
  const planks: THREE.BufferGeometry[] = [], posts: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [];
  for (const p of piers) {
    const w = p.width ?? 3.4, yaw = Math.atan2(p.dx, p.dz);
    planks.push(makeBox(w, 1.5, p.len).rotateY(yaw).translate(p.x + p.dx * p.len / 2, seaY + 0.05, p.z + p.dz * p.len / 2));
    claim(p.x, p.z, 10);
    for (let t = 6; t < p.len; t += 14) {
      const x = p.x + p.dx * t, z = p.z + p.dz * t;
      posts.push(makeBox(0.16, 3.4, 0.16, x, seaY + 2.5, z)); heads.push(makeBox(0.6, 0.22, 0.6, x, seaY + 4.3, z));
    }
    for (const s of [-1, 1]) {
      // Stern-to: the boat's own length sets how far it sits from the pier
      for (let t = 10; t < p.len - 4;) {
        const k = Math.floor(rand() * 4.4), f = fleet[k % 6], off = w / 2 + 0.8 + f.len * 0.5;
        t += f.len * 0.13 + 1.6;
        if (t > p.len) break;
        if (rand() > 0.12) moor(k % 6, p.x + p.dx * t + p.dz * s * off, p.z + p.dz * t - p.dx * s * off, p.dz * s, -p.dx * s);
        t += f.len * 0.13 + 1.6;
      }
    }
  }
  for (const [x, z] of anchor) { const a = rand() * 6.28; moor(3 + (rand() > 0.5 ? 1 : 0), x, z, Math.sin(a), Math.cos(a)); }
  const deck = new THREE.Mesh(mergeGeometries(planks), new THREE.MeshStandardMaterial({ color: 0x8b8272, roughness: 0.9 }));
  deck.receiveShadow = true;
  const post = new THREE.Mesh(mergeGeometries(posts), new THREE.MeshStandardMaterial({ color: 0x2d3a3c, roughness: 0.6, metalness: 0.4 }));
  const lamp = new THREE.MeshBasicMaterial({ color: 0xc4c8cc, fog: false }), lampNight = new THREE.Color(0xffe2a8).multiplyScalar(3), lampDay = new THREE.Color(0xc4c8cc);
  arch.add(deck, post, new THREE.Mesh(mergeGeometries(heads), lamp));
  const gel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, envMapIntensity: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x141b22, roughness: 0.08, emissive: 0xffcf8f, emissiveIntensity: 0 });
  for (const b of fleet) { instance(b.body, gel, b.mats, arch, b.cols); instance(b.glass, glass, b.mats, arch); }
  return (k) => { lamp.color.copy(lampDay).lerp(lampNight, k); glass.emissiveIntensity = k * 1.4; };
}

/** A square-section bar from a to b, for struts, spokes and rails. */
export function strut(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.BufferGeometry {
  const len = a.distanceTo(b), m = new THREE.Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > len * 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  return new THREE.BoxGeometry(t, t, len).applyMatrix4(m).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
