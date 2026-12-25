import { expect, test, vi } from 'vitest'
import pg from 'pg'
import { Redis } from 'ioredis'
import { randomBytes } from 'node:crypto'
import { WebSocket } from 'ws'
import { createApp } from '../../apps/server/src/app'
import { settings } from '@krikbuzz/config'
import {
  seed,
  transaction,
  writeDelivery,
  lockMatch,
  withClient,
} from '../../apps/server/src/cricket/store'
import { hub } from '../../apps/server/src/realtime/hub'

// Private PostgreSQL temp tables, no real match resets and no changes to the shared Redis service.
test('with Redis disconnected the watchdog still delivers committed rows and excludes rollbacks', async () => {
  const cfg = settings()
  const pool = new pg.Pool({
    connectionString: cfg.DATABASE_URL,
    max: 1,
    options: '-c search_path=pg_temp',
  })
  const redis = new Redis(cfg.REDIS_URL, { lazyConnect: true })
  const app = createApp(async () => ({ database: true, redis: false, worker: false }))
  let service: ReturnType<typeof hub> | undefined, ws: WebSocket | undefined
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
    ]) {
      await pool.query('CREATE TEMP TABLE ' + table + ' (LIKE public.' + table + ' INCLUDING ALL)')
    }
    await seed(pool)
    service = hub(app, pool, redis, [], randomBytes(32))
    const base = await app.listen({ host: '127.0.0.1', port: 0 })
    const frames: Array<{ type: string; seq: number }> = []
    ws = new WebSocket(base.replace('http', 'ws') + '/ws?matchId=demo&since=0')
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString())))
    await vi.waitFor(() => expect(frames[0]?.type).toBe('hello'), { timeout: 5000 })
    const deliver = (rollback: boolean) =>
      withClient(pool, (c) =>
        transaction(c, async () => {
          const m = await lockMatch(c, 'demo')
          await writeDelivery(c, m!, Date.now())
          if (rollback) throw Error('Abort fixture')
        }),
      )
    await expect(deliver(true)).rejects.toThrow('Abort fixture')
    await deliver(false)
    await deliver(false)
    await vi.waitFor(
      () => expect(frames.filter((x) => x.type === 'ball').map((x) => x.seq)).toEqual([1, 2]),
      { timeout: 5000 },
    )
    expect(redis.status).toBe('wait')
    expect(service.stats().rooms[0]?.redisSignals).toBe(0)
    expect(
      (await pool.query("SELECT * FROM outbox WHERE sent_at IS NULL AND kind='ball'")).rowCount,
    ).toBe(2)
  } finally {
    ws?.terminate()
    await service?.close()
    redis.disconnect()
    await app.close()
    await pool.end()
  }
}, 45000)
