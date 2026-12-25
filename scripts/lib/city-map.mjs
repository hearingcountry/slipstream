// Real houses, streets and trees round a circuit, in the format of `CityMap` (src/client/lib/nightflight-map.ts).
// Data: OpenStreetMap (ODbL 1.0, credit is kept in the file) and the circuit lines of bacinger/f1-circuits (MIT).
import { gzipSync } from "node:zlib";

const LINES = "https://cdn.jsdelivr.net/gh/bacinger/f1-circuits@master/f1-circuits.geojson";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
/** Metres from the road: houses with windows and balconies, plain houses, streets and trees. */
const NEAR = 380, FAR = 900, STREETS = 600, TREES = 420, STEP = 4, MAX_TREES = 1500;
const WIDTH = { motorway: 14, trunk: 13, primary: 12, secondary: 10, tertiary: 8, unclassified: 6.5, residential: 6.5, living_street: 5, pedestrian: 5 };

const r1 = (v) => Math.round(v * 10) / 10 + 0;
const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);
const inside = (p, x, z) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0] ? !s : s; }, false);
/** The same number for the same spot every time, 0 to 1. */
const chance = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Points every STEP metres along a closed line. */
export function evenLine(points) {
  const p = Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1 ? points.slice(0, -1) : points, out = [];
  let left = 0, length = 0;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = left; s < l; s += STEP) out.push([a[0] + ((b[0] - a[0]) * s) / l, a[1] + ((b[1] - a[1]) * s) / l]);
    left = (STEP - ((l - left) % STEP)) % STEP; length += l;
  });
  return { points: out, length };
}

/** Ways that share their end points, joined into closed rings (large buildings and parks are split up like that). */
export function rings(ways) {
  const open = ways.map((w) => [...w]), done = [], same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (open.length) {
    const ring = open.pop();
    while (!same(ring[0], ring.at(-1))) {
      const k = open.findIndex((w) => same(w[0], ring.at(-1)) || same(w.at(-1), ring.at(-1)));
      if (k < 0) break;
      const next = open.splice(k, 1)[0];
      ring.push(...(same(next[0], ring.at(-1)) ? next : next.reverse()).slice(1));
    }
    if (ring.length > 3 && same(ring[0], ring.at(-1))) done.push(ring.slice(0, -1));
  }
  return done;
}

