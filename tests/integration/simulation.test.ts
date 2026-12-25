import { expect, test } from 'vitest'
import pg from 'pg'
import { randomUUID, randomBytes } from 'node:crypto'
import { settings } from '@krikbuzz/config'
import { createApp } from '../../apps/server/src/app'
import { authRoutes } from '../../apps/server/src/auth'
import { signAccess } from '../../apps/server/src/security'
import { reads } from '../../apps/server/src/cricket/routes'
import { seed, tick } from '../../apps/server/src/cricket/store'

// One isolated SQL session shadows the live tables. Never reset the real demo in CI.
test('admin controls, paused practice, public history and continuity through reset', async () => {
  const pool = new pg.Pool({
    connectionString: settings().DATABASE_URL,
    max: 1,
    options: '-c search_path=pg_temp',
  })
  const app = createApp(async () => ({ database: true, redis: true, worker: true }))
  try {
    for (const table of [
      'matches',
      'players',
      'cycles',
      'roster',
      'innings',
      'overs',
      'balls',
      'outbox',
      'predictions',
      'audit',
      'chat_messages',
      'users',
      'sessions',
    ]) {
      await pool.query('CREATE TEMP TABLE ' + table + ' (LIKE public.' + table + ' INCLUDING ALL)')
    }
    await seed(pool)
    const key = randomBytes(32),
      user = {
        id: randomUUID(),
        role: 'admin' as const,
        name: 'A',
        email: 'test@example.test',
        avatar: 'ball' as const,
      },
      sid = randomUUID()
    await pool.query(
      "INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'A',$2,'fixture','admin')",
      [user.id, user.email],
    )
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,'fixture',now()+interval '1 hour')",
      [sid, user.id],
    )
    const token = await signAccess(key, user, sid)
    app.register(reads, { pool })
    app.register(authRoutes, {
      pool,
      key,
      secure: true,
      behindProxy: false,
      origins: [],
      limit: async () => 0,
    })
    const root = (await app.listen({ host: '127.0.0.1', port: 0 })) + '/api/matches'
    const change = (match: string, action: string, speed?: number, confirmCycle?: number) =>
      fetch(root + '/' + match + '/simulate', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ action, speed, confirmCycle }),
      })
    const read = async () =>
      (await (await fetch(root)).json()).find((x: { id: string }) => x.id === 'practice')
    const progress = async () => {
      const c = await pool.connect()
      try {
        // Advisory locks are global even for temp tables. The separate election test uses a unique ID.
        await expect(tick(c, 'practice', -1)).rejects.toThrow('generation')
        await tick(c, 'practice', 0)
      } finally {
        c.release()
      }
    }
    expect((await change('demo', 'stop')).status).toBe(202)
    expect((await (await fetch(root)).json())[0].status).toBe('live')
    expect((await change('demo', 'start', 4)).status).toBe(400)
    expect((await change('missing', 'start')).status).toBe(404)
    expect((await change('practice', 'start', 0)).status).toBe(400)
    await progress()
    expect((await read()).lastSeq).toBe(0)
    expect((await change('practice', 'start', 1)).status).toBe(202)
    await progress()
    expect(await read()).toMatchObject({ lastSeq: 1, cycle: 1, speed: 1 })
    await change('practice', 'stop')
    await progress()
    expect(await read()).toMatchObject({ lastSeq: 1, status: 'paused' })
    await pool.query(
      "insert into predictions(match_id,cycle,innings,over_no,user_id,bucket) values('practice',1,1,2,$1,'0-5')",
      [user.id],
    )
    const inspect = (path: string) =>
      fetch(root.replace('/api/matches', '/api/admin/') + path, {
        headers: { authorization: 'Bearer ' + token },
      })
    const report = await inspect('operations')
    expect(report.status).toBe(200)
    expect((await report.json()).matches[1]).toMatchObject({
      id: 'practice',
      cycle: 1,
      pending: 1,
      seq: 1,
    })
    expect((await change('practice', 'reset')).status).toBe(400)
    expect((await change('practice', 'reset', undefined, 2)).status).toBe(409)
    const concurrent = await Promise.all([
      change('practice', 'reset', undefined, 1),
      change('practice', 'reset', undefined, 1),
    ])
    expect(concurrent.map((r) => r.status).sort()).toEqual([202, 409])
    expect(await concurrent.find((r) => r.ok)!.json()).toMatchObject({
      cycle: 2,
      voided: 1,
      lastSeq: 1,
    })
    expect((await pool.query('select void,points from predictions')).rows[0]).toEqual({
      void: true,
      points: null,
    })
    const log = await (await inspect('audit?match=practice')).json()
    expect(log.entries).toHaveLength(3)
    expect(log.entries[0]).toMatchObject({ match: 'practice', actor: 'A', actorId: user.id })
    expect(log.entries[0].action).toContain('cycle=1 seq=1 next=2 voided=1')
    expect((await inspect('audit?match=bad')).status).toBe(400)
    await progress()
    expect(await read()).toMatchObject({ lastSeq: 2, cycle: 2, status: 'live' })
    const url = root + '/practice/balls'
    expect((await fetch(url + '?since=-1')).status).toBe(400)
    expect((await fetch(root + '/missing/balls')).status).toBe(404)
    const page = await (await fetch(url + '?since=1&through=2')).json()
    expect(page.balls).toHaveLength(1)
    expect(page.balls[0]).toMatchObject({
      type: 'ball',
      seq: 2,
      cycle: 2,
      innings: 1,
      over: 1,
      ball_in_over: 1,
      score: (await read()).score,
    })
    expect((await pool.query('SELECT * FROM audit')).rowCount).toBe(4)
    await pool.query(
      "insert into audit(user_id,match_id,action) select $1,'demo','test' from generate_series(1,27)",
      [user.id],
    )
    const first = await (await inspect('audit?match=demo')).json()
    expect(first.entries).toHaveLength(25)
    const next = await (await inspect('audit?match=demo&before=' + first.next)).json()
    expect(next.entries).toHaveLength(3)
    expect(new Set([...first.entries, ...next.entries].map((e) => e.id)).size).toBe(28)
    expect(next.next).toBeNull()
  } finally {
    await app.close()
    await pool.end()
  }
}, 45000)
