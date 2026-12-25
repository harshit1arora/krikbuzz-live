import { test, expect, vi } from 'vitest'
import { randomUUID, randomBytes } from 'node:crypto'
import pg from 'pg'
import { Redis } from 'ioredis'
import { WebSocket } from 'ws'
import { settings } from '@krikbuzz/config'
import { seed } from '../../apps/server/src/cricket/store'
import { createApp } from '../../apps/server/src/app'
import { hub } from '../../apps/server/src/realtime/hub'
import { chatRoutes, recentChat } from '../../apps/server/src/chat'
import { gameRoutes } from '../../apps/server/src/game'
import type { Account } from '@krikbuzz/shared'

test('room privacy, two-node rolling limits, approval and removal use durable state', async () => {
  const cfg = settings()
  const pool = new pg.Pool({
    connectionString: cfg.DATABASE_URL,
    max: 1,
    options: '-c search_path=pg_temp',
  })
  const redis = new Redis(cfg.REDIS_URL)
  const roles = ['fan', 'admin', 'fan'] as const
  const users: Account[] = roles.map((role, i) => ({
    id: randomUUID(),
    name: 'Fan ' + i,
    email: randomUUID() + '@example.test',
    avatar: 'ball',
    role,
  }))
  const apps = [0, 1].map(() =>
    createApp(async () => ({ database: true, redis: true, worker: true })),
  )
  let service: ReturnType<typeof hub> | undefined
  let socket: WebSocket | undefined
  try {
    for (const table of [
      'matches',
      'users',
      'chat_messages',
      'audit',
      'players',
      'cycles',
      'roster',
      'innings',
      'overs',
      'balls',
      'outbox',
      'predictions',
    ])
      await pool.query('create temp table ' + table + ' (like public.' + table + ' including all)')
    await seed(pool)
    for (const user of users)
      await pool.query("insert into users(id,name,email,password_hash) values($1,$2,$3,'test')", [
        user.id,
        user.name,
        user.email,
      ])
    for (const app of apps) {
      chatRoutes(app, pool, redis, async (req) => users[Number(req.headers.authorization)] ?? null)
      gameRoutes(app, pool, async () => null)
    }
    service = hub(apps[1]!, pool, redis, [], randomBytes(32))
    const hosts = await Promise.all(apps.map((a) => a.listen({ host: '127.0.0.1', port: 0 })))
    const frames: Array<{ type: string; id: string; text: string }> = []
    socket = new WebSocket(hosts[1]!.replace('http', 'ws') + '/ws?matchId=demo')
    socket.on('message', (raw) => frames.push(JSON.parse(raw.toString())))
    await vi.waitFor(() => expect(frames[0]?.type).toBe('hello'), { timeout: 10000 })
    const request = (user: number, body?: object, suffix = '', node = 0, id = 'demo') =>
      fetch(hosts[node] + '/api/matches/' + id + '/chat' + suffix, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: String(user), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    expect((await request(-1, { text: 'Guest' })).status).toBe(401)
    expect((await request(2, { text: ' ' })).status).toBe(400)
    expect((await request(2, { text: 'a'.repeat(281) })).status).toBe(400)
    expect((await request(2, { text: 'I will kill you' })).status).toBe(422)
    expect((await request(2, { text: 'weapon' })).status).toBe(422)
    expect((await request(0, undefined, '/review')).status).toBe(403)
    const queue = (await (await request(1, undefined, '/review')).json()).items
    expect(queue.map((m: { status: string }) => m.status)).toEqual(['held', 'blocked'])
    const snapshot = async () => (await fetch(hosts[0] + '/api/matches/demo/snapshot')).json()
    expect((await snapshot()).chat).toEqual([])
    const posts = await Promise.all(
      Array.from({ length: 5 }, (_, i) => request(0, { text: 'Delivery ' + i }, '', i % 2)),
    )
    expect(posts.map((r) => r.status)).toEqual([201, 201, 201, 201, 201])
    const limited = await request(0, { text: 'Sixth' }, '', 1)
    expect(limited.status).toBe(429)
    const delay = Number(limited.headers.get('retry-after'))
    expect(delay).toBeGreaterThan(0)
    expect(delay).toBeLessThanOrEqual(10)
    expect((await request(0, { text: 'Different room' }, '', 1, 'practice')).status).toBe(201)
    await vi.waitFor(() => expect(frames.filter((f) => f.type === 'chat')).toHaveLength(5), {
      timeout: 6000,
    })
    expect(
      frames.filter((f) => f.type === 'chat').every((f) => f.text.startsWith('Delivery')),
    ).toBe(true)
    const first = (await posts[0]!.json()).message
    expect(Object.keys(first).sort()).toEqual(['id', 'text', 'ts', 'user'])
    const mod = (user: number, id: string, action: string) =>
      request(user, { action }, '/' + id + '/moderate')
    expect((await mod(0, first.id, 'remove')).status).toBe(403)
    expect((await mod(1, first.id, 'remove')).status).toBe(200)
    expect((await mod(1, queue[1].id, 'approve')).status).toBe(409)
    expect((await mod(1, queue[0].id, 'approve')).status).toBe(200)
    await vi.waitFor(
      () => expect(frames.some((f) => f.type === 'chat_removed' && f.id === first.id)).toBe(true),
      { timeout: 5000 },
    )
    const messages = (await snapshot()).chat
    expect(messages).toHaveLength(5)
    expect(JSON.stringify(messages)).not.toContain('kill you')
    expect((await pool.query('select * from audit')).rowCount).toBe(2)
    await new Promise((resolve) => setTimeout(resolve, delay * 1000 + 100))
    expect((await request(0, { text: 'Recovered' }, '', 1)).status).toBe(201)
    expect((await request(0, { text: 'Recovered' })).status).toBe(422)
    await pool.query(
      `insert into chat_messages(match_id,user_id,text,status,created_at) select 'demo',$1,'Row '||n,'allowed',now()+n*interval '1 second' from generate_series(1,55)n`,
      [users[0]!.id],
    )
    const tail = await recentChat(pool, 'demo')
    expect(tail).toHaveLength(50)
    expect(tail[0]?.text).toBe('Row 6')
    expect(tail.at(-1)?.text).toBe('Row 55')
  } finally {
    socket?.terminate()
    await service?.close()
    await Promise.all(apps.map((app) => app.close()))
    redis.disconnect()
    await pool.end()
  }
}, 90000)
