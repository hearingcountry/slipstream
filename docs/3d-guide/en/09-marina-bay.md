# 09. Case study by night: Marina Bay

[Contents](../README.md) · [← 08-monaco](08-monaco.md) · [10-camera-and-rules →](10-camera-and-rules.md)

![Four pictures of Marina Bay: the string of lamps, observation wheel, city street and bridge at night](../../screenshots/3d-singapura.jpg)

Files: `nightflight-venue-marina-bay.ts`, `-landmarks` and `-lights`.

## Three levels of night light

![Three night pictures: no light on the road, simple light, and the light map of Marina Bay](../../screenshots/3d-malam.jpg)
*Left: only the lamp heads glow. Middle: Recipe I. Right: the light map of Marina Bay.*

| Level | How | Result | Example |
| --- | --- | --- | --- |
| 0 | Only switch to `"midnight"` | The road is almost black. **Do not release this** | |
| 1 | Recipe I: pools of light and a fill light | Good enough and cheap. The car is still a bit dark | Lusail |
| 2 | Light map | Road, barriers, people and car are lit by the same lamps | Marina Bay |

Start with level 1. Go to level 2 only if the circuit is meant to be a showpiece.

Why not ordinary Three.js lights? Marina Bay has more than a thousand lamps. Every `SpotLight` is worked out for every pixel, so ten of them are already heavy.

## How the light map works

Everything is in `nightflight-venue-marina-bay-lights.ts`:

1. **Posts and truss.** A steel truss 10 m high follows the lap on one side. A lamp every 4 m, a post about every 32 m (`buildRig`).
2. **Baked once.** `bakeField` works out the light of all lamps into a picture from above, 2 m per pixel. It holds brightness, road height, and distance to the row of lamps.
3. **Read by every material.** `floodLit` puts a few lines into every standard material near the track, the car included. So everything stands in the same light.
4. **General light is reduced** to 0.3 near the road, and 0.55 for the car so that its shape stays readable.
5. **Shadows.** At night only the car casts one. The soft shadow below the car is worked out in the shader.
6. **Put back on closing.** The car is used again at other circuits, so its materials must be restored. Otherwise the car glows at a day circuit.

If a second night circuit wants level 2, do not copy that file. Move `bakeField` and `floodLit` to a shared file and use them from both places.

## What makes a night look real

- **The sky is almost black and slightly warm**, not blue: `#17171a` above, `#302824` at the horizon. No stars, because the city is bright.
- **The road is bright, pale and even.** This goes wrong most often. A race track at night is far brighter than an ordinary street.
- **The string of white lamps** that gets smaller in the distance is the number one feature.
- **Lit boards** along the barriers.
- **No thick fog.** Fog makes a night look cheap.
- **Pale walls need a cool colour.** Cream under warm lamps turns brown. See `NIGHT_TONES`.
- **Distant things are darkened.** Ordinary materials keep 34 percent of their colour, so that the track stands out.
- **Not every window is lit.** About 25 to 60 percent, in a mix of warm and cool.
- **Reflections on water** are long streaks, not dots.
- **Thin bars must not get smaller than a pixel.** The truss shader makes them thicker in the distance. Without this the truss flickers.

## City ground

Marina Bay does not use the general ground. One mesh with a 2048 pixel picture replaces it. Red means grass, green means pavement and streets, blue means the distance behind the barrier. The picture is read with smooth sampling (B-spline), because ordinary sampling shows jagged edges.

## Filling the space behind the barrier

The function `lot(metres, side, length, distance, depth)` takes one free plot behind the barrier, or returns `null` if it is taken. Each kind of object tries to take a plot at metre `s` and returns the length it used. This way tents, trucks, stands and gardens line up without standing inside each other. The pattern is worth copying for any city circuit.
