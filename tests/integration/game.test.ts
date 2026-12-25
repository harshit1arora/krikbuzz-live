import { randomUUID } from 'node:crypto'
import { test, expect } from 'vitest'
import { settings } from '@krikbuzz/config'
import { connectDatabase } from '@krikbuzz/database'
import { gameState, ranges, awards } from '@krikbuzz/shared'
import { createApp } from '../../apps/server/src/app'
import { gameRoutes, nextWindow } from '../../apps/server/src/game'
import {
  ensureMatch,
  transaction,
  writeDelivery,
  lockMatch,
} from '../../apps/server/src/cricket/store'

test('two servers serialize picks against a delivery, then settle at least 20 predicted overs', async () => {
  const { pool } = connectDatabase(settings().DATABASE_URL)
  const c = await pool.connect(),
    id = randomUUID()
  const users = ranges.map((name) => ({
    id: randomUUID(),
    name,
    role: 'fan' as const,
    email: randomUUID() + '@example.test',
    avatar: 'cup' as const,
  }))
  const servers = Array.from({ length: 2 }, () => {
    const app = createApp(async () => ({ database: true, worker: true, redis: true }))
    gameRoutes(app, pool, async (req) => users[Number(req.headers.authorization)] ?? null)
    return app
  })
  const hosts = await Promise.all(servers.map((app) => app.listen({ host: '127.0.0.1', port: 0 })))
  async function request(
    index: number,
    opts: { url: string; headers: Record<string, string>; method?: string; payload?: object },
  ) {
    const res = await fetch(hosts[index] + opts.url, {
      method: opts.method,
      headers: opts.payload
        ? { ...opts.headers, 'Content-Type': 'application/json' }
        : opts.headers,
      body: JSON.stringify(opts.payload),
    })
    const body = await res.json()
    return { statusCode: res.status, json: () => body }
  }
  const url = '/api/matches/' + id + '/'
  const pick = (i: number, payload: object, user = 0) =>
    request(i % 2, {
      method: 'POST',
      url: url + 'predictions',
      headers: { authorization: String(user) },
      payload,
    })
  async function ball() {
    return writeDelivery(c, (await lockMatch(c, id))!, Date.now())
  }
  try {
    await transaction(c, async () => {
      await ensureMatch(c, id)
      for (const u of users)
        await c.query("insert into users(id,name,email,password_hash) values($1,$2,$3,'test')", [
          u.id,
          u.name,
          u.email,
        ])
      await ball()
    })
    const input = { cycle: 1, innings: 1, over: 2, bucket: '0-5' }
    expect((await pick(0, input, -1)).statusCode).toBe(401)
    expect((await pick(0, { ...input, cycle: 2 })).statusCode).toBe(409)
    expect((await pick(0, { ...input, bucket: '4' })).statusCode).toBe(400)
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => pick(i, input)))
    expect(results.filter((x) => x.statusCode === 201)).toHaveLength(1)
    expect(results.filter((x) => x.statusCode === 409)).toHaveLength(7)
    await transaction(c, async () => {
      while ((await lockMatch(c, id))!.simulation.score.legal_balls < 6) await ball()
    })
    await c.query('begin')
    await ball()
    const late = pick(1, input, 2).then((x) => x)
    await c.query('commit')
    expect((await late).json().error.code).toBe('PREDICTION_LOCKED')
    await transaction(c, async () => {
      let count = 0
      for (let n = 0; n < 300 && count < 20; n++) {
        const m = (await lockMatch(c, id))!,
          w = nextWindow(m)
        if (w)
          for (const [i, bucket] of ranges.entries()) {
            await c.query(
              'insert into predictions(match_id,cycle,innings,over_no,user_id,bucket) values($1,$2,$3,$4,$5,$6) on conflict do nothing',
              [id, w.cycle, w.innings, w.over, users[i]!.id, bucket],
            )
          }
        const s = await ball()
        if (s.lastOver > 1 && (s.complete || s.legal_balls === 6 * s.lastOver) && n > 7) count++
      }
      expect(count).toBe(20)
      const scored = (
        await c.query(
          `select p.bucket,p.points,o.runs from predictions p join overs o using(match_id,cycle,innings,over_no) where p.match_id=$1 and o.status='closed'`,
          [id],
        )
      ).rows
      expect(scored.length).toBeGreaterThanOrEqual(60)
      for (const row of scored) {
        const actual = row.runs < 6 ? 0 : row.runs <= 10 ? 1 : 2
        expect(row.points).toBe([10, 3, 0][Math.abs(actual - ranges.indexOf(row.bucket))])
      }
    })
    const get = (endpoint: string, auth = false) =>
      request(0, { url: url + endpoint, headers: auth ? { authorization: '0' } : {} })
    const pub = gameState.parse((await get('leaderboard')).json())
    expect(pub.me).toBeNull()
    expect(pub.predictions).toEqual([])
    expect((await get('predictions/me')).statusCode).toBe(401)
    const mine = gameState.parse((await get('leaderboard', true)).json())
    expect(mine.me?.points).toBe(mine.predictions.reduce((n, p) => n + (p.points ?? 0), 0))
    expect(mine.entries).toHaveLength(3)
  } finally {
    await c.query('rollback')
    await Promise.all(servers.map((app) => app.close()))
    await transaction(c, async () => {
      for (const table of [
        'outbox',
        'predictions',
        'balls',
        'overs',
        'innings',
        'roster',
        'cycles',
      ])
        await c.query('delete from ' + table + ' where match_id=$1', [id])
      await c.query('delete from matches where id=$1', [id])
      await c.query('delete from users where id=any($1::uuid[])', [users.map((u) => u.id)])
    })
    c.release()
    await pool.end()
  }
}, 90000)
test('range edges and adjacency', () => {
  expect([0, 5, 6, 10, 11, 22].map((n) => awards(n).result)).toEqual([
    '0-5',
    '0-5',
    '6-10',
    '6-10',
    '11+',
    '11+',
  ])
  expect(awards(11).pointsByBucket).toEqual({ '0-5': 0, '6-10': 3, '11+': 10 })
})
