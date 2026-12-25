// Recipe C: row of buildings along the road
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
for (let s = 0.46 * len; s < 0.52 * len;) {
  const w = 16 + rand() * 12, d = 14 + rand() * 6, p = beside(s / len, 0, 10 + d / 2), y = ground(p.x, p.z).h;
  s += w + 2;
  if (!clear(p.x, p.z, d / 2 + 2, d / 2 + 8)) continue;
  towers.tower(p.x, y, p.z, w, d, 14 + rand() * 18, Math.atan2(-p.outX, -p.outZ), rand);
  claim(p.x, p.z, w / 2);
}
