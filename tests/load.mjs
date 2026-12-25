import { clearTimeout, setTimeout } from 'node:timers'
import { URL } from 'node:url'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'ws'
const viewers = Number(process.argv[2] || 50),
  duration = Number(process.argv[3] || 300)
assert.ok(Number.isInteger(viewers) && viewers > 0 && viewers <= 2000)
assert.ok(Number.isFinite(duration) && duration >= 6)
const base = process.env.BASE_URL || 'http://127.0.0.1:' + (process.env.WEB_PORT || 4380)
const address = new URL('/ws?matchId=demo', base)
address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
const balanced = process.argv.includes('--balanced')
if (balanced) assert.equal(viewers % 2, 0)
const sockets = [],
  clients = [],
  nodes = new Map()
let failure,
  done = false
function join() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(address, { handshakeTimeout: 15000 })
    sockets.push(ws)
    let excess = false
    const client = { seq: -1, node: '', records: new Map() }
    const timer = setTimeout(() => reject(Error('Hello timeout')), 20000)
    function fail(e) {
      clearTimeout(timer)
      if (!done && !excess) failure = e
      reject(e)
    }
    ws.on('error', fail)
    ws.on('close', (code) => {
      if (!done && !excess) fail(Error('Unexpected disconnect ' + code))
    })
    ws.on('message', (data) => {
      const at = Date.now()
      try {
        const msg = JSON.parse(data.toString())
        if (msg.type === 'hello') {
          clearTimeout(timer)
          client.seq = msg.lastSeq
          client.node = msg.node
          if (
            balanced &&
            (nodes.get(msg.node) >= viewers / 2 || (nodes.size === 2 && !nodes.has(msg.node)))
          ) {
            excess = true
            ws.close()
            resolve()
            return
          }
          clients.push(client)
          nodes.set(msg.node, (nodes.get(msg.node) || 0) + 1)
          resolve()
        }
        if (msg.type === 'ball') {
          assert.equal(msg.seq, client.seq + 1, 'Sequence discontinuity')
          client.seq = msg.seq
          const ms = at - Date.parse(msg.ts)
          assert.ok(Number.isFinite(ms) && ms >= 0, 'Check client/database clock synchronization')
          client.records.set(msg.seq, ms)
        }
      } catch (e) {
        fail(e)
      }
    })
  })
}
async function head() {
  const response = await fetch(base + '/api/matches', { signal: AbortSignal.timeout(5000) })
  assert.equal(response.status, 200)
  return (await response.json()).find((m) => m.id === 'demo').lastSeq
}
try {
  for (let n = 0; n < viewers; n += 50)
    await Promise.all(Array.from({ length: Math.min(50, viewers - n) }, join))
  if (balanced) {
    for (let i = 0; clients.length < viewers && i < 100; i++) await join()
    assert.equal(clients.length, viewers, 'Could not reach two balanced replicas')
    assert.equal(nodes.size, 2)
  }
  let from, to
  if (process.send) {
    const window = new Promise((resolve) => process.once('message', resolve))
    process.send({ type: 'ready', nodes: Object.fromEntries(nodes) })
    const range = await window
    from = range.from
    to = range.to
  } else {
    from = await head()
    console.log('Joined', viewers, 'viewers', Object.fromEntries(nodes), 'after', from)
    const until = Date.now() + duration * 1000
    while (Date.now() < until && !failure) await sleep(Math.min(500, until - Date.now()))
    if (failure) throw failure
    to = await head()
  }
  await sleep(1100)
  if (failure) throw failure
  const samples = []
  assert.ok(to - from >= Math.max(1, Math.floor(duration / 3) - 1), 'Simulator stalled')
  for (let seq = from + 1; seq <= to; seq++) {
    for (const client of clients) {
      const ms = client.records.get(seq)
      assert.notEqual(ms, undefined, 'Missing seq ' + seq + ' on ' + client.node)
      samples.push(ms)
    }
  }
  if (process.send) {
    await new Promise((resolve) => process.send({ type: 'samples', samples }, resolve))
    process.disconnect()
  } else {
    samples.sort((a, b) => a - b)
    const percentile = (q) => samples[Math.ceil(samples.length * q) - 1]
    console.log(
      JSON.stringify({
        duration,
        viewers,
        nodes: Object.fromEntries(nodes),
        first: from + 1,
        last: to,
        balls: to - from,
        deliveries: samples.length,
        p50Ms: percentile(0.5),
        p99Ms: percentile(0.99),
        maxMs: samples.at(-1),
      }),
    )
    assert.equal(samples.length, viewers * (to - from))
    assert.ok(samples.at(-1) < 1000, 'Delivery exceeded 1 second')
  }
} finally {
  done = true
  for (const ws of sockets) ws.terminate()
}
