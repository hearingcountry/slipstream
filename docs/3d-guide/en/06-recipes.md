# 06. Recipes to paste

[Contents](../README.md) · [← 05-toolbox](05-toolbox.md) · [07-materials →](07-materials.md)

Each recipe is one code file in the folder [code](../code). All of them were tested together with the example.

## How to use them

**No venue yet:** name the letters when you create it.

```sh
node scripts/circuit-3d.mjs new imola A B J
```

**The venue exists:** open the recipe file. Lines with `// ---` divide it:

| Mark | Paste it |
| --- | --- |
| `imports` | At the very top of the venue file, with the other imports |
| `inside` | In `build()`, right above the line `// RECIPES GO HERE` |
| `outside` | At the very bottom, after the closing brace of `build()` |

Then run `pnpm typecheck`. Then **change the numbers**: the places in the example suit Imola.

## The recipes

| Recipe | Result | What to change |
| --- | --- | --- |
| [A](../code/recipe-a-stand.ts) | Open grandstand full of people | The list of metres in the last line, and the side (0 left, 1 right) |
| [B](../code/recipe-b-pavement.ts) | Tiled pavement behind the barrier | `progress > 0.36` and `< 0.44`, the side, the colour in `col` |
| [C](../code/recipe-c-street.ts) | Row of buildings along the road | `0.46` and `0.52`, distance `10`, height `14 + rand() * 18` |
| [D](../code/recipe-d-heli-sight.ts) | Tall buildings that do not hide the car from the helicopter | `0.56` and `0.6`, or use `sight(x, z, r)` for your own buildings |
| [E](../code/recipe-e-boards.ts) | Our own boards on posts | The list of metres, the size |
| [F](../code/recipe-f-bridge.ts) | Bridge over the road | `u = 0.66` |
| [G](../code/recipe-g-trees.ts) | Row of chosen trees | `0.24` and `0.3`, kind, height |
| [H](../code/recipe-h-harbour.ts) | Piers and boats. Needs `waterDeg` in `SCENERY` | Number and length of the piers |
| [I](../code/recipe-i-night.ts) | Simple night light. Only for `"dusk"` or `"midnight"` | `0.16` and `0.9` |
| [J](../code/recipe-j-corner-building.ts) | One house near a corner | The line of constants at the top |
| [K](../code/recipe-k-map-building.ts) | One building at a point on the map, facing the track | The line of constants at the top |

You may paste J and K many times. The others only once, because their variable names would clash.

## Notes per recipe

**A, stand.** Do not put it on the pit side, unless you turn off the general garages with `skip: ["pit"]`. If you make all stands yourself, add `"stands"` to `skip`. One stand of 14 rows holds about 550 people, or about 1,100 triangles.

**B, pavement.** How to read the profile: the first point is 0.7 m behind the barrier and 0.6 m below the road, then up to 14 cm, level until 4.6 m, then down into the ground. The same technique makes low walls, ditches and dividers.

**C, row of buildings.** For a convincing city make 2 or 3 rows: a low, dense front row and higher ones behind. A dense city must not have large gaps that show empty ground.

**D, height limit.** The default camera is the helicopter, 36 m behind and 25 m above the car. `sight(x, z, r)` gives the highest top allowed there, so that the car and the next 15 m of road stay visible. `Infinity` means no limit.

**E, boards.** One board is 4:1. To keep the letters in shape, `width ÷ height` must be about `4 × count`. Boards on the barrier are automatic. This recipe is for buildings, bridges and stands.

**F, bridge.** Nothing may be between 0.07 and 4.6 m above the road. The legs must stand outside the barriers on both sides.

**G, trees.** `open: true` is for a tree that stands alone: its branches reach low. An ordinary forest needs no recipe, just set `trees` and `treeCount`.

**H, piers.** If nothing appears, the water is more than 160 m away. Raise that number, or write the pier positions from the map with `to(x, z)`.

**I, night.** If the road looks like chocolate milk, lower `0.16`. If barriers and stands are too dark, raise `0.9`. See [09-marina-bay](09-marina-bay.md).

**J and K, buildings.** If there is no room, the clearance check prints `recipe J: no room there` or `recipe K: that point is ...`. When the building stands, delete the part `else console.log(...)`.
