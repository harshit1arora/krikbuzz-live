import { connectDatabase } from '@krikbuzz/database'
import { settings } from '@krikbuzz/config'
import { verifyCycle } from './cricket/rebuild'
import { withClient } from './cricket/store'
const { pool } = connectDatabase(settings().DATABASE_URL)
try {
  const id = process.argv[2] ?? 'demo'
  const cycle = process.argv[3]
    ? Number(process.argv[3])
    : (await pool.query('SELECT max(cycle) as n FROM balls WHERE match_id=$1', [id])).rows[0].n
  const { score, ...meta } = await withClient(pool, (c) => verifyCycle(c, id, cycle))
  console.log({
    ...meta,
    innings: score.innings,
    runs: score.runs,
    wickets: score.wickets,
    overs: score.overs,
    result: score.result,
    verified: true,
  })
} finally {
  await pool.end()
}
