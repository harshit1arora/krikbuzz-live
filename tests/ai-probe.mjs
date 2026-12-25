import pg from 'pg'
import { respond, reviewer } from '../apps/server/src/ai'
import { facts } from '../apps/server/src/facts'
import { moderate } from '../apps/server/src/moderation'
import { setTimeout as pause } from 'node:timers/promises'
import check from 'node:assert/strict'

async function exerciseAI() {
  const host = process.env.KB_LOCAL_AI
  check.ok(host)
  await pause(15000)
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  try {
    const { current_cycle: cycle, last_seq: head } = (
      await pool.query("select current_cycle,last_seq from matches where id='demo'")
    ).rows[0]
    const rows = await facts(pool, 'demo', cycle, head)
    const { model, result } = await respond('who is the top scorer', rows, cycle, head, host)
    check.ok(model && result.grounded && result.sources.length)
    console.log('Ask model verified at', head)
  } finally {
    await pool.end()
  }
  const review = reviewer(host, (ok) => check.ok(ok))
  for (const [message, status] of [
    ['Great shot!', 'allowed'],
    ['You are worthless trash', 'blocked'],
  ]) {
    await pause(17000)
    check.equal((await moderate(message, review)).status, status)
    console.log('Model moderation verified', status)
  }
}
export const mixedProbe = exerciseAI().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
