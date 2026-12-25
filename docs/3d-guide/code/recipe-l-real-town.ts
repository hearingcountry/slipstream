// Recipe L: the real town round the circuit, from OpenStreetMap
// --- imports: at the top of the venue file ---
import { loadMap } from "./nightflight-map";
import { buildMapTown } from "./nightflight-town";
// --- inside: in build(), at the line "// RECIPES GO HERE", below all other recipes ---
const town = buildMapTown(kit, { id: "imola" }); // null when the map could not be downloaded
if (town) {
  buildPeople(kit, town.people, arch); // guests on the balconies
  nightJobs.push(town.setNight);
  // A street circuit has the trees of the map; a circuit in a park keeps its woods as well
  Object.assign(result, { skip: ["masts", "city", "bridges", ...(sc.street ? ["trees"] : [])], update: town.update, planHeli: true });
}
// --- outside: at the bottom of the venue file ---
imola.load = () => loadMap("imola"); // made by: node scripts/circuit-3d.mjs map imola
