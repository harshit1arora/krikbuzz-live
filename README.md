# Krikbuzz Live

[Watch the live demo](https://krikbuzz-live-7mjd.onrender.com/#match) · [Create a fan account](https://krikbuzz-live-7mjd.onrender.com/#account) · [Service status](https://krikbuzz-live-7mjd.onrender.com/#status) · [Architecture and data model](ARCHITECTURE.md)

Follow India vs Australia in a looping, **simulated five-over match**. Watch each delivery, predict the next over, compare scores with other fans and ask a question in English or Hindi. Answers link back to the deliveries used.

**Try it in a private window.** Open the demo, wait for the score to change, then open Scorecard. Switch to Ask and sign in to try “Who is the top scorer?” or “स्कोर क्या है?” Expand the delivery range under the answer. The free host can sleep, so the first visit may take time. The simulator targets one ball every three seconds while running.

## Run locally

Install Git and Docker with Linux containers and Compose v2. Use Node.js 22.13+ and npm 10 for development and tests. The following commands use PowerShell 7.

```powershell
git clone https://github.com/harshit1arora/krikbuzz-live.git
cd krikbuzz-live
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d --wait
docker compose ps -a
Invoke-RestMethod http://127.0.0.1:4380/api/ready
```

Open [localhost](http://127.0.0.1:4380/#match). Expect `status` to be `ok` and `database`, `redis` and `worker` to be true. The migration container exits with code 0. Use `docker compose logs --tail 60 api worker migrate` if startup fails. Stop with `docker compose down` to retain named volumes.

### Configuration

[.env.example](.env.example) contains loopback development defaults. Keep real configuration in the ignored `.env` or the host’s secret store. The Compose stack injects its own internal database and Redis addresses.

| Variable                         | Purpose                                                                                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `REDIS_URL`      | Host-side Node processes use PostgreSQL on 55432 and Redis on 56379. Use an unpooled PostgreSQL connection for simulator leadership.               |
| `HOST`, `PORT`, `WEB_PORT`       | API binds to 127.0.0.1 on 4300 for development. Compose exposes the gateway on 4380. Changing the web port also requires matching allowed origins. |
| `LOG_LEVEL`                      | Defaults to `info`.                                                                                                                                |
| `KB_LOCAL_AI`, `KB_DEDICATED_AI` | Optional Ollama base URL for Node or the Compose AI override, respectively.                                                                        |
| `KB_SIM_RETENTION`               | Set to `72h` on the deployed worker for bounded simulation history. Local cleanup is off by default.                                               |

For hot reload, stop the full stack so Vite can bind 4380. Keep the example environment file from the previous step.

```powershell
docker compose down
npm ci
docker compose up -d --wait db redis
npm run db:migrate
npm run dev
```

The default stack works without an AI account. For model-backed local testing, install Ollama, start its service, run `ollama pull qwen2.5:0.5b-instruct` and make sure Docker can reach it. Stop hot reload before running `docker compose -f compose.yaml -f compose.ai.yaml up --build -d --wait`. See [local inference](docs/phase-19.md) and [the deployed configuration](docs/phase-21.md).

## Test logins

| Role        | How to sign in                                                                                                                                                                                    | What to check                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Guest       | Open the live link without credentials.                                                                                                                                                           | Scoreboard, replay, commentary, scorecard and leaderboard.                                                                  |
| Fan         | Choose **Create account**. Locally, use `fan@example.test`, name `Test Fan` and a new 8–128 character password. Log out and sign back in with that pair. On the public demo use a unique address. | Submit a prediction, post to chat and ask a question. A fan cannot control the simulator.                                   |
| Local admin | With Compose running, run `./infrastructure/create-admin.ps1` in PowerShell 7. Enter `Test Admin`, `admin@example.test` and your own password at the prompts.                                     | Sign in at [Account](http://127.0.0.1:4380/#account), open [Operations](http://127.0.0.1:4380/#admin) and start `practice`. |

These are example identities to create on first use. There is no shared production login. The admin script requires an unused email and cannot promote an existing fan. Never put a real password, bearer token or push subscription in an issue or commit.

## Feature status

| Area               | Status and verification                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1 · Identity      | Implemented. Fan signup, login, rotating sessions and server-side admin checks.                                                                                                                                                      |
| M2–M3 · Live match | Implemented. Legal-ball scoring, sequence numbers and ordered WebSocket recovery. See [performance and limits](#verification).                                                                                                       |
| M4 · Predictions   | Implemented. One pick per fan and over. The first delivery locks the over. Correct, adjacent and other buckets earn 10, 3 and 0 points.                                                                                              |
| M5 · Chat          | Implemented. Five messages per ten seconds, moderation, review and live fan-out. Classification can make mistakes.                                                                                                                   |
| M6 · AI            | Implemented. Asynchronous commentary, match-scoped answers with sources and refusals. See [AI usage log](#ai-usage-log).                                                                                                             |
| M7 · Experience    | Mobile layout, Stadium Night and light themes, keyboard controls, loading, empty, offline and error states.                                                                                                                          |
| G1–G2              | Two API processes share Redis. A worker generates three highlights per completed innings. Both processes share one host in production.                                                                                               |
| Bonus              | [Installable offline scorecard](docs/phase-22.md), [wicket notifications](docs/phase-23.md) and [voice questions](docs/phase-24.md). Push requires permission. Recognition and spoken playback depend on browser and device support. |

## Required contract

Use `demo` as `:id`. Send JSON and `Authorization: Bearer <token>` on authenticated requests. Signup and login return `token` and `user`.

| Method and path                          | Access and request                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                        | Public. Returns `{"status":"ok"}`.                                                                                    |
| `POST /api/auth/signup`                  | Public. `{email,password,name}`                                                                                       |
| `POST /api/auth/login`                   | Public. `{email,password}`                                                                                            |
| `GET /api/matches`                       | Public. Includes `demo` and `practice`.                                                                               |
| `GET /api/matches/:id/balls?since=<seq>` | Public. `balls` contains later deliveries in order. Continue with the last returned sequence while `hasMore` is true. |
| `WS /ws?matchId=<id>&since=<seq>`        | Public. Use WSS over HTTPS. Ball frames carry `"type":"ball"` and integer `seq`.                                      |
| `POST /api/matches/:id/predictions`      | Signed in. `{innings,over,bucket}` with `0-5`, `6-10` or `11+`.                                                       |
| `GET /api/matches/:id/leaderboard`       | Public.                                                                                                               |
| `POST /api/matches/:id/chat`             | Signed in. `{text}`. Moderated messages return 422 and rate limits return 429.                                        |
| `POST /api/matches/:id/ask`              | Signed in. `{question}` returns `answer` plus grounding metadata. Optional `language` accepts `en` or `hi`.           |
| `POST /api/matches/:id/simulate`         | Admin only. Try `{"action":"start","speed":3}` on `practice`.                                                         |

The [Ask tool reference](ARCHITECTURE.md#ask-tool-reference) lists the exact brief names and how the implementation resolves them.

## Verification

Use an isolated local database and Redis instance. Run from the repo root with the Compose stack running. Wait for at least ten deliveries before the replay test.

```powershell
npm ci
npm run check
npm run test:integration
npm run smoke
node tests/replay-burst.mjs
node tests/load.mjs 50 120 --balanced
```

- `npm run check` runs formatting, lint, unit and contract tests, type checking and production builds. On low-memory machines use `npx vitest run tests/unit tests/contract --maxWorkers=1 --minWorkers=1 --testTimeout=90000` for the test stage.
- Set `$env:BASE_URL = 'https://krikbuzz-live-7mjd.onrender.com'` for the public smoke, replay and load scripts. Clear it with `Remove-Item Env:BASE_URL` before local checks. The load test compares stored event times with the client clock. Use a synchronized clock.
- December 25, 2026 · Phase 24 verification passed 114 unit and contract tests in serial. The optional live Ollama test was skipped. Mobile voice automation used simulated speech and API responses. A fresh incognito Chrome context opened the public match, received consecutive balls 2259–2261 and displayed the scorecard without authentication.
- Public test on December 25, 2026 · `node tests/load.mjs 50 120 --balanced` connected 25 clients to each API process. All 50 received every ball from 2265 through 2304. Across 2,000 deliveries the median was 572 ms, p99 was 614 ms and the maximum was 936 ms.
- See [Phase 21 measurements](docs/phase-21.md) for an earlier 50-client run and [scaling experiments](docs/phase-13-results.md) for capacity limits. These measurements apply to the tested windows.

## AI usage log

| Work                      | AI involvement                                                                                                                                                      | Checks and limits                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Design and implementation | OpenAI Codex assisted with planning, code generation, UI revisions, backend services, tests, deployment, troubleshooting and documentation across the phased build. | Git history, test sources and phase notes record the work. This log summarizes the assistance by task.                       |
| Commentary and recaps     | Production runs SmolLM2 135M Instruct through Ollama. The worker selects from factual commentary and ranks highlights.                                              | The score commits first. Numbers come from stored deliveries. Deterministic candidates remain available if inference fails.  |
| Ask the Match             | The facts engine resolves supported questions. The model can select an answer style using verified alternatives.                                                    | Source ranges, cycle and sequence travel with the answer. Unknown questions receive a refusal. The model cannot execute SQL. |
| Moderation                | Rules run first. The configured model classifies remaining chat.                                                                                                    | Blocked and held messages stay out of public chat. Admin review covers uncertain cases.                                      |
| Voice                     | Browser speech recognition transcribes a question for review. Device speech synthesis reads the answer.                                                             | The app submits text. The browser vendor may process audio.                                                                  |

## Project history

GitHub records [this repository](https://github.com/harshit1arora/krikbuzz-live) as created on December 25, 2026 at 19:35:06 IST (14:05:06 UTC). Changing visibility does not change the creation timestamp. The [commit history](https://github.com/harshit1arora/krikbuzz-live/commits/main/) preserves the original timeline.

For the walkthrough, trace a [committed ball, a reconnect and an Ask request](ARCHITECTURE.md). Review the implementation and AI assistance before making any personal authorship declaration.
