# Phase 6 · Live delivery and recovery

Open the [system dashboard](http://127.0.0.1:4380/#status) and watch the Demo stream row. Its sequence is driven by the socket. The 10-second refresh applies to the infrastructure checks. Reload or close and reopen the tab to resume. The separate graphical match centre is scheduled for Phase 7.

## Protocol

The development endpoint is `ws://127.0.0.1:4380/ws?matchId=demo&since=41`. Use wss behind a TLS gateway. The only rooms in this phase are demo and practice. The gateway forwards HTTP upgrades, disables buffering on /ws and keeps its idle timeout above the heartbeat interval. Vite proxies the same path during development.

- Watching is public. First-party clients omit credentials. For compatibility, the server checks a supplied token against the signing key and active session. Avoid putting bearer tokens in URLs. Nginx access logging is disabled for the socket location. No subscription grants permission to write.
- Omit since to start at the current score. Use an exclusive nonnegative since value when resuming. hello identifies the match, serving node, UTC server time, current cycle, score state and lastSeq boundary.
- Each ball contains the same JSON fields as the REST history. Sequence numbers belong to the match and never reset between cycles. The server announces a cycle change when the previous cycle is known. The ball's own cycle is definitive. Only ball frames advance the cursor.
- When the cursor is ahead, a stored range is unavailable, or the backlog exceeds 2,000 balls, the server sends resync_required and closes with 4009. For a large gap the browser pages /api/matches/{id}/balls with since and a fixed through boundary. It resumes from that head. An invalid cached baseline is replaced by a fresh hello.
- Invalid cursor, invalid supplied token, unapproved browser origin and unknown match close with 4400, 4401, 4403 and 4404 respectively. Only heartbeat messages are accepted from clients. Use HTTPS for authenticated writes.
- The server sends protocol pings every 20 seconds and checks for silence at 45 seconds. The browser also issues JSON pings so a half-open connection can be detected from JavaScript. A slow consumer pauses above 256 KiB of buffered output and is disconnected after five seconds of continuous pressure or above 1 MiB. Reconnect to replay.

## Delivery design

1. The scoring transaction inserts the ball and its outbox row together. API nodes compete for committed ball rows using FOR UPDATE SKIP LOCKED. Every 100 ms they relay pending rows in batches of up to 128. Only a wakeup is published to match:{id}. Repeating a wakeup is harmless.
2. Both replicas subscribe. Each rereads ordered records through the committed head. Redis does not store the authoritative score. Every 500 ms a database check also repairs missed signals. During Redis downtime committed deliveries continue through this check. Unpublished work remains durable.
3. A room retains up to 500 serialized frames. A joining viewer enters the room before its head is read. Concurrent joins share in-flight queries. After hello a single sender owns that viewer’s cursor. It drains history then any advance in the head, using indexed SQL pages for older records. This avoids a growing per-viewer queue.
4. The browser serializes incoming messages, skips duplicates, repairs missing sequences over REST and persists one object containing sequence, cycle and score per match. Reconnect delays grow from 0.5 to 10 seconds with jitter. Returning to a visible tab or coming online prompts an immediate retry.
5. Admin GET /api/debug/stats includes the local socket count and per-room head, frame count, replay count, resyncs, signals, cached records and last-ball age. Counters are per process and reset on restart.

## Reproduce the checks

Start the stack using the root README. Use the local development database and queue. From the project root, run the usual npm run check, npm run test:integration and npm run smoke commands. The isolated outage test creates private temporary tables and a disconnected Redis client. It checks committed deliveries and a rollback without stopping any shared service.

Run the reconnect scenario through Nginx from the host.

```sh
node tests/reconnect.mjs
```

For the 50-viewer test, run from PowerShell. The command feeds the script to a Node process inside the Docker network. Every connection still goes through the web gateway. Running the client alongside PostgreSQL avoids host versus Docker VM time drift.

```powershell
Get-Content -Raw tests/load.mjs | docker compose exec -T -e BASE_URL=http://web api node --input-type=module - 50 300 --balanced
```

For a shell supporting input redirection, use the equivalent command below.

```sh
docker compose exec -T -e BASE_URL=http://web api node --input-type=module - 50 300 --balanced < tests/load.mjs
```

The arguments are viewers and seconds. The balanced option selects half the viewers from each of two nodes before the measurement window. The shorter CI test uses 50 viewers for 12 seconds. Without the optional flag, the gateway controls distribution. Direct host testing with node tests/load.mjs 50 300 requires synchronized clocks. Negative samples fail the run and must not be counted.

The load script uses fixed start and end database heads and checks every intervening delivery for every connected viewer. It rejects disconnects, gaps, duplicates, missing deliveries, stalls and latencies of one second or more. Latency starts at the database delivery timestamp, which includes transaction time, and ends on receipt before JSON decoding. This measures local transport and server work. It excludes screen rendering and mobile-network latency.

## Limits

Only delivery history is recoverable in this phase. Chat, prediction settlement and AI commentary events belong to their feature phases. Outbox entries for completed overs and innings remain pending for later consumers. No automatic history deletion is enabled. The room cache is a count limit, not a byte limit. The current score includes full player statistics, so actual frame sizes exceed the earlier 600-byte planning assumption. Measure bandwidth before extrapolating to large audiences. This setup is a local development stack with HTTP and WS. Public TLS deployment and production-scale capacity testing remain separate work.
