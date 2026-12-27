# Architecture

Slipstream is a **modular monolith**. One repository and one deploy hold everything: a React app, a Hono API, and a D1 database. The code is split into **modules**, one per feature. A module talks to other modules only through a small public entry point. This keeps each feature easy to find, change, and test.

## Folder layout

```
src/
  client/                      React app (Vite)
    App.tsx, main.tsx          app root: routes and lazy page loading
    modules/                   feature modules
      shell/                   app shell: sidebar, global search
      season/                  season overview, standings, first paint
      race/                    race weekend, replay, story, strategy
      telemetry/               telemetry lab (Story and Pro modes)
      atlas/                   world atlas and circuits
      compare/                 era compare
      drivers/                 driver dossier
      constructors/            constructor list, team pages and team history
      radio/                   radio archive search
    components/
      ui/ charts/ brand/       shared UI, chart wrapper, logo
      nightflight/             3D circuit (see "Known exceptions")
    lib/ hooks/ store/         shared helpers, hooks and state
    pages/NightFlight3DPage.tsx  3D page (see "Known exceptions")
  worker/                      Hono API on Cloudflare Workers
    index.ts                   composes the API: mounts modules, health, errors
    modules/<name>/            one folder per API area
      routes.ts                the routes for that area
    modules/seasons/first-paint.ts  server-rendered champion banner
    modules/search/            global search over every season
    services/                  data access and upstream readers (shared)
    schemas/                   OpenAPI schemas (shared)
  shared/                      types and constants used by both client and worker
scripts/                       data importers and checks
migrations/                    D1 migrations
```

### Inside a client module

```
modules/race/
  components/    UI for this feature (internal)
  lib/           logic for this feature (internal)
  pages/         route screens (internal)
  pages.ts       public entry for the app root: exports the route screens
  index.ts       public entry for other modules (only if they need something)
```

- `pages.ts` is what `App.tsx` loads with `lazy()`, so each page stays in its own chunk.
- `index.ts` is kept small and eager. Never re-export pages from `index.ts`, or the page code lands in the main bundle.

## Rules

`pnpm check:boundaries` checks these rules. Run it before you open a pull request.

1. A client module imports another module only through its `index.ts`.
2. Shared client code (`ui`, `charts`, `lib`, `hooks`, `store`) never imports a module. Move the shared part into `lib/` instead.
3. The app root (`App.tsx`, `main.tsx`) imports modules through `index.ts` or `pages.ts`.
4. A worker module never imports another worker module. Shared logic goes in `services/` or `schemas/`.
5. `src/shared` never imports client or worker code.

Scripts under `scripts/` are tools, so they are not checked.

## Adding a feature module

1. Create `src/client/modules/<name>/` with `components/`, `lib/`, `pages/`.
2. Add `pages/<Page>.tsx` and export the screen from `pages.ts`.
3. In `App.tsx`, add a `lazy()` import from `@/modules/<name>/pages`.
4. If another module needs a helper, export it from `index.ts`. Keep the list short.
5. For the API, add `src/worker/modules/<name>/routes.ts` and mount it in `src/worker/index.ts`.
6. Run `pnpm typecheck`, `pnpm check:boundaries`, and `pnpm build`.

## Known exceptions and next steps

- **3D circuit (NightFlight).** Its files stay in `components/nightflight/`, `lib/nightflight-*` and `pages/NightFlight3DPage.tsx`. That work is still in progress on its own branch, so this refactor did not move it. It imports shared code directly, which the rules allow. Move it into `modules/nightflight/` once that work settles.
- **Shared worker layers.** `services/` and `schemas/` are shared by all API modules. `schemas/openapi.ts` is large, so split it per module when it grows.
- **Large files.** Several files are over 1,000 lines, for example `telemetry-math.ts` (2,264 lines), `TelemetryLabPage` (2,238), `ChampionshipProgression` (2,076) and `RaceReplayConsole` (1,927). `ChampionshipProgression` and `TelemetryLabPage` were split once already (V04 round 1, pure logic moved to `lib/`). Split them when you next change them. Do not split them only for the sake of it.
- **Naming.** `pages.ts` files show up as `pages-<hash>.js` in the build output. The name is harmless, but a clearer name such as `screens.ts` would be easier to read.
