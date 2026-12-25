import { pushRoutes } from './push'
import { operationsRoutes } from './operations'
import { reviewer } from './ai'
import { askRoutes } from './ask'
import { chatRoutes } from './chat'
import type { Redis } from 'ioredis'
import { gameRoutes } from './game'
import { simulate } from './cricket/routes'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import cookie from '@fastify/cookie'
import type { Pool } from 'pg'
import { isIP } from 'node:net'
import {
  account,
  failure,
  loginInput,
  signupInput,
  profileInput,
  type Account,
} from '@krikbuzz/shared'
import { secret, digest, signAccess, readAccess, checkPassword, passwordHash } from './security'
export type AuthOptions = {
  chatRedis?: Redis
  realtime?: () => object
  pool: Pool
  key: Uint8Array
  origins: string[]
  secure: boolean
  behindProxy: boolean
  limit: (ip: string) => Promise<number>
}
const fields = 'id,email,name,role,avatar'
const publicFields = 'u.id,u.email,u.name,u.role,u.avatar'
const deny = (r: FastifyReply) =>
  r.code(401).send(failure('UNAUTHENTICATED', 'Please sign in again.'))
const invalid = (r: FastifyReply) =>
  r.code(400).send(failure('INVALID_INPUT', 'Check your name, email and password.'))
const unavailable = (r: FastifyReply) =>
  r.code(503).send(failure('BUSY', 'Sign-in is temporarily unavailable. Try again shortly.'))
