# 03. File map and what is automatic

[Contents](../README.md) · [← 02-concepts](02-concepts.md) · [04-steps →](04-steps.md)

Everything is in `src/client/lib/` unless it says otherwise.

## Files you will change

| File | What it holds |
| --- | --- |
| `nightflight-venue-<name>.ts` | **Your new file.** One circuit, one file |
| `nightflight-venues.ts` | List of all venues. Add one import and one line |
| `nightflight-scenery.ts` | Table `SCENERY`: ground colours, trees, hills, city, direction of the sea |
| `nightflight-light.ts` | Table `RACE_LIGHT`: day, dusk or night |
| `nightflight-track.ts` | Tables for road width, tunnels, pit lanes and banked corners |

## Files you use, but do not change for one circuit

| File | What it holds |
| --- | --- |
| `nightflight-scene-builders.ts` | Asphalt, kerbs, verge, `surfaceMaterial`, `mergeGeometries`, `makeBox` |
| `nightflight-barriers.ts` | Steel barriers, concrete walls, fence, boards, foam blocks, marshal posts |
| `nightflight-buildings.ts` | Buildings from one shader: `createTowers`, `planBox`, `planRound` |
| `nightflight-people.ts` | People and stand crowds |
| `nightflight-vegetation.ts` | Trees: `buildForest` |
| `nightflight-water.ts` | Water surface |
| `nightflight-boats.ts` | Piers and boats: `buildMarina` |
| `nightflight-town.ts` | A real town from a map file: `buildMapTown` |
| `nightflight-map.ts` | Loads the map file and lays it on the lap: `loadMap`, `fitMap` |
| `nightflight-heli.ts` | Path of the helicopter past tall houses: `planHelicopter` |
| `src/client/vendor/riviera/` | The town itself: facades, balconies, trees, boats, and the landmarks of Monaco. Taken from the Astra game with permission |
| `nightflight-sky.ts` | Sky and sun direction `SUN_DIR` |
| `nightflight-noise.ts` | `mulberry` (fixed dice), `smooth`, `fbm` (soft noise) |
| `src/client/components/nightflight/NightFlightCanvas.tsx` | Cameras, main light, final effects |

**Every** circuit uses these. If you change one, also check Monaco, Marina Bay and a permanent circuit such as Silverstone.

## Good ones to copy from

| File | Example of |
| --- | --- |
| `nightflight-venue-lusail.ts` (180 lines) | Simple night |
| `nightflight-venue-jeddah.ts` (188 lines) | Simple seaside city |
| `nightflight-venue-monza.ts` (192 lines) | Permanent circuit in a forest |
| `nightflight-venue-baku.ts` | A real town with Recipe L and landmarks of its own |
| `nightflight-venue-monaco.ts` with `-tunnel`, `-pool`, `-mason` | Best day circuit |
| `nightflight-venue-marina-bay.ts` with `-landmarks`, `-lights` | Best night circuit |

Start with a short one. The Monaco and Marina Bay files are very dense, so read them after [08-monaco](08-monaco.md) and [09-marina-bay](09-marina-bay.md).

## What is made automatically

Without writing anything, every circuit already has a road, kerbs, barriers, ground, trees, pits, stands and a sky. Your job is to add what is special.

The order in `buildNightEnvironment` (`nightflight-scenery.ts`):

| No | What is made | What you can set |
| --- | --- | --- |
| 1 | Ground height: follows the road, then hills, then sea | `hillsM`, `waterDeg` and `shape` |
| 2 | Terrain grid: 14 m near the track, wider out to 8.2 km | |
| 3 | Ground that would come through the road is sunk at least 0.6 m below it | |
| 4 | Slope from the verge to the ground | |
| 5 | Water, if `waterDeg` is set | `waterDeg` |
| 6 | **Your `build(kit)`** | Everything |
| 7 | Pit building, a garage every 12 m | `skip: ["pit"]` |
| 8 | General stands | `skip: ["stands"]` |
| 9 | Light masts every 62 m | `skip: ["masts"]` |
| 10 | Two sponsor bridges | `skip: ["bridges"]` |
| 11 | Random buildings | `skip: ["city"]` or `city: 0` |
| 12 | Trees and forest | `skip: ["trees"]`, `trees`, `treeCount`, `woods` |

Two things follow from this order:

- Your `build` runs **before** the general parts. They stay out of places you mark with `claim`.
- `skip` turns off a general part that you replaced. Monaco and Marina Bay turn off all of them.
