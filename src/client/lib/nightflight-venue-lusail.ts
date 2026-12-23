import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeBox, mergeGeometries } from "./nightflight-scene-builders";
import { createTowers, planBox, planRound } from "./nightflight-buildings";
import { fbm, smooth } from "./nightflight-noise";

// ============================================================================
// Lusail International Circuit, Qatar. Night race (19:00 local), so this is a night-only build.
// What makes it Lusail: flat desert with no hills, a floodlit lap on tall masts, and the new city to the north: a
// stadium bowl under a ring roof far off, and glass towers closer in around a plaza.
// Layout 2026: read from kit.circuit. Nothing is in fixed world coordinates: the city sits relative to the lap's centre
// and radius. "North" is world -z, the same axis marina-bay's telemetry map uses; true north is not verified.
// Sources: F1 coverage of Lusail (layout unchanged 2021-2025, 16 turns, about 5.4 km), architects' pages on Lusail
// Stadium and Lusail Towers (roof ring, four-tower plaza). The building shapes and names are our own.
// ============================================================================

const memo = new WeakMap<BuiltCircuit3D, number>();
/** Mean height of the lap. The desert is flat, so far ground settles on this level. */
function lapLevel(circuit: BuiltCircuit3D): number {
  let level = memo.get(circuit);
  if (level === undefined) {
    level = circuit.frames.reduce((sum, f) => sum + f.pos[1], 0) / circuit.frames.length;
    memo.set(circuit, level);
  }
  return level;
}

export const lusail: Venue = {
  // Hills fade out well away from the lap; the ground there settles on the lap's own level
  shape: (x, z, h, d, circuit) => h + (lapLevel(circuit) - 0.55 - h) * 0.85 * smooth(260, 1500, d) * (0.9 + 0.1 * fbm(x / 300, z / 300)),
  build: buildLusail,
};

function buildLusail(kit: VenueKit): ReturnType<Venue["build"]> {
  const { circuit, sides, cx, cz, radius, group, arch, ground, claim, clear, facing, instance } = kit;
  const n = circuit.frames.length, metre = circuit.totalLengthM / n, step = Math.max(4, Math.round(260 / metre));

  // --- Floodlight masts along both sides of the lap, every ~260 m; the heads face the track ---
  const steel = new THREE.MeshStandardMaterial({ color: 0x7d848a, roughness: 0.5, metalness: 0.5 });
  const lampOff = new THREE.Color("#d9d6cc"), lampOn = new THREE.Color("#fff3da").multiplyScalar(3.5);
  const lampMat = new THREE.MeshBasicMaterial({ color: lampOff, fog: false });
  const masts: THREE.Matrix4[] = [];
  for (let i = 3, k = 0; i < n; i += step, k++) {
    const f = circuit.frames[i], s = k % 2 ? 1 : -1, off = sides[k % 2].wall[i] + 3;
    const x = f.pos[0] + f.right[0] * s * off, z = f.pos[2] + f.right[2] * s * off;
    if (clear(x, z, 1.6, 6)) masts.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
  }
  instance(mergeGeometries([makeBox(0.3, 30, 0.3, 0, 15, 0), makeBox(0.4, 0.4, 3, 0, 30, 1.5)]), steel, masts, arch);
  instance(makeBox(6, 2.2, 0.5, 0, 31, 2.2), steel, masts, arch);
  instance(makeBox(5.6, 1.8, 0.1, 0, 31, 2.5), lampMat, masts, arch);

  // --- The new city to the north: a stadium far off, and the tower cluster closer in ---
  const stadiumX = cx, stadiumZ = cz - (radius + 3300), stadiumY = ground(stadiumX, stadiumZ).h;
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.9, side: THREE.DoubleSide });
  const inner = new THREE.MeshStandardMaterial({ color: 0x6c6456, roughness: 0.95, side: THREE.DoubleSide });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xbfc4c6, roughness: 0.5, metalness: 0.4 });
  const bandOff = new THREE.Color("#8d8a80"), bandOn = new THREE.Color("#ffe2b0").multiplyScalar(1.6);
  const bandMat = new THREE.MeshBasicMaterial({ color: bandOff, fog: false });
  const bowl = (profile: Array<[number, number]>, mat: THREE.Material, dy: number) => {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 96), mat);
    mesh.position.set(stadiumX, stadiumY + dy, stadiumZ);
    mesh.castShadow = false;
    arch.add(mesh);
  };
  bowl([[150, 0], [178, 36], [194, 62]], skin, -2);
  bowl([[124, 2], [150, 22], [172, 44], [190, 62]], inner, 0);
  const ring = new THREE.TorusGeometry(176, 6, 10, 96).rotateX(Math.PI / 2 + 0.08);
  const roof = new THREE.Mesh(ring, roofMat);
  roof.position.set(stadiumX, stadiumY + 64, stadiumZ);
  roof.castShadow = false;
  arch.add(roof);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(193.5, 193.5, 4, 96, 1, true), bandMat);
  band.position.set(stadiumX, stadiumY + 58, stadiumZ);
  band.castShadow = false;
  arch.add(band);
  claim(stadiumX, stadiumZ, 210);

  // Four plaza towers, two taller than the others, and one round glass tower with a tapered top
  const towers = createTowers(), glass = "#9fb4bf";
  const cityX = cx, cityZ = cz - (radius + 1900);
  for (const [dx, dz, w, h] of [[-120, -120, 44, 250], [120, -120, 44, 250], [-120, 120, 44, 190], [120, 120, 44, 190]] as const) {
    const x = cityX + dx, z = cityZ + dz, y = ground(x, z).h;
    towers.volume(planBox(x, z, w, w), y - 2, y + h, "glass", { tint: glass, crown: 1 });
  }
  {
    const x = cityX + 330, z = cityZ - 60, y = ground(x, z).h;
    towers.volume(planRound(x, z, 24, 24, 40), y - 2, y + 215, "glass", { tint: glass, crown: 1, top: planRound(x, z, 13, 13, 40) });
  }
  claim(cityX, cityZ, 300);
  towers.flush(arch);

  // A soft fill with no shadows, as wide as the lamps; off by day
  const fill = new THREE.HemisphereLight(0xfff1dc, 0x8a7a62, 0);
  group.add(fill);

  return {
    skip: ["masts", "bridges", "city"],
    applyAtmosphere: (a) => {
      const night = a === "midnight" ? 1 : a === "dusk" ? 0.55 : 0;
      lampMat.color.copy(lampOff).lerp(lampOn, night);
      bandMat.color.copy(bandOff).lerp(bandOn, night);
      fill.intensity = 0.3 * night;
      towers.setNight(night);
    },
  };
}
