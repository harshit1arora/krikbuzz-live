# Phase 7 — Match centre

Open [Krikbuzz Live](http://127.0.0.1:4380/) as a guest. The India–Australia demo runs on the local simulator. Practice follows the separately controlled practice stream and may be paused.

- **Commentary** shows the most recent delivery first. Choose Highlights for wickets, fours and sixes. The client describes recorded events when no commentary is supplied.
- **Scorecard** shows batting and bowling figures. **Overs** opens delivery details for each over. Use the arrow keys to switch tabs.
- **Last result** opens the previous completed game when available in recent history. Back to live returns to the ongoing game.
- The theme button switches between Stadium Night and Modern Scorebook. Sign in opens [accounts](http://127.0.0.1:4380/#account). [System status](http://127.0.0.1:4380/#status) shows the connection diagnostics.

## Delivery and recovery

Each match uses the Phase 6 socket and recovery cursor. A bounded history request fills in the latest 200 deliveries. Sequence numbers reconcile incoming events with the history response. Replay does not trigger live celebration effects. This window limits the available over breakdown and prior result. The scoreboard uses server snapshots.

## Local verification

Follow the root README to start the stack. Run `npm run check` and `npm run test:integration`. With the stack running, use `node tests/smoke.mjs`. In a browser, check both themes at phone and desktop widths, switch tabs, select practice and return to the demo. Reload mid-over and confirm the score resumes with no duplicate deliveries.
