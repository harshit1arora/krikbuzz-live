# Phase 18 · Live delivery and commentary replay

The two API processes share PostgreSQL and Redis. The elected simulator signals its own room and publishes a Redis wakeup after commit. A signal received during a head query schedules a follow-up read. Redis messages never replace the authoritative sequence. The transactional outbox retries every 250 ms and each room polls every 500 ms. Health probes use a small HTTP request via Bash instead of launching a new Node runtime for every probe.

A commentary event updates the serialized room frame and goes to peers that have passed that sequence. Pending frames are enriched before sending. A replay that encounters missing text rechecks up to 64 stored deliveries with shared in-flight reads. New deliveries can still arrive before commentary. The client renders a factual description while waiting for enrichment.

The local model is limited to one active request and one inference thread. The worker waits five seconds after a generation before admitting another. Calls taking at least 1.2 seconds trigger a 30-second cooldown. During these intervals the worker writes the first validated line without waiting for inference. No scoring or prediction rules changed.

## Evidence

One host running Docker Desktop, Nginx, two API replicas, worker, PostgreSQL and Redis. Fifty WebSocket clients split 25/25. Latency starts at the unmodified PostgreSQL ball timestamp (transaction start) and ends at the client message callback. Each socket checks consecutive sequence numbers. The test requires every viewer to have every sequence in the measured window, rejects unexpected disconnects and fails on any latency of 1,000 ms or more.

| Configuration                      | Seconds | Sequences | Receipts | Median ms | p99 ms | Max ms |
| ---------------------------------- | ------: | --------- | -------: | --------: | -----: | -----: |
| Immediate wakeups, original worker |      90 | 3611–3641 |     1550 |       151 |   2779 |   2829 |
| Immediate wakeups, original worker |     120 | 3679–3719 |     2050 |       140 |   1583 |   1606 |
| Factual fallback only              |     120 | 3759–3798 |     2000 |        44 |    310 |    436 |
| Paced local model                  |     120 | 3838–3877 |     2000 |        43 |   3255 |   3388 |
| Realtime overlay, factual fallback |     180 | 3901–3960 |     3000 |        37 |    208 |    250 |

The single reconnect test matched HTTP history from cursor 3602 through 3605 and resumed at 3606. In the concurrent test all 50 clients replayed sequences 3597–3606, matched all 450 previously populated commentary copies, then received 3607. The test allows a previously empty line to be populated between HTTP and replay. It does not allow a populated line to disappear.

The realtime configuration also passed strict HTTP replay from 3895 through 3897 and switched to live at 3898. In a separate 50-client burst, the fixed HTTP snapshot covered 10 balls per viewer. An additional ball committed before the reconnect handshakes. Each client received 11 replays, then live sequence 3900. All 500 stored text comparisons passed.

## Reproduce locally

The default Compose file still allows local inference. To isolate live delivery, use the additional file on every start. This is the configuration left running after the rehearsal. It uses deterministic commentary unless KB_DEDICATED_AI points to an operator-provided compatible endpoint. No remote endpoint was configured or tested. A normal start without the overlay can re-enable local inference and its measured latency risk.

```powershell
docker compose -f compose.yaml -f compose.realtime.yaml up --build -d --wait
```

Run after the demo has at least ten balls. Keep client and database clocks synchronized. The following PowerShell commands run the clients on the Docker clock via the web gateway.

```powershell
node tests/reconnect.mjs
Get-Content -Raw tests/replay-burst.mjs | docker compose exec -T -e BASE_URL=http://web api node --input-type=module -
Get-Content -Raw tests/load.mjs | docker compose exec -T -e BASE_URL=http://web api node --input-type=module - 50 180 --balanced
```

This is a local measurement. Repeat on the public URL with separate client hosts and synchronized clocks before claiming public performance. Model latency and machine contention can change the tail of the distribution.
