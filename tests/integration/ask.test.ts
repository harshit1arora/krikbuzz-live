import { test, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import pg from 'pg'
import { settings } from '@krikbuzz/config'
import { createApp } from '../../apps/server/src/app'
import { askRoutes } from '../../apps/server/src/ask'
import { seed, lockMatch, writeDelivery } from '../../apps/server/src/cricket/store'
test('ask is private, head-bound, and limited to ten attempts across replicas', async () => {
  const cfg = settings()
  const pool = new pg.Pool({
    connectionString: cfg.DATABASE_URL,
    max: 1,
    options: '-c search_path=pg_temp',
  })
  const redis = new Redis(cfg.REDIS_URL)
  const user = {
    id: randomUUID(),
    email: 'fan@example.test',
    name: 'Tester',
    role: 'fan' as const,
    avatar: 'ball' as const,
  }
  const apps = [0, 1].map(() =>
    createApp(async () => ({ database: true, redis: true, worker: true })),
  )
  const room = randomUUID()
  try {
    for (const t of [
      'matches',
      'cycles',
      'innings',
      'overs',
      'roster',
      'balls',
      'players',
      'predictions',
      'outbox',
    ])
      await pool.query('create temp table ' + t + ' (like public.' + t + ' including all)')
    await seed(pool)
    const c = await pool.connect()
    try {
      const { ensureMatch } = await import('../../apps/server/src/cricket/store')
      await ensureMatch(c, room)
      for (let n = 0; n < 3; n++) await writeDelivery(c, (await lockMatch(c, room))!, Date.now())
    } finally {
      c.release()
    }
    for (const app of apps)
      askRoutes(app, pool, redis, async (req) =>
        req.headers.authorization === 'fan' ? user : null,
      )
    const hosts = await Promise.all(apps.map((app) => app.listen({ host: '127.0.0.1', port: 0 })))
    const request = (question: string, node = 0, authorization = 'fan') =>
      fetch(hosts[node] + '/api/matches/' + room + '/ask', {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json' },
        body: JSON.stringify({ question }),
      })
    expect((await request('score', 0, 'guest')).status).toBe(401)
    expect((await request(' ')).status).toBe(400)
    expect((await request('x'.repeat(281))).status).toBe(400)
    expect(await (await request('score')).json()).toMatchObject({
      cycle: 1,
      lastSeq: 3,
      sources: [[1, 3]],
      grounded: true,
    })
    expect(await (await request('Who wins?', 1)).json()).toMatchObject({
      grounded: false,
      sources: [],
    })
    const conn = await pool.connect()
    try {
      await writeDelivery(conn, (await lockMatch(conn, room))!, Date.now())
    } finally {
      conn.release()
    }
    expect(await (await request('score', 1)).json()).toMatchObject({
      lastSeq: 4,
      sources: [[1, 4]],
    })
    for (let i = 0; i < 7; i++) expect((await request('score', i % 2)).status).toBe(200)
    const limited = await request('last ball', 1)
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  } finally {
    await Promise.all(apps.map((app) => app.close()))
    redis.disconnect()
    await pool.end()
  }
}, 60000)
