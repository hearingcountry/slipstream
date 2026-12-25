# Slipstream

[![Live dashboard](https://img.shields.io/badge/live-slipstream.dicky--suryananda.workers.dev-c5161c)](https://slipstream.dicky-suryananda.workers.dev/2026)
[![Deploy](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020)](https://developers.cloudflare.com/workers/)
[![License: MIT](https://img.shields.io/badge/license-MIT-3b82f6)](LICENSE)

**Language:** English · [Bahasa Indonesia](README.id.md)

Slipstream is an unofficial Formula 1 dashboard for the **1950 to 2026** seasons. It shows standings, race results, lap telemetry, pit stops and circuits. Lap times, telemetry, radio and 3D start in 2018.

**[Open the live dashboard](https://slipstream.dicky-suryananda.workers.dev/2026)**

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

## What you can see

| Page | Link | What is on it |
| --- | --- | --- |
| Season | `/2026` | Champion, latest race, standings, points over time, results, calendar |
| Race Weekend | `/2026/race/1` | Results, pit stops, tyres, overtakes, radio, and a replay |
| Telemetry Lab | `/2026/race/1/telemetry` | Compare two laps. **Story** explains it in plain English. **Pro** shows the charts |
| Constructors | `/constructors` | Teams, standings, drivers, race wins and team history since 1950 |
| Radio archive | `/radio` | Search team radio from races, qualifying and sprints by phrase, driver and season, and play the clips |
| Era Compare | `/compare` | Compare drivers and teams across seasons |
| World Atlas | `/atlas` | Circuits, calendars and pole times |
| Driver Dossier | `/drivers/<id>` | A driver's career, seasons, teammates and results |
| 3D Circuit | `/2026/race/1/3d` | Qualifying laps on a 3D track. See [docs/3D-CIRCUIT.md](docs/3D-CIRCUIT.md), or the [guide to building one](docs/PANDUAN-SIRKUIT-3D.md) (Indonesian) |

Links keep your place. The season, round, tab and session are in the URL, so a shared link opens the same view. On phones, a bottom bar holds the main pages.

## Quick start

You need **Node.js 24** and **pnpm 10**.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev
```

Open <http://localhost:5173/2026>.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run the app locally |
| `pnpm build` | Build the app |
| `pnpm typecheck` | Check TypeScript types |
| `pnpm check:boundaries` | Check the module rules |
| `pnpm check:story`, `check:standings`, `check:data`, `check:3d` | Run logic and data checks |
| `pnpm check:historic` | Check seasons before 2018 against F1DB |
| `pnpm audit:ui` | Check layout and errors on the main pages |
| `pnpm smoke` | Run three browser flows |
| `pnpm run sync --archive` | Import all seasons, 1950 to 2026 |
| `pnpm run sync --season 2026` | Refresh one season |
| `pnpm db:migrate:local` | Apply database migrations locally |
| `pnpm run deploy` | Build and deploy to Cloudflare |

## How the code is organised

Slipstream is a **modular monolith**. Each feature is a module, such as `season`, `race` or `telemetry`. Modules talk to each other only through small public entry points. The Worker API is split the same way. The rules and folder map are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
src/client/modules/   feature pages and their parts
src/client/           shared UI, lib, hooks and app root
src/worker/modules/   API routes per area
src/worker/           shared services and schemas
src/shared/           types used by both sides
scripts/              data importers and checks
migrations/           database migrations
```

## Data

Season data comes from public sources and is stored in Cloudflare D1. A GitHub workflow refreshes it twice a day. Seasons before 2018 have results, qualifying and standings only, plus pit stops from 1994. Some data, such as radio transcripts, is partial. The pages say so when it is missing. See [docs/DATA.md](docs/DATA.md) for the refresh steps and the full list of sources.

## Deploy to Cloudflare

Create your own D1 database, then deploy.

```sh
pnpm exec wrangler login
pnpm exec wrangler d1 create slipstream-db
```

Put the database ID in `d1_databases[0].database_id` in [wrangler.jsonc](wrangler.jsonc). Then run:

```sh
pnpm db:migrate:remote
pnpm run sync --archive --remote
pnpm run deploy
```

If your Cloudflare login has more than one account, set `CLOUDFLARE_ACCOUNT_ID` first.

To check the build without publishing:

```sh
pnpm typecheck
pnpm build
pnpm exec wrangler deploy --dry-run
```

The API docs routes (`/api/docs` and `/api/openapi.json`) are off on purpose. They return `404`.

## Design

The look is a dark pit-wall style with one red accent. It meets WCAG AA contrast and respects reduced motion. Tokens, motion, accessibility rules and watermarks are in [docs/DESIGN.md](docs/DESIGN.md).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Credits and licence

The source code is under the [MIT licence](LICENSE). Data and assets keep their own licences. The full list of sources is in [docs/DATA.md](docs/DATA.md#sources-and-credits), and third-party terms are in [NOTICE.md](NOTICE.md).

## Disclaimer

Slipstream is an unofficial project. It is not made by, approved by, or linked to Formula 1, the FIA or any team. Formula 1, F1, team and driver names are trademarks of their owners. They are used only to show the data. The data may be incomplete or late, and comes with no warranty.
