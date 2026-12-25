# For AI agents

## Before implementing a feature, fix or refactor

- Read [the roadmap](docs/roadmap/README.md) and follow its preflight. Check related IDs, current code, tests and `git status --short`. For 3D also read [the technical log](docs/PROGRESS-3D.md), including its newest entries. In this repository this is the only 3D log, even if a generic playbook mentions `docs/PROGRESS.md`.
- Before editing, tell the owner what already exists, the matching ID and status (or that it is unlisted), remaining scope and any overlap. Ask one short question and wait for the owner's choice. Skip that question if the owner has already confirmed this scope after the check or explicitly asks to proceed without questions. Read-only requests need no confirmation.
- After approval, track only the agreed work. Update its roadmap row with checks and remaining work at handoff. Respect the 3D guide's file limits. If a task forbids documentation edits, report the proposed status and evidence instead.
- Mark a roadmap item **Selesai** only when its criteria are met, the change is merged to `main`, and the verification evidence is recorded. Deploy status is tracked separately. Status rules and the progress report format are in the [roadmap README](docs/roadmap/README.md). Record important decisions as ADRs in [docs/decisions](docs/decisions/README.md).

## Project checks

- **3D circuits:** read [docs/3d-guide/en/00-ai-agent.md](docs/3d-guide/en/00-ai-agent.md) before you change anything ([Indonesian](docs/3d-guide/id/00-ai-agent.md)). It has the task cards, the allowed files and the checks.
- **Everything else:** read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Run `pnpm typecheck` after every change. Do not merge or deploy without the owner's permission.
- After editing a roadmap table or its criteria, run `pnpm roadmap:sync` to regenerate [ROADMAP.md](ROADMAP.md), then `pnpm roadmap:check` and make it pass. Status is read from the tables only; never edit ROADMAP.md by hand.
