import { useEffect, useState, useRef } from 'react'
import {
  Activity,
  Users,
  RotateCcw,
  RefreshCw,
  ShieldCheck,
  ChevronRight,
  Play,
  Pause,
  Server,
  History,
  MessagesSquare,
  Radio,
  AlertTriangle,
  ArrowUpRight,
  Clock3,
} from 'lucide-react'
import {
  operations,
  auditPage,
  chatMessage,
  reviewRow,
  type AuthResponse,
  type Operations,
  type RoomReport,
  type AuditPage,
} from '@krikbuzz/shared'
import { authorized, HttpError } from './session'
import './console.css'

type Props = { session?: AuthResponse | null; setSession: (s: AuthResponse | null) => void }
type Item = ReturnType<typeof reviewRow.parse>
type Request = { path: string; body: object; title: string; detail?: string; danger?: boolean }
function describe(action: string) {
  if (action.startsWith('chat:')) {
    const [, kind, id] = action.split(':')
    return (kind === 'remove' ? 'Removed message' : 'Approved message') + ' · ' + id
  }
  if (!action.startsWith('simulate.')) return action
  const [verb, ...tokens] = action.split(' ')
  const fields = Object.fromEntries(tokens.map((t) => t.split('=')))
  const title = action.endsWith(' ignored')
    ? 'Pause ignored on continuous demo'
    : verb === 'simulate.reset'
      ? 'Reset'
      : verb === 'simulate.stop'
        ? 'Paused'
        : 'Started or updated speed'
  return [
    title,
    fields.cycle && 'Cycle ' + fields.cycle + (fields.next ? ' → ' + fields.next : ''),
    fields.seq && 'Delivery #' + fields.seq,
    fields.speed && fields.speed + 's per ball',
    fields.voided && fields.voided + (fields.voided === '1' ? ' pick voided' : ' picks voided'),
  ]
    .filter(Boolean)
    .join(' · ')
}
const rooms = ['demo', 'practice']
const roomName = (id: string) => (id === 'demo' ? 'Live demo' : 'Practice')
const time = (value: string) => new Date(value).toLocaleTimeString()
const tabs = ['Overview', 'Moderation', 'Audit log']
const icons = [Activity, MessagesSquare, History]
const duration = (seconds: number) =>
  seconds < 60
    ? seconds + 's'
    : seconds < 3600
      ? Math.floor(seconds / 60) + 'm'
      : Math.floor(seconds / 3600) + 'h ' + Math.floor((seconds % 3600) / 60) + 'm'
