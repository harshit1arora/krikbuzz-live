import { test, expect } from 'vitest'
import { createApp } from '../../apps/server/src/app'
import { health, readiness } from '@krikbuzz/shared'
test.each([
  [true, true, true, 200, 'ok'],
  [true, false, false, 200, 'degraded'],
  [true, true, false, 200, 'degraded'],
  [false, true, true, 503, 'unavailable'],
] as const)('dependency state %s %s %s', async (database, redis, worker, code, status) => {
  const app = createApp(async () => ({ database, redis, worker }))
  const base = await app.listen({ port: 0, host: '127.0.0.1' })
  try {
    expect(health.parse(await (await fetch(base + '/api/health')).json())).toEqual({ status: 'ok' })
    const res = await fetch(base + '/api/ready')
    expect(res.status).toBe(code)
    expect(readiness.parse(await res.json())).toEqual({ database, redis, worker, status })
    expect((await (await fetch(base + '/api/missing')).json()).error.code).toBe('NOT_FOUND')
  } finally {
    await app.close()
  }
})
test('unexpected failures return a safe envelope', async () => {
  const app = createApp(async () => {
    throw Error('private')
  })
  const base = await app.listen({ port: 0, host: '127.0.0.1' })
  try {
    const res = await fetch(base + '/api/ready')
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('private')
  } finally {
    await app.close()
  }
})
