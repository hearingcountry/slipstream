import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Venue, VenueKit } from "./nightflight-scenery";
import { makeBox, makeCanvasTex, mergeGeometries, sampleFrame } from "./nightflight-scene-builders";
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
  const { circuit, sides, cx, cz, radius, group, arch, ground, claim, clear, facing, instance, rand, keep } = kit;
  const n = circuit.frames.length, metre = circuit.totalLengthM / n, step = Math.max(4, Math.round(80 / metre));

  // --- Floodlight masts along both sides of the lap, every ~260 m; the heads face the track ---
  const steel = new THREE.MeshStandardMaterial({ color: 0x7d848a, roughness: 0.5, metalness: 0.5 });
  const lampOff = new THREE.Color("#d9d6cc"), lampOn = new THREE.Color("#fff3da").multiplyScalar(3.5);
  const lampMat = new THREE.MeshBasicMaterial({ color: lampOff, fog: false });
  const masts: THREE.Matrix4[] = [], pools: THREE.Matrix4[] = [];
  for (let i = 3, k = 0; i < n; i += step, k++) {
    const f = circuit.frames[i], s = k % 2 ? 1 : -1, off = sides[k % 2].wall[i] + 3;
    const x = f.pos[0] + f.right[0] * s * off, z = f.pos[2] + f.right[2] * s * off;
    if (!clear(x, z, 1.6, 6)) continue;
    masts.push(facing(x, f.pos[1], z, -f.right[0] * s, -f.right[2] * s));
    // The light lies in the plane of the road, just above it: a level square would cut through a sloping track
    const along = new THREE.Vector3(...f.tangent), across = new THREE.Vector3(...f.right), lat = s * (off - 9);
    pools.push(new THREE.Matrix4().makeBasis(across, new THREE.Vector3().crossVectors(across, along), along.clone().negate())
      .setPosition(f.pos[0] + f.right[0] * lat, f.pos[1] + f.right[1] * lat + 0.12, f.pos[2] + f.right[2] * lat));
  }
  instance(mergeGeometries([makeBox(0.3, 30, 0.3, 0, 15, 0), makeBox(0.4, 0.4, 3, 0, 30, 1.5)]), steel, masts, arch);
  instance(makeBox(6, 2.2, 0.5, 0, 31, 2.2), steel, masts, arch);
  instance(makeBox(5.6, 1.8, 0.1, 0, 31, 2.5), lampMat, masts, arch);
  // Every mast throws a pool of light across the barrier and the verge, which is what a floodlit lap looks like from above
  const poolTex = keep(makeCanvasTex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,236,200,0.9)"); grd.addColorStop(1, "rgba(255,236,200,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  }));
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: "#000000", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  instance(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), poolMat, pools, arch);

  // --- Main grandstand across the start straight (covered, floodlit underside) and the paddock block behind the pits ---
  const crowd = keep(makeCanvasTex(512, 64, (g) => {
    const shirts = ["#b83a38", "#e0ddd5", "#c9792f", "#2f4c7c", "#222428", "#3f8580", "#c9b258", "#7b2a2c"];
    g.fillStyle = "#2a2a2c"; g.fillRect(0, 0, 512, 64);
    for (let r = 0; r < 4; r++) for (let x = 3; x < 510; x += 8) { g.fillStyle = shirts[Math.floor(rand() * shirts.length)]; g.fillRect(x + rand() * 2, r * 16 + 4 + rand() * 3, 6, 10); g.fillStyle = "#c79a74"; g.fillRect(x + 1.5, r * 16 + 1, 3, 3); }
  }, true));
  const concreteM = new THREE.MeshStandardMaterial({ color: 0xa9a9a6, roughness: 0.92 });
  const crowdM = new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffe0b0, emissiveIntensity: 0.12 });
  const roofLit = new THREE.MeshBasicMaterial({ color: "#ffe9c4", fog: false });
  const frameAt = (u: number) => sampleFrame(circuit.frames, ((u % 1) + 1) % 1);
  const L = 230, mid = frameAt(0.985);
  for (const k of [0, 1] as const) {
    const s = k ? 1 : -1, ix = mid.right[0] * s, iz = mid.right[2] * s, off = sides[k].wall[Math.floor(0.985 * n)] + 14;
    const x = mid.pos[0] + ix * off, z = mid.pos[2] + iz * off;
    // Far side from the pits: pit-lane clearance rules the pit side out
    if (![-L / 2, 0, L / 2].every((a) => clear(x + mid.tangent[0] * a + ix * 20, z + mid.tangent[2] * a + iz * 20, 6, 18))) continue;
    const rows: THREE.BufferGeometry[] = [], faces: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 24; r++) {
      const y = 1.5 + r * 0.7, zz = 7 - r * 1.25;
      rows.push(makeBox(L, y + 4, 1.25, 0, (y - 4) / 2, zz));
      const f = new THREE.PlaneGeometry(L, 1.3).rotateX(-0.5).translate(0, y + 0.55, zz), uv = f.attributes.uv;
      for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * (L / 28), (uv.getY(q) + (r % 4)) / 4);
      faces.push(f);
    }
    const roofY = 27, frame: THREE.BufferGeometry[] = [makeBox(L + 6, 1.2, 46, 0, roofY, -12), makeBox(L, 28, 0.6, 0, 12, -33)];
    for (let a = -L / 2; a <= L / 2; a += 23) frame.push(makeBox(0.7, roofY, 0.7, a, roofY / 2, -29), makeBox(0.5, 0.5, 44, a, roofY - 1.1, -12));
    const place = facing(x + ix * 22, mid.pos[1], z + iz * 22, -ix, -iz);
    const alongT = Math.abs(mid.tangent[0] * place.elements[0] + mid.tangent[2] * place.elements[2]); // The stand's x axis must follow the straight
    if (alongT < 0.9) continue;
    for (const [geo, mat] of [[mergeGeometries(rows), concreteM], [mergeGeometries(faces), crowdM], [mergeGeometries(frame), steel]] as const) {
      const m = new THREE.Mesh(geo, mat);
      m.applyMatrix4(place); m.castShadow = m.receiveShadow = true; arch.add(m);
    }
    const strip = new THREE.Mesh(makeBox(L - 4, 0.3, 40, 0, roofY - 0.8, -11), roofLit);
    strip.applyMatrix4(place); arch.add(strip);
    claim(x + ix * 22, z + iz * 22, 130);
    break;
  }
  let paddock: ReturnType<typeof createTowers> | null = null;
  // Paddock block: a long three-storey building behind the garages, lit windows and a deep roof overhang
  const pit = circuit.pitLanePoints, pm = pit[Math.floor(pit.length * 0.5)], pn = pit[Math.floor(pit.length * 0.5) + 2] ?? pit[pit.length - 1];
  if (pm && pn) {
    const tx = pn[0] - pm[0], tz = pn[2] - pm[2], tl = Math.hypot(tx, tz) || 1;
    let near = 0;
    for (let i = 1; i < n; i++) if ((circuit.frames[i].pos[0] - pm[0]) ** 2 + (circuit.frames[i].pos[2] - pm[2]) ** 2 < (circuit.frames[near].pos[0] - pm[0]) ** 2 + (circuit.frames[near].pos[2] - pm[2]) ** 2) near = i;
    let ox = -(tz / tl), oz = tx / tl; // away from the track
    if ((pm[0] - circuit.frames[near].pos[0]) * ox + (pm[2] - circuit.frames[near].pos[2]) * oz < 0) { ox = -ox; oz = -oz; }
    const px = pm[0] + ox * 46, pz = pm[2] + oz * 46, py = pm[1], rot = Math.atan2(-tz / tl, tx / tl);
    paddock = createTowers();
    const towers = paddock;
    towers.volume(planBox(px, pz, 210, 22, rot), py - 3, py + 15, "grid", { tint: "#e0dcd2", lit: 0.8 });
    towers.volume(planBox(px - ox * 2, pz - oz * 2, 60, 26, rot), py + 14, py + 30, "glass", { tint: "#8fa4b0", crown: 1, lit: 0.7 });
    towers.volume(planBox(px - ox * 6, pz - oz * 6, 214, 36, rot), py + 15, py + 16.4, "plain", { tint: "#c9c5bb" });
    towers.flush(arch);
    claim(px, pz, 110);
  }

  // --- The new city to the north: a stadium far off, and the tower cluster closer in ---
  const stadiumX = cx, stadiumZ = cz - (radius + 900), stadiumY = ground(stadiumX, stadiumZ).h;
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
  const cityX = cx + radius * 0.35, cityZ = cz - (radius + 520);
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
      paddock?.setNight(night);
      poolMat.color.setScalar(0.36 * night);
      roofLit.color.set("#ffe9c4").multiplyScalar(0.35 + 0.65 * night);
    },
  };
}
