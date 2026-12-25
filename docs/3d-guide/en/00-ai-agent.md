# 00. For AI agents

[Contents](../README.md) · [01-start →](01-start.md)

This file is for an AI model that does the work itself. It is written so that small and cheap models can follow it too (GLM, MiniMax, DeepSeek and the like): short cards, fixed commands, and a clear answer to "is this right?".

## Prompt for the human to paste

Fill in the three places between `< >`.

```
You work in the Slipstream repository. Task: build the 3D surroundings of <circuitId>, page <year>/race/<round>.
Read docs/3d-guide/en/00-ai-agent.md completely. Then do the cards in order, one card at a time.
After each card, show: the command, the last 10 lines of its output, and the files you changed.
Do not skip a check. If the same check fails twice, stop and send the report at the end of that file.
Signature features of this circuit: <three to five things people recognise it by, with the corner they are near>
```

## Read only this

| When | File |
| --- | --- |
| Always | This file, then [05-toolbox](05-toolbox.md) |
| The card names a file | That file |
| A check fails | [11-troubleshooting](11-troubleshooting.md) |

Do not read `nightflight-venue-monaco.ts` or `nightflight-venue-marina-bay.ts`. They are long and dense, and you do not need them for these cards.

## You may edit only these files

| File | What |
| --- | --- |
| `src/client/lib/nightflight-venue-<id>.ts` | Everything. This is your file |
| `src/client/lib/nightflight-venues.ts` | Nothing by hand. The script adds your circuit |
| `src/client/lib/nightflight-scenery.ts` | Only the line of your circuit in `SCENERY` |
| `src/client/lib/nightflight-light.ts` | Only the line of your circuit in `RACE_LIGHT` |
| `public/3d/<id>.bin` | Nothing by hand. The `map` command of the script writes it |

## Rules without exceptions

1. One card at a time. One change, then the checks, then the next change.
2. Never invent a function name. Use what is in [05-toolbox](05-toolbox.md) or in the recipes. If it is not there, open the source file and read the signature first.
3. Never use `Math.random()`. Use `rand()`.
4. Never add a package, a download, a photo, a model or a texture. The only exception is the file that `node scripts/circuit-3d.mjs map <id>` writes.
5. Never write a real brand, sponsor, hotel or company name. Allowed on boards: SLIPSTREAM, PIT WALL, NIGHT FLIGHT.
6. Never change the road, the kerbs, the barriers or the camera.
7. Never invent facts about the circuit. If you do not know where a building stands, ask.
8. Never commit, push, merge or deploy unless the human asks for it.
9. Never write "it looks good" if you cannot see pictures. Write "not looked at".

## Facts that models often get wrong

| Wrong | Right |
| --- | --- |
| z points north | Positive **z is south**, positive x is east, y is up |
| Units are arbitrary | Everything is in **metres** |
| `side` 1 is left | `0` = left, `1` = right, seen in driving direction |
| `makeBox(w, h, d, x, y, z)`: y is the foot | y is the **centre** of the box |
| A building faces `outX, outZ` | `outX, outZ` points away from the road. Facing the road is `-outX, -outZ` |
| `p.y` from `beside` is the ground | That is the height of the **road**. The ground is `ground(x, z).h` |
| `settle` always returns a place | It returns `null` when there is no room. Check it |
| `corner(7)` is a number | It can be `undefined`. Check it |
| `clear(x, z, r)` checks the whole building | It checks one point with radius `r`. Use half the width as `r` |
| Call `towers.flush(arch)` after each building | Once, at the very end. The template already does it |
| Call `buildPeople` or `buildForest` per item | Once, with one list |
| The parts are still usable after `mergeGeometries` | They are thrown away |

## The cards

Replace `imola` and `2025/race/7` with your circuit.

### Card 1: is the start clean?

```sh
git status --short
pnpm typecheck
```

- **Right:** the first prints nothing, the second has no line with `error TS`.
- **Wrong:** stop and report. Do not repair other people's work.

### Card 2: read the circuit

`pnpm dev` must be running in another terminal, or in the background.

```sh
node scripts/circuit-3d.mjs data 2025/race/7
```

- **Right:** a table of corners, then `circuitId: imola` and `written: .cache/imola.json`.
- **Wrong:** a line that starts with `STOP:`. Do what it says.

Keep the table. You need the corner numbers, `x`, `z` and `metres`.

### Card 3: the signature features

Fill this in. Only write what the human gave you, or what you found in a source you can name. Otherwise ask.

```
1. <what> near corner <number>, left or right, about <metres> behind the barrier, <width> x <depth> x <height> m, colour <hex>
2. ...
3. ...
Start time: <day, dusk or night>
Sources: <name and link>
```

### Card 4: the two tables

