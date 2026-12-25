import assert from 'node:assert/strict'
import { setTimeout, clearTimeout } from 'node:timers'
import WebSocket from 'ws'
const base = process.env.BASE_URL || 'http://127.0.0.1:4380'
const api = base + '/api/matches'
async function read(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  assert.equal(res.status, 200)
  return res.json()
}
const match = (await read(api)).find((item) => item.id === 'demo')
const since = match.lastSeq - 10
assert(since >= 0, 'Wait for ten demo balls')
const reference = (await read(api + '/demo/balls?since=' + since + '&through=' + match.lastSeq))
  .balls
assert.equal(reference.length, 10)
const written = reference.filter((row) => row.commentary).length
assert(written > 0, 'No stored commentary available')
const nodes = new Map()
let replayed = 0
function reconnect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since)
    let cursor = since,
      head
    const timer = setTimeout(() => fail(Error('Replay timeout')), 20000)
    function fail(error) {
      clearTimeout(timer)
      reject(error)
      ws.terminate()
    }
    ws.on('error', fail)
    ws.on('close', () => {
      clearTimeout(timer)
      reject(Error('Socket closed before live handoff'))
    })
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString())
        if (msg.type === 'hello') {
          assert.equal(head, undefined)
          head = msg.lastSeq
          assert(head >= match.lastSeq)
          nodes.set(msg.node, (nodes.get(msg.node) || 0) + 1)
        }
        if (msg.type !== 'ball') return
        assert.equal(msg.seq, ++cursor)
        assert(head !== undefined)
        if (cursor > head) {
          clearTimeout(timer)
          resolve(cursor)
          ws.close()
          return
        }
        replayed++
        const row = reference[cursor - since - 1]
        if (row) {
          // Only a previously empty line can be filled after the HTTP snapshot.
          if (row.commentary === null && msg.commentary !== null)
            assert.equal(typeof msg.commentary, 'string')
          assert.deepEqual(
            msg,
            row.commentary === null ? { ...row, commentary: msg.commentary } : row,
          )
        }
      } catch (err) {
        fail(err)
      }
    })
  })
}
const live = await Promise.all(Array.from({ length: 50 }, reconnect))
assert.equal(nodes.size, 2)
console.log(
  JSON.stringify({
    clients: live.length,
    nodes: Object.fromEntries(nodes),
    since,
    replayed,
    storedLinesChecked: written * live.length,
    firstLive: Math.min(...live),
    lastLive: Math.max(...live),
  }),
)
