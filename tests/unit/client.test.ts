import { expect, test, vi, afterEach } from 'vitest'
import { watchMatch } from '../../apps/web/src/realtime'
class Socket {
  static OPEN = 1
  static CONNECTING = 0
  static opened: Socket[] = []
  readyState = 1
  onmessage?: (e: { data: string }) => void
  onclose?: () => void
  constructor(readonly url: URL) {
    Socket.opened.push(this)
  }
  send() {}
  close() {
    this.readyState = 3
  }
  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) })
  }
}
const score = { runs: 1, legal_balls: 1, wickets: 0, overs: '0.1' }
const ball = (seq: number) => ({ type: 'ball', score, cycle: 1, seq })
function mock(last: number) {
  Socket.opened = []
  const events = new EventTarget()
  vi.stubGlobal(
    'window',
    Object.assign(events, { setInterval, clearInterval, setTimeout, clearTimeout }),
  )
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('location', { href: 'https://example.test/#status', protocol: 'https:' })
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(ball(last)), setItem: vi.fn() })
}
afterEach(() => vi.unstubAllGlobals())
test('gap repair holds later frames, drops duplicates and saves an exclusive cursor', async () => {
  mock(10)
  const fetchPage = vi.fn(async () => ({
    ok: true,
    json: async () => ({ balls: [ball(12), ball(13)] }),
  }))
  vi.stubGlobal('fetch', fetchPage)
  const applied: number[] = []
  const close = watchMatch(
    'demo',
    () => {},
    (b) => applied.push(b.seq),
  )
  try {
    const ws = Socket.opened[0]!
    expect(ws.url.href).toBe('wss://example.test/ws?matchId=demo&since=10')
    ws.receive({ type: 'hello', lastSeq: 11, state: score, cycle: 1 })
    for (const n of [11, 11, 14, 15, 15]) ws.receive(ball(n))
    await vi.waitFor(() => expect(applied).toEqual([11, 12, 13, 14, 15]))
    expect(fetchPage).toHaveBeenCalledWith(
      '/api/matches/demo/balls?since=11&through=13',
      expect.anything(),
    )
  } finally {
    close()
  }
})
test('old cursor recovers in pages, then resubscribes exactly at the recovered head', async () => {
  mock(1)
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ balls: [ball(2), ball(3)] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ balls: [ball(4)] }) })
  vi.stubGlobal('fetch', fetchPage)
  const close = watchMatch('practice', () => {})
  try {
    const ws = Socket.opened[0]!
    ws.receive({ type: 'hello', lastSeq: 4, state: score, cycle: 1 })
    ws.receive({ type: 'resync_required', reason: 'history_too_old', lastSeq: 4 })
    ws.onclose?.()
    await vi.waitFor(() => expect(Socket.opened).toHaveLength(2))
    expect(Socket.opened[1]!.url.searchParams.get('since')).toBe('4')
    expect(fetchPage).toHaveBeenCalledTimes(2)
  } finally {
    close()
  }
})
test('offline launch waits for connectivity and resumes from the saved cursor', () => {
  mock(31)
  const network = { onLine: false }
  Object.assign(window, { navigator: network })
  const states: string[] = []
  const close = watchMatch('demo', (state) => states.push(state.status))
  expect(states).toEqual(['Offline'])
  expect(Socket.opened).toHaveLength(0)
  network.onLine = true
  window.dispatchEvent(new Event('online'))
  expect(Socket.opened[0]?.url.searchParams.get('since')).toBe('31')
  window.dispatchEvent(new Event('offline'))
  expect(Socket.opened[0]?.readyState).toBe(3)
  expect(states.at(-1)).toBe('Offline')
  close()
  window.dispatchEvent(new Event('online'))
  expect(Socket.opened).toHaveLength(1)
})
