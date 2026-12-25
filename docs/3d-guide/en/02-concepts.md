# 02. Basic concepts and glossary

[Contents](../README.md) · [← 01-start](01-start.md) · [03-files →](03-files.md)

## Coordinates

Three.js uses **y for up**. All numbers are metres.

```
            north (negative z)
                 ↑
 west            |           east
 (negative x) ---+----→ (positive x)
                 |
                 ↓
            south (positive z)

 y = height, towards the sky
```

Careful: **positive z points south**. If your building is mirrored north to south, the sign of z is wrong.

Point (0, 0) is roughly in the middle of the track. The lowest point of the track is at `y = 0`.

The formula from telemetry (already done in `nightflight-track.ts`, you do not write it):

```
x =  (X - centreX) * 0.1
y =  (Z - lowestZ) * scale
z = -(Y - centreY) * 0.1
```

## Progress `u`

A place along the lap is a number from 0 to 1, usually called `u`.

- `u = 0`: the start line.
- `u = 0.5`: half a lap.
- `u = 1`: back at the start line, the same as 0.

From metres to `u`: `u = metres / circuit.totalLengthM`.

## Frames

The track is cut into 420 points called **frames**. Each frame (`SplineFrame3D`) holds:

| Field | Meaning |
| --- | --- |
| `pos` | Middle of the road `[x, y, z]` |
| `tangent` | Driving direction, length 1 |
| `right` | To the right of the car, length 1 |
| `up` | Upwards |
| `progress`, `sMeters` | Place on the lap, as 0..1 and in metres |
| `curvature` | How sharply it bends. **Positive = left, negative = right** |
| `bank` | Banking of the corner in radians. Empty when flat |

Any point beside the road is worked out like this:

```
point = pos + right * distance      // positive distance = right, negative = left
```

There are three densities:

| Used for | Density |
| --- | --- |
| Terrain and general sums | 420 frames |
| Barriers and everything that stands beside the road | `densifyCircuit(circuit, 3)` |
| Asphalt and verge | `densifyCircuit(circuit, 6)` |

**Important:** an object beside the road must use frames as dense as the barrier's (`densifyCircuit(circuit, 3)`). With 420 frames it cuts the corner.

## Sides of the road

`0` = left, `1` = right, seen in the driving direction. This holds in every function.

## Cross-section of the road

`computeTrackside(fine, sc.street)` works out the roadside for every frame:

```
 middle of the road
      |<-- hw -->|                 hw   = half the road width (6.75 m; Monaco 5.4 m)
      |==========|~~~~~~~~|####|........ ground
      | asphalt  | verge  |wall|
      |<------- wall ---->|        wall = barrier, from the middle of the road
      |<-------- edge --------->|  edge = where the verge meets the ground
```

| Field | Meaning |
| --- | --- |
| `wall[i]` | Distance of the barrier from the middle of the road |
| `edge[i]` | Distance to where the general ground starts, just behind the barrier |
| `gap[i]` | 1 = no barrier here, for example at the pit entry |
| `runoff[i]` | 0..1, how wide the run-off outside the corner is |
| `kerb[i]` | Above 0.5 means there is a kerb |
| `pit[i]` | 1 = the pit lane runs alongside |

The barrier starts at `hw + 1.7 m` on street circuits and `hw + 8.5 m` on permanent ones, plus the run-off in corners.

## Two groups of objects

- `group`: always visible. For ground, water and trees.
- `arch`: users can switch it off in the Layers menu. For buildings, stands, posts and people.

Everything in these two groups is cleaned up when the page closes. Register your own textures with `keep(...)` so that they are cleaned up too.

## Glossary

| Term | Meaning |
| --- | --- |
| Apex | Innermost point of a corner |
| Armco | Steel rail barrier |
| Bloom | Bright light that spreads on the screen |
| Draw call | One drawing command to the GPU. Fewer is better |
| Emissive | A colour that shows without being lit |
| FOV | Field of view of the camera, in degrees |
| Track frame | One of the 420 points along the road. Not the same as a picture frame |
| Geometry | A shape: a set of points and triangles |
| Instancing | Drawing many equal objects with one draw call |
| Kerb | Red and white edge of a corner |
| Material | How a surface takes light |
| Mesh | A geometry with a material |
| p95, p99 | 95 or 99 percent of the frames are faster than this number |
| Procedural | Made by code, not from an image or model file |
| Run-off | Safe area outside a corner |
| Shader (GLSL) | Small program that runs on the GPU for every pixel |
| Telemetry | Real position and speed data of the cars |
| Uniform | A number sent from TypeScript to a shader |
| UV | Texture coordinate on a surface |
| Venue | The hand-made surroundings of one circuit |
| Z-fighting | Two surfaces fight to be in front, so they flicker |
