// Recipe J: one building beside a corner
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
{
  // Change these. SIDE: 0 = left, 1 = right. BACK = metres behind the barrier
  const CORNER = 7, SIDE = 0, BACK = 12, WIDE = 24, DEEP = 12, HIGH = 9, WALL = "#e6d2ae", ROOF = "#a4553a";
  const u = corner(CORNER), p = u === undefined ? null : beside(u, SIDE, BACK);
  const spot = p && settle({ x: p.x, y: p.y, z: p.z, inX: -p.outX, inZ: -p.outZ }, WIDE / 2, DEEP);
  if (p && spot) {
    const x = spot.x + p.outX * (DEEP / 2), z = spot.z + p.outZ * (DEEP / 2), y = ground(x, z).h, rot = Math.atan2(-p.outX, -p.outZ);
    towers.volume(planBox(x, z, WIDE, DEEP, rot), y - 4, y + HIGH, "stone", { tint: WALL, lit: 0.4, base: y });
    towers.volume(planBox(x, z, WIDE + 1, DEEP + 1, rot), y + HIGH, y + HIGH + 3, "plain", { tint: ROOF, top: planBox(x, z, WIDE - 4, 0.4, rot) });
    claim(x, z, WIDE / 2 + 4);
  } else console.log("recipe J: no room there, change CORNER, SIDE or BACK"); // delete from "else" on when it stands
}
