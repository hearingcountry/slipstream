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

**L goes below all other recipes**, because the town fills what they leave free. `new` does that by itself.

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
| [L](../code/recipe-l-real-town.ts) | The real town: houses with balconies, streets, trees. Needs `circuit-3d.mjs map <id>` first | Only the circuit id |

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

## Recipe L: a real town

This is how a circuit gets the look of Monaco without drawing houses by hand.

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

The first command downloads all houses, streets and trees round the circuit from OpenStreetMap and writes `public/3d/imola.bin`, about 0.1 MB. The second one makes the venue. If you already have a venue, paste the recipe.

**What you get**

- Every house stands where it really stands, with its real outline. Within 380 m of the road it has windows, balconies, awnings and people. Up to 900 m it is a plain house.
- The map is laid on the lap that is open, for every season. Houses near the road move with it and stay behind the barrier.
- Houses, streets and trees keep off everything you marked with `claim`. So build your landmarks first.
- The helicopter climbs or changes sides where a house would hide the car. You do not need Recipe D for these houses.
- The credit "© OpenStreetMap contributors" appears at the bottom of the screen. **It has to stay.** The licence asks for it.

**What it does not know**

| Missing | What to do |
| --- | --- |
| Heights that nobody has mapped. The script then guesses 1 to 6 storeys from the kind and size of the house, and prints how many | Build the important ones yourself with J or K. `claim` them, and the mapped house at that place stays away |
| Famous buildings: a tower on the map is only a box | The same: landmarks first, with J, K or your own code |
| The look of other countries. All houses have the plaster and balconies of the Riviera, and those above nine storeys look modern | Good for Europe and old city centres. For glass towers use `createTowers`, as in Marina Bay |
| Hills | Use `shape`. Houses, streets and trees follow the ground |
| Water | `waterDeg` in `SCENERY`, and Recipe H for boats |
| Other layouts. The line of the circuit is the present one | Look at an old season too. Where the road was different, houses are pushed aside or left out |

**Refreshing the map.** Run `map` again. Houses may change, because people keep improving OpenStreetMap. Never run it for Monaco: that map also has surveyed ground and photos, and the script refuses.

**Which circuits?** Street circuits gain most. In a park, the town shows only on the horizon and near the entrance.
