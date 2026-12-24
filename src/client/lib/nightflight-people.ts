import * as THREE from "three";
import type { VenueKit } from "./nightflight-scenery";

/** Someone standing about. `look` is the direction they face, as atan2(x, z). */
export interface Person { x: number; y: number; z: number; look: number; kind: "fan" | "marshal" | "photographer" | "crew" | "guest" }
/** A row of seats in a grandstand, from one end to the other at seat height. */
export interface StandRow { from: THREE.Vector3; to: THREE.Vector3; look: number }

const TINT = { fan: ["#a8322f", "#d6d4cf", "#2f4c7c", "#c8742c", "#1c1d20"], marshal: ["#ff7a1a"], photographer: ["#2a2c30"], crew: ["#1b2430", "#c9ccd0"], guest: ["#e8e4da", "#33425c"] };

/** People on the ground, a single draw for all of them. */
export function buildPeople(kit: VenueKit, people: Person[], parent: THREE.Group): void {
  if (people.length === 0) return;
  const body = new THREE.CapsuleGeometry(0.22, 1.2, 2, 6).translate(0, 0.86, 0);
  kit.instance(body, new THREE.MeshStandardMaterial({ roughness: 0.9 }), people.map((p) => kit.facing(p.x, p.y, p.z, Math.sin(p.look), Math.cos(p.look))), parent,
    people.map((p) => new THREE.Color(TINT[p.kind][Math.floor(kit.rand() * TINT[p.kind].length)])));
}

/** Fills rows of seats with spectators; `fill` is the share of taken seats. */
export function buildStandCrowd(kit: VenueKit, rows: StandRow[], parent: THREE.Group, fill = 0.92): void {
  const people: Person[] = [];
  for (const { from, to, look } of rows) for (let d = 0.3, len = from.distanceTo(to); d < len; d += 0.55) {
    if (kit.rand() > fill) continue;
    const p = from.clone().lerp(to, d / len);
    people.push({ x: p.x, y: p.y - 0.5, z: p.z, look, kind: "fan" });
  }
  buildPeople(kit, people, parent);
}