export default function Console({ session, setSession }: Props) {
  if (!session || session.user.role !== 'admin')
    return (
      <main className="ops gate">
        <ShieldCheck size={36} />
        <h1>Admin console</h1>
        <p>
          {session === undefined
            ? 'Checking access…'
            : session
              ? 'This account does not have administrator access.'
              : 'Sign in with an administrator account to continue.'}
        </p>
        <a href={session ? '#match' : '#account'}>
          {session ? 'Back to match' : 'Sign in'}
          <ChevronRight size={16} />
        </a>
      </main>
    )
  return <Workspace session={session} setSession={setSession} />
}
function Workspace({
  session,
  setSession,
}: {
  session: AuthResponse
  setSession: Props['setSession']
}) {
  const [tab, go] = useState(0)
  const [room, select] = useState('demo')
  const [filter, filterBy] = useState('all')
  const [stack, page] = useState<string[]>([])
  const [recent, toggle] = useState(false)
  const [data, show] = useState<Operations>()
  const [items, fill] = useState<Item[]>()
  const [audit, log] = useState<AuditPage>()
  const [error, fail] = useState('')
  const [notice, say] = useState('')
  const [busy, wait] = useState(false)
  const [version, update] = useState(0)
  const [confirm, ask] = useState<Request>()
  const dialog = useRef<HTMLDialogElement>(null)
  const alive = useRef(true)
  const locked = useRef(false)
  const cursor = stack.at(-1)
  const refresh = () => update((n) => n + 1)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (confirm) dialog.current?.showModal()
  }, [confirm])
  function handle(e: unknown) {
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
      setSession(e.status === 401 ? null : { ...session, user: { ...session.user, role: 'fan' } })
      return
    }
    fail(
      e instanceof HttpError
        ? e.message
        : 'Connection interrupted. Refresh to check the latest state.',
    )
  }
  useEffect(() => {
    if (busy) return
    let current = true,
      loading = false
    async function read() {
      if (loading || locked.current) return
      loading = true
      try {
        const params = new URLSearchParams()
        if (filter !== 'all') params.set('match', filter)
        if (cursor) params.set('before', cursor)
        const path =
          tab === 0
            ? 'admin/operations'
            : tab === 1
              ? 'matches/' + room + '/chat/review' + (recent ? '?view=recent' : '')
              : 'admin/audit?' + params
        const res = await authorized(session, path)
        if (!current || locked.current) return
        if (res.session.token !== session.token) setSession(res.session)
        if (tab === 0) show(operations.parse(res.result))
        else if (tab === 1)
          fill(
            recent
              ? chatMessage
                  .array()
                  .parse(res.result.chat)
                  .reverse()
                  .map((m) => ({ ...m, status: 'allowed' as const, reason: null }))
              : reviewRow.array().parse(res.result.items),
          )
        else log(auditPage.parse(res.result))
        fail('')
      } catch (e) {
        if (current && !locked.current) handle(e)
      } finally {
        loading = false
      }
    }
    void read()
    const timer = setInterval(
      () => {
        if (!document.hidden) void read()
      },
      tab === 0 ? 5000 : 15000,
    )
    const wake = () => {
      if (!document.hidden) void read()
    }
    document.addEventListener('visibilitychange', wake)
    return () => {
      current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [session, tab, filter, room, cursor, recent, version, busy])
  async function run(action: Request) {
    if (locked.current) return
    locked.current = true
    wait(true)
    say('')
    fail('')
    try {
      const result = await authorized(session, action.path, action.body, 'POST')
      if (!alive.current) return
      if (result.session.token !== session.token) setSession(result.session)
      const x = result.result
      say(
        action.title +
          ' · ' +
          (x.cycle
            ? 'Cycle ' +
              x.cycle +
              ' · ' +
              x.status +
              ' · ' +
              x.speed +
              's per ball' +
              ('confirmCycle' in action.body
                ? ' · ' + x.voided + (x.voided === 1 ? ' pick voided' : ' picks voided')
                : '')
            : 'Saved'),
      )
      if (x.cycle) show(undefined)
      else fill(undefined)
    } catch (e) {
      if (alive.current) {
        handle(e)
        if (e instanceof HttpError && e.status !== 401 && e.status !== 403) say(e.message)
      }
    } finally {
      locked.current = false
      wait(false)
    }
  }
  function navigate(i: number) {
    go(i)
    say('')
    fail('')
    fill(undefined)
    log(undefined)
    page([])
    show(undefined)
  }
  const count = data?.matches.reduce((n, r) => n + r.review, 0)
  const disabled = busy || !!error
  return (
    <main className="ops">
      <div className="op-title">
        <div>
          <span className="op-label">
            <ShieldCheck size={15} /> Administrator
          </span>
          <h1>Operations</h1>
        </div>
        <div className="op-refresh">
          {tab === 0 && data && <small>Updated {time(data.at)}</small>}
          <button disabled={busy} onClick={refresh}>
            <RefreshCw />
            Refresh
          </button>
        </div>
      </div>
      <div className="op-tabs">
        {tabs.map((label, i) => {
          const Icon = icons[i]!
          return (
            <button
              key={label}
              disabled={busy}
              aria-pressed={tab === i}
              onClick={() => {
                if (tab !== i) navigate(i)
              }}
            >
              <Icon />
              {label}
              {i === 1 && !!count && <b>{count}</b>}
            </button>
          )
        })}
      </div>
      {error && (
        <p className="op-error" role="alert">
          {error}
        </p>
      )}
      {(notice || busy) && (
        <p className="op-notice" role="status">
          {busy ? 'Saving changes…' : notice}
        </p>
      )}
      {tab === 0 && data ? (
        <Overview
          data={data}
          disabled={disabled}
          run={run}
          ask={ask}
          review={(id) => {
            select(id)
            toggle(false)
            navigate(1)
          }}
        />
      ) : null}
      {tab === 1 && (
        <>
          <div className="op-options">
            <label>
              Room
              <select
                value={room}
                disabled={busy}
                onChange={(e) => {
                  select(e.target.value)
                  fill(undefined)
                  say('')
                }}
              >
                {rooms.map((id) => (
                  <option key={id} value={id}>
                    {roomName(id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              View
              <select
                value={recent ? 'recent' : 'review'}
                disabled={busy}
                onChange={(e) => {
                  toggle(e.target.value === 'recent')
                  fill(undefined)
                  say('')
                }}
              >
                <option value="review">Review queue</option>
                <option value="recent">Public messages</option>
              </select>
            </label>
          </div>
          {items && (
            <div className="op-panel">
              <h2>
                <MessagesSquare />
                {recent ? 'Recent messages' : 'Private review'} <small>{items.length} shown</small>
              </h2>
              {!items.length && (
                <p className="op-empty">
                  {recent ? 'No public messages yet.' : 'No flagged messages in this room.'}
                </p>
              )}
              {items.map((m) => (
                <div key={m.id} className="op-entry">
                  <div>
                    <b>{m.user}</b>{' '}
                    <small>
                      {new Date(m.ts).toLocaleString()} · {m.status}
                    </small>
                    <p>{m.text}</p>
                    <small>{m.reason}</small>
                  </div>
                  {m.status !== 'blocked' && (
                    <div className="op-buttons">
                      {(recent ? ['remove'] : ['approve', 'remove']).map((action) => (
                        <button
                          key={action}
                          className={action === 'remove' ? 'red' : ''}
                          disabled={disabled}
                          onClick={() =>
                            ask({
                              path: 'matches/' + room + '/chat/' + m.id + '/moderate',
                              body: { action },
                              title:
                                (action === 'remove'
                                  ? 'Remove message'
                                  : m.status === 'held'
                                    ? 'Publish message'
                                    : 'Clear flag') +
                                ' · ' +
                                roomName(room),
                              detail: m.user + ' · ' + m.text,
                              danger: action === 'remove',
                            })
                          }
                        >
                          {action === 'remove'
                            ? 'Remove'
                            : m.status === 'held'
                              ? 'Publish'
                              : 'Clear flag'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {tab === 2 && (
        <>
          <div className="op-options">
            <label>
              Room
              <select
                disabled={busy}
                value={filter}
                onChange={(e) => {
                  filterBy(e.target.value)
                  page([])
                  log(undefined)
                }}
              >
                <option value="all">All rooms</option>
                {rooms.map((id) => (
                  <option value={id} key={id}>
                    {roomName(id)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {audit && (
            <div className="op-panel">
              <h2>
                <History />
                Activity history
              </h2>
              {!audit.entries.length && (
                <p className="op-empty">No administrative actions recorded.</p>
              )}
              {audit.entries.map((a) => (
                <div key={a.id} className="op-entry">
                  <div>
                    <b>{roomName(a.match)}</b> · {a.actor}{' '}
                    <small title={a.actorId}>({a.actorId.slice(0, 8)})</small>
                    <p>{describe(a.action)}</p>
                  </div>
                  <small>{new Date(a.at).toLocaleString()}</small>
                </div>
              ))}
              <div className="op-pages">
                <button
                  disabled={!stack.length}
                  onClick={() => {
                    page(stack.slice(0, -1))
                    log(undefined)
                  }}
                >
                  Newer
                </button>
                Page {stack.length + 1}
                <button
                  disabled={!audit.next}
                  onClick={() => {
                    page([...stack, audit.next!])
                    log(undefined)
                  }}
                >
                  Older
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {!error && !busy && !(tab === 0 ? data : tab === 1 ? items : audit) && (
        <p role="status">Loading operations…</p>
      )}
      <dialog ref={dialog} aria-labelledby="op-question" onClose={() => ask(undefined)}>
        {confirm && (
          <>
            <h2 id="op-question">
              <AlertTriangle />
              {confirm.title}?
            </h2>
            <p>{confirm.detail}</p>
            <div className="op-buttons">
              <button autoFocus onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button
                className={confirm.danger ? 'red' : 'go'}
                disabled={disabled}
                onClick={() => {
                  dialog.current?.close()
                  void run(confirm)
                }}
              >
                {'confirmCycle' in confirm.body ? 'Confirm reset' : 'Confirm'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </main>
  )
}
type Controls = {
  disabled: boolean
  run: (a: Request) => void
  ask: (a: Request) => void
  review: (id: string) => void
}
function Overview({ data, ...controls }: Controls & { data: Operations }) {
  const sockets = data.nodes.reduce((t, n) => t + n.sockets, 0)
  return (
    <>
      <div className="op-metrics">
        {[
          [
            Users,
            'Connected sockets',
            sockets,
            data.redis ? 'Across reporting nodes' : 'This node only',
          ],
          [Server, 'API nodes', data.nodes.length, 'Reporting in the last 15s'],
          [
            Activity,
            'Worker',
            data.worker ? 'Online' : data.redis ? 'Offline' : 'Unknown',
            data.jobs + (data.jobs === 1 ? ' queued event' : ' queued events'),
          ],
          [Radio, 'Redis', data.redis ? 'Online' : 'Offline', 'Database connected'],
        ].map(([Icon, label, value, note]) => {
          const Glyph = Icon as typeof Users
          return (
            <div className="op-panel" key={String(label)}>
              <small>
                <Glyph />
                {String(label)}
              </small>
              <b className={value === 'Offline' ? 'red' : ''}>{String(value)}</b>
              <small>{String(note)}</small>
            </div>
          )
        })}
      </div>
      <div className="op-rooms">
        {data.matches.map((m) => (
          <Room key={m.id} m={m} {...controls} />
        ))}
      </div>
      <div className="op-panel">
        <h2>
          <Server />
          API activity
        </h2>
        {data.nodes.map((n) => (
          <div className="op-node" key={n.node}>
            <b>{n.node}</b>
            <span>
              <Clock3 />
              {duration(n.uptimeSeconds)} uptime
            </span>
            <span>{n.databaseConnections} DB connections</span>
            <span>
              {n.sockets} {n.sockets === 1 ? 'socket' : 'sockets'}
            </span>
            <span>{n.rooms.reduce((a, r) => a + r.resyncs, 0)} resyncs</span>
          </div>
        ))}
      </div>
    </>
  )
}
function Room({ m, disabled, run, ask, review }: Controls & { m: RoomReport }) {
  const [speed, set] = useState<number>()
  const demo = m.id === 'demo',
    live = m.status === 'live',
    seconds = speed ?? m.speed
  const max = demo ? 3 : 60
  const name = roomName(m.id)
  const path = 'matches/' + m.id + '/simulate'
  const stale = live && (!m.leader || m.age === null || m.age > Math.max(6000, m.speed * 2000))
  return (
    <div className="op-panel op-room" aria-label={name}>
      <div className="op-row">
        <h2>
          {name}
          <a aria-label={'Watch ' + name} href={demo ? '#match' : '#practice'}>
            <ArrowUpRight />
          </a>
        </h2>
        <span className={'op-pill ' + (stale ? 'red' : live ? 'on' : '')}>
          {stale ? 'Check feed' : m.status}
        </span>
      </div>
      <div className="op-score">
        {m.batting} {m.score}
        <small>
          {m.overs} ov · Innings {m.innings}
        </small>
      </div>
      <div className="op-row">
        <span>
          Cycle {m.cycle} · Delivery #{m.seq}
        </span>
        <span>
          {m.age === null
            ? 'No deliveries'
            : 'Last ball ' + duration(Math.floor(m.age / 1000)) + ' ago'}
        </span>
      </div>
      <div className="op-row">
        <span className={m.leader ? 'on' : 'red'}>
          {m.leader ? 'Leader active' : 'No leader'} · Gen {m.generation}
        </span>
        <span>
          {m.pending} pending {m.pending === 1 ? 'pick' : 'picks'}
        </span>
      </div>
      <div className="op-control">
        <label>
          Seconds per ball
          <input
            type="number"
            required
            min={1}
            max={max}
            aria-label={name + ' seconds per ball'}
            value={Number.isNaN(seconds) ? '' : seconds}
            disabled={disabled}
            onChange={(e) => set(e.target.valueAsNumber)}
          />
        </label>
        <button
          className="go"
          disabled={
            disabled ||
            !Number.isInteger(seconds) ||
            seconds < 1 ||
            seconds > max ||
            (live && seconds === m.speed)
          }
          onClick={() => {
            run({ path, body: { action: 'start', speed: seconds }, title: name + ' settings' })
            set(undefined)
          }}
        >
          <Play />
          {live ? 'Apply speed' : 'Start'}
        </button>
        {!demo && live && (
          <button
            disabled={disabled}
            onClick={() => run({ path, body: { action: 'stop' }, title: 'Pause practice' })}
          >
            <Pause />
            Pause
          </button>
        )}
        <button
          className="red"
          disabled={disabled}
          onClick={() =>
            ask({
              path,
              body: { action: 'reset', confirmCycle: m.cycle },
              title: 'Reset ' + name.toLowerCase(),
              danger: true,
              detail:
                'Start cycle ' +
                (m.cycle + 1) +
                ' immediately at ' +
                m.speed +
                's per ball. This ends cycle ' +
                m.cycle +
                ' and voids all unresolved picks (' +
                m.pending +
                ' pending at last refresh). Scores and rankings start fresh. Delivery numbers and chat are preserved. This cannot be undone.',
            })
          }
        >
          <RotateCcw />
          Reset
        </button>
      </div>
      <div className="op-row">
        <small>
          {demo ? 'Always live · 1–3s' : 'Practice · 1–60s'} · Now {m.speed}s
        </small>
        <button className="op-link" disabled={disabled} onClick={() => review(m.id)}>
          {m.review} to review <ChevronRight />
        </button>
      </div>
    </div>
  )
}
