# 13. Finishing: Git, licences and checklist

[Contents](../README.md) · [← 12-checks](12-checks.md) · [14-practice →](14-practice.md)

## Git, PR and release

- One circuit, one branch: `feat/3d-<name>`.
- Small commits in the pattern we already use: `feat(3d): ...`, `fix(3d): ...`, `docs(3d): ...`.
- **Do not** include `.cache/`, `console.log` or trial venues.
- Fill in the PR template. Add photos from the helicopter and the chase camera, the clearance result, draw calls, and FPS with the device.
- Also write what is still weak. Do not call something "done" that was not tested.
- **Merge and deploy only with the owner's permission.** Merging does not publish the site. `pnpm run deploy` does.
- Add your circuit to [PROGRESS-3D.md](../../PROGRESS-3D.md).

## Licences and brands

- **Do not copy** code, models, textures or sounds from another repo or game without written permission and a note in [DATA.md](../../DATA.md#sources-and-credits). Learning from how it looks is fine.
- **Permission from the maker of a game may not cover what is inside it.** The Monaco Opus and Astra repos use OpenStreetMap data (ODbL licence, the source must be named visibly in the app), IGN aerial photos, and other assets with their own licences. Read their credits per asset before you move anything. What we took from Astra is listed in [NOTICE.md](../../../NOTICE.md).
- **Maps from Recipe L** are OpenStreetMap data. The credit at the bottom of the screen must stay visible, and the file in `public/3d/` keeps the ODbL licence.
- Prefer procedural. If you need an asset, use CC0 or attribution, and note its name, author, link and licence **right away**.
- **No real brands, logos or sponsor names** on boards, buildings, boats or cars.
- Famous buildings get our own shapes that remind people of the real ones. Do not write the real name of a hotel or company.
- Maps, photos and articles may be used for research. Name the source in the comment at the top of the venue file. Do not put the photos in the repo.

## Checklist before you finish

**Research**
- [ ] 3 to 5 signature features are written at the top of the file, with their sources
- [ ] Someone who knows F1 can guess the circuit from one picture without its name

**Data**
- [ ] `SCENERY`, `RACE_LIGHT` and the track tables are right
- [ ] Objects are tied to corners or to the fitted map
- [ ] Tried in at least two seasons, if the data exists

**Looks**
- [ ] The space behind the barrier is filled along the whole lap
- [ ] Roofs look good from the helicopter
- [ ] Buildings never hide the car for more than a moment
- [ ] No lines or cracks on the asphalt
- [ ] Nothing floats, is buried or stands inside something else
- [ ] At night: the road is bright and even, the sky is not blue, boards are lit
- [ ] No real brands

**Technical**
- [ ] `pnpm typecheck` passes
- [ ] `pnpm check:3d` passes
- [ ] The clearance check passes with `.cache/<name>.json`
- [ ] `pnpm build` passes
- [ ] `measure`: draw calls, triangles and hidden car as in [12-checks](12-checks.md)
- [ ] FPS is measured, and p95 is written down
- [ ] The console is free of errors, also after going to another circuit and back
- [ ] `console.log` and trial code are removed, including `else console.log` of Recipes J and K
- [ ] Monaco and Marina Bay did not change, if you touched shared files

**Handover**
- [ ] Photos from the helicopter and the chase camera are in the PR
- [ ] What is still weak is written honestly
- [ ] Sources and licences are noted
