import { URL } from 'node:url'
import pg from 'pg'
import WebSocket from 'ws'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

if (!isMainThread) {
  const clients = [],
    records = new Map(),
    nodes = {}
  let closed = false,
    errors = 0,
    rejoins = 0,
    gaps = 0
  function join(c) {
    const ws = (c.ws = new WebSocket(
      'ws://web/ws?matchId=demo' + (c.seq === undefined ? '' : '&since=' + c.seq),
      { handshakeTimeout: 10000 },
    ))
    let high = 0
    ws.on('error', () => {})
    ws.on('close', async () => {
      if (closed) return
      if (!c.bounce) errors++
      await sleep(c.bounce ? 3500 : 700)
      c.bounce = false
      if (!closed) join(c)
    })
    ws.on('message', (data) => {
      const at = Date.now(),
        m = JSON.parse(data.toString())
      if (m.type === 'hello') {
        high = m.lastSeq
        if (c.seq === undefined) {
          c.seq = high
          nodes[m.node] = (nodes[m.node] || 0) + 1
          c.ready()
        } else rejoins++
      }
      if (m.type !== 'ball') return
      if (m.seq !== c.seq + 1) gaps++
      if (m.seq <= c.seq) return
      c.seq = m.seq
      if (!records.has(m.seq)) records.set(m.seq, new Map())
      const times = records.get(m.seq)
      const row = times.get(at) || [0, 0, 0]
      row[Number(m.seq <= high)]++
      row[2] += data.length
      times.set(at, row)
    })
  }
  parentPort.on('message', (cmd) => {
    if (cmd === 'bounce')
      clients.forEach((c, i) => {
        if (i % 5 === 0) {
          c.bounce = true
          c.ws.terminate()
        }
      })
    if (cmd === 'finish') {
      closed = true
      clients.forEach((c) => c.ws.terminate())
      parentPort.postMessage({ records, gaps, nodes, errors, rejoins })
      parentPort.close()
    }
  })
  for (let i = 0; i < workerData; i += 10) {
    await Promise.all(
      Array.from(
        { length: Math.min(10, workerData - i) },
        () =>
          new Promise((ready) => {
            const c = { ready }
            clients.push(c)
            join(c)
          }),
      ),
    )
    await sleep(80)
  }
  parentPort.postMessage('ready')
} else {
  const viewers = Number(process.argv[2]),
    duration = Number(process.argv[3]),
    mode = process.argv[4]
  assert(Number.isInteger(viewers) && viewers >= 4 && viewers <= 2000)
  assert(Number.isInteger(duration) && duration >= 15 && duration <= 1800)
  assert(['mixed', 'observe'].includes(mode))
  assert.equal(process.env.BASE_URL, 'http://web')
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const head = async () =>
    Number(
      (await db.query("select max(seq) as h from lab_commits where match_id='demo'")).rows[0].h,
    )
  assert(await head())
  const workers = Array.from(
    { length: 4 },
    (_, i) => new Worker(new URL(import.meta.url), { workerData: Math.floor((viewers + i) / 4) }),
  )
  const receive = (w) => new Promise((resolve) => w.once('message', resolve))
  const wait = () => Promise.all(workers.map(receive))
  const send = (cmd) => workers.forEach((w) => w.postMessage(cmd))
  await Promise.race([
    wait(),
    sleep(90000, null, { ref: false }).then(() => {
      throw Error('Ramp timeout')
    }),
  ])
  const from = await head(),
    start = Date.now()
  console.log('ready', start, from)
  const http = {},
    login = { email: randomUUID() + '@example.test', password: 'K9!' + randomUUID() }
  let token,
    lastPick,
    doubles = 0
  async function request(path, body) {
    const res = await fetch('http://web/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    const key = path + ' ' + res.status
    http[key] = (http[key] || 0) + 1
    return res.json()
  }
  async function traffic(t) {
    if (!t) token = (await request('auth/signup', { ...login, name: 'Lab Fan' })).token
    if (t % 60 === 0)
      token = (await Promise.all([request('auth/login', login), request('auth/login', login)]))[0]
        .token
    const path = 'matches/demo/'
    await request(path + 'chat', { text: 'Great over ' + t })
    const w = (await request(path + 'leaderboard')).window
    if (w && JSON.stringify([w.cycle, w.innings, w.over]) !== lastPick) {
      const { cycle, innings, over } = w
      lastPick = JSON.stringify([cycle, innings, over])
      const before = (http[path + 'predictions 201'] || 0) + (http[path + 'predictions 200'] || 0)
      await Promise.all(
        [1, 2].map(() => request(path + 'predictions', { cycle, innings, over, bucket: '6-10' })),
      )
      if (
        (http[path + 'predictions 201'] || 0) + (http[path + 'predictions 200'] || 0) >
        before + 1
      )
        doubles++
    }
  }
  for (let t = 0; t < duration; t++) {
    if (mode === 'mixed') {
      if (t % 60 === 8) send('bounce')
      if (t % 10 === 0) await traffic(t)
    }
    await sleep(Math.max(0, start + (t + 1) * 1000 - Date.now()))
  }
  const to = await head(),
    end = Date.now()
  await sleep(5000)
  const finished = wait()
  send('finish')
  const results = await finished
  const { rows } = await db.query(
    "select seq,extract(epoch from pg_xact_commit_timestamp(xmin))*1000 as ms from lab_commits where match_id='demo' and seq between $1 and $2 order by seq",
    [from, to],
  )
  await db.end()
  assert(rows.length > 1 && rows.length === to - from + 1)
  let prev = Math.floor(rows.shift().ms),
    maxInterval = 0,
    bytes = 0,
    missing = 0
  const hist = [new Map(), new Map()]
  for (const { seq, ms } of rows) {
    assert(ms)
    const commit = Math.floor(ms)
    maxInterval = Math.max(maxInterval, commit - prev)
    prev = commit
    let count = 0
    for (const r of results)
      for (const [at, [live, replay, size]] of r.records.get(seq) || []) {
        const delta = at - commit
        assert(delta >= 0)
        hist[0].set(delta, (hist[0].get(delta) || 0) + live)
        hist[1].set(delta, (hist[1].get(delta) || 0) + replay)
        count += live + replay
        bytes += size
      }
    missing += Math.abs(viewers - count)
  }
  function stats(h) {
    const n = [...h.values()].reduce((a, b) => a + b, 0)
    function p(q) {
      let left = Math.ceil(q * n)
      for (const [ms, count] of [...h].sort((a, b) => a[0] - b[0]))
        if (count && (left -= count) <= 0) return ms
      return null
    }
    return { n, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) }
  }
  const live = stats(hist[0]),
    replay = stats(hist[1])
  console.log(
    JSON.stringify({
      viewers,
      start,
      end,
      from,
      to,
      mode,
      live,
      replay,
      maxInterval,
      bytes,
      missing,
      doubles,
      http,
      clients: results.map((r) => ({
        nodes: r.nodes,
        gaps: r.gaps,
        errors: r.errors,
        rejoins: r.rejoins,
      })),
    }),
  )
  const badHttp = Object.keys(http).some(
    (key) => !/ 20[01]$/.test(key) && !key.endsWith('/predictions 409'),
  )
  if (
    !live.n ||
    live.p99 >= 1000 ||
    missing ||
    doubles ||
    badHttp ||
    results.some((r) => r.gaps || (mode === 'mixed' && r.errors))
  )
    process.exitCode = 1
}
