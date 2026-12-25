import { awards } from '@krikbuzz/shared'
import { ranking, nextWindow } from '../game'
import { WebSocket } from 'ws'
import type { Pool } from 'pg'
import { history } from '../cricket/routes'
import type { Match } from '../cricket/store'
import { setTimeout as sleep } from 'node:timers/promises'
import { hostname } from 'node:os'
export const nodeId = hostname() + '-' + process.pid
export const replayLimit = 2000
const capacity = 500
type Row = Awaited<ReturnType<typeof history>>[number]
function encode(row: Row) {
  return {
    seq: row.seq,
    over: row.over,
    cycle: row.cycle,
    pendingText: row.commentary === null,
    json: JSON.stringify(row),
  }
}
type Frame = ReturnType<typeof encode>
type Peer = {
  socket: WebSocket
  cursor: number
  cycle?: number
  ready: boolean
  sending: boolean
  boundary: number
}
export function parseCursor(value: string | null) {
  if (value === null) return null
  return /^(0|[1-9]\d{0,9})$/.test(value) && Number(value) <= 2147483647 ? Number(value) : NaN
}
export function bound(socket: WebSocket) {
  if (socket.bufferedAmount > 1024 * 1024) {
    socket.terminate()
    return false
  }
  return socket.readyState === WebSocket.OPEN
}
export class Room {
  private peers = new Set<Peer>()
  private cache = new Map<number, Frame>()
  private pending?: Promise<Match>
  private head = 0
  private initialized = false
  private lastDelivery = 0
  private sent = 0
  private replayed = 0
  private resyncs = 0
  private wakeups = 0
  constructor(
    readonly id: string,
    private pool: Pool,
  ) {}
  stats() {
    return {
      matchId: this.id,
      sockets: this.peers.size,
      seq: this.head,
      cached: this.cache.size,
      sent: this.sent,
      replayed: this.replayed,
      resyncs: this.resyncs,
      redisSignals: this.wakeups,
      lastBallAgeMs: this.lastDelivery ? Date.now() - this.lastDelivery : null,
    }
  }
  // Concurrent joins share one query and one serialized copy of each ball.
  refresh(fromRedis = false) {
    if (fromRedis) this.wakeups++
    if (!this.pending)
      this.pending = this.sync().finally(() => {
        this.pending = undefined
      })
    return this.pending
  }
  // A commit can race an in-flight SELECT which still sees the previous head.
  private queued?: Promise<Match>
  wake(redis = false) {
    if (redis) this.wakeups++
    if (!this.pending) return this.refresh()
    if (!this.queued) {
      const follow = () => {
        this.queued = undefined
        return this.refresh()
      }
      this.queued = this.pending.then(follow, follow)
    }
    return this.queued
  }
  private patches = new Map<number, string>()
  private enrich(frame: Frame) {
    const text = this.patches.get(frame.seq)
    if (frame.pendingText && text) {
      frame.json = JSON.stringify({ ...JSON.parse(frame.json), commentary: text })
      frame.pendingText = false
    }
    return frame
  }
  announce(data: object) {
    if (
      'type' in data &&
      data.type === 'commentary' &&
      'seq' in data &&
      typeof data.seq === 'number' &&
      'text' in data &&
      typeof data.text === 'string'
    ) {
      this.patches.set(data.seq, data.text)
      if (this.patches.size > capacity) this.patches.delete(this.patches.keys().next().value!)
      const frame = this.cache.get(data.seq)
      if (frame) this.enrich(frame)
      const json = JSON.stringify(data)
      for (const peer of this.peers)
        if (peer.ready && peer.cursor >= data.seq && bound(peer.socket)) peer.socket.send(json)
      return
    }
    const json = JSON.stringify(data)
    for (const peer of this.peers)
      if (peer.ready && peer.cursor === this.head && bound(peer.socket)) peer.socket.send(json)
  }
  private lastBoard = 0
  private async sync() {
    const m = (await this.pool.query<Match>('SELECT * FROM matches WHERE id=$1', [this.id])).rows[0]
    if (!m) throw Error('Unknown match')
    const head = m.last_seq
    if (!this.initialized || head > this.head) {
      const start = Math.max(this.head, head - capacity)
      const rows = await history(this.pool, this.id, start, head)
      if (rows.length !== head - start) throw Error('Incomplete committed range')
      for (const row of rows) {
        this.cache.set(row.seq, this.enrich(encode(row)))
        this.lastDelivery = row.ts.getTime()
        if (this.cache.size > capacity) this.cache.delete(this.cache.keys().next().value!)
      }
      this.head = head
      this.initialized = true
      for (const peer of this.peers) this.pump(peer)
      const last = rows.at(-1)
      if (last && this.peers.size && last.cycle === m.current_cycle) {
        const s = m.simulation.score
        const key = { cycle: last.cycle, innings: last.innings, over: last.over }
        if (
          last.ball_in_over === 1 &&
          last.over > 1 &&
          this.cache.get(head - 1)?.over !== last.over
        )
          this.announce({ type: 'prediction_locked', ...key })
        const window = nextWindow(m)
        if (window) this.announce({ type: 'prediction_open', ...window })
        if (s.complete || (last.legal && last.ball_in_over === 6)) {
          this.announce({
            type: 'prediction_scored',
            ...key,
            runs: s.overRuns,
            ...awards(s.overRuns),
          })
          if (Date.now() - this.lastBoard >= 1000) {
            this.lastBoard = Date.now()
            const board = await ranking(this.pool, this.id, last.cycle).catch(() => null)
            if (board)
              this.announce({ type: 'leaderboard', cycle: last.cycle, entries: board.entries })
          }
        }
      }
    }
    return m
  }
  async join(socket: WebSocket, since: number | null) {
    const peer: Peer = { socket, cursor: 0, ready: false, sending: false, boundary: 0 }
    this.peers.add(peer)
    socket.once('close', () => this.peers.delete(peer))
    const m = await this.refresh()
    if (!bound(socket)) return
    const lastSeq = m.last_seq
    socket.send(
      JSON.stringify({
        type: 'hello',
        matchId: this.id,
        node: nodeId,
        lastSeq,
        cycle: m.current_cycle,
        state: m.simulation.score,
        serverTime: new Date().toISOString(),
      }),
    )
    peer.cursor = since ?? lastSeq
    peer.boundary = lastSeq
    if (peer.cursor > lastSeq || lastSeq - peer.cursor > replayLimit) {
      this.resync(peer, peer.cursor > lastSeq ? 'cursor_ahead' : 'history_too_old')
      return
    }
    if (peer.cursor === lastSeq) peer.cycle = m.current_cycle
    else if (peer.cursor > 0) peer.cycle = this.cache.get(peer.cursor)?.cycle
    peer.ready = true
    this.pump(peer)
  }
  private resync(peer: Peer, reason: string) {
    if (!bound(peer.socket)) return
    peer.ready = false
    this.resyncs++
    peer.socket.send(JSON.stringify({ type: 'resync_required', reason, lastSeq: this.head }))
    peer.socket.close(4009, 'Resync required')
  }
  // The room head is the high-water mark. It may advance while a peer awaits SQL.
  // Only one drain per socket owns cursor advancement, including the transition to live.
  private pump(peer: Peer) {
    if (!peer.ready || peer.sending || peer.cursor >= this.head) return
    peer.sending = true
    void this.drain(peer)
      .catch(() => peer.socket.close(1011, 'Replay interrupted'))
      .finally(() => {
        peer.sending = false
        if (peer.ready && bound(peer.socket) && peer.cursor < this.head) this.pump(peer)
      })
  }
  // Coalesce identical replay reads. A missed Redis patch must not leave stale text forever.
  private reads = new Map<string, Promise<Frame[]>>()
  private readBatch(start: number, end: number) {
    const key = start + ':' + end
    let read = this.reads.get(key)
    if (!read) {
      read = history(this.pool, this.id, start, end)
        .then((rows) =>
          rows.map((row) => {
            const frame = this.enrich(encode(row))
            if (!frame.pendingText && this.cache.has(row.seq)) this.cache.set(row.seq, frame)
            return frame
          }),
        )
        .finally(() => this.reads.delete(key))
      this.reads.set(key, read)
    }
    return read
  }
  private async drain(peer: Peer) {
    const ws = peer.socket
    let blockedSince = 0
    while (peer.cursor < this.head && bound(ws)) {
      if (this.head - peer.cursor > replayLimit) return this.resync(peer, 'history_too_old')
      const start = peer.cursor
      const frame = this.cache.get(start + 1)
      const replay = start < peer.boundary
      const batch =
        frame && !(replay && frame.pendingText)
          ? [frame]
          : await this.readBatch(start, Math.min(replay ? peer.boundary : this.head, start + 64))
      if (!batch.length) return this.resync(peer, 'missing_range')
      for (const item of batch) {
        if (!bound(ws)) return
        if (item.seq !== peer.cursor + 1) return this.resync(peer, 'missing_range')
        while (ws.bufferedAmount > 256 * 1024) {
          if (!blockedSince) blockedSince = Date.now()
          if (Date.now() - blockedSince > 5000) {
            ws.terminate()
            return
          }
          await sleep(25)
          if (!bound(ws)) return
        }
        blockedSince = 0
        if (peer.cycle !== undefined && item.cycle !== peer.cycle)
          ws.send(
            JSON.stringify({ type: 'cycle_started', cycle: item.cycle, previousCycle: peer.cycle }),
          )
        ws.send(this.enrich(item).json)
        peer.cursor = item.seq
        peer.cycle = item.cycle
        this.sent++
        if (item.seq <= peer.boundary) this.replayed++
      }
    }
  }
}
