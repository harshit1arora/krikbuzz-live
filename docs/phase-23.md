# Phase 23 · Wicket alerts

Open [the live match](https://krikbuzz-live-7mjd.onrender.com/#match) online. Tap the bell beside the fixture, choose Demo, Practice or both, select the batting team and optionally choose silent notifications. Select **Enable alerts** and accept the browser prompt. Use the same bell to change preferences or **Turn off all alerts**. This applies to this browser profile, including after signing out. Each device opts in separately. On iOS or iPadOS 16.4 or later, use the installed Home Screen app.

## How delivery works

- The match transaction appends a wicket event to PostgreSQL. The worker claims pending events with row locks. It sends Web Push requests outside the match transaction with bounded concurrency, a limited retry for transient errors and a 60-second freshness window.
- The browser creates a Web Push subscription. The API accepts supported browser push endpoints, validates keys and checks the full subscription before changing preferences. The worker generates a persistent VAPID pair on first startup. Only the public key goes to the client. Keep database backups private.
- The service worker can receive a push without an open Krikbuzz tab. It groups retries by match and sequence. Tapping opens the relevant match. The browser controls notification visibility, sound and background permissions.
- Delivery is best effort. Free hosting may sleep when no fans are connected. No new wickets are generated while the simulator sleeps. A worker crash after claiming an event can lose that alert. The scoreboard and replay remain authoritative.
- A device can receive frequent notifications because the demo loops. Expired endpoints returning 404 or 410 are removed. If a site permission was denied, allow notifications again in browser settings. After an app update, close existing tabs and reopen before enabling push.

## Verification

Run npm run check for unit and contract coverage. The push contract tests exercise PostgreSQL queries in PGlite and use a test transport with real Web Push request signing.

With Chrome and the optional playwright-core driver from Phase 22, set BASE_URL to the HTTPS origin and run node tests/push.mjs. The default mode injects a push through Chrome DevTools with all app tabs closed. Set REAL_PUSH=1 to create a temporary silent subscription and wait for actual demo wickets. PUSH_WAIT_MS controls the wait. The test observes successful native notification calls because headless Chrome can return an empty notification list. Cleanup removes the disposable subscription.

References include [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) and [WebKit Home Screen push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
