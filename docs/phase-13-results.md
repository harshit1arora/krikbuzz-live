# Phase 13 · Capacity and recovery

**The 2,000-viewer gate remains open.** The largest passing mixed sample was 500 viewers for 90 seconds on one Docker Desktop host. Use this as a regression benchmark only. No production sizing or release approval follows from these measurements.

## Recorded runs

All latency values are milliseconds. The [run data](phase-13-data.json) includes timestamps, sequence bounds, HTTP statuses, worker counts and process samples. Each fault row covers an entire 45-second observation window including the disruption.

| Scenario                                  | Viewers | Seconds | Live p50 / p95 / p99 / max | Replay p99 | Received / expected |
| ----------------------------------------- | ------: | ------: | -------------------------- | ---------: | ------------------: |
| Mixed                                     |   2,000 |      45 | 263 / 2648 / 3154 / 3537   |      16427 |       30000 / 30000 |
| Mixed                                     |     500 |      90 | 98 / 218 / 324 / 391       |       1824 |       15000 / 15000 |
| Leader killed, original proxy             |      40 |      45 | 55 / 230 / 245 / 247       |      30336 |           590 / 600 |
| Redis stopped for 14 seconds plus restart |      40 |      45 | 128 / 319 / 348 / 362      |          — |           600 / 600 |
| Commentary endpoint unavailable           |      40 |      45 | 99 / 1040 / 2438 / 2471    |          — |           600 / 600 |
| Leader killed, revised proxy              |      40 |      45 | 81 / 131 / 156 / 170       |          — |           600 / 600 |

The first leader test moved the advisory lock to the other API. The longest interval between commits was 5.830 seconds. Only 20 of 22 affected clients completed a second handshake by the drain deadline. PostgreSQL retained every sequence. The ten missing observations were client deliveries. Proxy logs showed upstream connection errors and aborted health checks. The updated Nginx pool shares upstream failure state and limits each connection attempt to one second with at most two attempts. Retries apply before WebSocket upgrade. Clients still need their cursor after a disconnect.

After the change all 20 affected clients rejoined before the next delivery. The interval from sequence 205 to 206 was 4.672 seconds, within the ten-second recovery target at this load. A single repeat cannot establish reliability at higher concurrency. During the separate model outage the worker targeted its own unavailable loopback endpoint. Every delivery from 166 through 180 had commentary when checked. The latency spike in that window warrants a repeat on isolated hardware before assigning a cause.

## Measurement and limits

- Two Node APIs, Nginx, PostgreSQL 16, Redis 7, commentary worker and four client threads shared the Docker VM alongside the existing development stack. All clients watched the demo match through Nginx. No TLS, WAN or browser rendering costs were included.
- The insert trigger records an immutable row in the delivery transaction. PostgreSQL commit timestamps and client receipt use the same VM clock. The client timestamps before JSON parsing, tracks monotonic sequence numbers and distinguishes replay by the handshake head. Count every committed sequence after the starting head through the ending head once per viewer, allowing five seconds to drain. Percentiles use nearest rank. Replay includes intentional offline time.
- One synthetic fan signs up, sends two concurrent logins each minute, posts chat and reads the leaderboard every ten seconds, and races two picks per observed window. The two mixed runs saw seven successful picks and seven conflicts combined. This exercises duplicate submissions only. Award settlement and late-pick contention at scale remain unverified.
- Every minute starting at second eight, 20% disconnect together for 3.5 seconds before attempting replay. The 2,000 run recorded 164 unplanned socket closes including failed handshakes. All 400 planned reconnects eventually completed. At 500 both bursts recovered without extra closes.
- Five-second API samples showed worst event-loop stalls of 1,762 and 2,008 ms at 2,000, versus 517 and 498 ms at 500. RSS at 500 ranged from 120 to 121 MiB per API. These short samples cannot exclude slow growth. Shared CPU and generator contention prevent attributing all delays to one service. Profile handshake work and replay reads with a separate generator before increasing concurrency.
- The 500 run delivered 35,670,000 ball payload bytes across 15,000 receipts, averaging 2,378 bytes. At one ball per three seconds this projects to 1.427 GB/hour for 500 and 285.36 GB/hour for 100,000. Multiply by the provider's per-GB price and add compute, storage, cache, backup, monitoring, TLS, commentary, chat and reconnect costs. No paid infrastructure was provisioned.

## Reproduce in a disposable lab

Run from the project root with Docker Compose supporting `!reset` and the local app images built. The lab has private volumes, an internal network and no published ports. Leave the development stack alone. The worker defaults to deterministic commentary. Use PowerShell 7.

```powershell
$lab = @('compose','-p','kb-phase13-lab','-f','compose.yaml','-f','compose.scale.yaml')
docker @lab up -d --wait --no-build
Get-Content -Raw tests/scale/clock.sql | docker @lab exec -T db psql -v ON_ERROR_STOP=1 -U krikbuzz
Start-Sleep -Seconds 8
docker @lab run --rm --no-deps -T load tests/scale/run.mjs 500 90 mixed
docker @lab run --rm --no-deps -T load tests/scale/run.mjs 2000 45 mixed
docker @lab logs --no-color api api2 | Select-String '"kind":"sample"'
pwsh -File tests/scale/fault.ps1 leader
pwsh -File tests/scale/fault.ps1 redis
pwsh -File tests/scale/fault.ps1 provider
```

The original mixed, Redis, provider and first leader runs used the Phase 12 proxy. The lab now mounts the revised configuration. Allow the services to regain health between tests. The observer reports socket closes separately from sequence loss. Inspect counts, replay and maximum commit interval even when the process exits successfully. Save results before removing only the disposable project with `docker @lab down --volumes`.

## Remaining roadmap gates

1. Repeat the 2,000 preflight after isolating generator resources. Once live p99 is below one second with complete delivery, use `2000 1800 mixed` and inspect RSS trends for 30 minutes.
2. At 10,000, measure CPU, loop delay, database waits and egress per replica with 30% headroom. The local driver caps each run at 2,000.
3. At 50,000, coordinate 10,000 reconnects and concurrent prediction writers across hosts. Audit locks, late picks and award uniqueness.
4. At 100,000, use synchronized distributed generators, separate steady and failure windows, confirm leader recovery within ten seconds and reconcile billing. No higher tier was run after the first gate failed.
