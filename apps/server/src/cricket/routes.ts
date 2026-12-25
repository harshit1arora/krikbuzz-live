import { z } from 'zod'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { failure } from '@krikbuzz/shared'
import { type Match, control } from './store'
const page = z.object({
  recent: z.literal('1').optional(),
  since: z.coerce.number().int().min(0).max(2147483647).default(0),
  through: z.coerce.number().int().min(0).max(2147483647).optional(),
})
const command = z
  .object({
    confirmCycle: z.number().int().positive().optional(),
    action: z.enum(['start', 'stop', 'reset']),
    speed: z.number().int().min(1).max(60).optional(),
  })
  .strict()
const missing = (r: FastifyReply) => r.code(404).send(failure('MATCH_NOT_FOUND', 'Unknown match.'))
const invalid = (r: FastifyReply) =>
  r.code(400).send(failure('INVALID_INPUT', 'Invalid simulation settings or sequence range.'))
export async function simulate(
  pool: Pool,
  id: string,
  body: unknown,
  actor: string,
  r: FastifyReply,
) {
  const input = command.safeParse(body)
  if (!input.success || (id === 'demo' && (input.data.speed ?? 3) > 3)) return invalid(r)
  if (input.data.action === 'reset' && !input.data.confirmCycle)
    return r
      .code(400)
      .send(failure('CONFIRM_REQUIRED', 'Confirm the current cycle before resetting.'))
  const result = await control(
    pool,
    id,
    actor,
    input.data.action,
    input.data.speed,
    input.data.confirmCycle,
  )
  if (result === 'stale')
    return r
      .code(409)
      .send(failure('STALE_CYCLE', 'The match changed. Review the current cycle before resetting.'))
  if (result === 'forbidden')
    return r.code(403).send(failure('FORBIDDEN', 'Admin access required.'))
  return result ? r.code(202).send(result) : missing(r)
}
function view(m: Match) {
  return {
    id: m.id,
    title: m.title,
    status: m.status,
    lastSeq: m.last_seq,
    cycle: m.current_cycle,
    score: m.simulation.score,
    speed: m.simulation.speed,
  }
}
export async function reads(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get('/api/matches', async () =>
    (
      await pool.query<Match>("SELECT * FROM matches WHERE id IN ('demo','practice') ORDER BY id")
    ).rows.map(view),
  )
  app.get<{ Params: { id: string } }>('/api/matches/:id/balls', async (req, r) => {
    const { id } = req.params
    const q = page.safeParse(req.query)
    if (!q.success) return invalid(r)
    const m = (
      await pool.query<Match>("SELECT * FROM matches WHERE id=$1 AND id IN ('demo','practice')", [
        id,
      ])
    ).rows[0]
    if (!m) return missing(r)
    const { since, through } = q.data
    const head = Math.min(through ?? m.last_seq, m.last_seq)
    if (since > head) return invalid(r)
    const rows = await history(pool, id, since, head)
    const truncated = since < head && rows[0]?.seq !== since + 1
    if (truncated && since > 0 && !q.data.recent)
      return r.code(410).send(failure('HISTORY_EXPIRED', 'Reconnect for a fresh snapshot.'))
    return {
      balls: rows,
      hasMore: (rows.at(-1)?.seq ?? head) < head,
      lastSeq: head,
      ...(truncated ? { truncated: true } : {}),
    }
  })
}

export async function history(pool: Pool | PoolClient, id: string, since: number, head: number) {
  const { rows } = await pool.query(
    `SELECT b.seq,b.cycle,b.innings,b.over_no AS over,b.ball_in_over,b.legal,
p.name AS batter,q.name AS bowler,b.bat_runs,b.extras,b.extra_type,b.bat_runs+b.extras AS total_runs,
b.wicket,b.score_after AS score,b.commentary,b.created_at AS ts,'ball' AS type
FROM balls b JOIN players p ON p.id=b.batter JOIN players q ON q.id=b.bowler
WHERE b.match_id=$1 AND b.seq>$2 AND b.seq<=$3 ORDER BY b.seq LIMIT 2000`,
    [id, since, head],
  )

  return rows as Array<{
    seq: number
    cycle: number
    innings: number
    over: number
    ball_in_over: number
    legal: boolean
    commentary: string | null
    ts: Date
    score: Match['simulation']['score']
  }>
}
