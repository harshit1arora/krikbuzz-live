# Krikbuzz Live architecture

[Setup and API contract](README.md) · [Schema](packages/database/src/schema.ts) · [Production entry point](infrastructure/render-start.sh)

## Request and event flow

The public deployment runs two API processes, Redis, a worker and Ollama on one Render web service. Neon PostgreSQL persists the match history. The local Compose stack runs its own PostgreSQL container and can use an external Ollama process.

```mermaid
flowchart TB
    Fan["React PWA · browser"] -->|HTTPS and WSS| Edge["Nginx"]
    Fan --- Cache["IndexedDB · local score and recent balls"]
    subgraph Host["Render web service"]
      Edge -->|HTTP or WebSocket| A["Fastify A · match rooms"]
      Edge -->|HTTP or WebSocket| B["Fastify B · match rooms"]
      A <-->|Wakeups and limits| R["Redis · pub/sub and BullMQ"]
      B <-->|Wakeups and limits| R
      R <--> W["Worker · commentary, recaps, push"]
      W -->|Rank verified choices| M["Ollama · SmolLM2"]
      A -->|Ask and moderation| M
      B -->|Ask and moderation| M
    end
    A <-->|Transactions and replay| DB[("Neon PostgreSQL")]
    B <-->|Transactions and replay| DB
    W <-->|Read outbox and store results| DB
    W -->|Encrypted Web Push| Push["Browser push service"]
    Push --> SW["Service worker"]
    SW -->|Open match| Fan
```

Each API runs a simulator candidate for each match. One candidate holds a session-level PostgreSQL advisory lock. A generation counter prevents a stale leader from writing. Keep the database connection direct because transaction pooling cannot preserve that session lock. See [scheduler](apps/server/src/cricket/scheduler.ts) and [store](apps/server/src/cricket/store.ts).

## Follow one delivery

1. The leader locks the match row, advances the engine and allocates the next integer `seq`. Every delivery increments the sequence. Wides and no-balls do not increment the legal-ball count. An over contains six legal balls.
2. One transaction writes the delivery and score snapshot, updates innings and overs, settles eligible predictions and inserts outbox work. Commit makes the delivery visible. A new simulated game increments `cycle` while the sequence continues.
3. The local room wakes after commit. Redis sends a wakeup to the other process. The outbox dispatcher checks pending ball events every 250 ms. A 500 ms reconciliation loop checks durable state if a wakeup was lost.
4. Each room reads ordered records and sends them to its own sockets. A slow peer has a separate cursor. The worker prepares commentary independently and publishes later text updates identified by sequence. A missing model response cannot roll back a ball.

See [engine](apps/server/src/cricket/engine.ts), [Redis bus](apps/server/src/realtime/bus.ts), [room](apps/server/src/realtime/room.ts) and [worker](apps/worker/src/insights.ts).

## Reconnect example

A phone has applied ball 104. The server has committed 107. The next connection can land on either API process.

```mermaid
sequenceDiagram
    participant F as Fan
    participant H as WebSocket room
    participant P as PostgreSQL
    F->>H: /ws?matchId=demo&since=104
    H->>P: Read head and missing history
    P-->>H: Head 107
    H-->>F: hello with lastSeq 107
    H-->>F: ball 105
    H-->>F: ball 106
    H-->>F: ball 107
    H-->>F: ball 108 when available
```

`since` is exclusive. Without it the server sends a snapshot at the current head. The room tracks each peer’s next sequence and keeps replay ahead of live delivery. The [client](apps/web/src/realtime.ts) skips duplicates and repairs gaps over HTTP before applying later frames.

- **Backlog over 2,000 balls** — `resync_required` and close code 4009 prompt paged HTTP catch-up. The client reconnects from its recovered head.
- **Expired history** — the worker prunes eligible simulation history older than 72 hours in production. A stale nonzero cursor can receive HTTP 410. The client refreshes its snapshot. Pruned balls cannot be reconstructed.
- **Offline** — the [service worker](apps/web/sw.js) caches static assets. [IndexedDB](apps/web/src/match/cache.ts) holds up to 200 recent deliveries per match. The last score and cursor are stored separately. Interactive actions require a connection. A wicket push can reach a closed tab’s service worker while the host is running and device permissions allow it.

## Data model

The [Drizzle schema](packages/database/src/schema.ts) and [migrations](packages/database/migrations) define the constraints. The diagram shows the main relationships. Composite keys include the match and cycle where applicable.

```mermaid
erDiagram
    users ||--o{ sessions : owns
    users ||--o{ predictions : submits
    users ||--o{ chat_messages : writes
    matches ||--o{ chat_messages : contains
    matches ||--o{ cycles : repeats
    cycles ||--o{ roster : fields
    players ||--o{ roster : joins
    cycles ||--o{ innings : contains
    innings ||--o{ overs : contains
    overs ||--o{ balls : records
    overs ||--o{ predictions : accepts
    innings ||--o| summaries : produces
    matches ||--o{ outbox : queues
    matches ||--o{ audit : tracks
```

