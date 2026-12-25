# Phase 9 — Live match chat

Open [Krikbuzz Live](http://127.0.0.1:4380/) and choose **Chat** below the scoreboard. The demo and practice match have separate rooms. The room follows the match ID across simulator cycles, including while a previous result is open.

## Watching and posting

- Guests can read the most recent 50 public messages. Enter text and choose **Sign in** to return with the draft. Press **Send** to publish. Drafts are saved per match in this tab’s session storage.
- Each post accepts 1–280 Unicode code points after normalization. The server removes control characters, folds whitespace and displays plain text.
- Each signed-in fan has five attempts per match in a rolling ten-second window. Invalid and blocked attempts count. The countdown uses the server’s retry interval. Redis outages pause posting.
- A failed request preserves the draft. If the network dropped during send, check the history before retrying. Identical posts within ten seconds are rejected. The HTTP response and socket event use the same message ID.
- Scroll up to browse older posts. **Latest messages** returns to the live end. Reconnect reloads history independently of the delivery cursor.

## Moderation

The default local filter checks common English and Hinglish abuse, threats, links, repeated text and promotions. Rule-based moderation can miss harmful content or flag legitimate messages. No external AI provider is configured or sent any messages. The optional reviewer interface has a 1.5-second deadline. On timeout only rule-cleared text may appear, with a private review flag.

Administrators can open **Review** to see the latest flagged items, approve held messages, clear a review flag or remove messages. Hard blocks cannot be approved. The trash button removes a public message immediately. Review actions are recorded in the audit table. The server verifies the current account role. Public events and snapshots exclude moderation reasons, account emails and session data. Removed and blocked rows remain in PostgreSQL for review and audit purposes. Define retention and deletion policies before a public launch.

## Interfaces

All paths below start with `/api/matches/:id`.

| Request                      | Access              | Result                                                                                                                                             |
| ---------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /chat                    | Public              | Last 50 allowed messages in chronological order                                                                                                    |
| POST /chat                   | Signed in           | Submit a JSON text field. Success returns 201. Invalid text returns 400, moderation 422, throttling 429 with Retry-After, unavailable limiter 503. |
| GET /snapshot                | Public or signed in | Consistent score, latest 200 balls, chat, ranks and caller’s picks                                                                                 |
| GET /chat/review             | Admin               | Up to 50 review items with held and flagged items prioritized                                                                                      |
| POST /chat/:message/moderate | Admin               | JSON action of approve or remove                                                                                                                   |

Redis Pub/Sub passes message IDs to API replicas. Each reloads visibility from PostgreSQL before sending chat or chat_removed frames on the match socket. Clients reconcile periodically and after reconnect. A missed notification may therefore take up to the next successful refresh to appear. No separate chat service or migration is needed.

## Tests

Run `npm run check` and `npm run test:integration` with PostgreSQL, Redis and the local worker running. The chat integration suite uses two HTTP servers, private temporary tables, isolated test identities and a real socket. It checks room isolation, moderation visibility, rolling limits, recovery, approval, removal, audit logging and history bounds.
