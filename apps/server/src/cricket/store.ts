import { awards } from '@krikbuzz/shared'
import type { PoolClient, Pool } from 'pg'
import { players, initialScore, advance, legal, type Score } from './engine'
export type Snapshot = { score: Score; speed: number; nextAt: number }
export type Match = {
  id: string
  title: string
  status: string
  current_cycle: number
  last_seq: number
  generation: number
  simulation: Snapshot
}
export async function transaction<T>(client: PoolClient, fn: () => Promise<T>) {
  await client.query('BEGIN')
  try {
    const result = await fn()
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
}
export async function withClient<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>) {
  const c = await pool.connect()
  try {
    return await fn(c)
  } finally {
    c.release()
  }
}
async function newCycle(c: PoolClient, id: string, cycle: number) {
  await c.query('INSERT INTO cycles(match_id,cycle) VALUES ($1,$2)', [id, cycle])
  await c.query(
    `INSERT INTO roster(match_id,cycle,player,team,position)
SELECT $1,$2,p.id,p.team,p.position FROM jsonb_to_recordset($3::jsonb) as p(id uuid,team text,position int)`,
    [id, cycle, JSON.stringify(players)],
  )
}
export async function ensureMatch(c: PoolClient, id: string, status = 'live') {
  const init = { score: initialScore(), speed: 3, nextAt: 0 }
  const insert = await c.query(
    `INSERT INTO matches(id,title,team_a,team_b,status,simulation)
 VALUES($1,$2,'India','Australia',$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
    [id, id === 'demo' ? 'India vs Australia' : 'India vs Australia · Practice', status, init],
  )
  if (!insert.rowCount) return
  await c.query(
    `INSERT INTO players(id,name) SELECT id,name FROM jsonb_to_recordset($1::jsonb) AS p(id uuid,name text) ON CONFLICT DO NOTHING`,
    [JSON.stringify(players)],
  )
  await newCycle(c, id, 1)
}
export async function seed(pool: Pool) {
  await withClient(pool, (c) =>
    transaction(c, async () => {
      await ensureMatch(c, 'demo')
      await ensureMatch(c, 'practice', 'paused')
    }),
  )
}
export async function lockMatch(c: PoolClient, id: string) {
  const { rows } = await c.query<Match>('SELECT * FROM matches WHERE id=$1 FOR UPDATE', [id])
  return rows[0]
}
export async function writeDelivery(c: PoolClient, m: Match, now: number) {
  const { id, simulation: sim } = m
  const {
    cycle,
    before,
    delivery: d,
    score,
    over,
    slot,
    closed,
  } = advance(sim.score, m.current_cycle)
  const seq = m.last_seq + 1
  if (cycle !== m.current_cycle) await newCycle(c, id, cycle)
  const key = [id, cycle, score.innings]
  await c.query(
    `INSERT INTO innings(match_id,cycle,innings,team,runs,wickets,legal_balls,target,last_seq)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
ON CONFLICT(match_id,cycle,innings) DO UPDATE SET runs=excluded.runs,wickets=excluded.wickets,
legal_balls=excluded.legal_balls,last_seq=excluded.last_seq`,
    [...key, score.batting, score.runs, score.wickets, score.legal_balls, score.target, seq],
  )
  await c.query(
    `INSERT INTO overs(match_id,cycle,innings,over_no,first_seq,closing_seq,runs,status)
VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(match_id,cycle,innings,over_no)
DO UPDATE SET first_seq=coalesce(overs.first_seq,excluded.first_seq),closing_seq=excluded.closing_seq,runs=excluded.runs,status=excluded.status`,
    [...key, over, seq, closed ? seq : null, score.overRuns, closed ? 'closed' : 'started'],
  )
  if (closed)
    await c.query(
      `UPDATE predictions SET points=(($5::jsonb)->>bucket)::int, scored_at=statement_timestamp()
WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over_no=$4 AND NOT void AND scored_at IS NULL`,
      [...key, over, awards(score.overRuns).pointsByBucket],
    )
  if (over < 5 && !score.complete && before.lastOver !== over) {
    await c.query(
      'INSERT INTO overs(match_id,cycle,innings,over_no) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [...key, over + 1],
    )
  }
  if (score.complete) {
    await c.query(
      "UPDATE overs SET status='void' WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND first_seq IS NULL",
      key,
    )
    await c.query(
      'UPDATE predictions SET void=true WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over_no>$4 AND scored_at IS NULL',
      [...key, over],
    )
  }
  await c.query(
    `INSERT INTO balls(match_id,cycle,innings,over_no,seq,ball_in_over,legal,batter,bowler,bat_runs,extras,extra_type,wicket,score_after)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      ...key,
      over,
      seq,
      slot,
      legal(d),
      before.batters[before.striker]!.id,
      before.bowlers[over - 1]!.id,
      d.bat_runs,
      d.extras,
      d.extra_type,
      d.wicket,
      score,
    ],
  )
  const nextAt = Math.max(
    now,
    sim.nextAt > now - sim.speed * 1000 ? sim.nextAt + sim.speed * 1000 : now + sim.speed * 1000,
  )
  await c.query('UPDATE matches SET simulation=$2,current_cycle=$3,last_seq=$4 WHERE id=$1', [
    id,
    { score, speed: sim.speed, nextAt },
    cycle,
    seq,
  ])
  if (d.wicket) {
    const player = players.find((p) => p.id === d.wicket?.dismissedPlayerId)
    await c.query("insert into outbox(match_id,kind,payload) values ($1,'wicket',$2)", [
      id,
      {
        cycle,
        seq,
        batting: score.batting,
        body: `${player?.name ?? 'Batter'} ${d.wicket.kind} · ${score.batting} ${score.runs}/${score.wickets} (${score.overs} ov)`,
      },
    ])
  }
  const event = { seq, cycle, innings: score.innings, over }
  await c.query(
    `INSERT INTO outbox(match_id,kind,payload) SELECT $1,kind,$2::jsonb FROM unnest($3::text[]) AS e(kind)`,
    [
      id,
      event,
      [
        'ball',
        'commentary',
        ...(closed ? ['over_closed'] : []),
        ...(score.complete ? ['innings_closed'] : []),
      ],
    ],
  )
  return score
}
export async function tick(
  c: PoolClient,
  id: string,
  generation: number,
  committed?: (id: string) => void,
) {
  let wrote = false
  const delay = await transaction(c, async () => {
    const m = await lockMatch(c, id)
    if (!m || m.generation !== generation) throw Error('Simulator generation changed')
    if (m.status !== 'live') return 1000
    const now = Number(
      (await c.query('SELECT floor(extract(epoch from clock_timestamp())*1000) AS ms')).rows[0].ms,
    )
    const wait = m.simulation.nextAt - now
    if (wait > 0) return Math.min(wait, 1000)
    await writeDelivery(c, m, now)
    wrote = true
    return Math.min(1000, m.simulation.speed * 1000)
  })
  if (wrote) committed?.(id)
  return delay
}
export async function control(
  pool: Pool,
  id: string,
  actor: string,
  action: 'start' | 'stop' | 'reset',
  speed?: number,
  confirmCycle?: number,
) {
  return withClient(pool, (c) =>
    transaction(c, async () => {
      const m = await lockMatch(c, id)
      if (!m || !['practice', 'demo'].includes(id)) return null
      if (
        !(await c.query("select 1 from users where id=$1 and role='admin' for share", [actor]))
          .rowCount
      )
        return 'forbidden'
      const sim = m.simulation
      const old = m.current_cycle
      let voided = 0
      if (action === 'reset') {
        if (confirmCycle !== old) return 'stale'
        const updated = await c.query(
          'UPDATE predictions SET void=true WHERE match_id=$1 AND cycle=$2 AND scored_at IS NULL AND NOT void',
          [id, m.current_cycle],
        )
        await c.query(
          "UPDATE overs SET status='void' WHERE match_id=$1 AND cycle=$2 AND status IN ('started','open')",
          [id, m.current_cycle],
        )
        voided = updated.rowCount ?? 0
        await newCycle(c, id, ++m.current_cycle)
        sim.score = initialScore()
      }
      if (!(action === 'stop' && id === 'demo')) {
        m.status = action === 'stop' ? 'paused' : 'live'
        if (speed !== undefined) sim.speed = speed
        if (action !== 'stop') sim.nextAt = 0
        await c.query('UPDATE matches SET status=$2,current_cycle=$3,simulation=$4 WHERE id=$1', [
          id,
          m.status,
          m.current_cycle,
          sim,
        ])
      }
      await c.query('INSERT INTO audit(match_id,user_id,action) VALUES ($1,$2,$3)', [
        id,
        actor,
        'simulate.' +
          action +
          ' speed=' +
          sim.speed +
          ' cycle=' +
          old +
          ' seq=' +
          m.last_seq +
          (action === 'reset'
            ? ' next=' + m.current_cycle + ' voided=' + voided
            : action === 'stop' && id === 'demo'
              ? ' ignored'
              : ''),
      ])
      return {
        status: m.status,
        cycle: m.current_cycle,
        lastSeq: m.last_seq,
        speed: sim.speed,
        voided,
      }
    }),
  )
}
