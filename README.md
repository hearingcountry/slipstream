# Slipstream

Slipstream is an unofficial Formula 1 analytics dashboard for the 2018–2026 seasons. The React frontend and Hono API run on Cloudflare Workers with Static Assets. Cloudflare D1 stores the season snapshots.

[Open the live Slipstream dashboard](https://slipstream.dicky-suryananda.workers.dev/2026)

## Explore

| View | Route | What you can explore |
| --- | --- | --- |
| Season | `/2026` | Championship standings, points progression, results and calendar |
| Race Weekend | `/2026/race/1` | Classifications, pit stops, strategy and 2D replay |
| Telemetry Lab | `/2026/race/1/telemetry` | Compare laps and inspect speed, pedals, gears and corner performance |
| Era Compare | `/compare` | Cross-season driver comparisons |
| World Atlas | `/atlas` | Circuits, calendars and historical pole times |

Night Flight 3D is disabled. Legacy links redirect to the corresponding Race Weekend or the season dashboard. The 2D replay remains available when the race has supporting data.

## Run locally

Use Node.js 24 and pnpm 10. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

Open <http://localhost:5173/2026>. The archive command imports all nine seasons. To refresh one season, use a command such as `pnpm run sync --season 2025`.

## Data refresh

The importer downloads F1DB releases, discovers TracingInsights sessions, and merges DHL pit-stop data. It writes `.cache/seeds/seed_<year>.sql` and replaces the selected season's snapshot in D1. Use `--force-refresh` to check for a new F1DB release and re-download the upstream files used by the importer. Use `--skip-d1` to generate SQL only.

```sh
pnpm run sync --season 2026 --force-refresh
```

Session telemetry and auxiliary datasets such as circuit geometry are fetched on demand by the Worker. Upstream publishing and cache expiry determine when those changes become visible. A season sync updates D1 independently of the frontend deployment.

Historical coverage varies by race and session. Some Driver of the Day records include the winner and finishing order only. Their vote share is `null` in the API and appears as unavailable in Race Weekend.

The Season Calendar and Race Weekend show which datasets are indexed for the main Race session. The importer reads the public TracingInsights repository tree for lap timing, per-lap telemetry files, and team radio. An indexed file can still cover only some drivers or laps. If the index could not be read, coverage appears as unknown. The pit-stop indicator uses FIA or DHL records already imported into D1. [GitHub Git trees reference](https://docs.github.com/en/rest/git/trees#get-a-tree)

### Optional radio transcripts

Race Weekend → Results & Feed shows an English automatic transcript when the original clip filename matches the public dataset. It currently covers clips from 2018–2021 and 2023–2025. Audio remains available for unmatched clips when the upstream recording exists. The importer reads transcript text and clip IDs, and stores the generated SQL under the ignored `.cache` directory. [F1 Team Radio dataset and attribution](https://huggingface.co/datasets/MikCil/f1-team-radio)

```sh
python -m pip install curl_cffi pyarrow fsspec aiohttp
pnpm db:migrate:local
python scripts/import-radio-transcripts.py
pnpm exec wrangler d1 execute slipstream-db --local --file .cache/seeds/radio_transcripts.sql
```

To import a single race, pass `--race 2024_Monaco_Grand_Prix`. For a deployment, apply the remote migrations and load the generated SQL with `--remote` in place of `--local`. This import is independent of the scheduled season sync.

### Scheduled sync on GitHub

The [Sync Formula 1 data workflow](.github/workflows/sync-data.yml) fetches upstream data and reapplies the selected season snapshot twice daily at 00:23 and 12:23 UTC (07:23 and 19:23 WIB). It runs on the default branch. Use **Actions → Sync Formula 1 data → Run workflow** for an immediate refresh or to backfill another season. [GitHub Actions scheduling reference](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

1. Create the Cloudflare D1 database and set its UUID in `wrangler.jsonc` on the default branch.
2. Add GitHub Actions secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Scope the token to the target account with D1 edit permission. GitHub supplies `GITHUB_TOKEN` for upstream reads.
3. Set the Actions repository variable `ENABLE_DATA_SYNC` to `true`. Optionally set `SYNC_SEASON` to override the default of `2026`.

## Deploy to Cloudflare Workers

For a separate deployment, authenticate Wrangler and create a D1 database in your own Cloudflare account.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create slipstream-db
```

Copy the returned database UUID into `d1_databases[0].database_id` in [wrangler.jsonc](wrangler.jsonc), then run:

```sh
pnpm db:migrate:remote
pnpm run sync --archive --remote
pnpm deploy
```

For a smaller deployment, replace `--archive` with `--season 2026`. On the deployed URL, open `/2026` and check that the season standings and calendar load from D1. [Cloudflare D1 command reference](https://developers.cloudflare.com/d1/cli-commands/)

To verify the build locally without publishing:

```sh
pnpm typecheck
pnpm build
pnpm exec wrangler deploy --dry-run
```

The dashboard uses same-origin Worker routes. These routes serve dashboard data to unauthenticated visitors on a public site.

## Data sources and credits

- Championship metadata, standings, classifications, FIA pit stops, and circuit SVGs. [F1DB, CC BY 4.0](https://github.com/f1db/f1db)
- Lap timing, telemetry, weather, race control, team radio, overtakes, and imagery. [TracingInsights season repositories](https://github.com/TracingInsights/2026)
- English automatic team-radio transcripts by Michele Ciletti. [MikCil/f1-team-radio, CC BY 4.0](https://huggingface.co/datasets/MikCil/f1-team-radio)
- DHL stationary pit-stop timings. [TracingInsights PitStops archive](https://github.com/TracingInsights-Archive/PitStops)
- Circuit boundaries and world map geometry. [F1 circuits](https://github.com/bacinger/f1-circuits) and [World Atlas](https://github.com/topojson/world-atlas)
- Circuit contracts and tyre compound reference data. [Circuit Contracts](https://github.com/TracingInsights/circuit-contracts), [ARIS](https://github.com/AnassNadeem/ARIS), and [F1-StratLab](https://github.com/VforVitorio/F1-StratLab)
- The disabled 3D feature's assets are derived from models by CarlosCG31 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Formula F222 Ultimate](https://sketchfab.com/3d-models/formula-f222-ultimate-de780743451748d6b5567b1e190c7908) and [Formula F226](https://sketchfab.com/3d-models/formula-f226-a4dd03155ab64a6a9b7c677af189c1a1)

Slipstream is a personal project without affiliation with Formula 1, the FIA, or any team. Upstream data and assets retain their respective terms.
