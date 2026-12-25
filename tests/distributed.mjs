import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { URL } from 'node:url'
const duration = Number(process.argv[2] || 30)
assert.ok(Number.isInteger(duration) && duration >= 6 && duration <= 300)
const workers = Array.from({ length: 4 }, () =>
  fork(fileURLToPath(new URL('./load.mjs', import.meta.url)), ['500', String(duration)]),
)
const nodes = {},
  samples = []
const ready = new Set()
let busted
function waitFor(worker, kind) {
  return new Promise((resolve, reject) => {
    worker.on('error', reject)
    worker.on('exit', (code) => {
      if (code !== 0) reject(Error('Viewer process stopped with ' + code))
    })
    worker.on('message', (m) => {
      if (m.type !== kind) return
      if (kind === 'ready') {
        ready.add(worker)
        for (const [id, n] of Object.entries(m.nodes)) nodes[id] = (nodes[id] || 0) + n
      } else for (const value of m.samples) samples.push(value)
      resolve()
    })
  })
}
async function head() {
  const res = await fetch((process.env.BASE_URL || 'http://127.0.0.1:4380') + '/api/matches', {
    signal: AbortSignal.timeout(5000),
  })
  return (await res.json()).find((m) => m.id === 'demo').lastSeq
}
try {
  const results = Promise.all(workers.map((w) => waitFor(w, 'samples'))).catch((e) => {
    busted = e
  })
  await Promise.all(workers.map((w) => waitFor(w, 'ready')))
  assert.equal(ready.size, 4)
  const from = await head()
  console.log('All viewers ready', nodes, from)
  await sleep(duration * 1000)
  const to = await head()
  for (const w of workers) if (w.connected) w.send({ from, to })
  await results
  if (busted) throw busted
  samples.sort((a, b) => a - b)
  assert.ok(to - from >= Math.floor(duration / 3) - 1)
  assert.equal(samples.length, 2000 * (to - from))
  console.log(
    JSON.stringify({
      duration,
      viewers: 2000,
      nodes,
      first: from + 1,
      last: to,
      deliveries: samples.length,
      p50Ms: samples[Math.ceil(samples.length * 0.5) - 1],
      p99Ms: samples[Math.ceil(samples.length * 0.99) - 1],
      maxMs: samples.at(-1),
    }),
  )
  assert.ok(samples.at(-1) < 1000, 'Delivery exceeded 1 second')
} finally {
  for (const worker of workers) if (worker.exitCode === null) worker.kill()
}