const number = (text) => { const v = parseFloat(String(text ?? "").replace(",", ".")); return Number.isFinite(v) && v > 0 ? v : 0; };
/** Storeys and height in metres: as mapped, else a guess from the kind of house and its size. */
export function heightOf(tags, size, dice) {
  const mapped = number(tags.height) * (/ft|'/.test(tags.height ?? "") ? 0.3048 : 1), levels = number(tags["building:levels"]);
  if (mapped || levels) return { top: mapped || levels * 3.3, floors: Math.max(1, Math.round(levels || mapped / 3.3)) };
  const kind = tags.building;
  const floors = /^(garages?|shed|roof|hut|kiosk|service|carport|greenhouse|toilets)$/.test(kind) ? 1 : /^(house|detached|bungalow|terrace|farm|cabin|semidetached_house)$/.test(kind) || size < 110 ? 2 : /^(industrial|warehouse|retail|supermarket|hangar|barn|grandstand|stadium)$/.test(kind) ? 2 : size < 350 ? 3 + Math.round(dice) : 4 + Math.round(dice * 2);
  return { top: floors * 3.3, floors };
}

/** Pure: from the raw answers to a map. `outline` is the circuit as [lon, lat] points, `elements` what Overpass sent. */
export function buildCityMap(outline, elements) {
  const mean = (k) => outline.reduce((s, p) => s + p[k], 0) / outline.length, lon0 = mean(0), lat0 = mean(1), east = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const at = ([lon, lat]) => [(lon - lon0) * east, (lat0 - lat) * 110950]; // x east, z south
  const { points, length } = evenLine(outline.map(at));
  const toRoad = (x, z) => Math.sqrt(points.reduce((d, p) => Math.min(d, (p[0] - x) ** 2 + (p[1] - z) ** 2), Infinity));
  const way = (g) => g.map((p) => at([p.lon, p.lat])), shapes = (e) => (e.type === "way" ? (e.geometry ? rings([way(e.geometry)]) : []) : rings((e.members ?? []).filter((m) => m.role === "outer" && m.geometry).map((m) => way(m.geometry))));
  const buildings = [], blocks = [], roads = [], trees = [], parks = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    if (e.type === "node") { const [x, z] = at([e.lon, e.lat]); if (t.natural === "tree" && toRoad(x, z) < TREES) trees.push([x, z]); continue; }
    if (t.building && t.building !== "no") {
      if (t.location === "underground" || number(t["min_height"]) > 0 || /^(roof|bridge|construction)$/.test(t.building)) continue;
      for (const ring of shapes(e)) {
        const size = Math.abs(area(ring));
        if (size < 25) continue;
        const x = ring.reduce((s, p) => s + p[0], 0) / ring.length, z = ring.reduce((s, p) => s + p[1], 0) / ring.length, d = ring.reduce((m, p) => Math.min(m, toRoad(...p)), Infinity);
        if (d > FAR) continue;
        const dice = chance(x, z), { top, floors } = heightOf(t, size, dice), flat = ring.flatMap((p) => p.map(r1));
        // Facades: 0, 1, 2 and 4 are plastered houses, 3 and 5 modern ones with long balconies
        if (d < NEAR) buildings.push([0, floors, floors > 9 ? (dice < 0.5 ? 3 : 5) : [0, 1, 2, 4][Math.floor(dice * 4)], r1(d), flat, [0, r1(top), floors], 0]);
        else blocks.push([0, r1(top), floors, flat]);
      }
    } else if (WIDTH[t.highway] && t.tunnel !== "yes" && t.bridge !== "yes" && t.area !== "yes" && e.geometry) {
      const g = way(e.geometry);
      // Only the pieces near the circuit: a motorway may run on for miles
      let piece = [];
      const end = () => { if (piece.length > 3) roads.push([number(t.width) || WIDTH[t.highway], piece]); piece = []; };
      for (const p of g) if (toRoad(...p) < STREETS) piece.push(r1(p[0]), 0, r1(p[1])); else end();
      end();
    } else if (t.natural === "tree_row" && e.geometry) {
      const g = way(e.geometry);
      g.slice(1).forEach((b, i) => { const a = g[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < l; s += 9) { const x = a[0] + ((b[0] - a[0]) * s) / l, z = a[1] + ((b[1] - a[1]) * s) / l; if (toRoad(x, z) < TREES) trees.push([x, z]); } });
    } else if (t.leisure || t.natural || t.landuse) parks.push(...shapes(e));
  }
  // Parks and woods have an outline but no single trees: one on every 14 m, a little out of line
  for (const park of parks) {
    const xs = park.map((p) => p[0]), zs = park.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 14) for (let z = Math.min(...zs); z < Math.max(...zs); z += 14) {
      const u = x + 10 * chance(x, z), v = z + 10 * chance(z, x);
      if (chance(u, v) < 0.6 && inside(park, u, v) && toRoad(u, v) < TREES) trees.push([u, v]);
    }
  }
  const kept = trees.map((p) => [...p, toRoad(...p)]).sort((a, b) => a[2] - b[2]).slice(0, MAX_TREES);
  return {
    credit: ["© OpenStreetMap contributors", "Map data: OpenStreetMap, ODbL 1.0", "Circuit line: bacinger/f1-circuits (MIT)"],
    line: points.flatMap(([x, z]) => [r1(x), 0, r1(z), 12]), step: STEP, length: r1(length), centre: [0, 0],
    buildings, blocks, roads, trees: kept.flatMap(([x, z]) => [r1(x), 0, r1(z)]),
  };
}

export async function downloadCityMap(featureId, save) {
  const lines = await (await fetch(LINES)).json(), feature = lines.features.find((f) => f.properties.id === featureId);
  if (!feature) throw new Error(`no line called ${featureId} in f1-circuits`);
  const outline = feature.geometry.coordinates, pad = FAR + 50, lat = outline.map((p) => p[1]), lon = outline.map((p) => p[0]), dy = pad / 110950, dx = pad / (111320 * Math.cos((lat[0] * Math.PI) / 180));
  const box = [Math.min(...lat) - dy, Math.min(...lon) - dx, Math.max(...lat) + dy, Math.max(...lon) + dx].map((v) => v.toFixed(5)).join(",");
  const query = `[out:json][timeout:120][bbox:${box}];(way[building];relation[building][type=multipolygon];way[highway~"^(${Object.keys(WIDTH).join("|")})$"];node[natural=tree];way[natural~"^(tree_row|wood)$"];way[leisure~"^(park|garden)$"];relation[leisure=park];way[landuse=forest];);out tags geom;`;
  let answer, reason;
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "circuit-map-script/1.0" }, body: new URLSearchParams({ data: query }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      answer = await res.json();
      // Overpass answers 200 with a remark when it ran out of time: the list is then cut short
      if (answer.remark) throw new Error(answer.remark);
      break;
    } catch (e) { answer = null; reason = `${url}: ${e.message}`; }
  }
  if (!answer) throw new Error(`OpenStreetMap did not answer (${reason}). Wait a minute and try again`);
  const map = buildCityMap(outline, answer.elements), file = gzipSync(JSON.stringify(map), { level: 9 });
  if (!map.buildings.length) throw new Error("OpenStreetMap has no buildings near this circuit; use recipe G instead");
  save(file);
  return { buildings: map.buildings.length, blocks: map.blocks.length, roads: map.roads.length, trees: map.trees.length / 3, guessed: answer.elements.filter((e) => e.tags?.building && !e.tags.height && !e.tags["building:levels"]).length, bytes: file.length, credit: map.credit };
}
