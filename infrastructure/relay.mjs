import { setTimeout, clearTimeout, setInterval } from 'node:timers'
// Private HTTP endpoint for the APIs and worker. Only /_model is proxied by Nginx.
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const secret = process.env.KB_WORKER_SECRET
assert(secret?.length >= 40)
let peer
const pending = new Map()
const http = createServer(async (req, res) => {
  if (
    req.url != '/api/generate' ||
    req.method !== 'POST' ||
    peer?.readyState !== 1 ||
    pending.size >= 6
  ) {
    res.writeHead(503).end()
    return
  }
  const id = randomUUID()
  try {
    let raw = ''
    for await (const part of req) {
      raw += part
      if (raw.length > 8192) throw Error()
    }
    const socket = peer
    if (socket?.readyState !== 1) throw Error()
    const timer = setTimeout(() => res.writeHead(504).end(), 19000)
    pending.set(id, res)
    res.once('close', () => {
      clearTimeout(timer)
      pending.delete(id)
    })
    socket.send(JSON.stringify({ id, task: JSON.parse(raw) }))
  } catch {
    res.writeHead(503).end()
  }
})
const hub = new WebSocketServer({
  server: http,
  path: '/_model',
  maxPayload: 1024,
  perMessageDeflate: false,
})
hub.on('connection', (ws) => {
  const auth = setTimeout(() => ws.terminate(), 5000)
  ws.on('error', () => ws.terminate())
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString())
      if (peer !== ws) {
        if (msg.secret !== secret || peer) return ws.terminate()
        clearTimeout(auth)
        peer = ws
        console.log('Model worker connected')
        return
      }
      const res = pending.get(msg.id)
      if (!res) return
      if (!/^[0-2]$/.test(msg.choice)) res.writeHead(502).end()
      else
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ done: true, response: msg.choice }))
    } catch {
      ws.terminate()
    }
  })
  ws.on('close', () => {
    clearTimeout(auth)
    if (peer === ws) {
      peer = undefined
      for (const res of pending.values()) res.writeHead(503).end()
      console.log('Model worker disconnected')
    }
  })
})
setInterval(() => {
  if (peer?.readyState === 1) peer.ping()
}, 25000).unref()
http.listen(11435, '127.0.0.1')
