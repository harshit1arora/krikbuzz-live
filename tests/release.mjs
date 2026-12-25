import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { URL } from 'node:url'
import WebSocket from 'ws'
import { setTimeout, clearTimeout } from 'node:timers'
const base = process.env.BASE_URL
assert(base && new URL(base).protocol === 'https:')
const html = await (await fetch(base)).text()
assert.match(html, /mark.svg/)
for (const asset of [
  '/mark.svg',
  '/willow.svg',
  ...Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), (m) => m[1]),
]) {
  const res = await fetch(base + asset)
  assert.equal(res.status, 200)
  assert.doesNotMatch(res.headers.get('content-type') || '', /text\/html/)
  await res.arrayBuffer()
}
await new Promise((resolve, reject) => {
  const socket = new WebSocket(base.replace(/^https:/, 'wss:') + '/ws?matchId=demo', {
    origin: base,
  })
  const timer = setTimeout(() => {
    socket.terminate()
    reject(Error('Timed out waiting for WSS'))
  }, 20000)
  socket.on('error', reject)
  let head
  socket.on('message', (data) => {
    const msg = JSON.parse(data.toString())
    if (msg.type === 'hello') head = msg.lastSeq
    if (msg.type === 'ball') {
      assert.equal(msg.seq, head + 1)
      clearTimeout(timer)
      socket.close()
      resolve()
    }
  })
})
console.log('Release artwork, bundles and same-origin WSS delivery verified')
if (process.argv.includes('--local-account')) {
  assert.equal(base, 'https://127.0.0.1:4443')
  const signup = await fetch(base + '/api/auth/signup', {
    method: 'POST',
    headers: { origin: base, 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Release QA',
      email: randomUUID() + '@example.test',
      password: 'K9!' + randomUUID(),
    }),
  })
  assert.equal(signup.status, 201)
  const cookie = signup.headers.get('set-cookie')
  assert.match(cookie, /; Secure/i)
  assert.match(cookie, /; HttpOnly/i)
  assert.match(cookie, /; SameSite=Strict/i)
  console.log('Sandbox signup and refresh cookie verified')
}
