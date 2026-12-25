// Recipe K: one building at a point on the map, facing the track
// --- inside: in build(), at the line "// RECIPES GO HERE" ---
{
  // Change these. MAP = [x, z] read from .cache/<id>-map.svg or counted from the corner table
  const MAP: XZ = [-640, 420], WIDE = 20, DEEP = 14, HIGH = 14, WALL = "#d9b98c";
  const [x, z] = to(...MAP), far = (f: { pos: ArrayLike<number> }) => Math.hypot(f.pos[0] - x, f.pos[2] - z);
  const near = fine.frames.reduce((a, b) => (far(b) < far(a) ? b : a)), y = ground(x, z).h, rot = Math.atan2(near.pos[0] - x, near.pos[2] - z);
  if (clear(x, z, WIDE / 2 + 2)) {
    towers.volume(planBox(x, z, WIDE, DEEP, rot), y - 4, y + HIGH, "stone", { tint: WALL, lit: 0.4, base: y });
    towers.volume(planBox(x, z, WIDE + 1, DEEP + 1, rot), y + HIGH, y + HIGH + 0.8, "plain", { tint: "#cfc3ab" });
    claim(x, z, WIDE / 2 + 4);
  } else console.log("recipe K: that point is on the road, the pit lane, water or another building"); // delete from "else" on when it stands
}
