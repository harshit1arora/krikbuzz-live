import { test, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { connectDatabase } from '@krikbuzz/database'
import { settings } from '@krikbuzz/config'
test('real PostgreSQL rejects repeated picks, invalid ranges and repeated sequences', async () => {
  const { pool } = connectDatabase(settings().DATABASE_URL)
  const c = await pool.connect()
  const m = randomUUID(),
    u = randomUUID(),
    p = randomUUID()
  async function reject(sql: string, params: string[], code: string) {
    await c.query('SAVEPOINT constraint_test')
    await expect(c.query(sql, params)).rejects.toMatchObject({ code })
    await c.query('ROLLBACK TO constraint_test')
  }
  try {
    await c.query('BEGIN')
    await c.query(
      "INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'Fan','placeholder')",
      [u, u + '@example.test'],
    )
    await c.query("INSERT INTO matches(id,title,team_a,team_b) VALUES($1,'Test','A','B')", [m])
    await c.query('INSERT INTO cycles(match_id,cycle) VALUES($1,1)', [m])
    await c.query("INSERT INTO innings(match_id,cycle,innings,team) VALUES($1,1,1,'A')", [m])
    await c.query('INSERT INTO overs(match_id,cycle,innings,over_no) VALUES($1,1,1,1)', [m])
    await c.query("INSERT INTO players(id,name) VALUES($1,'Player')", [p])
    const pick =
      'INSERT INTO predictions(match_id,cycle,innings,over_no,user_id,bucket) VALUES($1,1,1,1,$2,$3)'
    await reject(pick, [m, u, 'other'], '23514')
    await c.query(pick, [m, u, '6-10'])
    await reject(pick, [m, u, '11+'], '23505')
    const delivery =
      "INSERT INTO balls(match_id,cycle,innings,over_no,seq,ball_in_over,legal,batter,bowler,score_after) VALUES($1,1,1,1,1,1,true,$2,$2,'{}')"
    await c.query(delivery, [m, p])
    await reject(delivery, [m, p], '23505')
  } finally {
    await c.query('ROLLBACK')
    c.release()
    await pool.end()
  }
})
