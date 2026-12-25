# 01. Start here

[Contents](../README.md) · [← 00-ai-agent](00-ai-agent.md) · [02-concepts →](02-concepts.md)

This guide explains how to build a 3D circuit at the level of **Monaco** (day) and **Marina Bay** (night) in Slipstream, from nothing to ready for merging. Basic TypeScript is enough. Three.js and shaders are explained where you need them.

## The fastest way

```sh
node scripts/circuit-3d.mjs data 2025/race/7
node scripts/circuit-3d.mjs new imola A G J
```

These two commands make a venue for Imola that works right away, with stands, trees and one house. [04-steps](04-steps.md) explains them. Set up the project first, see below.

**A town round the circuit?** One more command brings the real houses, streets and trees, drawn in the style of Monaco:

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

Baku was made this way. See [Recipe L](06-recipes.md#recipe-l-a-real-town).

## Fifteen main rules

1. **The track is real data.** Shape, length and height come from telemetry. Never move the road to fit a building. The building adapts.
2. **Nothing may stand on the road** or between the road and the barrier. `pnpm check:3d` checks this.
3. **Tie objects to a corner or to the fitted map**, not to fixed coordinates. Coordinates shift every season.
4. **Research first, then code.** Write down 3 to 5 signature features of the place. Build those first.
5. **The unit is always the metre.** A person is 1.75 m, a storey 3 to 3.5 m, the fence 3.65 m. Wrong sizes feel like a toy at once.
6. **What is near the road matters most.** The chase camera is 1.7 m above the road. Detail within 30 m of the barrier shows far more than a distant tower.
7. **The asphalt stays calm.** No dark lines, cracks, seams or skid marks on it. The project owner asked for this.
8. **Night is not a darkened day.** The lamps have to really light the road. See [09-marina-bay](09-marina-bay.md).
9. **Do not stack two nearly flat surfaces.** They flicker. Change the material of the lower one instead.
10. **Merge.** Draw equal objects with instancing, and merge small objects per material.
11. **The result must be the same every time.** Use `rand` from the kit, never `Math.random()`.
12. **Only our own names on boards:** SLIPSTREAM, PIT WALL, NIGHT FLIGHT and so on. No real brands or logos.
13. **Check while moving.** A still picture can mislead.
14. **Do not say "done" before you have seen it yourself** from the helicopter and the chase camera, for a full lap.
15. **Do not ignore a reference.** If the owner gives three examples, compare your result with all three.

## What result to expect

The reference game Monaco Opus looks very real because it brings 327 MB of models, textures and light that was worked out beforehand, and it uses WebGPU. The code of that game is only about 0.8 MB. Slipstream draws almost everything with code, for dozens of circuits. A map of a real town is a download of 0.1 MB. Only Monaco also has surveyed ground and aerial photos, 4.6 MB together.

So your target is: the place is recognised at once, the sizes are right, and the picture is clean. Photo-like textures cannot be reached by following this guide alone.

## Setup

### What you need

- Node 24 and pnpm 10
- Google Chrome (for the photo tool)
- An editor with TypeScript support, for example VS Code

### Running the project

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

`pnpm run sync --archive` fills the local database. Without it the 3D page has no race to open.

Open one of these addresses:

| Address | What it is |
| --- | --- |
| <http://localhost:5173/2025/race/8/3d> | Monaco |
| <http://localhost:5173/2025/race/18/3d> | Marina Bay |
| <http://localhost:5173/2025/race/7/3d> | Imola, which has no venue of its own yet. We use it as the example |

The pattern is `/{year}/race/{round}/3d`. The 3D page needs telemetry, so it only works for **2018 and later**.

### What to keep open side by side

1. The 3D page of your circuit.
2. The 3D page of Monaco or Marina Bay, to compare.
3. DevTools (F12), the Console tab. It must stay free of errors.
