import { useEffect, useState, useRef, type FormEvent } from 'react'
import { MessagesSquare, Send, ShieldCheck, Trash2, ChevronDown } from 'lucide-react'
import { chatMessage, reviewRow, type Message, type ChatEvent } from '@krikbuzz/shared'
import { api, authorized, HttpError } from '../session'
import type { AuthProps } from './Game'
import './chat.css'

function apply(rows: Message[], event: ChatEvent) {
  const others = rows.filter((m) => m.id !== event.id)
  if (event.type === 'chat_removed') return others
  return [...others, event]
    .sort((a, b) => a.ts.localeCompare(b.ts) || a.id.localeCompare(b.id))
    .slice(-50)
}
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
type Props = AuthProps & { events: EventTarget; id: string; online: boolean }
export default function Chat({ id, events, session, setSession, online }: Props) {
  const path = 'matches/' + id + '/chat'
  const key = 'kb:draft:' + id
  const [draft, write] = useState(() => sessionStorage.getItem(key) || '')
  const [rows, show] = useState<Message[]>([])
  const [status, setStatus] = useState('Loading chat…')
  const [problem, report] = useState('')
  const [busy, wait] = useState(false)
  const [retry, tick] = useState(0)
  const [reload, refresh] = useState(0)
  const [review, setReview] = useState<ReturnType<typeof reviewRow.parse>[] | null>(null)
  const [unread, mark] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const list = useRef<HTMLDivElement>(null)
  const bottom = useRef(true)
  useEffect(() => {
    const el = list.current
    if (!el) return
    const resize = new ResizeObserver(() => {
      if (bottom.current) el.scrollTop = el.scrollHeight
    })
    resize.observe(el)
    return () => resize.disconnect()
  }, [])
  const removed = useRef(new Set<string>())
  const alive = useRef(true)
  const admin = session?.user.role === 'admin'
  const size = Array.from(draft).length
  useEffect(() => {
    alive.current = true
    let active = true,
      changes: ChatEvent[] | null = null
    async function sync() {
      if (changes) return
      changes = []
      try {
        const messages = chatMessage.array().parse((await api(path, 'GET')).chat)
        if (active) {
          show(changes.reduce<Message[]>(apply, messages))
          setStatus('')
        }
      } catch {
        if (active) setStatus('Chat history unavailable.')
      } finally {
        changes = null
      }
    }
    function receive(e: Event) {
      const event = (e as CustomEvent<ChatEvent>).detail
      if (event.type === 'chat_removed') {
        const ids = removed.current
        ids.add(event.id)
        if (ids.size > 150) ids.delete(ids.values().next().value!)
      } else if (removed.current.has(event.id)) return
      else if (!bottom.current) mark(true)
      changes?.push(event)
      show((old) => apply(old, event))
    }
    events.addEventListener('message', receive)
    void sync()
    const timer = setInterval(sync, online ? 20000 : 5000)
    return () => {
      active = false
      alive.current = false
      clearInterval(timer)
      events.removeEventListener('message', receive)
    }
  }, [events, path, online, reload])
  useEffect(() => {
    if (list.current && bottom.current) list.current.scrollTop = list.current.scrollHeight
  }, [rows])
  useEffect(() => {
    if (!retry) return
    const timeout = setTimeout(() => tick((n) => n - 1), 1000)
    return () => clearTimeout(timeout)
  }, [retry])
  function change(value: string) {
    write(value)
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  }
  useEffect(() => {
    if (!admin) setReview(null)
  }, [admin])
  async function action(mode: 'send' | 'review' | 'approve' | 'remove', message?: string) {
    if (busy) return
    if (!session) {
      sessionStorage.setItem('kb:play', 'chat:' + id)
      location.hash = 'account'
      return
    }
    wait(true)
    report('')
    try {
      const sending = mode === 'send',
        reading = mode === 'review'
      const data = await authorized(
        session,
        path + (sending ? '' : reading ? '/review' : '/' + message + '/moderate'),
        sending ? { text: draft } : reading ? undefined : { action: mode },
        'POST',
      )
      if (!alive.current) return
      if (data.session.token !== session.token) setSession(data.session)
      if (sending) {
        const m = chatMessage.parse(data.result.message)
        change('')
        bottom.current = true
        mark(false)
        if (!removed.current.has(m.id))
          events.dispatchEvent(new CustomEvent('message', { detail: { type: 'chat', ...m } }))
      } else if (reading) setReview(reviewRow.array().parse(data.result.items))
      else {
        setReview((old) => old?.filter((m) => m.id !== message) ?? null)
        if (mode === 'remove')
          events.dispatchEvent(
            new CustomEvent('message', { detail: { type: 'chat_removed', id: message } }),
          )
        refresh((n) => n + 1)
      }
    } catch (e) {
      if (!alive.current) return
      if (e instanceof HttpError && e.status === 401) setSession(null)
      if (e instanceof HttpError && e.status === 429) tick(e.retryAfter || 10)
      else
        report(
          e instanceof HttpError
            ? e.message
            : 'Could not confirm the request. Check chat and retry.',
        )
    } finally {
      wait(false)
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!busy && !retry && size <= 280 && (!session || draft.trim())) void action('send')
  }
  return (
    <div ref={panel} className="sheet fanroom">
      <div className="roomhead">
        <h2>
          <MessagesSquare size={21} /> Match chat
        </h2>
        <span>{online ? '● Live' : 'Reconnecting'}</span>
        {admin && (
          <button
            onClick={() => (review ? setReview(null) : void action('review'))}
            disabled={busy}
          >
            {review ? 'Close' : 'Review'}
          </button>
        )}
      </div>
      {review && admin && (
        <div className="reviewqueue">
          <b>Private review</b>
          {review.length === 0 && <p>Nothing to review.</p>}
          {review.map((m) => (
            <div key={m.id}>
              <b>
                {m.user} · {m.status}
              </b>
              <p>{m.text}</p>
              <small>{m.reason}</small>
              {m.status !== 'blocked' && (
                <div>
                  <button disabled={busy} onClick={() => action('approve', m.id)}>
                    Approve
                  </button>
                  <button disabled={busy} onClick={() => action('remove', m.id)}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {status && (
        <div className="roomstatus">
          {status}
          {status.includes('unavailable') && (
            <button onClick={() => refresh((n) => n + 1)}>Retry</button>
          )}
        </div>
      )}
      <div
        className="roomlog"
        role="log"
        aria-label="Match messages"
        tabIndex={0}
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget
          bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36
          if (bottom.current) mark(false)
        }}
      >
        {!status && !rows.length && (
          <div className="quietroom">
            <MessagesSquare size={36} />
            <b>Start the conversation</b>
            <span>Who’s changing the game this over?</span>
          </div>
        )}
        {rows.map((m) => (
          <div className="fanline" key={m.id}>
            <span aria-hidden="true">{Array.from(m.user)[0]?.toUpperCase()}</span>
            <div>
              <b>{m.user}</b> <time dateTime={m.ts}>{time.format(new Date(m.ts))}</time>
              <p>{m.text}</p>
            </div>
            {admin && (
              <button
                aria-label={'Remove message by ' + m.user}
                disabled={busy}
                onClick={() => action('remove', m.id)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      {unread && (
        <button
          className="jumpchat"
          onClick={() => {
            bottom.current = true
            mark(false)
            if (list.current) list.current.scrollTop = list.current.scrollHeight
          }}
        >
          Latest messages <ChevronDown size={15} />
        </button>
      )}
      <form className="roomform" onSubmit={submit}>
        <div>
          <input
            type="text"
            aria-label="Chat message"
            maxLength={560}
            placeholder="Share your take…"
            value={draft}
            readOnly={busy}
            onChange={(e) => {
              change(e.target.value)
              report('')
            }}
          />
          <button
            disabled={
              busy || !!retry || session === undefined || size > 280 || (!!session && !draft.trim())
            }
          >
            {busy ? 'Sending…' : retry ? 'Wait ' + retry + 's' : session ? 'Send' : 'Sign in'}
            <Send size={16} />
          </button>
        </div>
        <div>
          <small>
            <ShieldCheck size={15} /> Respect other fans · No links or spam
          </small>
          <small className={size > 280 ? 'too-long' : ''}>{size}/280</small>
        </div>
        {(problem || retry > 0) && (
          <p role="alert">{retry ? 'Slow down. Try again in ' + retry + 's.' : problem}</p>
        )}
      </form>
    </div>
  )
}
