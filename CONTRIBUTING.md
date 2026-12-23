# Contributing

Thanks for helping. This is a small project, so keep changes focused.

## Setup

Node.js 24 and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm run sync --archive
pnpm dev            # http://localhost:5173/2026
```

## Before you open a pull request

```sh
pnpm typecheck
pnpm check:boundaries
pnpm build
```

Modules must follow the rules in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). `check:boundaries` checks them.

Check any UI change at desktop width and at 360 px. No horizontal scrolling, tap
targets of at least 24 px (prefer 40 px on phones) and text that meets WCAG AA
contrast.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`,
`fix:`, `refactor:`, `docs:`, `copy:`, `perf:`. Keep each commit small and
single-purpose.

## Design principles

The full system is in [docs/DESIGN.md](docs/DESIGN.md). In short:

- One idea per card; avoid stacks of chips and badges.
- Use the surface tokens (`surface-sunken`, `surface-raised`, `surface-elevated`, `brand`), not raw hex values.
- Sentence-case labels with an 11 px minimum; plain language over jargon.
- Anything shown as an explanation must be derived from data already on screen.
- Respect `prefers-reduced-motion`.

## Data and assets

Do not commit secrets, `.env` or `.dev.vars` files, or generated seeds from
`.cache/`. New third-party data or assets need an entry in `NOTICE.md`.
