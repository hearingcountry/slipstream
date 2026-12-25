// Checks the map maker of scripts/circuit-3d.mjs without a download. Run: node scripts/check-city-map.mjs
import assert from "node:assert/strict";
import { buildCityMap, evenLine, heightOf, rings } from "./lib/city-map.mjs";

const square = evenLine([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]);
assert.equal(square.length, 400);
assert.equal(square.points.length, 100);
square.points.forEach((a, i) => { const b = square.points[(i + 1) % 100]; assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - 4) < 1e-6); });

// A ring in two pieces, the second one the wrong way round; an open one is dropped
assert.equal(rings([[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]]])[0].length, 4);
assert.equal(rings([[[0, 0], [1, 0], [1, 1]]]).length, 0);

assert.deepEqual(heightOf({ height: "33 m" }, 500, 0.5), { top: 33, floors: 10 });
assert.deepEqual(heightOf({ "building:levels": "4" }, 500, 0.5), { top: 13.2, floors: 4 });
assert.equal(heightOf({ building: "garage" }, 60, 0.5).floors, 1);

// A circuit of about 1 km on the equator, with one house 50 m east of it, one far off and a street that leaves the area
const deg = (m) => m / 111320, at = (x, z) => ({ lon: deg(x), lat: -z / 110950 }), house = (x, z) => ({ type: "way", tags: { building: "yes", "building:levels": "3" }, geometry: [at(x, z), at(x + 20, z), at(x + 20, z + 20), at(x, z + 20), at(x, z)] });
const outline = [[-125, -125], [125, -125], [125, 125], [-125, 125]].map(([x, z]) => { const p = at(x, z); return [p.lon, p.lat]; });
const map = buildCityMap(outline, [house(175, 0), house(5000, 0), house(700, 0), { type: "way", tags: { highway: "residential" }, geometry: [at(150, 0), at(300, 0), at(9000, 0)] }, { type: "node", tags: { natural: "tree" }, ...at(150, 40) }]);
assert.equal(map.buildings.length, 1);
assert.equal(map.blocks.length, 1);
assert.ok(Math.abs(map.buildings[0][3] - 50) < 1);
assert.deepEqual(map.buildings[0][5], [0, 9.9, 3]);
assert.equal(map.roads[0][1].length, 6);
assert.equal(map.trees.length, 3);
assert.ok(map.credit[0].includes("OpenStreetMap"));
console.log("city map: ok");
