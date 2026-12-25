import assert from 'node:assert/strict'
const base = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.WEB_PORT || 4380)
async function get(path) {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(6000) })
  assert.equal(res.status, 200)
  return res
}
assert.match(await (await get('/')).text(), /Krikbuzz Live/)
assert.deepEqual(await (await get('/api/health')).json(), { status: 'ok' })
assert.deepEqual(await (await get('/api/ready')).json(), {
  status: 'ok',
  database: true,
  redis: true,
  worker: true,
})
console.log('Web, API, PostgreSQL, Redis and worker ready')
const match = (await (await get('/api/matches')).json()).find((m) => m.id === 'demo')
assert.equal(match.status, 'live')
assert.ok(match.lastSeq > 0)
const page = await (
  await get(
    '/api/matches/demo/balls?since=' +
      Math.max(0, match.lastSeq - 10) +
      '&through=' +
      match.lastSeq,
  )
).json()
assert.equal(page.balls.length, Math.min(10, match.lastSeq))
assert.deepEqual(page.balls.at(-1).score, match.score)
page.balls.forEach((b, i) => assert.equal(b.seq, match.lastSeq - page.balls.length + i + 1))
console.log('Verified match snapshot at seq', match.lastSeq)
