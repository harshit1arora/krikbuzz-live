# Phase 5 · Five-over cricket simulator

The live fixture is a seeded simulation of India batting first against Australia. Names are an illustrative lineup. No live sports provider is connected. Open [match state](http://127.0.0.1:4380/api/matches) to see the current score, or [delivery history](http://127.0.0.1:4380/api/matches/demo/balls?since=0) to see the first page. These are JSON endpoints. Reload to see changes. The browser account page is unchanged.

## Operating the engine

The demo runs continuously at a nominal three seconds per delivery. The paused practice match is independent. Both use the same cycle-based seed. The first delivery of a new innings arrives on the following tick. A winning result is retained on the last delivery of the cycle. Subsequent deliveries keep increasing seq across innings, cycles and resets.

| Request                                         | Behavior                                                                                                                                                                                                                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /api/matches                                | Public live state of demo and practice. Score includes the target, runs needed, legal balls remaining, required rate, partnership, both batting indices and player statistics.                                                                                                   |
| GET /api/matches/demo/balls?since=12&through=18 | Public delivery page. Exclusive lower bound, inclusive upper bound, at most 2,000 in ascending order. Use the last returned seq as the next cursor and retain lastSeq as the fixed upper bound when paging.                                                                      |
| POST /api/matches/practice/simulate             | Authenticated admin only. Send JSON containing action start, stop or reset. Optional integer speed is seconds per ball from 1 through 60. Starting resumes the existing innings. Reset starts a fresh cycle and requires confirmCycle matching the current cycle as of Phase 12. |
| POST /api/matches/demo/simulate                 | Same authorization. Stop is ignored. Speed may be 1, 2 or 3. Reset voids unsettled picks and begins a new cycle without deleting history.                                                                                                                                        |

Simulation changes write an audit row with the administrator ID. Use the [account guide](phase-4.md) for local administrator provisioning. Do not distribute tokens. The admin console belongs to a later phase.

## Scorekeeping

Each team has eleven named players. Each innings has five scheduled bowlers, one per over. Batting order and bowling rotations are fixed for this version. Programmatic striker and nonStriker values index the zero-based batters array. Over numbers and delivery slots start at one. Illegal deliveries reuse the same slot. A delivery sequence uniquely identifies the event within its match.

The pure reducer handles bat runs, wides, no-balls, byes and leg-byes. It counts completed runs for changes of end, treats penalty runs separately and switches ends again after a complete over. It tracks bowled, caught and run-out dismissals. Run-outs can carry runs and do not give the bowler a wicket. The generator currently produces simple no-balls with bat runs and zero-run dismissals. Free hits, weather adjustments, reviews, substitutions and super overs are outside this five-over format.

Each innings closes after 30 legal balls, ten wickets or a successful chase. A tie stands. The target is the first total plus one. No division by zero occurs before the first legal ball or when a chase closes. Run rate and required rate are numeric. Format them to two decimal places for display.

## Persistence and verification

Two API replicas compete for a PostgreSQL advisory lock per match on dedicated sessions. The winner increments a generation number checked on every write. Followers retry every five seconds. Match row locks serialize control requests with ball writes. A single database transaction updates the innings, over, score snapshot, ball, next simulator position and outbox. A rollback leaves no reserved sequence gap. When an innings ends early, the partial over closes and any unstarted over is voided.

After installing dependencies and copying the local environment as described in the README, run the following from the project root.

```sh
npx --no-install tsx apps/server/src/replay.ts demo
npx --no-install tsx apps/server/src/replay.ts demo 1
```

The first command checks the most recent recorded cycle and the second checks cycle 1. Reconstruction reads saved deliveries, checks sequence, striker, bowler and legal slots, then compares every rebuilt score to its stored snapshot. It does not alter the database. Keep the fixture configuration stable when using this verifier. Future roster edits will require versioned playback from archived lineups.

The test suite includes the 14/1 fixture, 100 seeded simulations, ties and early chases, illegal balls, strike changes, run-outs, leader exclusion, rollback, corrupted snapshot detection, cycle rollover and isolated admin controls. The smoke check reads the live gateway and verifies that delivery history agrees with the selected match head.

## Phase boundary

The database outbox is populated but publication and WebSocket replay are reserved for Phase 6. The live client is Phase 7. Prediction scoring, moderation and generated commentary remain later work. Commentary is currently null. There is no automatic archival yet. Data grows while the local simulator runs. Use docker compose down to pause the stack while retaining its named volumes and docker compose up -d --wait to resume it.
