# Phase 8 — Over predictions

Open [the live demo](http://127.0.0.1:4380/). Under the score, choose **0–5**, **6–10** or **11+** for the next over. Sign in if prompted and then press **Lock pick**. A selection is saved for this tab during sign-in. A submitted pick cannot be changed. A missed deadline requires a fresh selection.

## How scoring works

| Outcome          | Points |
| ---------------- | -----: |
| Exact range      |     10 |
| Adjacent range   |      3 |
| Opposite extreme |      0 |

A pick of 6–10 earns 3 for 12 runs. All extras count. The first recorded delivery locks the over, even if it is a wide. The countdown estimates the deadline from the simulator cadence and can change after illegal deliveries. Overs 2 through 5 are eligible in each innings once the previous over begins. An early finish scores a partial over and voids any unplayed over.

Open **Leaderboard** or the rank button to see the top 20 and your picks. Equal totals share a rank. First correct result time and user ID determine order within ties. Each new simulation cycle starts fresh.

## API and consistency

- POST `/api/matches/:id/predictions` accepts a bearer token and a JSON body with cycle, innings, over and bucket. The client sends cycle to prevent stale submissions. The server derives the fan ID from the session. Duplicate or closed picks return HTTP 409.
- GET `/api/matches/:id/leaderboard` returns the current cycle, public entries, estimated window and server time. Authenticated callers also receive their rank and picks in the same snapshot.
- GET `/api/matches/:id/predictions/me` requires a bearer token. Results are limited to the signed-in fan and current cycle.

The delivery writer and prediction route lock the same match row. PostgreSQL enforces uniqueness. The closing delivery updates unscored, non-void picks in its transaction. The existing reset logic voids pending picks. The public socket emits prediction_open, prediction_locked, prediction_scored and leaderboard updates. The browser refreshes authoritative state on over changes, extra deliveries, reconnect and periodic reconciliation.

This local version computes ranks from PostgreSQL. Redis distributes match changes. A separate sorted-set ranking cache and high-concurrency load testing remain scaling work. Public leaderboards show profile names.

## Verification

Run `npm run check` and `npm run test:integration` with the local services available. The game test uses two local HTTP servers with test identities and a dedicated match ID. It checks concurrent submissions, the delivery cutoff, range boundaries, scoring across 20 overs and public/private views. The fixture removes its own rows afterward.
