# Phase 12 — Admin console

Open [Operations](http://127.0.0.1:4380/#admin) as an administrator or choose **Profile → Admin console**. For a first administrator, use [private provisioning](phase-4.md#admin-provisioning). Public registration always creates a fan account. No shared admin credentials are included.

## Overview

The console refreshes every five seconds while visible. It shows reporting API nodes, WebSocket connections, worker heartbeat, Redis availability, pending delivery and enrichment events, and each room’s current score. The count of sockets can include multiple tabs from one fan. API nodes publish their statistics to Redis every four seconds. Entries expire after 15 seconds. With Redis unavailable, the console shows only the responding node and treats worker status as unknown.

Leader status checks the simulator’s PostgreSQL advisory lock. The generation identifies its election. A live room shows **Check feed** if no leader is present, the new cycle is awaiting its first delivery, or the delivery age exceeds six seconds or twice the delivery interval, whichever is greater. Paused practice is expected to show an old delivery.

- **Live demo** runs continuously. Apply an interval from one to three seconds per ball.
- **Practice** accepts one to sixty seconds. Start, pause or resume independently. Apply speed while running to update the pace.
- **Reset** displays the cycle, current pending count and consequences. Cancel or press Escape to leave the match untouched. Confirming starts the next cycle immediately at the saved speed, voids all unresolved picks and resets the live rankings. Historical results, chat and the increasing delivery sequence remain intact. The pending count can change while the dialog is open. The audit log records the actual count.

## Moderation and audit

Select a room in **Moderation**. Review held messages, approve flagged content, or switch to public messages to remove posts. A hard block cannot be published. Confirm the selected message before acting. The **Audit log** filters by room and pages through 25 records at a time, newest first. The actor ID is stable even when a profile name changes. Historical entries created before Phase 12 may contain fewer details.

## API changes

All console endpoints require an authenticated administrator and disable shared caching.

| Method and path                              | Purpose                                                             |
| -------------------------------------------- | ------------------------------------------------------------------- |
| GET /api/admin/operations                    | Room, dependency and API node telemetry                             |
| GET /api/admin/audit                         | Optional match filter and before cursor from the preceding page     |
| GET /api/matches/:id/chat/review             | Private queue or administrator view of recent chat with view=recent |
| POST /api/matches/:id/chat/:message/moderate | Approve or remove a message                                         |
| POST /api/matches/:id/simulate               | Start, stop or reset                                                |

Reset requests now require an integer `confirmCycle` equal to the current match cycle. A missing confirmation returns 400. A stale one returns 409. Read the current state and review it again before retrying. The server locks the match row and rechecks the administrator role inside the transaction. The reset, pick updates and audit insert commit together. Do not automatically retry ambiguous writes after a network failure. Check the audit log first.

## Verification

Run `npm run check` and `npm run test:integration` with the local stack running. The simulator test shadows match and audit tables in an isolated PostgreSQL session. It races two confirmations for the same cycle, checks voided picks and sequence continuity, and exercises audit pagination. The authorization test checks that guest requests fail and that a demoted admin cannot use an existing access token to operate the simulator or read private reports.
