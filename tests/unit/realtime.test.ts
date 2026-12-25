import { test, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import type { Pool } from 'pg'
import type { WebSocket } from 'ws'
import { parseCursor, bound, Room } from '../../apps/server/src/realtime/room'
import { backoff } from '../../apps/web/src/realtime'

function viewer() {
  const socket = Object.assign(new EventEmitter(), {
    readyState: 1,
    bufferedAmount: 0,
    frames: [] as { seq: number; type: string }[],
    terminate: vi.fn(),
    close: vi.fn(),
    send(data: string) {
      this.frames.push(JSON.parse(data))
    },
  })
  return { socket, ws: socket as unknown as WebSocket }
}
function fixture(head: number) {
  const state = { head, block: async () => {}, queries: 0, commentary: 'Recorded' as string | null }
  const pool = {
    async query(sql: string, params: unknown[]) {
      if (sql.startsWith('SELECT * FROM matches'))
        return { rows: [{ last_seq: state.head, current_cycle: 1, simulation: { score: {} } }] }
      state.queries++
      const from = Number(params[1]),
        to = Number(params[2])
      if (to - from < 100) await state.block()
      return {
        rows: Array.from({ length: to - from }, (_, i) => ({
          seq: from + i + 1,
          cycle: from + i + 1 <= 600 ? 1 : 2,
          type: 'ball',
          commentary: state.commentary,
          ts: new Date(),
        })),
      }
    },
  } as unknown as Pool
  return { state, room: new Room('demo', pool) }
}
test('strict exclusive cursor, capped jitter and slow socket handling', () => {
  expect(parseCursor(null)).toBeNull()
  expect(parseCursor('0')).toBe(0)
  for (const input of ['', '-1', '1.2', '5x', 'Infinity', '2147483648'])
    expect(parseCursor(input)).toBeNaN()
  expect(backoff(0, 0)).toBe(500)
  expect(backoff(25, 0.5)).toBe(10000)
  const { socket, ws } = viewer()
  socket.bufferedAmount = 1024 * 1024 + 1
  expect(bound(ws)).toBe(false)
  expect(socket.terminate).toHaveBeenCalledOnce()
})
test('replay crossing the SQL/cache boundary drains before concurrent live balls exactly once', async () => {
  const { room, state } = fixture(600)
  let resume!: () => void
  const blocked = new Promise<void>((r) => {
    resume = r
  })
  state.block = () => blocked
  const { socket, ws } = viewer()
  await room.join(ws, 2)
  expect(socket.frames.map((x) => x.type)).toEqual(['hello'])
  state.head = 602
  state.block = async () => {}
  await room.refresh(true)
  expect(socket.frames).toHaveLength(1)
  resume()
  await vi.waitFor(() => expect(room.stats().sent).toBe(600))
  await room.refresh(true)
  expect(socket.frames.filter((x) => x.type === 'ball').map((x) => x.seq)).toEqual(
    Array.from({ length: 600 }, (_, i) => i + 3),
  )
  expect(socket.frames.filter((x) => x.type === 'cycle_started')).toHaveLength(1)
  expect(room.stats()).toMatchObject({ cached: 500, replayed: 598, redisSignals: 2 })
  socket.emit('close')
  expect(room.stats().sockets).toBe(0)
})
test('50 concurrent joins share serialized history and repair a missed notification', async () => {
  const { room, state } = fixture(12)
  const viewers = Array.from({ length: 50 }, viewer)
  await Promise.all(viewers.map((x) => room.join(x.ws, 10)))
  expect(state.queries).toBe(1)
  state.head = 15
  await room.refresh()
  for (const { socket } of viewers)
    expect(socket.frames.slice(1).map((x) => x.seq)).toEqual([11, 12, 13, 14, 15])
})
test('over 2000 behind or ahead requests resync, never a partial history', async () => {
  const { room } = fixture(2001)
  for (const cursor of [0, 2002]) {
    const { ws, socket } = viewer()
    await room.join(ws, cursor)
    expect(socket.frames.map((x) => x.type)).toEqual(['hello', 'resync_required'])
    expect(socket.close).toHaveBeenCalledOnce()
  }
})

test('commentary enriches cached replay without re-sending the ball', async () => {
  const { room, state } = fixture(1)
  state.commentary = null
  const live = viewer()
  await room.join(live.ws, null)
  room.announce({ type: 'commentary', seq: 1, text: 'One run.' })
  expect(live.socket.frames.at(-1)).toMatchObject({ type: 'commentary', seq: 1 })
  const replay = viewer()
  await room.join(replay.ws, 0)
  expect(replay.socket.frames[1]).toMatchObject({ seq: 1, commentary: 'One run.' })
  expect(state.queries).toBe(1)
})
test('missed insight notification uses one shared SQL replay for 50 clients', async () => {
  const { room, state } = fixture(3)
  state.commentary = null
  await room.refresh()
  state.commentary = 'Two runs.'
  const clients = Array.from({ length: 50 }, viewer)
  await Promise.all(clients.map((c) => room.join(c.ws, 1)))
  await vi.waitFor(() => expect(room.stats().replayed).toBe(100))
  expect(state.queries).toBe(2)
  for (const c of clients)
    expect(c.socket.frames.slice(1)).toMatchObject([
      { seq: 2, commentary: 'Two runs.' },
      { seq: 3, commentary: 'Two runs.' },
    ])
})
test('commit during head read schedules another read without waiting for watchdog', async () => {
  const { room, state } = fixture(2)
  const c = viewer()
  await room.join(c.ws, null)
  const first = room.refresh()
  state.head = 3
  await Promise.all([first, room.wake(true), room.wake(true)])
  expect(c.socket.frames.slice(1)).toMatchObject([{ seq: 3 }])
})
