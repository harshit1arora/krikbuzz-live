import { expect, test } from 'vitest'
import { randomUUID } from 'node:crypto'
import { connectDatabase } from '@krikbuzz/database'
import { settings } from '@krikbuzz/config'
import {
  ensureMatch,
  writeDelivery,
  lockMatch,
  transaction,
  tick,
} from '../../apps/server/src/cricket/store'
import { verifyCycle } from '../../apps/server/src/cricket/rebuild'
import { acquire } from '../../apps/server/src/cricket/scheduler'
test('single leader, rollback and full PostgreSQL replay through a cycle boundary', async () => {
  const { pool } = connectDatabase(settings().DATABASE_URL)
  const c = await pool.connect(),
    other = await pool.connect(),
    id = randomUUID()
  try {
    await c.query('BEGIN')
    await ensureMatch(c, id)
    expect(await acquire(c, id)).toBe(1)
    expect(await acquire(other, id)).toBeNull()
    await c.query('SAVEPOINT crash')
    await writeDelivery(c, (await lockMatch(c, id))!, Date.now())
    await c.query('ROLLBACK TO crash')
    expect((await lockMatch(c, id))!.last_seq).toBe(0)
    expect((await c.query('SELECT * FROM balls WHERE match_id=$1', [id])).rowCount).toBe(0)
    for (let n = 0; n < 100; n++) {
      const m = (await lockMatch(c, id))!
      await writeDelivery(c, m, Date.now())
      if (m.simulation.score.complete && m.simulation.score.innings === 2) break
    }
    const rebuilt = await verifyCycle(c, id, 1)
    expect(rebuilt.score.complete).toBe(true)
    expect(rebuilt.score.innings).toBe(2)
    const next = await verifyCycle(c, id, 2)
    expect(next.lastSeq).toBe(rebuilt.lastSeq + 1)
    expect(next.score).toEqual((await lockMatch(c, id))!.simulation.score)
    const totals = await c.query(
      "SELECT sum(runs)::int AS total,count(*)::int AS n FROM overs WHERE match_id=$1 AND cycle=1 AND status='closed'",
      [id],
    )
    const innings = await c.query(
      'SELECT sum(runs)::int AS total FROM innings WHERE match_id=$1 AND cycle=1',
      [id],
    )
    expect(totals.rows[0].total).toBe(innings.rows[0].total)
    const events = await c.query("SELECT * FROM outbox WHERE match_id=$1 AND kind='ball'", [id])
    expect(events.rowCount).toBe(next.lastSeq)
    await c.query("UPDATE balls SET score_after='{}' WHERE match_id=$1 AND seq=2", [id])
    await expect(verifyCycle(c, id, 1)).rejects.toThrow('Score mismatch at seq 2')
  } finally {
    await c.query('ROLLBACK')
    c.release(true)
    other.release(true)
    await pool.end()
  }
}, 60000)
test('tick refuses a stale generation and rolls back', async () => {
  const { pool } = connectDatabase(settings().DATABASE_URL)
  const c = await pool.connect()
  try {
    await expect(tick(c, randomUUID(), -1)).rejects.toThrow('generation')
    await transaction(c, async () => {
      await c.query('SELECT 1')
    })
  } finally {
    c.release()
    await pool.end()
  }
})
