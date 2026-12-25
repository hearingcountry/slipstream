# 08. Case study by day: Monaco

[Contents](../README.md) · [← 07-materials](07-materials.md) · [09-marina-bay →](09-marina-bay.md)

![Four pictures of Monaco: harbour with yachts, tunnel, casino square, and houses beside the pit lane](../../screenshots/3d-monaco.jpg)

Files: `nightflight-venue-monaco.ts` with `-tunnel`, `-pool` and `-mason`, the map `public/3d/monaco.bin`, and the town in `src/client/vendor/riviera/`.

## Where the town comes from

The first version had invented houses, and it never looked like the reference. The reason was not the shaders. **The Astra game has a real map**: 1,500 houses near the road and 3,900 on the hills, with their real outline and height, the real slope, the real harbour. So we took over its map and its code, with permission from its maker, and credited every source.

The lesson: when a reference looks better, first ask **which data** it has. Better data beats better drawing.

## Building order

| No | Part | Lesson |
| --- | --- | --- |
| 1 | `load`: the map is downloaded before anything is built | If the download fails, the circuit still works, with a general city |
| 2 | The map is laid on the lap: turn, scale, shift, then a small push near the road | Every season has its own offset. The push keeps houses behind the barrier |
| 3 | Ground: `shape` uses the surveyed slope | Wherever the land would come through the road, it is sunk |
| 4 | Whatever we build ourselves claims its ground | The houses of the map keep off it |
| 5 | Tunnel and the hotel above it | See below |
| 6 | Pits, stands, church, swimming pool | |
| 7 | The town: houses, streets, trees, yachts and seven hand-made places | Casino, hairpin hotel, last corner, old town, main street, yacht club, quay |
| 8 | Retaining walls, pavement, railings, lamps | Close the gap between the road and the slope |
| 9 | Marquees, shrubs on bare slopes | |
| 10 | People | Last, when all floors exist |
| 11 | `planHeli`: path of the helicopter | Works out for the whole lap where it must climb or change sides |

Steps 1, 2, 7 and 11 are the same for every circuit: that is [Recipe L](06-recipes.md#recipe-l-a-real-town). Only the seven places, the surveyed ground and the photos belong to Monaco alone.

## Why the houses look real

- **They stand where the real ones stand**, right behind the barrier. That narrow gap makes the road feel like a canyon.
- **Every outline is different.** No row of equal boxes.
- **Detail depends on distance.** Within 95 m of the road: balconies with railings, plants, awnings. Within 375 m: ledges and roof edges. Further out: only windows from a picture.
- **The storeys have the right size**, about 3.2 m.
- **Corners are mitred.** Balconies run round the corner instead of ending there.
- **Roofs are not empty.** Lift houses, aerials, terraces. Flat empty roofs make a city look like a scale model.
- **The sun lights the side you see.** `sunTurn` in `SCENERY` turns the sky. Monaco has 73 degrees; before that, all facades on the harbour were in the shade.
- **Few draw calls.** Houses are merged in squares of 440 m, trees in squares of 230 m. Larger squares save calls but draw more triangles.

## Tunnel

In this order:

1. Fill in `TUNNELS` with the progress of the entry and exit. After that the barriers move closer by themselves, kerbs disappear, and the helicopter camera switches to the chase camera inside the tunnel.
2. Make the inner walls follow the road. The ceiling is at 5.7 m, the outer roof at 7.4 m.
3. Give the wall three layers: white barrier, cream tiles, rough concrete above.
4. Put lamps on one side at 4.72 m, every 1.35 m. From inside the car they melt into one warm line.
5. Open the sea side between 20 and 80 percent of its length, with a pillar every 5.4 m.
6. **Paint the light in the shader.** The walls use a `MeshBasicMaterial` that works from the distance to the lamps and to the opening. There are no extra Three.js lights.
7. Darken the asphalt with a multiplying sheet (`DstColorFactor`, `ZeroFactor`), so that its texture stays visible.
8. Add patches of daylight on the road, between the pillars.

What makes a tunnel convincing is the **difference in brightness**: dark in the middle, dazzling at the exit.

## Daylight

- The sun is at `SUN_DIR.daylight`. Every painted shadow must point the same way.
- Bloom is off by day.
- Shadows come from a 2048 pixel shadow map that follows the car. So shadows of distant buildings are not sharp, and that is normal.
- Give walls a little light reflected from the road. Without it the shaded side is too black.
