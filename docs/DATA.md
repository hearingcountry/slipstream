# Data

This page covers how data gets into Slipstream, how it is refreshed, and who provides it.

## Refresh the season data

The importer downloads F1DB releases, finds TracingInsights sessions, and merges DHL pit-stop data. It writes `.cache/seeds/seed_<year>.sql` and replaces that season's snapshot in D1.

```sh
pnpm run sync --archive                        # all seasons, 1950 to 2026
pnpm run sync --season 2026                    # one season
pnpm run sync --season 2026 --force-refresh    # check for a new upstream release
pnpm run sync --season 2026 --skip-d1          # write the SQL only
```

For a season before 2018 the importer reads F1DB only. It does not call TracingInsights or DHL.

Session telemetry and extra datasets, such as circuit shapes, are fetched on demand by the Worker. Upstream publishing and cache expiry decide when a change shows up. A season sync updates D1 on its own. You do not need to redeploy the frontend.

## Seasons before 2018

| Seasons | What you get |
| --- | --- |
| 1950 to 1957 | Results, qualifying, grids, fastest laps and drivers' standings. There was no constructors' title. |
| 1958 to 1993 | The same, plus constructors' standings |
| 1994 to 2017 | The same, plus FIA pit-lane times. F1DB has none for two races in 1994 and one in 1997. |
| 2018 to now | Everything: lap times, telemetry, tyres, weather, race control, radio, DHL stops, driver and car images, 3D |

Pages for old seasons leave out what does not exist and say when it starts. A few things work differently:

- **Shared cars.** Until 1964 drivers could swap or share a car, so F1DB can list a driver twice in one race. We keep one row per driver with the best finish, add up the points, and explain the rest in `race_results.note`. Three races have two winners: France 1951, Argentina 1956 and Britain 1957.
- **Dropped scores.** Until 1990 only a driver's best results counted. Standings use F1DB's official totals, so they can be lower than the sum of the race points.
- **Chassis and engine.** Until 1985 the same chassis with another engine was a separate entry, such as Cooper-Climax and Cooper-Maserati. We show the best entry of each constructor and name the others in `constructor_standings.note`.
- **Driver codes.** F1DB codes repeat: Graham Hill and Phil Hill are both HIL. The importer gives each driver a code that nobody else has in the same season. Drivers of 2018 or later keep theirs. `drivers.abbreviation` holds the original.
- **Qualifying.** Before 2006 there is one time per driver.
- **Circuit layouts.** `races.circuit_svg` holds the layout used that year. Circuit photos are recent.
- **Team colours.** Well-known teams have their own colour. Others get a fixed one made from their name.

`pnpm check:historic` tests these rules. When `.cache` has the seeds and the F1DB release, it also compares champions, starts, wins, podiums and fastest laps of every season with F1DB.

### Load old seasons into a live database

Do this before you deploy a Worker that uses migration `0008`. Go from newest to oldest, so a driver or team keeps its latest details.

```sh
pnpm db:migrate:remote
pnpm run sync --archive --skip-d1
for year in $(seq 2017 -1 1950); do
  pnpm exec wrangler d1 execute slipstream-db --remote --yes --file ".cache/seeds/seed_$year.sql"
done
```

This adds about 94,000 rows and 20 MB. Cloudflare also counts index writes, which makes about 360,000 row writes. The free D1 plan allows 100,000 a day, so there you need several days or a paid plan.

## Coverage

- Historical data varies by race and session. Some Driver of the Day records only have the winner and finishing order. Their vote share is `null` in the API and shows as unavailable.
- The Season Calendar and Race Weekend show which datasets are indexed for the main Race session.
- The importer reads the public TracingInsights repository tree for lap timing, per-lap telemetry files and team radio. An indexed file can still cover only some drivers or laps. If the index cannot be read, coverage shows as unknown.
- The pit-stop indicator uses FIA or DHL records already in D1.

- Constructor pages show all-time totals, former team names and championship positions since 1950. The season sync computes them from F1DB and stores them in `constructors.history_json`. Run the migrations and `pnpm run sync --archive` once to fill every team. Until then the pages leave those parts out.

## Optional radio transcripts

Race Weekend → Radio & race control and the Radio archive (`/radio`) show English automatic transcripts. The public dataset covers race clips from 2018 to 2021 and 2023 to 2025. We transcribe the other race clips, qualifying and the sprint sessions ourselves (see below). Practice clips have audio on the race page but no transcripts. Audio still plays for clips without a transcript when the upstream recording exists.

There is no radio before 2018, for all of 2022, or for the races in the first four rounds of 2026. The upstream archive has no clips for them, and neither does OpenF1.

```sh
python -m pip install curl_cffi pyarrow fsspec aiohttp
pnpm db:migrate:local
python scripts/import-radio-transcripts.py
pnpm exec wrangler d1 execute slipstream-db --local --file .cache/seeds/radio_transcripts.sql
```

- To import one race, add `--race 2024_Monaco_Grand_Prix`.
- For a deployment, run the remote migrations and load the SQL with `--remote` instead of `--local`.
- This import runs on its own. The scheduled season sync does not touch it.

### Transcribe the missing clips

