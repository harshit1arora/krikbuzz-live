# Phase 20 · Release evidence

> Historical report. [Phase 21](phase-21.md) supersedes the database claim, model hosting and deployment instructions below.

[Public match centre](https://krikbuzz-live-7mjd.onrender.com/#match) · [Private repository](https://github.com/harshit1arora/krikbuzz-live)

## Deployment boundaries

The card-free deployment is a public evaluation build. Render's Singapore free service runs Nginx, two API processes, Redis and the insights worker. PostgreSQL lives on Neon in Singapore. The unpooled TLS connection is essential because the simulator uses a session advisory lock. Redis is ephemeral here. Accounts, balls, chat, predictions, summaries and the outbox persist in PostgreSQL across Render deploys. Restarting the free instance resets in-memory rate limits and cache state. The two API processes share a host and a failure domain.

The remote Qwen worker on a separate Railway trial VM connects out via WSS. Only an authenticated runner can receive model tasks. The private model service and PostgreSQL credentials are never sent to browsers. Model prompts include the delivery class, grounded answer candidates, rule-cleared chat or cited summary candidates. Only an allowed index can select text. There is no unrestricted generation of scores. If inference drops out, known facts still render, unsupported questions are refused and review-dependent messages are held. Model fallback is logged and does not count toward AI coverage.

A free service can sleep. [Render's free limits](https://render.com/docs/free) include 750 instance hours shared across the workspace. The model trial clock is independent of Render. [Railway's temporary VM terms](https://docs.railway.com/pricing/free-plan) give the unclaimed VM one hour of build time. The unclaimed [Neon database](https://neon.com/claimable-neon) expires at 2026-12-28 14:12 UTC or can hit 100 MB storage or 1 GB transfer limits sooner. Treat this deployment as disposable until the database is claimed and stable AI capacity is attached. Do not use personal data for testing.

## Reproduction

The live service was created from the private repository with `infrastructure/Render.Dockerfile`, health path `/api/ready`, Singapore, free plan, manual deploys. The three-resource render.yaml is an alternative for a workspace with capacity. Its plan did not apply. The actual single-slot deployment requires DATABASE_URL, JWT_SECRET and KB_WORKER_SECRET in Render's secret settings. Supply the matching KB_WORKER_SECRET and the HTTPS KB_APP origin to the isolated model runner. Use Node 22.11 or newer and `node infrastructure/ai-runner.mjs` with a private Ollama service available at http://model:11434 running qwen2.5:0.5b-instruct. Run only one authenticated runner at a time. The key and database files are excluded from the repository and archive.

From the checkout with Node dependencies installed, run the following in PowerShell. The benchmark uses the original PostgreSQL timestamp and the receiving machine's wall clock. Synchronize both clocks. No offset is subtracted.

```powershell
$env:BASE_URL='https://krikbuzz-live-7mjd.onrender.com'
node tests/release.mjs
node tests/smoke.mjs
node tests/replay-burst.mjs
node tests/load.mjs 50 120 --balanced
```

The load script checks the opening and closing database heads, checks sequence continuity for every socket, rejects gaps and disconnects, and requires a maximum below 1,000 ms. Cross-check each sequence in the log stream for feature commentary with model true. Fifty sockets from one network do not establish worldwide latency.

## Results from December 25, 2026

Each sample lasted 120 seconds, with 25 clients per API process. All listed runs received every expected ball. Timing is in milliseconds. Windows refers to the user's computer. The cloud load generator ran on the Railway VM, separate from Render. Both used the same public HTTPS/WSS service and the same test script.

| Build and network                   |   Sequences |  Receipts |  Median |     p99 | Maximum | Model lines | Model recaps |
| ----------------------------------- | ----------: | --------: | ------: | ------: | ------: | ----------: | -----------: |
| Restricted Railway preview, Windows |       30–69 |     2,000 |     422 |   1,213 |   1,433 |       40/40 |            2 |
| Render 0968496, Windows             |      86–125 |     2,000 |     423 |     556 |     732 |       32/40 |            1 |
| Render 0968496, Windows             |     154–193 |     2,000 |     424 |     705 |   1,038 |       40/40 |            2 |
| Render 0968496, cloud               |     208–247 |     2,000 |      39 |      61 |     341 |       40/40 |            2 |
| **Render f3968fa, cloud**           | **329–368** | **2,000** |  **44** | **106** | **134** |   **40/40** |        **2** |
| **Render f3968fa, Windows**         | **372–412** | **2,050** | **449** | **912** | **929** |   **41/41** |        **1** |

The two final tests were sequential. The maximum varied across networks and one earlier public sample failed. The final patch addresses socket rejection frames, so the timing improvement cannot be attributed to that change alone. During the first public run the model VM slept and the verified factual fallback supplied eight lines. [Per-sequence inference log extracts](phase-20-evidence.json) contain no user data or credentials.

Public gateway tests validated same-origin HTTPS assets, WSS, health, readiness, signup, login, fan rejection from simulate and grounded/refused Ask. A synthetic fan account was used for authentication. The public top-scorer response at seq 152 identified S. Yadav on 12 runs. Test chat was restricted to isolated tests. The deployment replay suite checked 521 replayed deliveries including 500 stored commentary comparisons across 50 clients, with live fan-out resuming on seq 314–315. Run `node tests/reconnect.mjs --gateway` for a managed proxy which may discard close control frames. Invalid match, session and cursor must produce the exact rejection code via a data frame or socket close. Direct-server tests still require WebSocket close codes.

Local verification passed `npm run check` and all nine integration suites. The final gateway revision was tested against the public service. The separate local compose preview retains its earlier image until rebuilt.

## Estimated marks

This is a self-assessment against the supplied checklist. The evaluator may assign different partial credit. A strict pass/fail latency gate remains at risk.

| Criterion             |   Estimate | Evidence and limits                                                                                                                                                                                                                                                                                |
| --------------------- | ---------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 Auth and roles     |       9/10 | Public signup 201, login 200 and fan simulate 403. Database-backed revocation and refresh rotation tested across replicas. The one-slot gateway can group multiple fans under the same auth IP limit.                                                                                              |
| M2 Live feed          |      12/12 | PostgreSQL sequence constraints, legal-ball scoring, extras, wickets, chase and loop boundaries tested. Sampled 100 seeded match reproductions, 20 analytics reconciliations and REST vs socket replay.                                                                                            |
| M3 Realtime           |      17/20 | Two API processes, Redis, commit wakeup and polling recovery. The public replay burst resumed correctly. A network sample exceeded 1 s. Dedicated multi-host API failover remains unproven.                                                                                                        |
| M4 Predictions        |      15/15 | Two servers raced over starts across at least 20 predicted overs. Locking, duplicate rejection, 0–5/6–10/11+ cutoffs, 10/3/0 points and leaderboard updates covered.                                                                                                                               |
| M5 Fan chat           |       8/10 | Database-backed, room-scoped delivery, 5 messages per 10 s, 422, moderator actions and rate limit tests. Local model classified a cheer and an insult. No extensive multilingual accuracy study. Public fans were not sent test chat.                                                              |
| M6 AI                 |      13/18 | Model selects fact-checked commentary, answer context and the lead among three sourced highlights. Supported public Ask returned a cited leader, unsupported Ask refused. Fixed query grammar limits paraphrases. The separate model host is temporary and missed calls during restarts and sleep. |
| M7 Engineering and UX |      13/15 | 97 unit/contract and 11 integration tests passed, one optional Ollama test excluded. Responsive layouts, live regions and reduced-motion styles reviewed in source. No full production assistive-technology audit. GitHub Actions was blocked before execution by account billing settings.        |
| **Core**              | **87/100** | **Estimate for the tested build while inference is available.**                                                                                                                                                                                                                                    |
| Bonus                 |   **0/30** | No verified wicket push, offline scorecard PWA or voice Ask.                                                                                                                                                                                                                                       |

G1 uses Redis fan-out between distinct API processes, verified via two node IDs. G2 delivers three source-backed highlights ranked by the model. Neither is counted as bonus points.

## Walkthrough

- A fan reconnects with the last contiguous sequence. The room takes a high-water mark, replays the missing range and drains concurrent commits in order. A cursor outside the replay window triggers explicit resynchronization through HTTP. The client ignores duplicates and repairs gaps before rendering later balls.
- The statistics engine scopes the question to a cycle, innings and last sequence. It computes answers and citations from saved deliveries. The model can choose a verified response by index. Invalid or late choices cannot add a score. Unknown questions get a refusal.
- At 100,000 fans, the free gateway and single host would run out of socket, memory and egress capacity long before the required audience. Reconnect bursts add database pressure, and one small model cannot review a flood of chats. The earlier 2,000-client stress sample already missed deadlines. Split gateways across hosts, cache replay ranges, bound slow consumers, add independent inference capacity and test regional fan-out with synchronized load generators. Monitor maximum delivery time and missed sequences alongside p99.

## Restore the model independently

The first dedicated worker is a short-lived VM. On an available Docker host use the private repository and `compose.inference.yaml`. Set KB_APP to the public HTTPS origin without a fragment. Set KB_WORKER_SECRET to the same runner-only value as the Render web service. Keep the env file outside the source tree. The runner needs no database password or JWT secret. Only one runner is admitted at a time. Stop the old worker before replacing it.

```sh
docker compose --env-file /secure/krikbuzz-runner.env -f compose.inference.yaml up -d
```

Confirm connection and per-sequence model=true in Render logs. Readiness checks verify the database, Redis and queue heartbeat independently of AI. A sleeping model or cold restart can produce fallback commentary even when readiness is green. In particular the first deployment handover temporarily opened the commentary circuit breaker. Keep fallback counts visible during demos.

## Operational priorities

1. Claim the database on the free plan. Verify the state with `neon claim status` from the provisioning directory. The code for owner sign-in expires in 15 minutes. Generate another with `neon claim accept --no-open` if needed. Keep the URL and code private. Monitor storage, network, compute and connection quotas. Back up before the project expires.
2. Keep a separate, persistent runner online. The current temporary VM can sleep and has a build deadline of 2026-12-25 14:57 UTC. The standalone manifest is for a replacement host. It does not provision capacity.
3. Repeat public tests after any deployment and after a cold start. Use separate origin networks. Check the offline-to-online handover, authentication limits behind the proxy, backup restore, moderation false positives and browser screen-reader flows before expanding access. The public URL is not a production uptime or latency guarantee.
