import { useState, useEffect, useRef } from 'react'
import { offlineUnavailable } from '../pwa'
import { cachedHistory, remember } from './cache'
import { watchMatch, type StreamState } from '../realtime'
import { type Ball, scoreSchema, ballSchema, pageSchema, merge, isBig } from './model'
export function useMatch(id: 'demo' | 'practice') {
  const [chat] = useState(() => new EventTarget())
  const [stream, update] = useState<StreamState>({ status: 'Connecting', last: null })
  const [balls, save] = useState<Ball[]>([])
  const [history, setHistory] = useState<'loading' | 'ready' | 'error'>('loading')
  const persisted = useRef<Ball[]>([])
  const [shellFailed, failShell] = useState(offlineUnavailable)
  useEffect(() => {
    const failed = () => failShell(true)
    window.addEventListener('kb:offline-unavailable', failed)
    if (offlineUnavailable) failed()
    return () => window.removeEventListener('kb:offline-unavailable', failed)
  }, [])
  const [cacheFailed, failCache] = useState(false)
  const [retry, attempt] = useState(0)
  const [flash, show] = useState<Ball | null>(null)
  const [lastSeen, seen] = useState(0)
  const [age, tick] = useState(0)
  const [paused, pause] = useState(id === 'practice')
  const [waiting, wait] = useState(false)
  useEffect(() => {
    let disposed = false,
      loaded = false,
      held: Ball[] = []
    const patches = new Map<number, string>()
    function patch(ball: Ball) {
      const text = patches.get(ball.seq)
      return text ? { ...ball, commentary: text } : ball
    }
    void cachedHistory(id)
      .then((rows) => {
        if (disposed || !rows.length) return
        save((current) => merge(rows, current).map(patch))
        setHistory((current) => (current === 'loading' ? 'ready' : current))
      })
      .catch(() => {
        if (!disposed) failCache(true)
      })
    let hydration = 0
    const controller = new AbortController()
    const loadingTimer = window.setTimeout(() => wait(true), 6000)
    wait(false)
    async function hydrate(head: number) {
      const request = ++hydration
      setHistory('loading')
      try {
        const response = await fetch(
          '/api/matches/' +
            id +
            '/balls?recent=1&since=' +
            Math.max(0, head - 200) +
            '&through=' +
            head,
          {
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          },
        )
        if (!response.ok) throw Error()
        const rows = pageSchema.parse(await response.json()).balls
        if (!disposed && request === hydration) {
          save((current) => merge(current, rows).map(patch))
          setHistory('ready')
        }
      } catch {
        if (!disposed && request === hydration) setHistory('error')
      }
    }
    async function readStatus() {
      try {
        const res = await fetch('/api/matches', { cache: 'no-store', signal: controller.signal })
        const list = await res.json()
        const item = list.find((x: { id: string }) => x.id === id)
        if (!disposed && item) {
          pause(item.status === 'paused')
          if (id === 'practice')
            update((cur) =>
              cur.last && item.lastSeq === cur.last.seq && item.cycle > cur.last.cycle
                ? { ...cur, last: { seq: item.lastSeq, cycle: item.cycle, score: item.score } }
                : cur,
            )
        }
      } catch {
        /* Socket retains the last known match state. */
      }
    }
    const interval = id === 'practice' ? window.setInterval(readStatus, 4000) : undefined
    if (interval) void readStatus()
    const close = watchMatch(
      id,
      (state) => {
        if (disposed) return
        if (state.status === 'Live' && state.last) {
          window.clearTimeout(loadingTimer)
          wait(false)
          seen(Date.now())
          const head = state.last.seq
          if (!loaded) {
            loaded = true
            void hydrate(head)
          }
          if (held.length) {
            const incoming = held
            held = []
            save((current) => merge(current, incoming.map(patch)))
          }
          if (id === 'practice' && state.last.seq === 0) void readStatus()
        }
        if (state.status === 'Reconnecting' || state.status === 'Offline') {
          hydration++
          loaded = false
          if (state.last?.savedAt) seen(state.last.savedAt)
        }
        update((prev) =>
          state.status === 'Catching up' && prev.last ? { ...prev, status: state.status } : state,
        )
      },
      (raw, replay) => {
        const ball = patch(ballSchema.parse(raw))
        if (id === 'practice') pause(false)
        if (replay) {
          held.push(ball)
          if (held.length > 200) held.shift()
        } else {
          save((current) => merge(current, [ball]))
          if (isBig(ball)) show(ball)
        }
      },
      (event) => chat.dispatchEvent(new CustomEvent('message', { detail: event })),
      (event) => {
        if (event.type === 'summary') {
          chat.dispatchEvent(new Event('summary'))
          return
        }
        patches.set(event.seq, event.text)
        if (patches.size > 200) patches.delete(patches.keys().next().value!)
        save((current) => current.map((b) => (b.seq === event.seq ? patch(b) : b)))
      },
    )
    return () => {
      disposed = true
      close()
      controller.abort()
      window.clearTimeout(loadingTimer)
      window.clearInterval(interval)
    }
  }, [id, retry, chat])
  useEffect(() => {
    if (!balls.length || stream.status !== 'Live' || cacheFailed) return
    const old = new Map(persisted.current.map((b) => [b.seq, b]))
    const changed = balls.filter((b) => old.get(b.seq) !== b)
    persisted.current = balls
    void remember(id, changed).catch(() => failCache(true))
  }, [id, balls, stream.status, cacheFailed])
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => show(null), 1400)
    return () => clearTimeout(t)
  }, [flash])
  useEffect(() => {
    if (stream.status === 'Live' || !lastSeen) return
    function refresh() {
      tick(Math.max(0, Math.round((Date.now() - lastSeen) / 1000)))
    }
    refresh()
    const timer = setInterval(refresh, 1000)
    return () => clearInterval(timer)
  }, [lastSeen, stream.status])
  const cached = balls.at(-1)
  const parsed = scoreSchema.safeParse(stream.last?.score ?? cached?.score)
  return {
    chat,
    cacheFailed: cacheFailed || shellFailed,
    score: parsed.success ? parsed.data : null,
    stream:
      stream.last || !cached
        ? stream
        : {
            ...stream,
            last: {
              seq: cached.seq,
              cycle: cached.cycle,
              score: cached.score,
              savedAt: Date.parse(cached.ts),
            },
          },
    balls,
    history,
    flash,
    dismiss: () => show(null),
    age: lastSeen ? age : null,
    paused,
    waiting,
    retry: () => attempt((x) => x + 1),
  }
}
