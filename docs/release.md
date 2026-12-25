# Krikbuzz Live · Release and handover

## Local preview

Use Node 22 and Docker Compose with support for `!override` and `!reset`. Run `npm ci`, `npm run check`, then `npm run stack`. Open [Home](http://127.0.0.1:4380/), [Match centre](http://127.0.0.1:4380/#match) or [Operations](http://127.0.0.1:4380/#admin). The match is simulated. The admin role requires explicit setup as described in [Phase 12](phase-12.md).

## Phase 14 · HTTPS release

Keep the release project separate from development. Use a fresh database password before initializing an empty volume. Create a private environment file outside the repository with these settings.

| Variable                | Value                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------- |
| KB_HOST                 | DNS name with optional port, without scheme or trailing slash                      |
| KB_BIND                 | 127.0.0.1 by default. Set the intended server interface only after launch approval |
| KB_TLS_PORT             | 4443 locally, 443 for standard HTTPS                                               |
| KB_CERT_DIR             | Absolute directory containing only fullchain.pem and privkey.pem for the hostname  |
| KB_DB_PASSWORD          | Random 64-character hex password                                                   |
| KB_FRONTEND, KB_RUNTIME | Versioned local image tags built from a reviewed source revision                   |

The release overlay removes PostgreSQL, Redis and HTTP host ports. Nginx serves HTTPS and upgrades WSS on the same host. The APIs use a single HTTPS origin. The worker uses deterministic commentary. Keep the Compose files and Nginx configuration with each version. Renew the certificate before expiry and reload Nginx after renewal.

```sh
docker compose build api web
docker tag krikbuzz-live-node:local krikbuzz-live-node:rc14
docker tag krikbuzz-live-web:latest krikbuzz-live-web:rc14
# Set the corresponding image tags in the private file.
release() {
  docker compose --env-file "$RELEASE_ENV" -p kb-release -f compose.yaml -f compose.release.yaml "$@"
}
release config --quiet
release up --wait --no-build -d
release exec -T web nginx -t
# Export BASE_URL as the exact HTTPS origin before verification.
node tests/smoke.mjs
node tests/release.mjs
node tests/reconnect.mjs
```

### Backup and rollback

Before changing versions save both image IDs, the configuration revision and an encrypted off-host backup. Use a restricted directory and a new filename. The following POSIX shell example verifies a backup in a new scratch database on a test host. Use a distinct isolated database server for production recovery drills.

```sh
umask 077
release exec -T db pg_dump -U krikbuzz -Fc krikbuzz > "$BACKUP"
release exec -T db createdb -U krikbuzz kb_restore_check &&
release exec -T db pg_restore --exit-on-error -U krikbuzz -d kb_restore_check < "$BACKUP"
release exec -T db psql -U krikbuzz -d kb_restore_check -c 'select match_id,count(*),min(seq),max(seq),count(*)=max(seq)-min(seq)+1 as contiguous from balls group by match_id'
```

If readiness, asset loading or live replay fails, restore the previous frontend tag with `KB_FRONTEND=$PREVIOUS_WEB release up --no-build -d --no-deps --wait web`. Recheck readiness, asset hashes and a live delivery. For a backend rollback verify schema compatibility first and restore a matched API and worker release. Pause writes before switching to a recovered database. Never overwrite the active database during a rehearsal. Retain the signing volume separately or invalidate sessions at cutover.

### Launch checklist

- Verify the public hostname, certificate chain, asset responses and reconnect with a phone on cellular data. Disable networking for two deliveries, reconnect and reconcile the scorecard.
- Check guest access, both themes, account creation, session refresh, predictions, chat, Ask citations, analytics and admin authorization. Use test identities only.
- Monitor readiness, delivery age, outbox lag, socket closes, p99 and replay. Investigate a live scoring pause over six seconds. Keep public traffic gated until the [Phase 13](phase-13-results.md) capacity issues are addressed.

## Phase 15 · Responsive design and accessibility

This extension covers the new landing page, shared design system, keyboard skip link, visible focus, reduced motion and compact match navigation. The cricket mark and willow illustration are local vector assets. Stadium Night stays the default. The secondary palette uses warm ivory with burnt orange controls.

Review widths of 320, 390, 768 and 1440 pixels, keyboard tab order and zoom before broad rollout. Screen reader and physical device acceptance require separate checks.

## Local rehearsal results

- The production build and 90 unit and contract tests passed. The development stack served the updated frontend. Browser checks covered both palettes and widths of 320, 390, 768 and 1440 pixels. All six match panels opened at 320 pixels without page-level horizontal overflow. The password hint clips at the smallest width.
- A PostgreSQL custom dump restored to a separate database with 2,684 consecutive demo deliveries. The initial clean start hit a transient disconnect, so database readiness now probes TCP. One replica also hit a database timeout while two stacks shared the machine. Both recovered. Repeat the cold start on the deployment host.
- On the isolated loopback release project, HTTPS assets, same-origin WSS, signup and refresh cookie flags passed with a temporary local certificate. Switching to the previous frontend image passed the snapshot test at sequence 47. Reapplying the new image passed the assets and WSS test. This was a frontend rollback under the same TLS proxy configuration.
- **Failed reconnect assertion.** At sequence 33 the WebSocket replay returned null commentary while HTTP returned a populated line. The delivery facts matched. Investigate the room's cached frame after commentary enrichment and test cross-replica replay, including missed patches. Keep the strict test.
- No public hostname, trusted public certificate or physical cellular test was available.

- The Windows run failed the clock check and was discarded. A same-clock 30-second run inside Docker across two replicas delivered 500 of 500 frames to 50 viewers, sequences 2949–2958. Median 311 ms, p99 1,583 ms and maximum 1,597 ms from recorded ball timestamp to receipt. The one-second gate failed.

## Submission priorities

1. Reconcile cached and durable deliveries. Test the 2,000-ball history boundary and the first over of each innings. Run the 50-viewer gate against the public URL using maximum delay and expected delivery counts.
2. Wire model-backed moderation, commentary on ordinary balls and intent classification for Ask. Keep numeric answers computed server-side from a fixed sequence and verify citations. Test refusals, provider downtime, Hinglish abuse and legitimate cricket banter.
3. Add a complete footer, a live match preview and a short prediction explainer. Give signed-in fans their last pick, points and rank. Keep a compact score in view when reading chat.
4. Ship offline scorecards with an explicit last-updated time, voice questions with transcript confirmation, then opt-in wicket notifications. None is included in the current build.