Read [04-steps, step 4](04-steps.md#step-4-fill-in-the-tables). Change at most one line in `SCENERY`. Add a line to `RACE_LIGHT` only for dusk or night.

```sh
pnpm typecheck
```

### Card 5: create the venue

```sh
node scripts/circuit-3d.mjs new imola A G J
```

- **Right:** `written:`, `registered:` and `next: pnpm typecheck`.
- **Wrong:** `STOP: ... already exists`. The file is there; go to card 6.

For a dusk or night circuit, add `I`.

**Is the circuit in or beside a town?** Then let the script fetch the real houses, streets and trees first, and add `L`:

```sh
node scripts/circuit-3d.mjs map imola
node scripts/circuit-3d.mjs new imola A G J L
```

- **Right:** `written: public/3d/imola.bin` with a number of houses above 0.
- **Wrong:** `STOP: OpenStreetMap did not answer`. Wait one minute and run it again, at most three times.

Then run the **three checks**:

```sh
pnpm typecheck
pnpm exec tsx --tsconfig tsconfig.app.json scripts/check-3d-clearance.ts .cache/imola.json
node scripts/circuit-3d.mjs measure 2025/race/7
```

- **Right:** no `error TS`; `3D clearance: ok` and no line with `recipe J: no room`; at most 450 draw calls, and the car hidden in at most 3 of 60 moments.

Write card 3 into the comment at the top of the venue file.

### Card 6: one feature

Do this card once for each feature of card 3, the most important first.

1. Choose the recipe:

| The feature is | Recipe |
| --- | --- |
| A building near a corner | [J](../code/recipe-j-corner-building.ts) |
| A building at a known point on the map | [K](../code/recipe-k-map-building.ts) |
| The town itself | [L](../code/recipe-l-real-town.ts), after `circuit-3d.mjs map <id>` |
| A row of buildings | [C](../code/recipe-c-street.ts) |
| A grandstand | [A](../code/recipe-a-stand.ts) |
| A bridge over the track | [F](../code/recipe-f-bridge.ts) |
| A row of trees | [G](../code/recipe-g-trees.ts) |
| A harbour | [H](../code/recipe-h-harbour.ts), and `waterDeg` in `SCENERY` |

2. Is the recipe already in your file? Then change its numbers. For a second building, copy the whole block `{ ... }` of J or K.
3. Is it not there yet? Open the recipe and paste its parts as described in [06-recipes](06-recipes.md#how-to-use-them).
4. Change only the numbers and colours on the line below `// Change these`, or those named in the recipe table.
5. Run the three checks of card 5.
6. If the check prints `no room` or `that point is on the road`: change `BACK` by 5, or use the other side. Try at most four times, then stop and ask.

### Card 7: behind the barrier

Empty grass behind the barrier is the most visible flaw. Go through the lap in steps of 500 m. In each step there must be at least one of: a stand (A), pavement (B), buildings (C or J), trees (G), boards (E). Use the `metres` column for the places. Run the three checks after each addition.

### Card 8: pictures

In PowerShell, remove the `\` and write it on one line.

```sh
node playbook-3d/tools/shot.mjs http://localhost:5173/2025/race/7/3d .cache/photos 1440x810 \
  "h1=scene.setCamera('heli'); await sleep(900); scene.seek(10)" "h2=scene.seek(30)" "h3=scene.seek(50)" "h4=scene.seek(70)" \
  "c1=scene.setCamera('chase'); await sleep(900); scene.seek(10)" "c2=scene.seek(30)" "c3=scene.seek(50)" "c4=scene.seek(70)"
```

- **Right:** the last line is `ok`, and there are eight pictures in `.cache/photos`.

If you can see pictures, answer these questions for each one. If you cannot, give the pictures and the questions to the human.

1. Does anything float, sink into the ground or stand inside something else?
2. Is there a large empty area behind the barrier?
3. Can you see the car completely?
4. Does each feature of card 3 appear in at least one picture?
5. For a night circuit: is the road bright and even?

A "wrong" answer is a new card 6 or 7.

### Card 9: finish

```sh
pnpm typecheck
pnpm check:3d
pnpm check:boundaries
pnpm build
git status --short
```

- **Right:** everything passes, and `git status` shows only the files you may edit.
- Search your venue file for `console.log` and remove it.
- Go through the checklist in [13-finish](13-finish.md#checklist-before-you-finish), then send the report.

## When a check fails

| Output | Do this |
| --- | --- |
| `error TS2304: Cannot find name 'X'` | The `imports` part of a recipe is missing at the top of the file |
| `error TS2451: Cannot redeclare block-scoped variable` | A recipe is in the file twice. Remove one, or put `{ }` around the second |
| `error TS18048` or `TS2532: possibly 'undefined'` | Put the code in `if (value !== undefined) { ... }` |
| `error TS2345` or `TS2322` | An argument has the wrong type. Read the signature in [05-toolbox](05-toolbox.md); do not write `as any` |
| `N spots covered on the road ... at 1883 m` | Something of yours stands on the road at that distance. Move it 5 m back or remove it |
| `car hidden ... towers` | The building is too high. Lower `HIGH`, or use recipe [D](../code/recipe-d-heli-sight.ts) |
| `draw calls: at most` above 450 | You make a mesh or a material inside a loop. Use `instance` |
| `STOP: ...` | Do what the line says |

## Stop and ask when

- the same check fails twice after two different repairs,
- you need a file that is not in the list above,
- you miss a fact about the real place,
- something was already broken before you started.

## Report

```
Circuit        : <id>, <year>/race/<round>
Cards done     : 1 2 3 4 5 6 7 8 9
Files changed  : ...
Features       : 1 done / 2 done / 3 missing, because ...
typecheck      : ok / error (last line)
clearance      : ok / error (last line)
measure        : <draw calls>, <triangles>, hidden <n> of 60
Pictures       : <paths>; looked at by me: yes / no
Weak or unsure : ...
Question       : ...
```
