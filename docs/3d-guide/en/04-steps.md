# 04. Step by step

[Contents](../README.md) · [← 03-files](03-files.md) · [05-toolbox →](05-toolbox.md)

The example is Imola: it has data, but no venue of its own yet. For another circuit, replace `2025/race/7` and `imola`.

## Step 0: make a branch

```sh
git switch main
git pull
git switch -c feat/3d-imola
```

## Step 1: research

Do not open the editor yet. Collect material, fill in this sheet and keep it. It goes into the comment at the top of the venue file later.

```
Circuit            : Imola
Race time          : 15:00 local time, day
Kind               : permanent, in a park and river valley
Signature (3 to 5) :
  1. ...
  2. ...
  3. ...
Near the barrier   : (steel or concrete? a fence? grass, gravel or pavement?)
Ground colour      : ...
Trees              : ...
Buildings          : (height, material, colour, roof shape)
Stands             : (at which corners, with a roof or not)
Water              : ...
Sources            : (name and link of maps, photos, articles)
```

Look for material in this order:

1. **The official map or OpenStreetMap.** For where buildings stand relative to the corners.
2. **Aerial photos.** For ground colours and how dense the buildings are.
3. **Onboard video.** The most important one, because its angle is almost that of the chase camera.
4. **Photos by spectators.** For detail behind the barrier.

A **signature feature** makes people guess the place at once. For example:

- Monaco: the tunnel, a harbour full of boats, cream houses stacked on the slope.
- Marina Bay: the string of white lamps, the observation wheel, tall buildings across the bay.

Until the signature features stand, do not work on other detail.

## Step 2: get the circuit data

`pnpm dev` must be running. Then in another terminal:

```sh
node scripts/circuit-3d.mjs data 2025/race/7
```

You get three things:

- **A table of corners** in the terminal: position `x` and `z`, `progress`, distance in metres, and direction.
- **`.cache/imola.json`**: the full data. Used again in steps 5 and 9.
- **`.cache/imola-map.svg`**: a map with 100 m squares. Open it in the browser.

The line `circuitId` is the name used in all tables, for example `imola`, `marina-bay` or `las-vegas`. The `.cache` folder is not in Git.

## Step 3: read the map

![Map of Imola with 100 metre squares, corner numbers and progress values](../../screenshots/3d-peta.jpg)
*Black = road, blue = pit lane, red numbers = progress.*

Compare it with the real map, and note where the important buildings are in the coordinates of this map. If it helps, open the SVG in Figma or Inkscape and put an aerial photo below it.

## Step 4: fill in the tables

**a. Colours and mood.** Find your circuit in `SCENERY` (`nightflight-scenery.ts`). For example:

```ts
imola: { base: PARK, hillsM: 140, city: 50, facade: "riviera" },
```

Choose the `base` that is closest:

| `base` | For | Defaults |
| --- | --- | --- |
| `PARK` | Parks and green fields | grass, 3600 trees, 60 m hills |
| `DRY` | Dry regions | yellowish grass, 2200 trees, 120 m hills |
| `FOREST` | Forest | 5200 trees, many conifers, 260 m hills |
| `DESERT` | Desert | sand, 260 palms, 45 m hills |
| `CITY` | City streets | walls close to the road, 420 buildings |

Then change what is different:

| Field | Meaning | Example |
| --- | --- | --- |
| `street` | `true` = walls right beside the road | Monaco, Singapore |
| `streetPaint` | Dashed road markings. `false` = none | Monaco |
| `armco` | `true` = steel barriers instead of concrete on a street circuit | Monaco |
| `ground` | `"grass"`, `"desert"` or `"city"` | |
| `groundA`, `groundB` | Two ground colours that are mixed | |
| `trees`, `treeCount` | Kinds (`conifer`, `broadleaf`, `palm`, `shrub`) and number | |
| `hillsM` | Height of the distant hills in metres. 0 = flat | |
| `city`, `facade` | Number of general buildings, and their style: `"tower"` or `"riviera"` | |
| `waterDeg` | Direction of the sea in degrees: 0 = south, 90 = east, 180 = north, 270 = west. `null` = no sea | Singapore 90 |
| `moon` | What is left of the general night light, 0..1. Small if you make your own lamps | Lusail 0.14 |
| `kerb` | Second kerb colour beside red | Spa yellow |
| `orbit` | Opening view: from which corner to which | Spa |

**b. Light.** Add a line to `RACE_LIGHT` (`nightflight-light.ts`) only if the race is **not by day**:

```ts
lusail: "midnight", // 19:00 start, after sunset
```

The values are `"daylight"` (default), `"dusk"` or `"midnight"`. Use the real start time. Each circuit has only one light.

