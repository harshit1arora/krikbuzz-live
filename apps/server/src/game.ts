import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { failure, pickInput, type Account, type GameState } from '@krikbuzz/shared'
import { recentChat } from './chat'
import { history } from './cricket/routes'
import { lockMatch, transaction, withClient, type Match } from './cricket/store'

export function nextWindow(m: Match) {
  const { score: s, nextAt, speed } = m.simulation
  if (m.status !== 'live' || s.complete || !s.lastOver || s.lastOver >= 5) return null
  return {
    cycle: m.current_cycle,
    innings: s.innings,
    over: s.lastOver + 1,
    estimatedLockAt: nextAt + (6 * s.lastOver - s.legal_balls) * speed * 1000,
  }
}
const columns = `id,cycle,innings,over_no as "over",bucket,points,case when void then 'void' when scored_at is null then 'pending' else 'scored' end as status`
export async function ranking(db: Pool | PoolClient, id: string, cycle: number, user?: string) {
  const { rows } = await db.query<
    GameState['entries'][number] & { mine: boolean; position: number }
  >(
    `
 with totals as (select user_id,sum(points)::int points,min(scored_at) filter(where points=10) first_hit
 from predictions where match_id=$1 and cycle=$2 and scored_at is not null and not void group by user_id),
 board as (select user_id,points,rank() over(order by points desc)::int rank,
 row_number() over(order by points desc,first_hit nulls last,user_id)::int position from totals)
 select position,rank,name,points,user_id=$3::uuid mine from board join users on users.id=user_id
 where position<=20 or user_id=$3::uuid order by position`,
    [id, cycle, user ?? null],
  )
  const visible = ({ rank, name, points }: GameState['entries'][number]) => ({ rank, name, points })
  const mine = rows.find((r) => r.mine)
  return {
    entries: rows.filter((r) => r.position <= 20).map(visible),
    me: mine ? visible(mine) : null,
  }
}
export function gameRoutes(
  app: FastifyInstance,
  pool: Pool,
  authenticate: (req: FastifyRequest) => Promise<Account | null>,
) {
  const path = '/api/matches/:id/'
  type Route = { Params: { id: string } }
  app.post<Route>(path + 'predictions', async (req, r) => {
    const user = await authenticate(req)
    if (!user) return r.code(401).send(failure('UNAUTHENTICATED', 'Sign in to play.'))
    const parsed = pickInput.safeParse(req.body)
    if (!parsed.success)
      return r.code(400).send(failure('INVALID_INPUT', 'Choose a valid over and range.'))
    const p = parsed.data,
      id = req.params.id
    const result = await withClient(pool, (c) =>
      transaction(c, async () => {
        const m = await lockMatch(c, id)
        if (!m) return 'missing'
        const w = nextWindow(m)
        if (
          !w ||
          w.innings !== p.innings ||
          w.over !== p.over ||
          (p.cycle !== undefined && w.cycle !== p.cycle)
        )
          return 'locked'
        const inserted = await c.query(
          `insert into predictions(match_id,cycle,innings,over_no,user_id,bucket)
 select match_id,cycle,innings,over_no,$5,$6 from overs where match_id=$1 and cycle=$2 and innings=$3 and over_no=$4 and status='open' and first_seq is null
 on conflict on constraint one_pick do nothing returning ${columns}`,
          [id, w.cycle, w.innings, w.over, user.id, p.bucket],
        )
        return inserted.rows[0] ?? 'duplicate'
      }),
    )
    if (result === 'missing') return r.code(404).send(failure('MATCH_NOT_FOUND', 'Unknown match.'))
    if (result === 'locked')
      return r
        .code(409)
        .send(
          failure('PREDICTION_LOCKED', 'That window has closed. Choose the next available over.'),
        )
    if (result === 'duplicate')
      return r.code(409).send(failure('ALREADY_PREDICTED', 'Your pick is already locked in.'))
    return r.code(201).send({ prediction: result })
  })
  for (const endpoint of ['leaderboard', 'predictions/me', 'snapshot']) {
    app.get<Route>(path + endpoint, async (req, r) => {
      const user = await authenticate(req)
      if (!user && (endpoint === 'predictions/me' || req.headers.authorization))
        return r.code(401).send(failure('UNAUTHENTICATED', 'Please sign in again.'))
      const id = req.params.id
      const data = await withClient(pool, (c) =>
        transaction(c, async () => {
          await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
          const m = (await c.query<Match>('select * from matches where id=$1', [id])).rows[0]
          if (!m) return null
          const cycle = m.current_cycle
          const predictions = user
            ? (
                await c.query(
                  `select p.*,case when status='scored' then o.runs end runs from
 (select ${columns} from predictions where match_id=$1 and cycle=$2 and user_id=$3) p
 join (select innings,over_no,runs from overs where match_id=$1 and cycle=$2) o on o.innings=p.innings and o.over_no=p."over"
 order by p.innings desc,p."over" desc`,
                  [id, cycle, user.id],
                )
              ).rows
            : []
          if (endpoint === 'predictions/me') return { cycle, predictions }
          return {
            cycle,
            ...(endpoint === 'snapshot'
              ? {
                  lastSeq: m.last_seq,
                  score: m.simulation.score,
                  balls: await history(c, id, Math.max(0, m.last_seq - 200), m.last_seq),
                  chat: await recentChat(c, id),
                  picks: predictions,
                }
              : { predictions }),
            window: nextWindow(m),
            serverTime: Date.now(),
            ...(await ranking(c, id, cycle, user?.id)),
          }
        }),
      )
      return data ?? r.code(404).send(failure('MATCH_NOT_FOUND', 'Unknown match.'))
    })
  }
}
