# 11. Common problems

[Contents](../README.md) · [← 10-camera-and-rules](10-camera-and-rules.md) · [12-checks →](12-checks.md)

## It does not appear

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Nothing changes | Not registered in `nightflight-venues.ts`, or a wrong `circuitId` | Compare with the `circuitId` from the `data` command |
| No buildings | `towers.flush(arch)` is missing, or `volume` is called after `flush` | Call `flush` once, at the very end |
| One building is missing | `settle` returned `null`, or `clear` returned `false` | Print the result with `console.log`, then remove that line |
| It exists, but you cannot see it | It is outside the picture | Use the `orbit` camera, or work out the second |
| All buildings are gone | The Layers menu switched them off | Switch them on again |
| A wall is missing from one side | The points are in the wrong order, so you see the back | Reverse the order. `side: THREE.DoubleSide` is only for thin things |

## It is in the wrong place

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Mirrored north to south | Positive z is south | Flip the sign of z |
| Its back faces the road | Wrong sign of the direction | Use `-outX, -outZ` |
| It moved in another season | Fixed coordinates | Use `corner(n)` or `to(x, z)` |
| It cuts the corner | It uses 420 frames | Use `densifyCircuit(circuit, 3)` |
| It floats on a slope | It uses `p.y`, the height of the road | Use `ground(x, z).h` |
| It is buried | The ground changes a lot below a wide building | Take the height at several corners of the building |
| Trees grow through it | `claim` is missing, or its radius is too small | `claim` after placing |

## The picture is broken

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| A surface flickers or has stripes | Two surfaces almost in the same plane | Paint in the lower material |
| Thin lines sparkle | Smaller than a pixel | Fade them with `fwidth` |
| Two materials look the same | The same `surfaceMaterial` key | Give each a unique key |
| Black screen at night | A shader gives a broken number | Limit it: `max(x, 1e-4)`, `clamp(...)` |
| The colours of merged parts are gone | `mergeGeometries` drops colours | Use `bake` |
| A line where road and grass meet | The verge and the ground do not join | Do not change the ground within 30 m |
| The car glows at a day circuit | The car's materials were not restored | See `resetCar` in Marina Bay |

## It is slow

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Draw calls jump up | Meshes or materials are made in a loop | `instance`, `mergeGeometries` |
| The page takes long to open | `shape` or `ground` is too expensive | Keep results, call it less |
| Slow only at night | Too many see-through layers | Make the pools smaller or fewer |

More general tables (in Indonesian) are in [RULES.md](../../../playbook-3d/RULES.md#1-tidak-boleh-glitch).
