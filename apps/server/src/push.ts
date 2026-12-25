import { z } from 'zod'
import { ECDH } from 'node:crypto'
import { isIP } from 'node:net'
import type { FastifyInstance } from 'fastify'
import type { AuthOptions } from './auth'

// Only accept browser push services, never arbitrary outbound URLs.
export const subscription = z.object({
  endpoint: z
    .string()
    .max(1800)
    .regex(
      /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/|(?:[a-z0-9-]+\.)?push\.apple\.com\/|(?:[a-z0-9-]+\.)+notify\.windows\.com\/)[A-Za-z0-9_~:%?=+&./-]+$/,
    ),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z
      .string()
      .regex(/^[\w-]{87}$/)
      .refine((s) => {
        try {
          const b = Buffer.from(s, 'base64url')
          return b[0] === 4 && ECDH.convertKey(b, 'prime256v1').length === 65
        } catch {
          return false
        }
      }),
  }),
})
export const preferences = z
  .object({
    demo: z.boolean(),
    practice: z.boolean(),
    batting: z.enum(['all', 'India', 'Australia']),
    silent: z.boolean(),
  })
  .strict()
  .refine((v) => v.demo || v.practice)
export function pushRoutes(
  app: FastifyInstance,
  opts: Pick<AuthOptions, 'pool' | 'limit' | 'behindProxy'>,
) {
  const { pool } = opts
  app.get('/api/push/key', async (_, r) => {
    const row = (await pool.query('select public_key from push_keys where id=1')).rows[0]
    return row ? { key: row.public_key } : r.code(503).send({ error: 'Push starting' })
  })
  app.post('/api/push/device', async (req, r) => {
    const peer = req.headers['x-forwarded-for']
    const ip = opts.behindProxy && typeof peer === 'string' && isIP(peer) ? peer : req.ip
    if (await opts.limit('push:' + ip))
      return r.code(429).send({ error: 'Try again in one minute' })
    const parsed = z
      .discriminatedUnion('action', [
        z.object({ action: z.literal('read'), subscription }),
        z.object({ action: z.literal('remove'), subscription }),
        z.object({ action: z.literal('save'), subscription, preferences }),
      ])
      .safeParse(req.body)
    if (!parsed.success) return r.code(400).send({ error: 'Invalid push configuration' })
    const d = parsed.data
    const { endpoint, keys } = d.subscription
    const args = [endpoint, keys.auth, keys.p256dh]
    if (d.action === 'read') {
      const row = (
        await pool.query(
          'select demo,practice,batting,silent from push_devices where endpoint=$1 and auth=$2 and p256dh=$3',
          args,
        )
      ).rows[0]
      return { preferences: row ?? null }
    }
    if (d.action === 'remove') {
      await pool.query('delete from push_devices where endpoint=$1 and auth=$2 and p256dh=$3', args)
      return { ok: true }
    }
    const p = d.preferences
    const result = await pool.query(
      `insert into push_devices(endpoint,auth,p256dh,demo,practice,batting,silent) values($1,$2,$3,$4,$5,$6,$7)
 on conflict(endpoint) do update set demo=$4,practice=$5,batting=$6,silent=$7,created_at=now()
 where push_devices.auth=$2 and push_devices.p256dh=$3`,
      [...args, p.demo, p.practice, p.batting, p.silent],
    )
    return result.rowCount ? { ok: true } : r.code(409).send({ error: 'Subscription changed' })
  })
}
