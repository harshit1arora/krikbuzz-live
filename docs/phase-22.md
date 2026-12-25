# Phase 22 · Install and offline access

Open [the match centre](https://krikbuzz-live-7mjd.onrender.com/#match) online and wait for the live score and deliveries. Use **Explore → Install app** or the footer. On iPhone, use Safari → Share → Add to Home Screen. Open each match once online inside the installed app so its storage is populated.

## Offline behavior

- The app opens in standalone mode at the demo match. The scorecard and practice match are manifest shortcuts on supporting devices.
- The production build generates a versioned service worker. It saves the app shell, icons, fonts and lazy views. The next version activates after existing tabs close. No API responses, authentication requests or chat are added to Cache Storage.
- Each match keeps its last public scoreboard and cursor in local storage. IndexedDB stores up to 200 recent deliveries per match with commentary and score snapshots. **Choose match** shows completed results within that window. Older games may only have partial ball history. The browser can evict site storage.
- Offline mode is read-only. It shows the last sync time when available. Chat, Ask and predictions require a live connection. No actions are queued against a stale over.
- On reconnect the web client requests events after its last sequence, deduplicates replay and refreshes recent history. An expired cursor falls back to the available server snapshot and recent history. The server retains 72 hours of simulated history subject to the safeguards in Phase 21.

## Browser regression

Run npm run build. Install Chrome and the optional test driver with npm install --no-save --package-lock=false playwright-core@1.56.1. Run node tests/pwa.mjs with BASE_URL set to the HTTPS deployment or leave it unset to preview the production build against the local stack on port 4380. Use a warmed demo with 100 or more deliveries and at least one recent result.

The test uses a disposable Chrome profile at 390 × 844. It checks the manifest and installability, disables networking, reloads, visits cached views and a result, then verifies automatic sequence recovery and unique IndexedDB entries. It does not install anything on the device.
