# Phase 21 · Database ownership and embedded inference

[Public match centre](https://krikbuzz-live-7mjd.onrender.com/#match) · [Source repository](https://github.com/harshit1arora/krikbuzz-live)

## What changed

Neon reported project krikbuzz-live in the owner's Free organization after claim. Region is AWS Singapore. The CLI can read the project with the owner's credentials and the old claim identity was retired. The temporary credential stopped working at transfer. Render now uses a direct, certificate-verified owner connection. Session advisory locks for simulator leadership require this unpooled connection. The last observed pre-transfer sequence was 791. The service resumed on the same match, without restoring an older snapshot or resetting sequence numbers.

Two custom-format backups were restored into isolated, network-disabled PostgreSQL 18 instances. The pre-claim snapshot contained 554 balls, and the post-claim snapshot contained 795. They are local point-in-time snapshots, not scheduled backups. The private files are outside the source repository and zip. Avoid sharing them because the database contains user and session data.

Render now starts the Ollama CPU runtime on loopback with SmolLM2 135M Instruct Q4_K_M in the image. The build verifies the expected model blob is present. It uses no hosted inference key or remote runner. API processes, Redis and the insight worker share the existing free web service. The old Railway relay and associated claim credentials are no longer used. No new Render slot is needed. The older multi-service render.yaml and compose.inference.yaml are separate options. The active service uses infrastructure/Render.Dockerfile directly.

The model selects verified cricket phrasing and ranks recaps using compact score, leading batter and over statistics. Ask selects the response style after the facts engine verifies the question. For chat, rules run first. The model then classifies rule-cleared text, and invalid or unavailable classification holds it for review. The smaller model missed abuse in exploratory tests. Hard rules cover specific misses. Moderation still needs human oversight. This release no longer depends on a temporary VM, but the free host can sleep and the model shares CPU with delivery.

## Retention and replay

The deployed worker enables KB_SIM_RETENTION=72h. Other configurations keep cleanup off unless explicitly enabled. Every five minutes and at startup, a batch may remove at most 1,000 older ball records and 3,000 processed outbox events. Only demo and practice are eligible. The cleanup keeps current cycles, cycles overlapping the last 72 hours and older ranges needed for outstanding ball, commentary or summary work. Newer events, pending work, users, sessions, predictions and chat are left intact. Other historical metadata can still grow. Monitor disk and transfer use.

Initial history can begin at the oldest retained sequence. HTTP 410 tells a returning client with an expired nonzero cursor to obtain a fresh snapshot. The scoreboard's recent-history panel can take a truncated page. During ordinary catch-up the test checks every ball field. If a commentary line completes between the HTTP read and replay, it confirms the complete frame against another HTTP read.

## Verification

Release 832b0fd passed public HTTPS assets and WSS, readiness, signup and login, fan rejection for admin simulation, model-backed top-scorer lookup and refusal of unsupported questions. The reconnect check matched REST at sequences 933–936. Fifty clients across the two processes replayed 502 frames with 500 stored text comparisons. An initial rollout timed out while establishing database connections. Startup is now staggered. A run interrupted by the claim credential change was discarded. The first completed embedded-model run received all 2,000 deliveries but reached 1,158 ms. Inference was subsequently moved away from the initial fan-out window and model prompts shortened.

The tuned deployment passed the two-minute public test with 50 clients split evenly between the API processes. Sequences 965–1004 yielded 2,000 of 2,000 deliveries. Median 494 ms, p99 750 ms, maximum 966 ms. All 40 commentary selections and the recap at 982 were model-backed. [Model evidence](phase-21-evidence.json) records the sequence, feature, model flag and log timestamp in Unix milliseconds. The run measured one network, not a global service-level guarantee. The test includes the original database timestamp, so clock synchronization matters. All 98 unit and contract tests and 12 integration tests passed. The optional local Ollama test was skipped. Public Ask and inference were verified independently.

To rerun against the public service from a synchronized Windows client after npm ci:

```powershell
$env:BASE_URL='https://krikbuzz-live-7mjd.onrender.com'
node tests/smoke.mjs
node tests/reconnect.mjs --gateway
node tests/replay-burst.mjs
node tests/load.mjs 50 120 --balanced
```

## Limits

[Render Free](https://render.com/docs/free) can sleep after 15 minutes of inactivity and shares a monthly allowance with other services. Cold starts may delay initial requests. [Neon Free](https://neon.com/pricing) has monthly compute and transfer quotas and limited storage. The retention policy controls the largest history tables, not all resource consumption. Check usage before extended events. A free deployment cannot promise uninterrupted 24/7 coverage.