**c. Track.** In `nightflight-track.ts`, only if needed:

| Table | When |
| --- | --- |
| `HALF_WIDTH_BY_CIRCUIT` | The road is much narrower or wider than 13.5 m. Monaco is 5.4 (half the width) |
| `TUNNELS` | There is a tunnel. Give the progress of its entry and exit |
| `PIT_LANES` | The pit lane is wrong or missing. Give `[metres from the start line, metres to the right]`, negative = left |
| `POOR_PIT_TRACE` | The pit trace in the data is bad, so use the table above |
| `BANKED_CORNERS` | Banked corners. Give `[corner number, degrees]` |

Fill in these tables **before** you make buildings. The road width moves the barriers, and the barriers move everything else.

## Step 5: create the venue file

```sh
node scripts/circuit-3d.mjs new imola A G J
```

This command:

1. copies [code/venue.ts](../code/venue.ts) to `src/client/lib/nightflight-venue-imola.ts`,
2. fills `MAP_CORNERS` from the data of step 2,
3. adds the recipes you name (here A, G and J, see [06-recipes](06-recipes.md)),
4. registers the venue in `nightflight-venues.ts`.

Without recipe letters you get only the basic example. If the file already exists, the command stops and overwrites nothing. Recipes you want later are pasted by hand.

Reload the page. You must see a cream building at Turn 7. If not, see [11-troubleshooting](11-troubleshooting.md).

![Result of the example: a cream building outside Turn 7, from the chase camera and the helicopter](../../screenshots/3d-latihan.jpg)
*The example at Imola, from the chase camera and the helicopter.*

Open the new file and make sure you understand these things:

- **`beside(u, side, distance)`** is the function you will use most. Almost everything beside the road starts here.
- **`y - 4`** for buildings: the foot goes 4 m into the ground. The ground is not level, so without this a building can float.
- **`base: y`** tells the shader where the ground floor is, so that windows are counted from the street and not from the buried foot.
- **`settle`** takes the middle of the **front**. The middle of the building is `D / 2` behind it.
- **`claim`** is called after placing something, so that trees and general stands do not grow through it.
- **`corner(7)`** can be `undefined`. Corner numbers can differ between seasons, so always check.

## Step 6: fill in the header

Write the signature features and sources of step 1 in the comment at the top of the venue file. The next person relies on them.

## Step 7: shape the ground

`shape(x, z, h, d, circuit)` returns the ground height. `h` is the general height, `d` the distance to the track.

The rules:

- **Do not change the ground where `d` is below 30 m.** There it has to meet the slope of the road.
- Go up and down slowly with `smooth(start, end, d)`.
- For natural bumps add `fbm(x / 240, z / 240)`, which gives about 0..1.
- `shape` is called tens of thousands of times. Do not search long lists without keeping the result. `layoutOf` (Monaco) and `mapFrame` (Marina Bay) show how to keep it per circuit.

```ts
// Valley: climbs to 40 m
shape: (_x, _z, h, d) => h + 40 * smooth(120, 900, d),

// One hill, 60 m high and 400 m wide
shape: (x, z, h, d) => h + 60 * smooth(400, 0, Math.hypot(x + 800, z - 300)) * smooth(30, 150, d),

// Flat city
shape: (_x, _z, h, d) => h * (1 - smooth(30, 200, d)) + 2 * smooth(30, 200, d),
```

The terrain squares are 14 m near the track. Steep cliffs or a sharp quay cannot be made with `shape`. Make your own mesh, like Monaco's quay and cliff.

To place forests, use `woods(x, z, d, circuit)`. It returns `wood` (0 = open, 1 = dense forest), `conifer` (share of conifers) and `paved` (0..1, for car parks and paddocks).

## Step 8: add the content, most important first

Work in this order. After each number, look from the helicopter and the chase camera.

1. **Signature feature** 1, then 2, then 3.
2. **Right behind the barrier:** pavement, grass, stands, tents, people.
3. **Second layer:** buildings 10 to 60 m from the barrier.
4. **Skyline:** distant buildings, hills, towers. These may be simple.
5. **Pits and start line.** The camera is often here.
6. **Water, boats, trees.**
7. **Lamps** for dusk or night.
8. **Small detail**, only when everything above is good.

Find a recipe for each part in [06-recipes](06-recipes.md).

## Step 9: check

```sh
pnpm typecheck
pnpm check:3d
pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/imola.json
node scripts/circuit-3d.mjs measure 2025/race/7
```

The third command checks **your circuit**. You must run it, because `pnpm check:3d` only covers Monaco, Marina Bay and Zandvoort. [12-checks](12-checks.md) explains the results and how to take pictures.
