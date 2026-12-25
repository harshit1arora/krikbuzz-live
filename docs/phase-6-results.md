# Phase 6 verification report

The five-minute local acceptance test passed. The short 2,000-viewer tests delivered every expected sequence but exceeded the one-second threshold. No sustained 2,000-viewer capacity claim is warranted.

## Local delivery measurements

All rows used the same two API replicas and Nginx gateway. Timings in milliseconds measure the interval from the PostgreSQL delivery timestamp to the client message callback. Only live frames inside the measured sequence boundaries count. Each row checked consecutive sequence numbers and reported zero missing or repeated deliveries.

| Viewers by node | Client processes | Seconds | Sequence range | Updates | Median |   p99 | Maximum | Under 1 s for every update |
| --------------- | ---------------: | ------: | -------------- | ------: | -----: | ----: | ------: | -------------------------- |
| 25 + 25         |                1 |     300 | 268–367        |   5,000 |     59 |   198 |     356 | Yes                        |
| 1,000 + 1,000   |                1 |      15 | 375–379        |  10,000 |    530 | 2,254 |   2,273 | No                         |
| 1,000 + 1,000   |                4 |      30 | 407–417        |  22,000 |    372 | 3,843 |   4,966 | No                         |
| 999 + 1,001     |                4 |      30 | 435–444        |  20,000 |    298 | 1,459 |   1,587 | No                         |
| 25 + 25         |                1 |      12 | 450–453        |     200 |     70 |    91 |      91 | Yes                        |

The first Windows-host trials reported negative samples and were discarded. The measured runs used the Docker clock for both the database and the load clients. The 30-second runs used a separate disposable container with four groups of 500 sockets and common start and end sequence boundaries. The second four-process run had no competing build or lint job. All services shared the local Docker VM.

A database connection timeout for the practice simulator and a delayed outbox update were observed around the first four-process run. Their contribution to individual fan latency is unknown. For Phase 13, measure per-stage timings and event-loop delay, separate load generation from the service hosts, test a compact wire score, and repeat a 30-minute mixed workload. Keep the one-second threshold unchanged.

## Recovery and checks

- The reconnect script disconnected after 239, matched 240 and 241 against REST, then received live ball 242.
- Chrome reconnected with since=248 at a 390-pixel viewport. The saved score advanced in order through 249 and 250.
- The Redis-disconnected integration test observed only committed events. Additional tests covered a concurrent SQL replay, a cycle boundary, stale cursors, gaps, duplicate suppression and backpressure.
- 20 unit and contract tests and 7 integration tests passed. Formatting, lint, strict TypeScript, the production build and the gateway smoke check passed locally. The GitHub workflow was updated but was not run remotely.

## Repeating the higher-load tests

See the [realtime guide](phase-6.md) for prerequisites. Run on an isolated development stack. The commands exit with an error if a sample exceeds the threshold. No production traffic is required.

```powershell
Get-Content -Raw tests/load.mjs | docker compose exec -T -e BASE_URL=http://web api node --input-type=module - 2000 15
docker compose run --rm --no-deps -T -e BASE_URL=http://web -v ./tests:/app/tests:ro api node tests/distributed.mjs 30
```
