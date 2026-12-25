# 12. Performance and checking

[Contents](../README.md) · [← 11-troubleshooting](11-troubleshooting.md) · [13-finish →](13-finish.md)

## Commands

| Command | What it checks | The right result |
| --- | --- | --- |
| `pnpm typecheck` | TypeScript types | No line with `error TS` |
| `pnpm check:3d` | Clear road on three circuits, sound, car motion, duel | Four lines with `ok` |
| `pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/<name>.json` | Clear road on **your circuit** | `3D clearance: ok` |
| `node scripts/circuit-3d.mjs measure <year>/race/<round>` | Draw calls, triangles, hidden car | See below |
| `pnpm check:boundaries` | Borders between modules | No errors |
| `pnpm build` | Can be built for release | Finishes without errors |

`circuit-3d.mjs` and the photo tool need `pnpm dev` to be running. If the port is not 5173, use `BASE=http://localhost:5215 node scripts/circuit-3d.mjs ...`.

### Reading the clearance check

```
imola: 420 frames, 19 spots covered on the road, 0 beside it
   CircuitArchitectureProps towers #ffffff BufferGeometry: road 19, beside 0, up to 3.14 m at 1883 m (38.7%), 0.8 m from the middle
```

This means: a building from `createTowers` covers the road at metre 1883, 3.14 m high, 0.8 m from the middle of the road. Move that building away.

The check skips see-through objects that do not write depth. So pools of light do not count, and neither does clear glass. Check glass by eye.

### Reading `measure`

```
draw calls: at most 364 (limit 450)
triangles: at most 0.73 million (aim for 1.2)
car hidden from the helicopter: 0 of 60 moments
```

The script looks at 60 moments of the lap from the helicopter and the chase camera. One to three hidden moments are usually a lamp post, and that is fine. If the cause is `towers`, or there are more than three, lower the building or use Recipe D.

## Performance limits

| Measure | Limit |
| --- | --- |
| Draw calls per frame | about 350, never above 450 |
| Triangles per frame | about 1.2 million |
| Added by one new area | at most 40 draw calls and 250 thousand triangles |
| New downloads | at most 100 KB per area. Aim for 0, because everything is procedural |
| Frame time | p95 below 17 ms |

Our own numbers from `measure`, 25 December 2026:

| Circuit | Most draw calls | Most triangles |
| --- | --- | --- |
| Imola with Recipes A to I | 364 | 0.73 million |
| Monaco | 341 | 1.41 million |
| Marina Bay | 372 | 1.61 million |

Monaco and Marina Bay go over 1.2 million triangles in some places. That is the upper limit, not a target. Both run at about 80 FPS (p95 16.9 ms, p99 33.5 ms) on the development server, headless Chrome, canvas 1192x810, built-in AMD GPU. On weaker GPUs the page lowers its quality by itself.

## How to save

1. **Instancing** for equal objects: posts, tents, seats.
2. **Merge** small objects with the same material, per block of 300 to 450 m. Do not merge a whole lap, because blocks outside the screen can then not be skipped.
3. **Turn off shadows** for small objects, lamps and distant things.
4. **Reduce detail in the distance.** Beyond 150 m a box with a shader is enough.
5. **A shader is cheaper than triangles** for windows, tiles and joints.
6. **Do not create new objects every frame.**

## Photos and FPS

These commands are written for Git Bash or a Mac/Linux terminal. In PowerShell, remove the `\` and write them on one line.

The 3D page offers `window.__scene3d` with `seek(seconds)`, `getDuration()` and `setCamera(name)`. Our photo tool uses it:

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/photos 1440x810 \
  "heli=scene.setCamera('heli'); await sleep(500); scene.seek(24)" \
  "chase=scene.setCamera('chase'); await sleep(500); scene.seek(24)" \
  fps
```

You get `.cache/photos/heli.jpg` and `.cache/photos/chase.jpg`, plus FPS, p95 and p99. The command fails if there is an error in the console.

To look for flicker, take 60 frames in a row from second 20:

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/photos 1440x810 clip:20:60
```

To hide buttons and panels in photos, paste this in the Console or use it as the first step:

```js
document.head.append(Object.assign(document.createElement("style"), { textContent: "body *{visibility:hidden!important} canvas{visibility:visible!important}" }));
```

## Check by eye

1. Play a full lap from the **helicopter**. Look at roofs, empty gaps, and a car hidden by buildings.
2. Play a full lap from the **chase camera**. Look for things that pop up, flicker, and barriers with something going through them.
3. Stop at 5 places and compare with real photos.
4. Open another season of the same circuit. Everything must stay in its place.
5. Open it at phone size (390x844).
6. Press Pause and Play a few times. Go to another circuit and back.
7. The console must be free of errors.
