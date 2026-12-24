import * as THREE from "three";
import type { BuiltCircuit3D } from "./nightflight-types";
import type { Scenery } from "./nightflight-scenery";
import { dropShortRuns, extrudeDualWallProfile, makeCanvasTex, type TracksideSide } from "./nightflight-scene-builders";

/** What closes the track in: concrete on most street circuits, Armco elsewhere; catch fence, tyre walls and hoardings on top. */
export function buildBarriers(fine: BuiltCircuit3D, sides: [left: TracksideSide, right: TracksideSide], sc: Scenery, textures: THREE.Texture[]): THREE.Group {
  const group = new THREE.Group(), frames = fine.frames, n = frames.length;
  group.name = "Barriers";
  const wallOff = { left: sides[0].wall, right: sides[1].wall };
  const open = (fi: number, side: 0 | 1) => sides[side].gap[fi] === 0;
  const addWall = (
    profile: Array<[number, number, number]>, uvScaleM: number, mask: (fi: number, side: 0 | 1) => boolean,
    params: THREE.MeshStandardMaterialParameters, tex: THREE.Texture | null, shadow = true,
  ) => {
    if (tex) textures.push(tex);
    const runs = ([0, 1] as const).map((side) => dropShortRuns(Uint8Array.from(frames, (_, fi) => +mask(fi, side)), 18 / (fine.totalLengthM / n)));
    const mesh = new THREE.Mesh(
      extrudeDualWallProfile(fine, wallOff, profile, { uvScaleM, verge: sides, mask: (fi, side) => runs[side][fi] === 1 }),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, flatShading: true, side: THREE.DoubleSide, ...params }),
    );
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const wallH = sc.street ? 1.05 : 0.95;
  if (sc.street && !sc.armco) {
    addWall([[0, -0.1, 0], [0.12, 0.3, 0.3], [0.2, wallH, 1], [0.5, wallH, 1], [0.6, -0.1, 0]], 4, open, {}, makeCanvasTex(256, 64, (ctx) => {
      ctx.fillStyle = "#c9c6bf"; ctx.fillRect(0, 0, 256, 64);
      for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(${i % 2 ? "70,66,60" : "240,238,232"},.07)`; ctx.fillRect(Math.random() * 256, Math.random() * 64, 3 + Math.random() * 26, 1 + Math.random() * 5); }
      ctx.fillStyle = "rgba(60,58,54,.55)"; ctx.fillRect(0, 0, 3, 64);
      ctx.fillStyle = "rgba(40,38,36,.25)"; ctx.fillRect(0, 52, 256, 12);
    }, true));
  } else {
    addWall([[0, 0.12, 0], [0, wallH, 1]], 4, open, { metalness: 0.55, roughness: 0.45 }, makeCanvasTex(256, 64, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      for (let b = 0; b < 3; b++) {
        g.addColorStop(b / 3, "#7d858d"); g.addColorStop(b / 3 + 0.08, "#eef1f4"); g.addColorStop(b / 3 + 0.17, "#8b939b");
        g.addColorStop(b / 3 + 0.25, "#dfe4e8"); g.addColorStop(b / 3 + 0.325, "#4d545b");
      }
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = "rgba(50,56,62,.7)"; ctx.fillRect(0, 0, 4, 64); ctx.fillRect(128, 0, 3, 64);
    }, true));
  }

  const fenceTex = makeCanvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(120,128,136,.55)"; ctx.lineWidth = 1.4;
    for (let i = -256; i < 512; i += 14) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.moveTo(i + 256, 0); ctx.lineTo(i, 256); ctx.stroke();
    }
    ctx.fillStyle = "rgba(150,157,164,.9)"; for (let y = 4; y < 256; y += 50) ctx.fillRect(0, y, 256, 2.5);
    ctx.fillStyle = "#6d757d"; ctx.fillRect(0, 0, 7, 256);
  }, true);
  const fence = addWall([[0.3, wallH - 0.1, 0], [0.3, 3.7, 0.86], [-0.15, 4.3, 1]], 4, open, { transparent: true, depthWrite: false, metalness: 0.3 }, fenceTex, false);
  fence.renderOrder = 2;

  const tyreMask = (fi: number, side: 0 | 1) => open(fi, side) && sides[side].runoff[fi] > (sc.street ? 0.97 : 0.8);
  addWall([[-1.15, -0.1, 0], [-1.15, 1.0, 1], [-0.12, 1.0, 1], [-0.12, -0.1, 0]], 3.2, tyreMask, {}, makeCanvasTex(256, 96, (ctx) => {
    ctx.fillStyle = "#17181a"; ctx.fillRect(0, 0, 256, 96);
    for (let x = 0; x < 256; x += 32) {
      for (let y = 0; y < 96; y += 16) {
        ctx.fillStyle = "#26282b"; ctx.beginPath(); ctx.ellipse(x + 16, y + 8, 15, 6.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = "#3a3d41"; ctx.fillRect(x + 5, y + 4, 22, 1.5);
      }
    }
    // Conveyor belt that holds the stacks together
    ctx.fillStyle = "#b9bcbd"; ctx.fillRect(0, 34, 256, 26); ctx.fillStyle = "rgba(20,22,24,.5)"; ctx.fillRect(0, 34, 3, 26); ctx.fillRect(0, 57, 256, 3);
  }, true));

  // Hoardings in 48 m blocks along the faster parts
  const boardMask = (fi: number, side: 0 | 1) => open(fi, side) && !tyreMask(fi, side) && sides[side].pit[fi] < 0.1
    && Math.floor(frames[fi].sMeters / 48 + side * 2) % (sc.street ? 2 : 3) === 0;
  addWall([[-0.08, 0.08, 0], [-0.08, 1.12, 1]], 40, boardMask, { roughness: 0.55 }, makeHoardingTex());
  return group;
}

/** Eight 5 m boards. Our own names only: no real sponsor marks. */
export function makeHoardingTex(): THREE.CanvasTexture | null {
  return makeCanvasTex(4096, 128, (ctx) => {
    const boards: Array<[string, string, string]> = [
      ["SLIPSTREAM", "#e10600", "#fff"], ["TELEMETRY LAB", "#f4f5f6", "#101214"], ["NIGHT FLIGHT", "#0b1e4a", "#fff"], ["SLIPSTREAM", "#f4f5f6", "#e10600"],
      ["PIT WALL", "#00665e", "#fff"], ["WORLD ATLAS", "#ffc906", "#101214"], ["SLIPSTREAM", "#101214", "#fff"], ["ERA COMPARE", "#e9eef4", "#0b1e4a"],
    ];
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "italic 800 74px 'Chakra Petch', Arial, sans-serif";
    boards.forEach(([text, bg, fg], i) => {
      ctx.fillStyle = bg; ctx.fillRect(i * 512, 0, 512, 128);
      ctx.fillStyle = fg; ctx.fillText(text, i * 512 + 256, 68, 460);
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(i * 512, 0, 3, 128);
    });
  }, true);
}
