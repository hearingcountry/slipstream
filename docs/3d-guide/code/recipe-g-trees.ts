// Recipe G: row of chosen trees
// --- imports: at the top of the venue file ---
import { buildForest, type TreeSpot } from "./nightflight-vegetation";
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
const avenue: TreeSpot[] = [];
for (let s = 0.24 * len; s < 0.3 * len; s += 10) {
  const p = beside(s / len, 1, 6);
  if (!clear(p.x, p.z, 4, 12)) continue;
  avenue.push({ kind: "broadleaf", x: p.x, y: ground(p.x, p.z).h - 0.15, z: p.z, height: 9 + rand() * 2, open: true });
}
for (const t of avenue) claim(t.x, t.z, 4);
kit.group.add(buildForest(avenue, rand, kit.keep));
