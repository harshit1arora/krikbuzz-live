import { WebSocketServer, WebSocket } from 'ws'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import type { Redis } from 'ioredis'
import { Room, bound, parseCursor } from './room'
import { bus } from './bus'
import { readAccess } from '../security'
// Some managed gateways lose a close frame sent in the upgrade packet.
// Confirm that the downstream client has received the handshake first.
function rejectConnection(ws: WebSocket, code: number, reason: string) {
  if (ws.readyState !== WebSocket.OPEN) return
  const timer = setTimeout(() => ws.close(code, reason), 1000)
  timer.unref()
  ws.once('close', () => clearTimeout(timer))
  ws.once('pong', () => {
    clearTimeout(timer)
    ws.close(code, reason)
  })
  ws.ping()
}
export function hub(
  app: FastifyInstance,
  pool: Pool,
  redis: Redis,
  origins: string[],
  key: Uint8Array,
) {
  const rooms = new Map(['demo', 'practice'].map((id) => [id, new Room(id, pool)]))
  const server = new WebSocketServer({
    server: app.server,
    path: '/ws',
    perMessageDeflate: false,
    maxPayload: 1024,
  })
  const alive = new Map<WebSocket, { seen: number; ping: number }>()
  const stopBus = bus(pool, redis, rooms, app.log)
  server.on('connection', (ws, req) => {
    ws.on('error', () => ws.terminate())
    const query = new URL(req.url || '/ws', 'http://local').searchParams
    if (req.headers.origin && !origins.includes(req.headers.origin)) {
      rejectConnection(ws, 4403, 'Origin denied')
      return
    }
    const room = rooms.get(query.get('matchId') || '')
    if (!room) {
      rejectConnection(ws, 4404, 'Unknown match')
      return
    }
    const since = parseCursor(query.get('since'))
    if (Number.isNaN(since)) {
      rejectConnection(ws, 4400, 'Invalid cursor')
      return
    }
    const state = { seen: Date.now(), ping: Date.now() }
    alive.set(ws, state)
    ws.once('close', () => alive.delete(ws))
    ws.on('pong', () => {
      state.seen = Date.now()
    })
    ws.on('message', (bytes, binary) => {
      try {
        if (binary) throw Error()
        const message = JSON.parse(bytes.toString())
        if (message?.type === 'pong') state.seen = Date.now()
        else if (message?.type === 'ping' && bound(ws))
          ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }))
        else ws.close(1008, 'Read-only stream')
      } catch {
        ws.close(1003, 'Expected JSON')
      }
    })
    async function connect() {
      if (query.has('token')) {
        const claims = await readAccess(key, 'Bearer ' + query.get('token'))
        if (
          !claims ||
          !(
            await pool.query(
              'SELECT 1 FROM sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>now()',
              [claims.sid, claims.id],
            )
          ).rowCount
        ) {
          rejectConnection(ws, 4401, 'Invalid session')
          return
        }
      }
      if (bound(ws)) await room!.join(ws, since)
    }
    void connect().catch(() => ws.close(1011, 'Stream unavailable'))
  })
  const heartbeat = setInterval(() => {
    const now = Date.now()
    for (const [ws, state] of alive) {
      if (!bound(ws)) continue
      if (now - state.seen >= 45000) ws.terminate()
      else if (now - state.ping >= 20000) {
        state.ping = now
        ws.ping()
      }
    }
  }, 1000)
  return {
    // Only wake readers after COMMIT. The outbox still handles failed publishes.
    committed(id: string) {
      void rooms
        .get(id)
        ?.wake()
        .catch(() => app.log.warn('Local feed refresh delayed'))
      if (redis.status === 'ready')
        void redis.publish('match:' + id, 'ball').catch(() => app.log.warn('Ball wakeup delayed'))
    },
    stats: () => ({
      sockets: server.clients.size,
      rooms: [...rooms.values()].map((room) => room.stats()),
    }),
    close: async () => {
      clearInterval(heartbeat)
      for (const ws of server.clients) ws.terminate()
      server.close()
      await stopBus()
    },
  }
}
