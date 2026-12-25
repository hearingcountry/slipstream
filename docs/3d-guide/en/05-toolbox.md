# 05. Toolbox: `VenueKit` and other helpers

[Contents](../README.md) · [← 04-steps](04-steps.md) · [06-recipes →](06-recipes.md)

## `VenueKit`

`build(kit)` receives all of this:

| Name | What it is and how to use it |
| --- | --- |
| `circuit` | Track data: `frames`, `corners`, `totalLengthM`, `trackHalfWidthM`, `pitLanePoints`, `tunnel`, `bounds` |
| `sc` | The `SCENERY` line of this circuit |
| `sides` | Roadside at 420 frames. For things near the barrier, work it out with dense frames as in the example |
| `front` | Smoothed barrier distance at the dense frames. For long objects parallel to the road |
| `cx`, `cz`, `radius` | Centre and radius of the track |
| `seaY` | Water height: 3 m below the lowest point of the track |
| `group`, `arch` | Where meshes go. See [02-concepts](02-concepts.md#two-groups-of-objects) |
| `rand()` | Random 0..1 that is always the same for this circuit |
| `uTime` | Seconds running, for moving shaders |
| `ground(x, z)` | `{ h, d }`: ground height and distance to the track |
| `clear(x, z, distance, pitDistance?)` | `true` if that point is free of barriers, pits, water and things marked with `claim`. `pitDistance` defaults to `distance + 6` |
| `settle(point, halfWidth, depth, reach?)` | Moves a plot away from the road until it is free. `null` if there is no room within 60 m |
| `claim(x, z, r)` | Marks a circle as taken |
| `taken(x, z)` | `true` on claimed ground, round the pit lane and in the sea |
| `surface(x, z)` | Height of the ground as it is drawn. Use it for flat things that lie on it, such as streets |
| `facing(x, y, z, dirX, dirZ, sx?, sy?, sz?)` | Position matrix whose **front (+z) faces that direction** |
| `instance(geo, material, matrices[], parent, colours?)` | Draws many equal objects. Above 100 they are split per 350 m by themselves |
| `keep(texture)` | Registers a texture for cleaning up |

Common mistakes:

- `clear` checks only **one point**. For wide objects, check the ends too, or use `settle`.
- `claim` works with 9 m squares. Do not rely on it for small objects close together. Marina Bay makes its own 1.5 m squares for this (`busy`).
- `settle` does not look at `claim`. Call `clear` as well if you need it.
- General buildings such as the pit garages are made **after** your venue and only check their middle point. If you build on the pit side, use `skip: ["pit"]` and make your own pits.
- `instance` with an empty list is safe. It does nothing.

The `Venue` itself:

| Part | Required | What for |
| --- | --- | --- |
| `shape` | no | Changes the ground height |
| `woods` | no | Places forests |
| `build` | yes | Makes the content. Returns `skip` and `applyAtmosphere`, and if needed `update` (every frame) and `planHeli` (the helicopter looks for its own way past tall houses) |
| `load` | no | Downloads something before `build` runs, such as a map |

## Shapes

| Function | File | What for |
| --- | --- | --- |
| `makeBox(width, height, depth, x, y, z, turnX?)` | scene-builders | A box. `y` is the **centre** of the box |
| `mergeGeometries([...])` | scene-builders | Merges. Keeps only position, normal and uv. **The parts are thrown away** |
| `extrudeDualWallProfile(fine, distance, profile, options)` | scene-builders | Pulls a cross-section along the track: pavement, low wall |
| `strut(a, b, thickness)` | boats | A bar from point a to b |
| `bake([[geo, colour], ...])` | boats | Merges shapes that each have their own colour. Use a material with `vertexColors: true` |

## Buildings

`createTowers()` draws all buildings with one material. A shader works out windows, floors and lit rooms, so every building is different.

| Function | What for |
| --- | --- |
| `volume(plan, y0, y1, style, options)` | One body of a building |
| `tower(x, y, z, width, depth, height, rot, rand, kind?, colour?, podium?)` | A complete building with a roof. `kind` is 0..5 |
| `flush(arch)` | **Must be called once at the end.** Without it nothing shows |
| `setNight(k)` | Lights the windows |

Styles: `glass`, `grid` (concrete with windows), `bands` (long balconies), `plain`, `stone` (stone, tall windows), `glow` (a light source).

Options of `volume`: `tint` colour, `lit` 0..1 share of lit rooms, `base` height of the ground floor, `top` a different plan at the top (for sloping roofs), `crown` a glowing crown, `seed` a random number.

Plans: `planBox(x, z, width, depth, rot)` for a box, `planRound(x, z, rx, rz, sides)` for a round one.

To face the road: `rot = Math.atan2(-outX, -outZ)`.

## People

A `Person` holds `x, y, z` (the soles), `look` (direction, `Math.atan2(dirX, dirZ)`), `kind` and `sit`.

| `kind` | For |
| --- | --- |
| `fan` | Spectators |
| `marshal` | Track marshals |
| `photographer` | Photographers |
| `crew` | Team crew |
| `guest` | Guests on balconies or boats |

Collect everyone in one list and call `buildPeople` once. However many there are, it is drawn once. For stands use `buildStandCrowd`.

## Trees, water, boats

- `buildForest(spots[], rand, keep)` returns a group. Put it in `group`. **Call it only once** with all your chosen trees, because each call makes its own tree pictures.
- `buildWater(cx, cz, seaY, uTime)` makes water. This is automatic if `waterDeg` is set.
- `buildMarina(kit, seaY, piers[], wet, anchorage?)` makes piers and boats. It returns the function for the night lamps.

## Numbers

- `smooth(a, b, v)`: 0 at `a`, 1 at `b`, smooth in between. `a` may be larger than `b`.
- `fbm(x, z)`: soft noise of about 0..1. Divide the coordinates by the size of the lumps, for example `fbm(x / 200, z / 200)`.
- `mulberry(number)`: your own dice. Use it for large parts such as a city, so that a change elsewhere does not reshuffle it.
