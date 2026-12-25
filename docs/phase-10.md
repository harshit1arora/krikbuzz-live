# Phase 10 — Ask Krikbuzz and innings highlights

Open [the match centre](http://127.0.0.1:4380/) and choose **Ask**. Anyone can read the innings recap. Sign in to ask a question. Choose a suggestion or enter your own, then press **Ask**. Expand a delivery range to inspect the score and recorded outcomes behind a response.

## What you can ask

| Example                            | Evidence                                                            |
| ---------------------------------- | ------------------------------------------------------------------- |
| Who is the top scorer?             | Batting figures at the last recorded delivery                       |
| How many runs in over 1 for India? | All deliveries in that over, including extras                       |
| Last 3 balls                       | Three most recent recorded deliveries, including illegal deliveries |
| Who took wickets?                  | Bowling wickets, excluding run-outs                                 |
| How many boundaries?               | Fours and sixes off the bat                                         |
| Sharma stats                       | Recorded batting or bowling figures in the selected innings         |
| Required run rate                  | Current chase target, balls remaining and rate                      |

Ask uses a limited set of English question forms. It defaults to the current innings. Include India, Australia, first innings or second innings for a specific batting side. Predictions, prior matches and missing data return no citations. Each answer freezes the match number and last recorded delivery. While the panel stays open, an answer from a completed cycle is labelled as previous-match data. The last-result view shows archived highlights and disables new questions.

## Local inference and reliability

The local worker asks Ollama to select one of several verified lines on boundaries and wickets. The default Docker endpoint is `http://host.docker.internal:11434` with the locally installed `qwen2.5:0.5b-instruct` model. No model is downloaded. Set `KB_LOCAL_AI=` in the Compose environment to disable inference. Only synthetic commentary choices leave the worker for the local model. User questions, chat and account details are excluded. External providers are disabled.

Commentary is limited to 25 words. Ordinary deliveries use fact templates. A missing model, invalid choice or 8-second deadline uses a verified default. Five failures in 30 seconds suspend provider calls for 30 seconds. Questions and three-item innings summaries are computed directly from recorded facts. These features need no model credentials.

The simulator writes a commentary event in the same transaction as the ball. A separate BullMQ queue reconciles unsent commentary and innings-close events from PostgreSQL, with stable job IDs, two consumers per worker process and retry backoff. Stored commentary and summaries are idempotent. The socket patches the original sequence. REST history supplies stored text after reconnect. Earlier deliveries recorded before this phase retain the client’s existing descriptions.

## API

- POST `/api/matches/:id/ask` accepts a bearer token and a JSON question field of 1–280 characters. The rolling Redis limit is ten requests per account per minute across replicas. A short-lived cache key includes the match, cycle, head and a digest of the normalized question.
- GET `/api/matches/:id/summaries?cycle=1` returns completed innings for the selected match cycle. Omit the parameter for the current cycle.
- Sources are inclusive sequence pairs. For a range from 45 to 48, request `/api/matches/demo/balls?since=44&through=48`. The client verifies both the sequence and cycle.
- Run `npm run check` and `npm run test:integration` against the local stack. The focused suites cover 40 supported questions, 20 refusals, model failures and cross-replica limits.
