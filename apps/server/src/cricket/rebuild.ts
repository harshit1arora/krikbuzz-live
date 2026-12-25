import { isDeepStrictEqual } from 'node:util'
import type { PoolClient } from 'pg'
import {
  initialScore,
  applyBall,
  legal,
  startDelivery,
  overOf,
  type Delivery,
  type Score,
} from './engine'
type Stored = Delivery & {
  cycle: number
  seq: number
  innings: number
  legal: boolean
  over_no: number
  ball_in_over: number
  batter: string
  bowler: string
  score_after: Score
}
export async function verifyCycle(client: PoolClient, id: string, cycle: number) {
  const { rows } = await client.query<Stored>(
    'SELECT * FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq',
    [id, cycle],
  )
  if (!rows.length) throw Error('No recorded deliveries for this cycle')
  let previous = initialScore(),
    seq = rows[0]!.seq - 1
  for (const row of rows) {
    if (previous.complete && previous.innings === 2) throw Error('Delivery after match result')
    const s = startDelivery(previous)
    if (
      row.seq !== ++seq ||
      s.innings !== row.innings ||
      overOf(s) !== row.over_no ||
      (s.legal_balls % 6) + 1 !== row.ball_in_over ||
      legal(row) !== row.legal ||
      s.batters[s.striker]?.id !== row.batter ||
      s.bowlers[row.over_no - 1]?.id !== row.bowler
    )
      throw Error('Inconsistent delivery at seq ' + row.seq)
    const rebuilt = applyBall(s, row)
    if (!isDeepStrictEqual(rebuilt, row.score_after))
      throw Error('Score mismatch at seq ' + row.seq)
    previous = rebuilt
  }
  return { matchId: id, cycle, deliveries: rows.length, lastSeq: seq, score: previous }
}
