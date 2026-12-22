import * as THREE from "three";
import { smooth } from "./nightflight-noise";
import { WORLD_UP, makeCanvasTex } from "./nightflight-scene-builders";

export type TreeKind = "broadleaf" | "conifer" | "palm";

/** Leaf cards sit on the crown surface with outward normals, which reads as volume without real foliage geometry. */
export function buildTree(kind: TreeKind, rand: () => number): { crown: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const quad = (p: THREE.Vector3[], n: THREE.Vector3, shade: number, v0 = 0, v1 = 1) => {
    const uvs = [[0, v0], [1, v0], [1, v1], [0, v1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(p[k].x, p[k].y, p[k].z); nor.push(n.x, n.y, n.z); uv.push(...uvs[k]); col.push(shade, shade, shade); }
  };
  if (kind === "palm") {
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rand() * 0.3, droop = i % 3 === 0 ? 0.2 : 0.75 + rand() * 0.35;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-out.z, 0, out.x);
      const n = new THREE.Vector3(out.x * 0.5, 0.85, out.z * 0.5).normalize();
      let prev = new THREE.Vector3(0, 8, 0);
      for (let s = 0; s < 4; s++) {
        const t = (s + 1) / 4, next = new THREE.Vector3(out.x * t * 3.5, 8 + 1.1 * Math.sin(t * 2.2) - droop * t * t * 3.4, out.z * t * 3.5);
        quad([
          prev.clone().addScaledVector(side, -0.55), prev.clone().addScaledVector(side, 0.55),
          next.clone().addScaledVector(side, 0.55), next.clone().addScaledVector(side, -0.55),
        ], n, 0.85 + 0.15 * t, s / 4, t);
        prev = next;
      }
    }
  } else if (kind === "conifer") {
    // One painted fir silhouette does both jobs: whole-tree cross planes and the drooping branches around them
    const up = new THREE.Vector3(0, 0.75, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI, x = Math.cos(a) * 2.3, z = Math.sin(a) * 2.3;
      quad([new THREE.Vector3(-x, 0.7, -z), new THREE.Vector3(x, 0.7, z), new THREE.Vector3(x, 11.6, z), new THREE.Vector3(-x, 11.6, -z)], new THREE.Vector3(-z / 4, 0.8, x / 4).normalize(), 0.72);
    }
    for (let i = 0; i < 26; i++) {
      const g = i / 26, a = i * 2.39996 + rand() * 0.4, reach = 2.5 * (1 - g) + 0.35, y = 2.2 + g * 8.4, w = reach * 0.42;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-out.z, 0, out.x);
      const root = new THREE.Vector3(0, y, 0), tip = out.clone().multiplyScalar(reach).add(new THREE.Vector3(0, y - reach * 0.42, 0));
      quad([root.clone().addScaledVector(side, -w), root.clone().addScaledVector(side, w), tip.clone().addScaledVector(side, w), tip.clone().addScaledVector(side, -w)], out.clone().add(up).normalize(), 0.7 + g * 0.3);
    }
  } else {
    // Overlapping lobes instead of one ball
    const lobes = Array.from({ length: 5 }, (_, i) => new THREE.Vector4(Math.cos(i * 2.4) * (i ? 1.35 : 0), i ? 4.4 + rand() * 1.6 : 6.4, Math.sin(i * 2.4) * (i ? 1.35 : 0), 1.25 + rand() * 0.45));
    const count = 45;
    for (let i = 0; i < count; i++) {
      const lobe = lobes[i % 5], a = i * 2.39996, y = 1 - (2 * (Math.floor(i / 5) + 0.5)) / (count / 5), ring = Math.sqrt(1 - y * y);
      const dir = new THREE.Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
      const c = new THREE.Vector3(lobe.x, lobe.y, lobe.z).addScaledVector(dir, lobe.w);
      const n = new THREE.Vector3(c.x * 0.4, (c.y - 4.6) * 0.45, c.z * 0.4).add(dir).normalize();
      const size = 0.95 + rand() * 0.4;
      const face = n.clone().add(new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.9)).normalize();
      const t = new THREE.Vector3().crossVectors(Math.abs(face.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : WORLD_UP, face).normalize();
      const b = new THREE.Vector3().crossVectors(face, t);
      const corner = (u: number, v: number) => c.clone().addScaledVector(t, u * size).addScaledVector(b, v * size);
      quad([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], n, 0.5 + 0.5 * smooth(2.8, 7.2, c.y));
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  crown.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  crown.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  crown.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const h = kind === "palm" ? 8 : kind === "conifer" ? 3 : 4.6;
  return { crown, trunk: new THREE.CylinderGeometry(0.13, kind === "palm" ? 0.2 : 0.24, h + 1, 6, 1, true).translate(0, h / 2 - 0.5, 0) };
}

export function leafTexture(kind: TreeKind, rand: () => number) {
  return makeCanvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    if (kind === "palm") {
      ctx.fillStyle = "#7c8a45"; ctx.fillRect(125, 0, 6, 250);
      for (let y = 6; y < 250; y += 7) {
        const w = 118 * Math.sin(Math.min(1, (y + 24) / 130) * 1.45);
        for (const s of [-1, 1]) {
          ctx.strokeStyle = `hsl(${78 + rand() * 18} ${38 + rand() * 14}% ${26 + rand() * 16}%)`; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(128, y); ctx.quadraticCurveTo(128 + s * w * 0.6, y - 4, 128 + s * w, y + 20); ctx.stroke();
        }
      }
      return;
    }
    if (kind === "conifer") {
      ctx.lineCap = "round";
      for (let i = 0; i < 1500; i++) {
        // y=0 is the tip; branches widen in steps towards the base and sweep down
        const t = rand(), y = 6 + t * 246, tier = 0.72 + 0.28 * ((t * 9) % 1), half = t * 112 * tier + 3, x = (rand() * 2 - 1) * half, lit = i / 1500;
        ctx.strokeStyle = `hsl(${100 + rand() * 30} ${22 + rand() * 12}% ${9 + lit * 15 + rand() * 5}%)`; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(128 + x, y); ctx.lineTo(128 + x + Math.sign(x) * (4 + rand() * 7), y + 6 + rand() * 6); ctx.stroke();
      }
      return;
    }
    for (let i = 0; i < 460; i++) {
      const r = Math.sqrt(rand()) * (94 + 22 * Math.sin(rand() * 40)), a = rand() * 7, lit = i / 460;
      ctx.save();
      ctx.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); ctx.rotate(rand() * 7);
      ctx.fillStyle = `hsl(${76 + rand() * 26} ${28 + rand() * 14}% ${15 + lit * 19 + rand() * 6}%)`;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 4.2, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  });
}
