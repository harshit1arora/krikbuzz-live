import type { Redis } from 'ioredis'
import type { Pool } from 'pg'
import type { FastifyBaseLogger } from 'fastify'
import { transaction, withClient } from '../cricket/store'
import { insightEvent } from '@krikbuzz/shared'
import { chatUpdate } from '../chat'
import type { Room } from './room'

// Only wakeups go through Redis. The ordered ball log remains authoritative.
export async function dispatch(pool: Pool, redis: Redis) {
  if (redis.status !== 'ready') return
  return withClient(pool, (c) =>
    transaction(c, async () => {
      const { rows } = await c.query<{ id: string; match_id: string }>(
        `SELECT id,match_id FROM outbox WHERE sent_at IS NULL AND kind='ball' ORDER BY created_at LIMIT 128 FOR UPDATE SKIP LOCKED`,
      )
      if (!rows.length) return
      await Promise.all(
        [...new Set(rows.map((x) => x.match_id))].map((id) => redis.publish('match:' + id, 'ball')),
      )
      await c.query('UPDATE outbox SET sent_at=clock_timestamp() WHERE id=ANY($1::uuid[])', [
        rows.map((x) => x.id),
      ])
    }),
  )
}
export function bus(pool: Pool, redis: Redis, rooms: Map<string, Room>, log: FastifyBaseLogger) {
  const sub = redis.duplicate({ enableOfflineQueue: true, commandTimeout: undefined })
  let stopped = false,
    lastWarning = 0
  function warn() {
    if (Date.now() - lastWarning > 10000) {
      lastWarning = Date.now()
      log.warn('Realtime wakeup unavailable, checking durable history')
    }
  }
  sub.on('error', warn)
  sub.on('message', (channel, message) => {
    if (message.startsWith('insight:')) {
      try {
        rooms.get(channel.slice(6))?.announce(insightEvent.parse(JSON.parse(message.slice(8))))
      } catch {
        warn()
      }
    }
    if (message.startsWith('chat:')) {
      const room = rooms.get(channel.slice(6))
      if (room && room.stats().sockets)
        void chatUpdate(pool, room.id, message.slice(5))
          .then((data) => {
            if (data) room.announce(data)
          })
          .catch(warn)
    }
    if (message === 'ball') void rooms.get(channel.slice(6))?.wake(true).catch(warn)
  })
  sub.on('ready', () => {
    void sub.subscribe(...[...rooms.keys()].map((id) => 'match:' + id)).catch(warn)
  })
  let delivery: Promise<unknown> | undefined
  const publish = setInterval(() => {
    if (stopped || delivery) return
    delivery = dispatch(pool, redis)
      .catch(warn)
      .finally(() => {
        delivery = undefined
      })
  }, 250)
  function reconcile() {
    for (const room of rooms.values()) void room.refresh().catch(warn)
  }
  reconcile()
  const watchdog = setInterval(reconcile, 500)
  return async () => {
    stopped = true
    clearInterval(publish)
    clearInterval(watchdog)
    sub.disconnect()
    await delivery
  }
}
