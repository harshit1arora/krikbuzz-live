import { clearTimeout, setTimeout } from 'node:timers'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { setTimeout as sleep } from 'node:timers/promises'
const base = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.WEB_PORT || 4380)
const url = base.replace(/^http/, 'ws') + '/ws?matchId='
async function stream(query, accept) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url + query)
    const timer = setTimeout(() => {
      ws.terminate()
      reject(Error('Timeout ' + query))
    }, 15000)
    ws.on('error', reject)
    ws.on('message', (data) => {
      try {
        const value = accept(JSON.parse(data.toString()), ws)
        if (value) {
          clearTimeout(timer)
          resolve(value)
          ws.terminate()
        }
      } catch (e) {
        clearTimeout(timer)
        reject(e)
        ws.terminate()
      }
    })
    ws.on('close', (code) => {
      clearTimeout(timer)
      resolve(code)
    })
  })
}
// Preserve strict close-code checks for direct servers. On managed edges
// also accept an explicit rejection with the same code, never a timeout.
function rejection(m) {
  if (process.argv.includes('--gateway') && m.type === 'stream_error') return m.code
  return false
}
assert.equal(await stream('unknown', rejection), 4404)
assert.equal(await stream('demo&since=-1', rejection), 4400)
assert.equal(await stream('demo&token=invalid', rejection), 4401)
assert.equal(
  await stream('demo&since=2147483647', (m) => m.type === 'resync_required' && m.reason),
  'cursor_ahead',
)
assert.equal(
  await stream('practice', (m, ws) => {
    if (m.type === 'hello') {
      assert.equal(m.matchId, 'practice')
      ws.send('{"type":"ping"}')
    }
    return m.type === 'pong' && 'ok'
  }),
  'ok',
)
const start = await stream('demo', (m) => m.type === 'ball' && m.seq)
assert.ok(typeof start === 'number' && start > 0)
await sleep(6800)
const history = (await (await fetch(base + '/api/matches/demo/balls?since=' + start)).json()).balls
assert.ok(history.length >= 2)
let cursor = start,
  head
const enriched = []
const finish = await stream('demo&since=' + start, (m) => {
  if (m.type === 'hello') {
    head = m.lastSeq
    assert.ok(head >= start + 2)
  }
  if (m.type !== 'ball') return
  assert.equal(m.seq, ++cursor)
  const expected = history.find((x) => x.seq === cursor)
  if (expected?.commentary === null && m.commentary !== null) {
    // The worker can commit after the REST snapshot and before socket replay.
    // Verify the full enriched frame in a second bounded read below.
    assert.equal(typeof m.commentary, 'string')
    assert.ok(m.commentary.trim())
    assert.deepEqual({ ...m, commentary: null }, expected)
    enriched.push(m)
  } else if (expected) assert.deepEqual(m, expected)
  if (cursor > head) return cursor
})
assert.equal(finish, head + 1)
if (enriched.length) {
  const after = await fetch(base + '/api/matches/demo/balls?since=' + start + '&through=' + head)
  assert.ok(after.ok)
  const { balls } = await after.json()
  for (const row of enriched)
    assert.deepEqual(
      row,
      balls.find((b) => b.seq === row.seq),
    )
}
console.log('Replay matched HTTP, then live delivery resumed', { start, head, finish })
