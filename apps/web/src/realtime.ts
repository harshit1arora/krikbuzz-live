import { insightEvent, type InsightEvent, chatEvent, type ChatEvent } from '@krikbuzz/shared'
import { z } from 'zod'
const seq = z.number().int().nonnegative()
const score = z
  .object({ runs: seq, wickets: seq, overs: z.string(), legal_balls: seq })
  .passthrough()
const snapshot = z.object({ seq, cycle: seq, score, savedAt: seq.optional() })
const delivery = snapshot.extend({ type: z.literal('ball') }).passthrough()
const hello = z.object({ type: z.literal('hello'), lastSeq: seq, cycle: seq, state: score })
const page = z.object({ balls: z.array(delivery) })
type Snapshot = z.infer<typeof snapshot>
export type Ball = z.infer<typeof delivery>
export type StreamState = {
  status: 'Connecting' | 'Catching up' | 'Live' | 'Reconnecting' | 'Offline'
  last: Snapshot | null
}
export function backoff(attempt: number, random = Math.random()) {
  return Math.min(10000, 500 * 2 ** Math.min(5, attempt) * (1 + random * 0.4))
}
export function watchMatch(
  id: 'demo' | 'practice',
  update: (state: StreamState) => void,
  onBall?: (ball: Ball, replay: boolean) => void,
  onChat?: (event: ChatEvent) => void,
  onInsight?: (event: InsightEvent) => void,
) {
  const key = 'kb:stream:v1:' + id
  let last: Snapshot | null = null
  try {
    last = snapshot.parse(JSON.parse(localStorage.getItem(key) || 'null'))
  } catch {
    /* Empty or invalid local snapshot. */
  }
  let disposed = false,
    attempt = 0,
    socket: WebSocket | undefined,
    generation = 0
  let retry: number | undefined
  const emit = (status: StreamState['status']) => {
    if (!disposed) update({ status, last })
  }
  function save(next: Snapshot) {
    last = { ...next, savedAt: Date.now() }
    try {
      localStorage.setItem(key, JSON.stringify(last))
    } catch {
      /* Memory cursor remains valid. */
    }
  }
  function connect() {
    if (disposed) return
    window.clearTimeout(retry)
    const current = ++generation
    socket?.close()
    const active = () => !disposed && generation === current
    if (window.navigator?.onLine === false) {
      emit('Offline')
      return
    }
    emit(attempt && last ? 'Offline' : last || attempt ? 'Reconnecting' : 'Connecting')
    const url = new URL('/ws', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set('matchId', id)
    if (last) url.searchParams.set('since', String(last.seq))
    const ws = new WebSocket(url)
    socket = ws
    let boundary = 0,
      lastSeen = Date.now(),
      closing = false
    const health = window.setInterval(() => {
      if (!active() || closing) {
        window.clearInterval(health)
        return
      }
      if (
        Date.now() - lastSeen > 45000 ||
        (ws.readyState === WebSocket.CONNECTING && Date.now() - lastSeen > 10000)
      ) {
        reconnect()
        return
      }
      if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"ping"}')
    }, 10000)
    function reconnect() {
      if (!active()) return
      window.clearInterval(health)
      generation++
      ws.close()
      emit(last ? 'Offline' : 'Reconnecting')
      retry = window.setTimeout(connect, backoff(attempt++))
    }
    function consume(ball: Ball, replay: boolean) {
      if (!last || ball.seq <= last.seq) return
      if (ball.seq !== last.seq + 1) throw Error('Unordered delivery')
      save(snapshot.parse(ball))
      onBall?.(ball, replay)
    }
    async function recover(through: number) {
      emit('Catching up')
      while (active() && last && last.seq < through) {
        const start: number = last.seq
        const res = await fetch(
          '/api/matches/' + id + '/balls?since=' + start + '&through=' + through,
          { signal: AbortSignal.timeout(15000) },
        )
        if (!active()) return
        if (res.status === 410) {
          last = null
          connect()
          return
        }
        if (!res.ok) throw Error('History unavailable')
        const data = page.parse(await res.json())
        if (!active()) return
        for (const b of data.balls) consume(b, true)
        if (last.seq === start) throw Error('History did not advance')
      }
    }
    async function receive(data: string) {
      if (!active()) return
      const msg = JSON.parse(data)
      if (msg.type === 'stream_error') {
        ws.close()
        return
      }
      if (msg.type === 'commentary' || msg.type === 'summary') {
        const event = insightEvent.safeParse(msg)
        if (event.success) onInsight?.(event.data)
      } else if (msg.type === 'chat' || msg.type === 'chat_removed') {
        const event = chatEvent.safeParse(msg)
        if (event.success) onChat?.(event.data)
      } else if (msg.type === 'hello') {
        const h = hello.parse(msg)
        boundary = h.lastSeq
        if (!last || last.seq === boundary) save({ seq: boundary, cycle: h.cycle, score: h.state })
        if (last?.seq === boundary) {
          attempt = 0
          emit('Live')
        } else emit('Catching up')
      } else if (msg.type === 'resync_required') {
        if (msg.reason === 'cursor_ahead' || msg.reason === 'missing_range') last = null
        else await recover(seq.parse(msg.lastSeq))
        if (active()) connect()
      } else if (msg.type === 'ball') {
        const b = delivery.parse(msg)
        if (!last) throw Error('Expected hello')
        if (b.seq > last.seq + 1) await recover(b.seq - 1)
        if (!active()) return
        consume(b, b.seq <= boundary)
        if (last.seq >= boundary) {
          attempt = 0
          emit('Live')
        }
      }
    }
    // Keep any REST repair ahead of later frames and of the socket close event.
    let chain = Promise.resolve()
    ws.onmessage = (e) => {
      lastSeen = Date.now()
      chain = chain.then(() => receive(e.data)).catch(reconnect)
    }
    ws.onclose = () => {
      closing = true
      window.clearInterval(health)
      void chain.then(reconnect)
    }
    ws.onerror = () => ws.close()
  }
  function offline() {
    generation++
    window.clearTimeout(retry)
    socket?.close()
    emit('Offline')
  }
  function resume() {
    if (!document.hidden && socket?.readyState !== WebSocket.OPEN) connect()
  }
  window.addEventListener('offline', offline)
  window.addEventListener('online', connect)
  document.addEventListener('visibilitychange', resume)
  connect()
  return () => {
    disposed = true
    generation++
    window.clearTimeout(retry)
    window.removeEventListener('offline', offline)
    window.removeEventListener('online', connect)
    document.removeEventListener('visibilitychange', resume)
    socket?.close()
  }
}
