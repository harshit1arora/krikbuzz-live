# Phase 19 · Local match intelligence

## Run locally

Install Ollama, run `ollama pull qwen2.5:0.5b-instruct` and check that Docker Desktop can reach the host's Ollama service. From the project root run `docker compose -f compose.yaml -f compose.ai.yaml up --build -d --wait`. Use the same pair of files on subsequent starts. Open [the match](http://127.0.0.1:4380/#match). For a separate trusted inference machine set KB_DEDICATED_AI to its private Ollama base URL. This endpoint receives rule-cleared chat, supported questions and cricket facts. Keep it private. The Phase 18 realtime overlay is a separate configuration for running without a local model.

## What the model does

- Every delivery queues a commentary job. The model chooses the emphasis from the delivery outcome. The renderer fills in the players, runs, score or chase from stored facts. Only verified lines of up to 25 words can be persisted. The worker requests one output token per job and reuses a short prompt prefix. A timeout, invalid response or open circuit falls back to factual text.
- Ask the Match checks the question against supported statistics before calling the model. For a supported question the model chooses between a direct answer and one with scorecard context. All numbers and citation ranges come from the same cycle and sequence snapshot. Unsupported requests return a refusal. Redis caches by normalized question, match, cycle and head for 60 seconds.
- Chat runs hard rules first. Rule-cleared text goes to the local abuse classifier. A model block or hold produces HTTP 422. An unavailable configured model holds the message for review. This small model can misclassify banter and subtle abuse. Keep human review available.
- At innings close, the worker assembles a final score, leading batter information and the most productive over. The model chooses the lead highlight and all three retain their source ranges. On retries the broadcast uses the saved recap.

The model returns a validated choice, never free-form statistics. A successful decision emits an AI result log with feature and model=true. A fallback emits model=false. No model call runs in the score transaction or WebSocket publisher. Commentary can arrive after the ball. A cold start or heavy concurrent use can still contend for host resources.

## Verification

Run `node_modules/.bin/vitest.cmd run tests/unit --maxWorkers=1 --minWorkers=1` on Windows. Set TEST_OLLAMA=true to include the live local model test. Run `./tests/ai-load.ps1 -Seconds 120` from PowerShell with the AI stack active. This runs the existing balanced WebSocket test through Nginx on Docker's clock, checks worker logs for each measured sequence and verifies stored commentary. A missing receipt, sequence gap, latency at or above one second, or missing model coverage fails the run. Summary counts depend on whether an innings ends in the window. Use the mixed mode below to include Ask and moderation.

## Evidence

On this Windows Docker Desktop machine, with Ollama running the 0.5B Qwen model, the model runner normally starts at AboveNormal priority. Use `./tests/ai-isolated.ps1 -Mixed` for the measured setup. It reads the default local Ollama model manifest, identifies the matching warm runner, temporarily limits it to one logical CPU at BelowNormal priority, and restores the old settings in a finally block. For an interactive demo use `./tests/ai-isolated.ps1 -Demo` and press Enter to restore. This affects any other requests sharing the same model process. If the runner restarts, rerun the wrapper. For deployment use a separate inference host and repeat the load test against the public gateway.

The mixed probe uses the application functions inside the API container against the live database and Ollama. It sends no messages to fans. It tests one Ask request and two moderation decisions, not 50 simultaneous chatters. The clients use actual WebSockets through Nginx with 25 connections per API replica. Each run lasts 120 seconds. Timing starts at the original PostgreSQL ball timestamp and ends in the client callback. The deadline applies to ball delivery. Background text may arrive later.

| Run                        | Sequences | Model lines | Median ms | p99 ms | Max ms | Outcome            |
| -------------------------- | --------- | ----------: | --------: | -----: | -----: | ------------------ |
| Original prompts           | 4162–4201 |       39/40 |       123 |   2588 |   2919 | Late, one fallback |
| Short prompts              | 4363–4402 |       40/40 |        33 |   2441 |   2492 | Late               |
| Idle priority              | 4415–4454 |       40/40 |        31 |   1068 |   1613 | Late               |
| Idle, pinned               | 4472–4511 |       40/40 |        27 |    123 |    141 | Passed, two recaps |
| Idle, pinned, mixed        | 4533–4572 |       40/40 |        37 |    315 |    369 | Ask probe failed   |
| BelowNormal, pinned, mixed | 4591–4630 |       40/40 |        24 |    236 |    285 | Passed, one recap  |

The last run verified a cited top scorer at sequence 4594, allowed a cheer, blocked an insult and saved 40 commentary lines. All 2,000 expected receipts arrived. The reconnect burst subsequently verified 500 replayed lines across 50 clients and live sequence 4647. Smoke and reconnect checks, type checking, lint, 92 offline tests and a separate local model test passed. These measurements cover the local demo only. The default unconstrained host missed the deadline, so avoid promising a public latency guarantee from these runs.
