import type { Pool, PoolClient } from 'pg'
import type { FastifyBaseLogger } from 'fastify'
import { tick } from './store'
// A session lock must stay on its original connection until disconnect.
export async function acquire(c: PoolClient, id: string) {
  const got = await c.query('SELECT pg_try_advisory_lock(hashtextextended($1, 5)) as leader', [id])
  if (!got.rows[0].leader) return null
  const m = await c.query(
    'UPDATE matches SET generation=generation+1 WHERE id=$1 RETURNING generation',
    [id],
  )
  if (!m.rowCount) throw Error('Unknown simulator')
  return Number(m.rows[0].generation)
}
export function schedule(
  pool: Pool,
  id: string,
  log: FastifyBaseLogger,
  committed?: (id: string) => void,
) {
  let closed = false,
    leader: PoolClient | undefined,
    generation = 0,
    timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<void> | undefined
  function release() {
    const old = leader
    leader = undefined
    old?.release(true)
  }
  async function run() {
    let delay = 5000
    try {
      if (!leader) {
        const c = await pool.connect()
        leader = c
        c.once('error', () => {
          if (leader === c) release()
        })
        const g = await acquire(c, id)
        if (g === null) {
          release()
          return
        }
        generation = g
        log.info({ matchId: id, generation }, 'Simulator leader acquired')
      }
      const started = performance.now()
      delay = Math.max(
        10,
        (await tick(leader, id, generation, committed)) - (performance.now() - started),
      )
    } catch (err) {
      release()
      log.error({ matchId: id, err }, 'Simulator paused, retrying election')
    } finally {
      if (!closed)
        timer = setTimeout(() => {
          pending = run()
        }, delay)
    }
  }
  pending = run()
  return async () => {
    closed = true
    clearTimeout(timer)
    await pending
    release()
  }
}