const cookieName = 'kb_refresh'
export async function authRoutes(app: FastifyInstance, opts: AuthOptions) {
  const { pool, key } = opts
  await app.register(cookie)
  const cookieFlags = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: opts.secure,
    path: '/api/auth',
  }
  const dummy = await passwordHash(secret())
  let hashing = 0
  app.addHook('onRequest', async (req, r) => {
    r.header('Cache-Control', 'no-store')
    if (req.method === 'GET') return
    const origin = req.headers.origin
    const cookieAction = ['/api/auth/logout', '/api/auth/refresh'].includes(
      req.routeOptions.url || '',
    )
    if (
      (origin && !opts.origins.includes(origin)) ||
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (cookieAction && !origin && req.headers['x-krikbuzz'] !== 'web')
    ) {
      return r.code(403).send(failure('ORIGIN_DENIED', 'Request origin not allowed.'))
    }
  })
  pushRoutes(app, opts)
  async function issue(r: FastifyReply, user: Account, sid: string, raw: string, expires: Date) {
    const remaining = Math.max(1, Math.floor((expires.getTime() - Date.now()) / 1000))
    const token = await signAccess(key, user, sid, Math.min(900, remaining))
    r.setCookie(cookieName, raw, { ...cookieFlags, maxAge: remaining })
    return r.send({ user, token })
  }
  for (const signup of [true, false]) {
    app.post(signup ? '/api/auth/signup' : '/api/auth/login', async (req, r) => {
      const peer = req.headers['x-forwarded-for']
      const ip = opts.behindProxy && typeof peer === 'string' && isIP(peer) ? peer : req.ip
      const retry = await opts.limit(ip).catch(() => null)
      if (retry === null) return unavailable(r)
      if (retry > 0)
        return r
          .header('Retry-After', retry)
          .code(429)
          .send(failure('RATE_LIMITED', 'Too many attempts. Try again shortly.'))
      const data = (signup ? signupInput : loginInput).safeParse(req.body)
      if (!data.success) return invalid(r)
      const { email, password } = data.data
      if (hashing >= 4) return unavailable(r)
      let encoded = '',
        existing
      hashing++
      try {
        if (signup) encoded = await passwordHash(password)
        else {
          existing = (
            await pool.query('SELECT ' + fields + ',password_hash FROM users WHERE email=$1', [
              email,
            ])
          ).rows[0]
          const verified = await checkPassword(existing?.password_hash || dummy, password)
          if (!verified || !existing)
            return r.code(401).send(failure('BAD_CREDENTIALS', 'Email or password is incorrect.'))
        }
      } finally {
        hashing--
      }
      const raw = secret(),
        client = await pool.connect()
      try {
        await client.query('BEGIN')
        if (signup) {
          const name = signupInput.parse(data.data).name
          existing = (
            await client.query(
              'INSERT INTO users(email,name,password_hash) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING ' +
                fields,
              [email, name, encoded],
            )
          ).rows[0]
          if (!existing) {
            await client.query('ROLLBACK')
            return r
              .code(409)
              .send(failure('EMAIL_TAKEN', 'This email is already registered. Try signing in.'))
          }
        }
        const user = account.parse(existing)
        if (req.cookies[cookieName])
          await client.query(
            'UPDATE sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',
            [digest(req.cookies[cookieName])],
          )
        const session = (
          await client.query(
            "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '24 hours') RETURNING id,expires_at",
            [user.id, digest(raw)],
          )
        ).rows[0]
        await client.query('COMMIT')
        return issue(r.code(signup ? 201 : 200), user, session.id, raw, session.expires_at)
      } catch (err) {
        await client.query('ROLLBACK')
        throw err
      } finally {
        client.release()
      }
    })
  }
  app.post('/api/auth/refresh', async (req, r) => {
    const prior = req.cookies[cookieName]
    if (!prior) return deny(r)
    const raw = secret()
    // Compare and replace in one statement. A replay never rotates a second time.
    const row = (
      await pool.query(
        'UPDATE sessions s SET token_hash=$1 FROM users u WHERE u.id=s.user_id AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>now() RETURNING s.id as sid,s.expires_at,' +
          publicFields,
        [digest(raw), digest(prior)],
      )
    ).rows[0]
    if (!row) return deny(r)
    return issue(r, account.parse(row), row.sid, raw, row.expires_at)
  })
  app.post('/api/auth/logout', async (req, r) => {
    const raw = req.cookies[cookieName]
    if (raw)
      await pool.query(
        'UPDATE sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL',
        [digest(raw)],
      )
    return r.clearCookie(cookieName, cookieFlags).code(204).send()
  })
  async function authenticated(req: FastifyRequest) {
    const claims = await readAccess(key, req.headers.authorization)
    if (!claims) return null
    const row = (
      await pool.query(
        'SELECT ' +
          publicFields +
          ' FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2 AND s.revoked_at IS NULL AND s.expires_at>now()',
        [claims.id, claims.sid],
      )
    ).rows[0]
    return row ? account.parse(row) : null
  }
  gameRoutes(app, pool, authenticated)
  if (opts.chatRedis) askRoutes(app, pool, opts.chatRedis, authenticated)
  if (opts.chatRedis)
    chatRoutes(
      app,
      pool,
      opts.chatRedis,
      authenticated,
      reviewer(process.env.KB_LOCAL_AI, (model) =>
        app.log.info({ feature: 'moderation', model }, 'AI result'),
      ),
    )
  app.get('/api/auth/me', async (req, r) => {
    const user = await authenticated(req)
    return user ? { user } : deny(r)
  })
  app.patch('/api/auth/me', async (req, r) => {
    const user = await authenticated(req)
    if (!user) return deny(r)
    const profile = profileInput.safeParse(req.body)
    if (!profile.success)
      return r
        .code(400)
        .send(failure('INVALID_PROFILE', 'Choose an avatar and a display name of 1–32 characters.'))
    const result = await pool.query(
      'UPDATE users SET name=$1,avatar=$2 WHERE id=$3 RETURNING ' + fields,
      [profile.data.name, profile.data.avatar, user.id],
    )
    return { user: account.parse(result.rows[0]) }
  })
  async function adminOnly(req: FastifyRequest, r: FastifyReply) {
    const user = await authenticated(req)
    if (!user) return deny(r)
    if (user.role !== 'admin')
      return r.code(403).send(failure('FORBIDDEN', 'Admin access required.'))
  }
  operationsRoutes(app, opts, adminOnly)
  app.get('/api/debug/stats', { preHandler: adminOnly }, async () => ({
    node: process.env.HOSTNAME || 'local',
    uptimeSeconds: Math.floor(process.uptime()),
    databaseConnections: pool.totalCount,
    ...opts.realtime?.(),
  }))
  app.post<{ Params: { id: string } }>('/api/matches/:id/simulate', async (req, r) => {
    const user = await authenticated(req)
    if (!user) return deny(r)
    if (user.role !== 'admin')
      return r.code(403).send(failure('FORBIDDEN', 'Admin access required.'))
    return simulate(pool, req.params.id, req.body, user.id, r)
  })
}