| Records                                  | Important invariant                                                                                                                                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`, `sessions`                      | Normalized unique email, Argon2id password hash and server-assigned role. Access tokens identify a session. Refresh tokens rotate and are stored as hashes.                                                 |
| `matches`, `cycles`, `roster`, `players` | The match stores the current cycle, last sequence, generation and simulation state. A roster ties players to a cycle and batting order.                                                                     |
| `innings`, `overs`, `balls`              | A ball is unique by `(match_id, seq)`. Each row includes players, extras, wicket details, legal status, score after delivery, timestamp and optional commentary.                                            |
| `predictions`                            | `one_pick` is unique on match, cycle, innings, over and user. The [prediction route](apps/server/src/game.ts) and simulator lock the same match row. A pick requires an open over without a first sequence. |
| `chat_messages`, `audit`                 | Chat moderation controls visibility. Administrative operations leave audit records.                                                                                                                         |
| `summaries`, `outbox`                    | Innings summaries hold cited highlights. Pending work survives a process restart. Delivery guarantees differ by event type.                                                                                 |
| `push_devices`, `push_keys`              | Subscriptions and filters belong to browser profiles. The private signing key stays server-side. Treat database backups as sensitive.                                                                       |

## Ask tool reference

The brief uses the following tool names. They describe the operations inside [facts.ts](apps/server/src/facts.ts). The implementation uses one parameterized, read-only delivery query followed by deterministic branches in `ask()`. These names are a mapping for reviewers. They are not separately exposed endpoints or model-callable functions.

| Brief tool           | Implementation behavior                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `top_scorer`         | Find the highest batter total and include ties.                                                   |
| `top_wicket_taker`   | Rank bowlers with credited wickets. The response lists wicket takers in descending order.         |
| `team_score`         | Read runs, wickets and legal overs from the selected innings snapshot.                            |
| `wickets_fallen`     | Read the batting team’s wickets lost, including run-outs.                                         |
| `run_rate`           | Use the stored rate computed from legal deliveries.                                               |
| `over_runs(n)`       | Sum bat runs and extras for recorded deliveries in over `n`. Mark a partial over as in progress.  |
| `last_n_balls(k)`    | Return the last `k` recorded deliveries, including extras, in order. The supported range is 1–12. |
| `boundary_count`     | Count deliveries with four or six runs off the bat.                                               |
| `player_stats(name)` | Match a recognized player in the selected innings and report observed batting or bowling figures. |
| `refuse`             | Return `grounded: false` with no citations when the question or requested data is unsupported.    |

[Ask](apps/server/src/ask.ts) binds each question to a match, cycle and committed head. [Language handling](apps/server/src/language.ts) maps supported speech and text to the same intents. The answer cache includes language and head. The [model adapter](apps/server/src/ai.ts) can choose a verified answer or an answer with score context. The code selects the text and combines source ranges. Failure returns the deterministic answer. The client lets the reader expand those ranges.

## Trade-offs and failure modes

| Decision                                 | Benefit                                                               | Cost and response                                                                                                                                        |
| ---------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Durable ball log plus Redis wakeups      | Replay survives Redis restarts.                                       | SQL writes and reads add latency. Monitor queue depth, database connections and commit-to-client delay.                                                  |
| Lock the match to accept a prediction    | The first ball and simultaneous picks have one consistent ordering.   | A popular over can create lock contention. Measure it before partitioning writes or batching settlement.                                                 |
| Async commentary and constrained answers | Score updates avoid model latency. Match statistics remain auditable. | Commentary may lag. Questions outside supported intents are refused. Moderation still needs review.                                                      |
| Two processes on one free host           | Exercises cross-process fan-out at low cost.                          | Both processes share CPU, memory and a failure domain. Host sleep pauses simulation and alerts. Separate inference and socket nodes for production load. |
| Bounded history and short-lived alerts   | Limits free-tier storage and stale pushes.                            | Long offline gaps can require a fresh snapshot. A crash after a push claim can lose that alert.                                                          |

### What breaks first at 100,000 fans?

The current deployment has no 100,000-client certification. With one hot match, likely limits are file descriptors, per-socket memory, outbound bandwidth and slow-client buffers. A reconnect wave can then exhaust database connections. At 1 KB per ball and one ball every three seconds, 100,000 fans need about 33 MB/s before TLS, commentary and chat. This is a sizing estimate.

Scale socket gateways independently behind a load balancer. Share encoded frames per room, cap buffers, stagger retries and cache recent replay windows. Isolate inference from simulation, keep PostgreSQL as the replay authority and measure p99, maximum delay, gaps and duplicates across multiple regions. See [load test](tests/load.mjs) and [measured limits](docs/phase-13-results.md).
