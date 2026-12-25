import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import type { Pool } from 'pg'
import Fastify from 'fastify'
import { test, expect, vi } from 'vitest'
import webpush from 'web-push'
import { pushKeys, deliver } from '../../apps/worker/src/push'
import { pushRoutes, subscription } from '../../apps/server/src/push'

const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/example',
  keys: {
    auth: randomBytes(16).toString('base64url'),
    p256dh: webpush.generateVAPIDKeys().publicKey,
  },
}
test('only allow known push services and valid device keys', () => {
  for (const endpoint of [
    'https://example.org/',
    'http://fcm.googleapis.com/fcm/send/foo',
    'https://fcm.googleapis.com.example.org/fcm/send/foo',
    'https://push.apple.com@localhost/',
  ])
    expect(subscription.safeParse({ ...device, endpoint }).success).toBe(false)
  expect(
    subscription.safeParse({ ...device, keys: { ...device.keys, p256dh: 'a'.repeat(87) } }).success,
  ).toBe(false)
})
test('subscription lifecycle, stable signer, delivery filters, stale alerts and expired endpoints', async () => {
  const db = new PGlite()
  const app = Fastify()
  try {
    await db.exec(readFileSync('packages/database/migrations/0002_sleepy_sister_grimm.sql', 'utf8'))
    const pool = {
      query: async (sql: string, args: unknown[]) => {
        const result = await db.query(sql, args)
        return { ...result, rowCount: result.affectedRows }
      },
    } as unknown as Pool
    const keys = await pushKeys(pool)
    expect((await pushKeys(pool)).publicKey).toBe(keys.publicKey)
    pushRoutes(app, { pool, behindProxy: false, limit: async () => 0 })
    const base = await app.listen({ port: 0, host: '127.0.0.1' })
    expect(await (await fetch(base + '/api/push/key')).json()).toEqual({ key: keys.publicKey })
    const preferences = { demo: true, practice: false, batting: 'India', silent: true }
    const post = (action: string, sub = device) =>
      fetch(base + '/api/push/device', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, subscription: sub, preferences }),
      }).then(async (r) => ({ statusCode: r.status, ...(await r.json()) }))
    expect((await post('save')).statusCode).toBe(200)
    expect((await post('read')).preferences).toEqual(preferences)
    const wrong = {
      ...device,
      keys: { ...device.keys, auth: randomBytes(16).toString('base64url') },
    }
    expect((await post('save', wrong)).statusCode).toBe(409)
    await post('remove', wrong)
    const job = {
      match_id: 'demo',
      created_at: new Date(Date.now() + 10),
      payload: { seq: 4, batting: 'India', body: 'Wicket' },
    }
    const send = vi
      .fn<typeof webpush.sendNotification>()
      .mockResolvedValue({ statusCode: 201, headers: {}, body: '' })
    await deliver(pool, keys, { ...job, match_id: 'practice' }, send)
    await deliver(pool, keys, { ...job, payload: { ...job.payload, batting: 'Australia' } }, send)
    await deliver(pool, keys, { ...job, created_at: new Date(0) }, send)
    expect(send).not.toHaveBeenCalled()
    await deliver(pool, keys, job, send)
    expect(send).toHaveBeenCalledOnce()
    const [target, body, options] = send.mock.calls[0]!
    expect(JSON.parse(String(body))).toEqual({
      match: 'demo',
      seq: 4,
      silent: true,
      body: 'Wicket',
    })
    expect(webpush.generateRequestDetails(target, String(body), options).headers).toHaveProperty(
      'Authorization',
    )
    send.mockRejectedValueOnce({ statusCode: 410 })
    await deliver(pool, keys, job, send)
    expect((await post('read')).preferences).toBeNull()
    await post('save')
    await post('remove')
    expect((await post('read')).preferences).toBeNull()
  } finally {
    await app.close()
    await db.close()
  }
}, 90000)