The public dataset stops in 2025 and only has races. `scripts/transcribe-radio.py` runs [Whisper](https://github.com/openai/whisper) on your own machine for the clips it does not cover, and marks those rows with `source = 'whisper'`. It never replaces a transcript from the public dataset. An NVIDIA GPU is much faster, but a CPU works.

```sh
python -m pip install faster-whisper "av<17"
python scripts/transcribe-radio.py --season 2026 --names "Max, Kimi, Lando, Oscar, Charles, Lewis"
pnpm db:migrate:local
pnpm exec wrangler d1 execute slipstream-db --local --file .cache/seeds/radio_whisper_2026.sql
```

- Run it again after a race. It only works on new clips.
- It reads race clips by default. For other sessions add `--session Qualifying --session Sprint --session "Sprint Qualifying" --session "Sprint Shootout"`. The names are the TracingInsights folder names. In 2021 "Sprint Qualifying" is the sprint race itself.
- `--skip` takes a text file of clip names that already have a transcript.
- `--names` lists the first names of the drivers, so Whisper spells them correctly.
- Expect mistakes. The audio is noisy, and the page says that transcripts are automatic. The script leaves out beeps, static and other text that Whisper made up from noise.

## Scheduled sync on GitHub

The [Sync Formula 1 data workflow](../.github/workflows/sync-data.yml) runs twice a day, at **00:23 and 12:23 UTC** (07:23 and 19:23 WIB). It runs on the default branch. For an immediate refresh, or to load another season, use **Actions → Sync Formula 1 data → Run workflow**.

1. Create the Cloudflare D1 database and put its UUID in `wrangler.jsonc` on the default branch.
2. Add the GitHub Actions secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Limit the token to the target account, with D1 edit permission. GitHub provides `GITHUB_TOKEN` for upstream reads.
3. Set the repository variable `ENABLE_DATA_SYNC` to `true`. You can also set `SYNC_SEASON` (default `2026`).

## Sources and credits

- Championship data, standings, classifications, FIA pit stops and circuit SVGs: [F1DB, CC BY 4.0](https://github.com/f1db/f1db)
- Lap timing, telemetry, weather, race control, team radio, overtakes and images: [TracingInsights season repositories](https://github.com/TracingInsights/2026)
- English automatic team-radio transcripts by Michele Ciletti: [MikCil/f1-team-radio, CC BY 4.0](https://huggingface.co/datasets/MikCil/f1-team-radio)
- DHL stationary pit-stop times: [TracingInsights PitStops archive](https://github.com/TracingInsights-Archive/PitStops)
- Circuit boundaries and world map shapes: [F1 circuits](https://github.com/bacinger/f1-circuits) and [World Atlas](https://github.com/topojson/world-atlas)
- Circuit contracts, tyre compound data and penalty points: [Circuit Contracts](https://github.com/TracingInsights/circuit-contracts), [PenaltyPoints](https://github.com/TracingInsights/PenaltyPoints), [ARIS](https://github.com/AnassNadeem/ARIS) and [F1-StratLab](https://github.com/VforVitorio/F1-StratLab) (creator permission confirmed)
- 3D cars, derived from models by CarlosCG31 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): [Formula F222 Ultimate](https://sketchfab.com/3d-models/formula-f222-ultimate-de780743451748d6b5567b1e190c7908) and [Formula F226](https://sketchfab.com/3d-models/formula-f226-a4dd03155ab64a6a9b7c677af189c1a1)
- 3D towns of Monaco and Baku: houses, streets and trees © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Monaco also uses © IGN BD TOPO and BD ORTHO (Licence Ouverte 2.0), Copernicus WorldDEM-30, and town code by [diegocp01](https://github.com/diegocp01/experiments_and_benchmarks). Details per file are in [NOTICE.md](../NOTICE.md#3d-towns-and-maps)
- 3D skies and ground textures from [Poly Haven, CC0](https://polyhaven.com/license). The V6 uses the [Vegas GP 2026 Replay motor sample bank](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/docs/SOUND.md). The fallback V6, V8 and V10 voices use measurements from recordings by [wandererscapes](https://freesound.org/s/410894/) (CC0), [Ears68](https://freesound.org/s/181187/) (CC0) and [Edvvc](https://commons.wikimedia.org/wiki/File:Red_Bull-Cosworth_RB1_(2005).ogg) (CC BY-SA 3.0).

### Sources we checked and do not use

| Source | Why not |
| --- | --- |
| [OpenF1](https://github.com/br-g/openf1) | CC BY-NC-SA 4.0: no commercial use, and derived data must keep that licence. TracingInsights already covers the same radio clips. |
| [Jolpica F1](https://github.com/jolpica/jolpica-f1) | CC BY-NC-SA 4.0 data. F1DB has the same results under CC BY 4.0. |
| [F1 live timing archive](https://livetiming.formula1.com/static/) | The original home of the clips. It now asks for a login (HTTP 401), so we do not use it. [F1Archive](https://github.com/KohanMathers/F1Archive) reports that it refuses every 2022 recording. |
| [RaceFans team radio transcripts](https://www.racefans.net/category/regular-features/team-radio-transcripts/) (from 2014) | The best text source before 2018, but copyrighted: its terms prohibit reproduction. |
| [Formula Dream radio archive](https://www.formuladream.app/f1-interactive/tools/team-radio) | No licence published. It covers the same seasons as TracingInsights and also has no 2022. |
| Hugging Face copies of `MikCil/f1-team-radio`, and [pitwall-f1-radio-analysis](https://huggingface.co/datasets/rogerdemello/pitwall-f1-radio-analysis) | The same clips as the dataset we use. |
| [Swear Words in the 2024 Hungarian Grand Prix](https://zenodo.org/records/17265611) (Zenodo) | CC BY-NC-SA 4.0, one race we already have. |
| Formula 1 videos, YouTube and [Internet Archive uploads](https://archive.org/details/f1-team-radio) of radio | Broadcast recordings with no licence. |
| TracingInsights `DDocs`, `sponsors`, `fantasy` | `DDocs` / `PenaltyPoints` cleared with creator; `sponsors` and `fantasy` are omitted by product design (DEC-003). |

See [NOTICE.md](../NOTICE.md) for third-party terms.
