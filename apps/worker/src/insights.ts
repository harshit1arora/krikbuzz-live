import { startPush } from './push'
import { pruneSimulation } from './retention'
import { Queue, Worker } from 'bullmq'
import type { Redis } from 'ioredis'
import { connectDatabase } from '@krikbuzz/database'
import { facts, commentary, highlights } from '../../server/src/facts'
import { choose, recap } from '../../server/src/ai'
import { verifiedWriter } from './provider'
import type { Logger } from 'pino'
type Task = {
  id: string
  match_id: string
  payload: { seq: number; cycle: number; innings: number }
  kind: string
}
export function insights(url: string, connection: Redis, log: Logger) {
  const { pool } = connectDatabase(url)
  const stopPush = startPush(pool, log)
  const host = process.env.KB_LOCAL_AI
  const write = verifiedWriter(
    host
      ? async (lines, signal) => {
          // The final option is the outcome alone. Restrict changing prompt
          // tokens to the event so the inference server can reuse its prefix.
          const outcome = lines.at(-1)!
          const event = outcome.startsWith('Dot ball')
            ? 'dot'
            : outcome.startsWith('Four for')
              ? 'four'
              : outcome.startsWith('Six for')
                ? 'six'
                : outcome.includes(' adds ')
                  ? 'runs'
                  : outcome
          const i = await choose(
            host,
            '0 context 1 score 2 short. Dot:2 Six:0 Single:1 ' + event + ':',
            lines.length,
            signal,
          )
          return lines[i]!
        }
      : undefined,
    18000,
  )
  const name = 'krikbuzz-insights'
  const queue = new Queue(name, { connection })
  const warn = () => log.warn('Insight job delayed, pending work will retry')
  queue.on('error', warn)
  pool.on('error', warn)
  const worker = new Worker(
    name,
    async (job) => {
      const task = (
        await pool.query<Task>(
          "select id,match_id,payload,kind from outbox where id=$1 and sent_at is null and kind in ('commentary','innings_closed')",
          [job.id],
        )
      ).rows[0]
      if (!task) return
      const {
        match_id: id,
        payload: { cycle, innings, seq },
      } = task
      const summary = task.kind === 'innings_closed'
      const rows = (await facts(pool, id, cycle, seq, summary ? 1 : seq)).filter(
        (b) => b.innings === innings,
      )
      const last = rows.at(-1)
      if (!last || last.seq !== seq) throw Error('Missing source')
      let event
      if (summary) {
        if (!last.score.complete) throw Error('Incomplete innings')
        const totals = new Map<number, number>()
        for (const b of rows) totals.set(b.over, (totals.get(b.over) ?? 0) + b.bat_runs + b.extras)
        const result = await recap(highlights(rows), host, {
          total: last.score.runs,
          wickets: last.score.wickets,
          top: Math.max(0, ...last.score.batters.map((b) => b.runs)),
          bestOver: Math.max(...totals.values()),
        })
        log.info({ seq, feature: 'summary', model: result.model }, 'AI result')
        const items = result.items
        const saved = await pool.query(
          'insert into summaries(match_id,cycle,innings,highlights) values($1,$2,$3,$4) on conflict (match_id,cycle,innings) do update set highlights=summaries.highlights returning highlights',
          [id, cycle, innings, JSON.stringify(items)],
        )
        event = { type: 'summary', cycle, innings, highlights: saved.rows[0].highlights }
      } else {
        const options = commentary(last)
        const result = await write(options)
        log.info({ seq, feature: 'commentary', model: result.model }, 'AI result')
        const saved = await pool.query(
          'update balls set commentary=coalesce(commentary,$3) where match_id=$1 and seq=$2 returning commentary',
          [id, seq, result.text],
        )
        event = { type: 'commentary', seq, text: saved.rows[0].commentary }
      }
      await connection.publish('match:' + id, 'insight:' + JSON.stringify(event))
      await pool.query('update outbox set sent_at=clock_timestamp() where id=$1', [task.id])
    },
    { connection, concurrency: 2 },
  )
  worker.on('error', warn)
  worker.on('failed', warn)
  let polling = false
  async function scan() {
    if (polling || connection.status !== 'ready') return
    polling = true
    try {
      const tasks = await pool.query(
        "select id from outbox where kind in ('commentary','innings_closed') and sent_at is null and created_at <= clock_timestamp() - ($1::int * interval '1 millisecond') order by created_at limit 32",
        [process.env.KB_EMBEDDED_MODEL === '1' ? 350 : 0],
      )
      if (tasks.rowCount)
        await queue.addBulk(
          tasks.rows.map(({ id }) => ({
            name: 'enrich',
            data: {},
            opts: {
              jobId: id,
              attempts: 3,
              backoff: { type: 'exponential', delay: 1000 },
              removeOnComplete: true,
              removeOnFail: true,
            },
          })),
        )
    } catch {
      warn()
    } finally {
      polling = false
    }
  }
  async function maintain() {
    try {
      const count = await pruneSimulation(pool)
      log.info(count, 'Simulation retention complete')
    } catch {
      log.warn('Simulation retention failed, will retry')
    }
  }
  const cleanup = process.env.KB_SIM_RETENTION === '72h' ? setInterval(maintain, 300000) : undefined
  if (cleanup) void maintain()
  const timer = setInterval(scan, 600)
  return async () => {
    clearInterval(cleanup)
    clearInterval(timer)
    await stopPush()
    await worker.close()
    await queue.close()
    await pool.end()
  }
}
