# Krikbuzz Live

[Phase 24 voice questions](docs/phase-24.md) · [Phase 23 wicket alerts](docs/phase-23.md) · [Phase 22 install and offline guide](docs/phase-22.md) · [Open Krikbuzz Live](https://krikbuzz-live-7mjd.onrender.com/#match) · [Phase 21 hosting, backup and public test results](docs/phase-21.md)

The deployed app uses a claimed Neon Free database and a private SmolLM2 model packaged in the Render web service. Simulated deliveries have a 72-hour retention window with active-cycle and pending-work safeguards. Free hosting can sleep or hit usage limits. The Railway trial and claim instructions in older notes are historical.

[Phase 19 local AI and measured delivery](docs/phase-19.md) covers commentary, Ask, chat moderation and innings recaps. Use `docker compose -f compose.yaml -f compose.ai.yaml up --build -d --wait` with Ollama and Qwen 2.5 0.5B Instruct. For the Windows mixed benchmark use `./tests/ai-isolated.ps1 -Mixed`.

For the [Phase 18 realtime configuration and measured latency](docs/phase-18.md), run `docker compose -f compose.yaml -f compose.realtime.yaml up --build -d --wait`. This uses verified factual commentary by default to avoid local model contention.

Open the [new landing page](http://127.0.0.1:4380/) or go straight to the [live match](http://127.0.0.1:4380/#match). See [release, rollback and mobile QA](docs/release.md) for Phases 14 and 15.

Phase 13 adds [isolated scale tests and measured capacity](docs/phase-13-results.md).

Phase 12 adds the [admin console](docs/phase-12.md). Administrators can open [Operations](http://127.0.0.1:4380/#admin) or use the link in their profile.

Phase 11 adds [interactive match analytics](docs/phase-11.md). Choose Analytics in a live match or the last result to compare innings and inspect individual deliveries.

Phase 10 adds [Ask Krikbuzz, local commentary and sourced innings highlights](docs/phase-10.md). Open the Ask tab below the scoreboard.

Phase 9 adds [live match chat and moderation](docs/phase-9.md). Open the Chat tab to read, sign in to post, or review messages as an administrator.

Phase 8 adds [over predictions and a live leaderboard](docs/phase-8.md). Select a range below the score and sign in to lock your pick.

Phase 7 adds the [match centre](docs/phase-7.md). [Watch the local demo](http://127.0.0.1:4380/), open [accounts](http://127.0.0.1:4380/#account) or inspect [system status](http://127.0.0.1:4380/#status). The client uses [Phase 6 streaming](docs/phase-6.md) and the [Phase 5 simulator](docs/phase-5.md).

## Local stack

With Docker Desktop running Linux containers and Compose v2 installed, run this from the folder containing compose.yaml.

```sh
docker compose up --build -d --wait
```

Open [the account screen](http://127.0.0.1:4380). The first build downloads dependencies. Nginx serves the production web build and distributes API calls between two Fastify processes. PostgreSQL starts before the one-shot migration container. The APIs and BullMQ worker wait for that migration. The migration container exiting with code 0 is normal.

- Open the [system dashboard](http://127.0.0.1:4380/#status) or check the API at [health](http://127.0.0.1:4380/api/health) and [readiness](http://127.0.0.1:4380/api/ready).
- Run `docker compose ps -a` to inspect services and `docker compose logs --tail 60` to investigate startup.
- Run `docker compose down` to stop this project and retain named storage.
- The stack uses loopback ports 4380, 55432 and 56379. Set WEB_PORT to move the web entry point. Use a dedicated development machine or isolated environment. Compose contains local-only credentials. Do not expose its ports publicly.

## Local development

Use a recent Node 22 LTS release (22.13 or later recommended) and npm 10. For local API and UI hot reload, stop the full stack first to free the UI port. Copy the example only on first setup. Preserve any existing local configuration.

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait db redis
npm run db:migrate
npm run dev
```

Vite listens on 4380 and proxies /api to port 4300. The worker uses port 4301 internally for its health probe. Update both proxy and local environment when changing the API port. Production bundles go to apps/web/dist and dist. The root .env file is ignored by Git and Docker. No third-party account or AI key is required.

## Verification

Use a dedicated local test database and queue. For integration tests, start the full stack first and copy .env.example to .env as above. The tests use the same loopback database and Redis ports. They roll back database fixtures and send a timestamp-only job to the foundation queue.

| Command                  | Coverage                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| npm run check            | Formatting, lint, unit and HTTP contracts, strict TypeScript, web/API/worker production build            |
| npm run test:integration | Identity contracts, session races, PostgreSQL constraints, Redis and a job handled by the running worker |
| npm run smoke            | HTML, liveness and readiness through the gateway                                                         |
| npm run format           | Apply formatting before review                                                                           |
| npm run db:generate      | Generate migration SQL from schema changes for review                                                    |
| npm run db:migrate       | Apply pending migrations once                                                                            |
| npm run stack            | Compose build and startup                                                                                |

## Ownership

- apps/web owns React, Vite and Tailwind presentation.
- apps/server owns WebSocket rooms, Redis wakeups, Fastify, redacted JSON logging, service probes and the HTTP error envelope.
- apps/worker processes validated probe jobs with bounded concurrency and refreshes a 15-second Redis heartbeat every five seconds.
- packages/config validates settings at startup. packages/shared defines Zod wire contracts and queue identifiers.
- packages/ui provides colour tokens, typography and the browser preference. packages/database owns Drizzle schema and migrations.
- infrastructure contains the multi-stage container build, server bundling and Nginx routing.
- The GitHub Actions workflow runs verification on pushes and pull requests. No deployment target or credentials are configured.

## Operational boundaries

Liveness returns 200 independently of dependencies. Readiness reports 503 when the migrated database cannot be queried. Missing Redis or a stale worker heartbeat produces a degraded 200 so a future score feed can remain readable. The smoke check requires every service. No production capacity or availability target has been certified.

The initial schema represents users, sessions, matches, cycles, innings, overs, players, rosters, deliveries, predictions, chat, summaries, outbox and audit. The engine precreates the next over and allocates ball sequences transactionally. Enforce first-delivery prediction locking when prediction submission is added. Preserve at least ten cycles and 2,000 deliveries before considering archival. No deletion jobs run in this phase.

Keep the UI and database contracts under review as features land. Inspect generated SQL before applying it. Use a new forward migration after a migration has shipped. Never commit .env, data volumes or generated builds.
