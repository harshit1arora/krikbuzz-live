import { test, expect } from 'vitest'
import { randomUUID, randomBytes } from 'node:crypto'
import { Redis } from 'ioredis'
import { settings } from '@krikbuzz/config'
import { connectDatabase } from '@krikbuzz/database'
import { createApp } from '../../apps/server/src/app'
import { authRoutes } from '../../apps/server/src/auth'
import { throttle } from '../../apps/server/src/limits'
import { digest, signAccess } from '../../apps/server/src/security'
import { authResponse } from '@krikbuzz/shared'

test('two replicas share revocation, rotation, role checks and a rolling authentication limit', async () => {
  const cfg = settings(),
    { pool } = connectDatabase(cfg.DATABASE_URL),
    redis = new Redis(cfg.REDIS_URL)
  const id = randomUUID(),
    email = id + '@example.test',
    password = randomUUID(),
    key = randomBytes(32)
  const input = { email: email.toUpperCase(), password, name: 'Tester', role: 'admin' }
  const origin = 'http://localhost:4380'
  const servers = [0, 1].map(() =>
    createApp(async () => ({ database: true, redis: true, worker: true })),
  )
  try {
    const bases = await Promise.all(
      servers.map((app) => {
        app.register(authRoutes, {
          pool,
          key,
          secure: true,
          behindProxy: false,
          origins: [origin],
          limit: () => throttle(redis, id),
        })
        return app.listen({ host: '127.0.0.1', port: 0 })
      }),
    )
    const call = (
      i: number,
      path: string,
      body?: unknown,
      token?: string,
      cookie?: string,
      site = origin,
    ) =>
      fetch(bases[i] + '/api/' + path, {
        method:
          path === 'auth/me' && body
            ? 'PATCH'
            : path === 'auth/me' || path === 'debug/stats' || path.startsWith('admin/')
              ? 'GET'
              : 'POST',
        headers: {
          origin: site,
          ...(cookie ? { cookie } : {}),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    const signup = await call(0, 'auth/signup', input)
    expect(signup.status).toBe(201)
    const original = signup.headers.get('set-cookie')!
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) expect(original).toContain(flag)
    const cookie = original.split(';')[0]!
    const response = await signup.json()
    expect(Object.keys(response.user).sort()).toEqual(['avatar', 'email', 'id', 'name', 'role'])
    const { token, user } = authResponse.parse(response)
    expect(user).toMatchObject({ role: 'fan', email, name: 'Tester', avatar: 'ball' })
    const stored = (
      await pool.query(
        'SELECT u.password_hash,s.token_hash,s.id FROM users u JOIN sessions s ON u.id=s.user_id WHERE u.id=$1',
        [user.id],
      )
    ).rows[0]
    expect(stored.password_hash).toMatch(/^\$argon2id\$/)
    expect(stored.token_hash).toBe(digest(cookie.split('=')[1]!))
    expect((await call(1, 'auth/signup', input)).status).toBe(409)
    expect((await call(0, 'auth/login', { email, password: 'wrong' })).status).toBe(401)
    expect((await call(1, 'auth/me')).status).toBe(401)
    expect((await call(1, 'auth/me', undefined, token)).status).toBe(200)
    const expired = await signAccess(key, user, stored.id, -60)
    expect((await call(0, 'auth/me', undefined, expired)).status).toBe(401)
    expect((await call(1, 'matches/demo/simulate', { action: 'reset' }, token)).status).toBe(403)
    expect(
      (await call(1, 'auth/me', { avatar: 'star', name: 'Name', role: 'admin' }, token)).status,
    ).toBe(400)
    expect((await call(0, 'auth/me', { avatar: 'star', name: 'Name' }, token)).status).toBe(200)
    expect(
      (await call(0, 'auth/refresh', undefined, undefined, cookie, 'https://unrelated.example'))
        .status,
    ).toBe(403)
    const both = await Promise.all(
      [0, 1].map((i) => call(i, 'auth/refresh', undefined, undefined, cookie)),
    )
    expect(both.map((r) => r.status).sort()).toEqual([200, 401])
    const rotated = both.find((r) => r.ok)!
    const activeCookie = rotated.headers.get('set-cookie')!.split(';')[0]!
    expect(activeCookie).not.toBe(cookie)
    const fresh = authResponse.parse(await rotated.json())
    expect(fresh.user).toMatchObject({ avatar: 'star', name: 'Name' })
    expect((await call(1, 'auth/logout', undefined, undefined, activeCookie)).status).toBe(204)
    expect((await call(0, 'auth/me', undefined, fresh.token)).status).toBe(401)
    expect((await call(0, 'auth/refresh', undefined, undefined, activeCookie)).status).toBe(401)
    await pool.query("UPDATE users SET role='admin' WHERE id=$1", [user.id])
    const admin = await call(0, 'auth/login', { email, password })
    const adminToken = authResponse.parse(await admin.json()).token
    expect((await call(1, 'debug/stats', undefined, adminToken)).status).toBe(200)
    await pool.query("UPDATE users SET role='fan' WHERE id=$1", [user.id])
    expect((await call(0, 'debug/stats', undefined, adminToken)).status).toBe(403)
    for (const path of ['admin/operations', 'admin/audit']) {
      expect((await call(0, path)).status).toBe(401)
      expect((await call(1, path, undefined, adminToken)).status).toBe(403)
    }
    expect(
      (await call(0, 'matches/practice/simulate', { action: 'reset', confirmCycle: 1 }, adminToken))
        .status,
    ).toBe(403)
    await pool.query("UPDATE sessions SET expires_at=now()-interval '1 hour' WHERE user_id=$1", [
      user.id,
    ])
    expect((await call(1, 'auth/me', undefined, adminToken)).status).toBe(401)
    for (let i = 4; i < 10; i++) expect((await call(i % 2, 'auth/signup', {})).status).toBe(400)
    const limited = await call(0, 'auth/login', {})
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  } finally {
    await Promise.all(servers.map((s) => s.close()))
    redis.disconnect()
    try {
      await pool.query(
        'DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email=$1)',
        [email],
      )
      await pool.query('DELETE FROM users WHERE email=$1', [email])
    } finally {
      await pool.end()
    }
  }
}, 60000)
