# 08. Case study by day: Monaco

[Contents](../README.md) · [← 07-materials](07-materials.md) · [09-marina-bay →](09-marina-bay.md)

![Four pictures of Monaco: harbour road, tunnel, casino square and quayside stand](../../screenshots/3d-monaco.jpg)

Files: `nightflight-venue-monaco.ts` and its three companions.

## Building order

| No | Part | Lesson |
| --- | --- | --- |
| 1 | Map: 19 corners fitted to the data | Fitted with a turn, a scale and a shift. The result is kept, so it is not worked out twice |
| 2 | Coastline | Partly written from the map, partly following the road: 17 m from the road, 26 m at the stands, 30 m at the tunnel |
| 3 | Ground: `shape` | The road, then a slope from 30 to 230 m, a quay 1.1 m high, the seabed at -11 m |
| 4 | Quay | Its own mesh, because the terrain grid is too coarse for a sharp edge |
| 5 | Room for buildings | Works out a height limit along the path of the helicopter, for the car and the next 15 m of road. The same as Recipe D |
| 6 | Famous buildings | Made **before** ordinary houses, so that the houses fill what is left |
| 7 | Tunnel and the hotel above it | See below |
| 8 | Harbour, pool, boats | The boats do most for the feeling of Monaco |
| 9 | Pits, stands, church | |
| 10 | Rows of houses | See below |
| 11 | Retaining walls, pavement, railings | Close the gap between the road and the slope |
| 12 | Tents, trees, cliff | |
| 13 | People | Last, when all floors exist |

## Why the houses look real

- **They stand right behind the barrier.** On the climb the walls are only 2.4 to 2.9 m behind it. That narrow gap makes the road feel like a canyon.
- **They are dense.** The gap between houses is 0.5 m. Only a few have an alley of 7 to 13 m.
- **Widths and heights differ.** 13 to 23 m wide, 5 to 9 storeys high.
- **The storeys have the right size.** Ground floor 4.4 m, upper floors 3 to 3.5 m.
- **Near rows have real balconies**, shop awnings and plants. Far rows use only the shader.
- **Windows have depth.** The shader works out a recess, so there is a shadow along the edge.
- **Roofs are not empty.** Lift houses, water tanks, small gardens. Flat empty roofs make a city look like a scale model.
- **The slope has layers.** 24 rows of houses follow the coast, thinner the higher they are.
- **It has its own dice** (`mulberry(1929)`), so adding a tree does not reshuffle the city.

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
