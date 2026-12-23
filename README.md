# Slipstream

[![Live dashboard](https://img.shields.io/badge/live-slipstream.dicky--suryananda.workers.dev-c5161c)](https://slipstream.dicky-suryananda.workers.dev/2026)
[![Deploy](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020)](https://developers.cloudflare.com/workers/)
[![License: MIT](https://img.shields.io/badge/license-MIT-3b82f6)](LICENSE)

Slipstream is an unofficial Formula 1 analytics dashboard covering the **2018–2026** seasons. A React frontend and Hono API run on Cloudflare Workers with Static Assets; Cloudflare D1 stores the season snapshots.

[Open the live Slipstream dashboard](https://slipstream.dicky-suryananda.workers.dev/2026)

<p align="center">
  <img src="docs/screenshots/season.png" alt="Season page with a full-width banner for the drivers' champion" width="48%" />
  <img src="docs/screenshots/telemetry-story.png" alt="Telemetry Lab Story mode explaining a lap in plain English" width="48%" />
</p>
<p align="center">
  <img src="docs/screenshots/race-weekend.png" alt="Race weekend page with the circuit photo and position trace" width="96%" />
</p>
<p align="center">
  <img src="docs/screenshots/mobile.png" alt="Season, race weekend, World Atlas and Era Compare on a phone" width="96%" />
</p>

---

## Explore

| View | Route | What you can explore |
| --- | --- | --- |
| Season | `/2026` | Champion banners, latest race, championship standings, points progression, results, calendar and pit-stop lab |
| Race Weekend | `/2026/race/1` | Classifications, pit stops, tyre strategy, overtakes, radio and the 2D replay |
| Telemetry Lab | `/2026/race/1/telemetry` | Compare laps in **Story** mode (a plain-English explanation of who was quicker and where) or **Pro** mode (speed, pedals, gears, aero and corner tables) |
| Constructors | `/constructors` | Per-team directory, standings, drivers, power unit and race wins |
| Era Compare | `/compare` | Head-to-head cross-season driver and constructor comparisons |
| World Atlas | `/atlas` | Circuits, calendars and historical pole times |
| Driver Dossier | `/drivers/<id>` | Career progression, seasons, teammates and Grand Prix results |

The sidebar lists every view and collapses to an icon rail; its state is remembered. On a race weekend it also shows a round stepper and the page's eight views (Result, Strategy, Pace & gaps, Overtakes & pits, Speed & weather, Radio & race control, Replay, Simulator), read from `src/client/lib/race-views.ts`. Phones and the collapsed rail keep the same views as a tab bar on the page. The season and Grand Prix pickers sit in the header, and **Ctrl/⌘ K** searches all nine seasons. Without a round in the URL, links open the round you last picked, else the season's latest result. Each route sets its own browser tab title, for example `Abu Dhabi GP 2026 · Pace & gaps — Slipstream`.

**On phones**, a bottom bar holds the four main views and **More** holds the rest. Pages lead with the result; secondary filters, long tables and feeds open on tap. Telemetry overlay toggles appear in **Pro** mode. A few chart controls, such as season playback and the Atlas map colours, are desktop and tablet only.

**Deep links preserve context.** The active tab and session are written to the URL, so a shared link reopens on the same data.

**3D Circuit** opens from the Race Weekend header (`/2026/race/1/3d`; `/night-flight` opens the default round). It replays the qualifying laps on the real track layout and elevation, with daylight, dusk and night, five cameras, and V6 hybrid, V8 or V10 engine sound synthesised live from speed, gear and throttle. One car runs by default. **Battle** adds an opponent as a see-through ghost with the live gap, and **Top 10** shows the whole front of the grid that way. The track and its elevation come from telemetry, with banked corners, raised kerbs and worn asphalt on top. Each of the 2026 circuits is shown in the light of its real start time (day, dusk or night) and has its own landmarks, such as Monaco's tunnel, Albert Park's lake, Suzuka's figure-8 crossover and Spa's Raidillon climb. The landscape, stands and buildings around the track are a stylised impression of each venue, not a survey. It needs WebGL 2; on slower GPUs the page lowers anti-aliasing and then resolution to stay smooth. Progress and known weak spots are in [docs/PROGRESS-3D.md](docs/PROGRESS-3D.md).

---

## Run locally

Use **Node.js 24** and **pnpm 10**. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

Open <http://localhost:5173/2026>.

- `pnpm run sync --archive` imports all nine seasons (2018–2026).
- `pnpm run sync --season 2025` refreshes a single season.
- `pnpm db:migrate:local` applies the D1 migrations to the local database.

---

## Data refresh

The importer downloads F1DB releases, discovers TracingInsights sessions, and merges DHL pit-stop data. It writes `.cache/seeds/seed_<year>.sql` and replaces the selected season's snapshot in D1.

```sh
pnpm run sync --season 2026 --force-refresh   # check for a new upstream release
pnpm run sync --season 2026 --skip-d1         # generate SQL only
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

The [Sync Formula 1 data workflow](.github/workflows/sync-data.yml) fetches upstream data and reapplies the selected season snapshot twice daily at **00:23 and 12:23 UTC** (07:23 and 19:23 WIB). It runs on the default branch. Use **Actions → Sync Formula 1 data → Run workflow** for an immediate refresh or to backfill another season. [GitHub Actions scheduling reference](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

1. Create the Cloudflare D1 database and set its UUID in `wrangler.jsonc` on the default branch.
2. Add GitHub Actions secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Scope the token to the target account with D1 edit permission. GitHub supplies `GITHUB_TOKEN` for upstream reads.
3. Set the Actions repository variable `ENABLE_DATA_SYNC` to `true`. Optionally set `SYNC_SEASON` to override the default of `2026`.

---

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
pnpm run deploy
```

For a smaller deployment, replace `--archive` with `--season 2026`. On the deployed URL, open `/2026` and check that the season standings and calendar load from D1. [Cloudflare D1 command reference](https://developers.cloudflare.com/d1/cli-commands/)

To verify the build locally without publishing:

```sh
pnpm typecheck
pnpm build
pnpm exec wrangler deploy --dry-run
```

The dashboard uses same-origin Worker routes. These routes serve dashboard data to unauthenticated visitors on a public site. The API documentation routes (`/api/docs`, `/api/openapi.json`) are intentionally disabled and return `404`.

---

## Design system

Slipstream uses a **dark pit-wall palette** with a single red accent, `tabular-nums` on every animated figure, and spring-based motion.

### Tokens

Surfaces use three named steps (`surface-sunken`, `surface-raised`, `surface-elevated`) plus `brand` for the F1 red, defined in `src/client/index.css`. Prefer these over raw hex values. Body-size labels use sentence case with an 11 px floor; the mono token now resolves to the sans family with tabular figures, so numbers align without a terminal look.

### Phone layout

Wrap secondary content in `MobileFold` (`src/client/components/ui/mobile-fold.tsx`): it is one button on phones and renders normally from 640 px up. The champion banner classes live in `src/shared/season-headline.ts` because the Worker's first paint and the React page must match.

### Plain-English telemetry

`src/client/lib/lap-story.ts` derives the Story summary (gap in seconds, metres and car lengths, where time was won or lost, decisive corners) only from the aligned telemetry already on screen, so the text cannot disagree with the charts.

### Brand

The Slipstream mark is three converging streamlines feeding a solid aero tow device — the draft the app is named after. It is drawn as inline SVG so it inherits `currentColor` and stays crisp from a 16 px favicon to the 40 px sidebar chip.

| Asset | Path |
| --- | --- |
| Symbol | `src/client/assets/brand/slipstream-symbol.svg` |
| App icon | `src/client/assets/brand/slipstream-icon.svg` |
| React component | `src/client/components/brand/SlipstreamMark.tsx` |

### Accessibility

The interface is held to WCAG AA, which matters most on the dense telemetry surfaces:

- Micro labels keep a **4.5:1** contrast ratio against the app background. The zinc scale is remapped to pit-wall greys for exactly this reason.
- Team and compound colours are authored for liveries, so they are **lifted toward white** before being used as text.
- Dense micro-toggles are marked with `data-touch-target` and receive a larger hit area on coarse pointers without any layout shift. Tabs, session pills and other primary controls are 40–44 px tall on phones.
- The small-text floor is **11 px**; avatar initials scale with their chip so the smallest badge stays legible.
- `prefers-reduced-motion` disables every non-essential animation.

### Motion

Interactions follow spring physics rather than generic easing, so nothing pops. The presets live in `src/client/lib/motion.ts` and are shared across tabs, navigation and the command palette:

| Preset | Stiffness / damping | Used for |
| --- | --- | --- |
| `follow` | 900 / 50 | Pointer-tracking elements |
| `settle` | 280 / 22 | Releasing a drag, landing on a value |
| `soft` | 260 / 24 | Panels, sheets, layout shifts |
| `lead` + `trail` | 620 / 36 + 190 / 19 | Rubber-band pills and docks |
| `pop` | 520 / 16 | Icon and badge selection |

### Watermarks

Every image the product hands out carries a discreet Slipstream signature: chart PNG exports, the cockpit telemetry export, driver headshots, car liveries, and every frame of the race replay canvas. In-page media uses a DOM overlay so the original asset stays cacheable; exports composite the mark into the file.

---

## Project structure

```
src/
  client/            React frontend (routes, components, hooks, store)
    components/
      brand/         Logo, favicon and media watermark
      layout/        App shell, sidebar, global search
      race/          Race weekend panels and replay engine
      season/        Season overview panels
      telemetry/     Telemetry lab panels and HUD
    lib/             API client, chart theme, motion and watermark helpers
    pages/           Route-level screens
  shared/            Types and the shared motorsport palette
  worker/            Hono API, routes, schemas and services
migrations/          D1 migrations
scripts/             Importers for seasons and radio transcripts
```

---

## Data sources and credits

- Championship metadata, standings, classifications, FIA pit stops, and circuit SVGs. [F1DB, CC BY 4.0](https://github.com/f1db/f1db)
- Lap timing, telemetry, weather, race control, team radio, overtakes, and imagery. [TracingInsights season repositories](https://github.com/TracingInsights/2026)
- English automatic team-radio transcripts by Michele Ciletti. [MikCil/f1-team-radio, CC BY 4.0](https://huggingface.co/datasets/MikCil/f1-team-radio)
- DHL stationary pit-stop timings. [TracingInsights PitStops archive](https://github.com/TracingInsights-Archive/PitStops)
- Circuit boundaries and world map geometry. [F1 circuits](https://github.com/bacinger/f1-circuits) and [World Atlas](https://github.com/topojson/world-atlas)
- Circuit contracts and tyre compound reference data. [Circuit Contracts](https://github.com/TracingInsights/circuit-contracts), [ARIS](https://github.com/AnassNadeem/ARIS), and [F1-StratLab](https://github.com/VforVitorio/F1-StratLab)
- 3D cars are derived from models by CarlosCG31 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Formula F222 Ultimate](https://sketchfab.com/3d-models/formula-f222-ultimate-de780743451748d6b5567b1e190c7908) and [Formula F226](https://sketchfab.com/3d-models/formula-f226-a4dd03155ab64a6a9b7c677af189c1a1)
- 3D skies and ground textures from [Poly Haven, CC0](https://polyhaven.com/license). Engine sound modelled on recordings by [wandererscapes](https://freesound.org/s/410894/) (V6 hybrid, CC0), [Ears68](https://freesound.org/s/181187/) (V8, CC0) and [Edvvc](https://commons.wikimedia.org/wiki/File:Red_Bull-Cosworth_RB1_(2005).ogg) (V10, CC BY-SA 3.0)

See [NOTICE.md](NOTICE.md) for third-party terms.

---

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the pre-PR checks, commit style and design principles. Report security problems privately as described in [SECURITY.md](SECURITY.md).

## License

Source code is released under the [MIT License](LICENSE). Upstream data and assets keep their own licenses; see [Data sources and credits](#data-sources-and-credits) and [NOTICE.md](NOTICE.md).

## Disclaimer

Slipstream is an unofficial, independent project. It is not affiliated with, authorised or endorsed by Formula 1, the FIA, or any team. Formula 1, F1, team and driver names, and related marks are trademarks of their respective owners and are used here only to identify the data shown. The Slipstream name, logo and the watermark added to exported images identify this project only; they do not imply any official source. Data may be incomplete or delayed and comes with no warranty.
