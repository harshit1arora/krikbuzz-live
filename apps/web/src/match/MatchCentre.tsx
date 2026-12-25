import { lazy, Suspense, useState, useRef, useEffect } from 'react'
import {
  ChartNoAxesCombined,
  Sparkles,
  MessageCircle,
  Radio,
  BookOpen,
  ChartColumn,
  ChevronDown,
  WifiOff,
  RefreshCw,
  History,
  X,
  Check,
  Trophy,
} from 'lucide-react'
import WicketAlerts from './WicketAlerts'
import Ask from './Ask'
import Chat from './Chat'
import Game, { type AuthProps } from './Game'
import Board from './Board'
import { useMatch } from './useMatch'
import { total, formatOver, chase, type Ball, summary } from './model'
import { Feed, Scorebook, Insights, Overs } from './Scorebook'
import './match.css'
const Analytics = lazy(() => import('./Analytics'))
const tabs = ['Commentary', 'Scorecard', 'Overs', 'Chat', 'Ask', 'Analytics']
const icons = [Radio, BookOpen, ChartColumn, MessageCircle, Sparkles, ChartNoAxesCombined]
const shortTabs = ['Live', 'Card', 'Overs', 'Chat', 'Ask', 'Stats']
export default function MatchCentre({
  day,
  id,
  session,
  setSession,
}: { day: boolean; id: 'demo' | 'practice' } & AuthProps) {
  const {
    chat,
    cacheFailed,
    score,
    balls,
    stream,
    history,
    flash,
    dismiss,
    age,
    paused,
    retry,
    waiting,
  } = useMatch(id)
  const [tab, go] = useState(() =>
    sessionStorage.getItem('kb:ask-return') === id
      ? 4
      : sessionStorage.getItem('kb:chat-return') === id
        ? 3
        : Math.max(
            0,
            tabs.findIndex((t) => '#' + t.toLowerCase() === location.hash),
          ),
  )
  useEffect(() => {
    sessionStorage.removeItem('kb:ask-return')
    sessionStorage.removeItem('kb:chat-return')
    const reselect = () => {
      review(null)
      go(
        Math.max(
          0,
          tabs.findIndex((t) => '#' + t.toLowerCase() === location.hash),
        ),
      )
    }
    window.addEventListener('kb:reselect', reselect)
    return () => window.removeEventListener('kb:reselect', reselect)
  }, [id])
  const [archive, review] = useState<number | null>(null)
  const [frozen, freeze] = useState<Ball[]>([])
  const menu = useRef<HTMLDialogElement>(null)
  const nav = useRef<HTMLElement>(null)
  const cycle = stream.last?.cycle
  const previous = balls.filter((b) => b.cycle !== cycle && b.score.result).at(-1)
  const past = archive !== null
  const rows = past
    ? frozen
    : balls.filter((b) => b.cycle === cycle && b.seq <= (stream.last?.seq ?? 0))
  const s = past ? rows.at(-1)?.score : score
  const latest = rows.at(-1)
  const online = stream.status === 'Live'
  const offline = stream.status === 'Offline'
  const savedAt = stream.last?.savedAt
  const results = balls.filter((b) => b.cycle !== cycle && b.score.result).reverse()
  const status = past
    ? 'Final'
    : !online
      ? stream.status
      : paused
        ? 'Paused'
        : s?.result
          ? 'Final'
          : 'Live'
  useEffect(() => {
    document.title = 'Krikbuzz Live · ' + (id === 'demo' ? 'India vs Australia' : 'Practice match')
  }, [id])
  function choose(i: number) {
    go(i)
    nav.current?.querySelectorAll('button')[i]?.focus({ preventScroll: true })
    nav.current?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <main className="centre">
      <div className="fixture">
        <div className="fixture-name">
          <button aria-label="Choose match" onClick={() => menu.current?.showModal()}>
            India vs Australia <ChevronDown />
          </button>
          <WicketAlerts match={id} />
        </div>
        <span>{id === 'demo' ? 'Simulation' : 'Practice'} · 5 overs</span>
        {past ? (
          <button
            className="return"
            onClick={() => {
              review(null)
              go(0)
            }}
          >
            <Radio />
            {offline ? 'Latest score' : 'Back to live'}
          </button>
        ) : (
          previous && (
            <button
              className="history"
              onClick={() => {
                freeze(balls.filter((b) => b.cycle === previous.cycle))
                review(previous.cycle)
                go(1)
              }}
            >
              <History />
              Last result
            </button>
          )
        )}
      </div>
      <dialog ref={menu} aria-label="Choose match">
        <button
          className="dismiss"
          aria-label="Close match selector"
          onClick={() => menu.current?.close()}
        >
          <X />
        </button>
        <h2>Choose match</h2>
        {(['demo', 'practice'] as const).map((key) => (
          <a
            key={key}
            href={key === 'demo' ? '#match' : '#practice'}
            onClick={() => {
              menu.current?.close()
              review(null)
            }}
          >
            <div>
              <b>India vs Australia</b>
              <p>{key === 'demo' ? 'Continuous simulation' : 'Admin-controlled practice'}</p>
            </div>
            {key === id && <Check />}
          </a>
        ))}
        {results.length > 0 && (
          <>
            <h3 className="saved-heading">
              Recent results · {id === 'demo' ? 'Simulation' : 'Practice'}
            </h3>
            {results.map((b) => (
              <button
                key={b.seq}
                className="saved-game"
                onClick={() => {
                  freeze(balls.filter((r) => r.cycle === b.cycle))
                  review(b.cycle)
                  go(1)
                  menu.current?.close()
                }}
              >
                <span>
                  Match {b.cycle}
                  <small>{b.score.result}</small>
                </span>
                <History size={18} />
              </button>
            ))}
          </>
        )}
      </dialog>
      {offline && (
        <div role="status" className="offline-strip">
          <WifiOff size={20} />
          <div>
            <b>{s ? 'Offline · Saved score' : 'You’re offline'}</b>
            <small>
              {s && savedAt
                ? 'Last synced ' +
                  new Date(savedAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  }) +
                  '. '
                : ''}
              {s ? 'Updates resume automatically.' : 'Open this match online once to save it here.'}
            </small>
          </div>
          {s && tab !== 1 && <button onClick={() => choose(1)}>Scorecard</button>}
        </div>
      )}
      {!offline && !past && !online && (s || waiting) && (
        <div className="notice" role="status">
          <WifiOff />
          {stream.status}
          {age !== null ? ' · Last update ' + age + 's ago' : ''}
          <button onClick={retry}>
            <RefreshCw />
            Retry
          </button>
        </div>
      )}
      {!s ? (
        offline ? (
          <a href={id === 'demo' ? '#practice' : '#match'} className="sheet empty-note">
            Check the other match →
          </a>
        ) : (
          <div className="skeleton" role="status">
            {waiting ? 'Waiting for the match connection…' : 'Loading scoreboard…'}
          </div>
        )
      ) : (
        <>
          <div className="sr-only" aria-live="polite">
            {s.batting} {total(s)} after {s.overs} overs. {chase(s)}
          </div>
          <div className="sr-only" role="alert">
            {!past && flash?.wicket ? summary(flash) : ''}
          </div>
          <Board
            key={archive ?? cycle}
            s={s}
            balls={rows}
            day={day}
            status={status}
            flash={!past && online ? flash : null}
            dismiss={dismiss}
          />
          {past && (
            <div className="notice result">
              <Trophy />
              Match {archive} · {s.result}
            </div>
          )}
          {history === 'error' && !offline && !past && (
            <div className="notice">
              Earlier deliveries unavailable.<button onClick={retry}>Retry</button>
            </div>
          )}
          {!past && !offline && cycle !== undefined && (
            <Game
              key={session?.user.id ?? 'guest'}
              session={session}
              setSession={setSession}
              id={id}
              cycle={cycle}
              score={s}
              online={online && !paused}
            />
          )}
          <nav ref={nav} aria-label="Match details" role="tablist">
            {tabs.map((t, i) => {
              const Icon = icons[i]!
              return (
                <button
                  role="tab"
                  aria-label={t}
                  id={'tab' + i}
                  aria-controls="details"
                  tabIndex={tab === i ? 0 : -1}
                  aria-selected={tab === i}
                  key={t}
                  onClick={() => {
                    go(i)
                    nav.current?.scrollIntoView({ block: 'start' })
                  }}
                  onKeyDown={(e) => {
                    const k = e.key
                    if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(k)) {
                      e.preventDefault()
                      choose(
                        k === 'Home'
                          ? 0
                          : k === 'End'
                            ? tabs.length - 1
                            : (i + (k === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length,
                      )
                    }
                  }}
                >
                  <Icon />
                  <span className="full-tab">{t}</span>
                  <span aria-hidden="true" className="short-tab">
                    {shortTabs[i]}
                  </span>
                </button>
              )
            })}
          </nav>
          <div className={tab === 5 ? 'analysis-view' : 'columns'}>
            <div id="details" role="tabpanel" aria-labelledby={'tab' + tab} tabIndex={0}>
              {offline && (tab === 3 || tab === 4) ? (
                <div className="sheet empty-note" role="status">
                  {tab === 3 ? 'Fan chat' : 'Ask the match'} needs a connection. The scorecard and
                  saved deliveries are available offline.
                </div>
              ) : tab === 5 ? (
                <Suspense
                  fallback={
                    <div className="sheet empty-note" role="status">
                      Loading analytics…
                    </div>
                  }
                >
                  <Analytics
                    key={archive ?? cycle}
                    balls={rows}
                    score={s}
                    archived={past}
                    retry={retry}
                  />
                </Suspense>
              ) : tab === 4 ? (
                <Ask
                  id={id}
                  events={chat}
                  session={session}
                  setSession={setSession}
                  cycle={archive ?? cycle ?? 1}
                  archived={past}
                  balls={rows}
                />
              ) : tab === 3 ? (
                <Chat
                  id={id}
                  events={chat}
                  online={online}
                  session={session}
                  setSession={setSession}
                />
              ) : !offline && !latest && history === 'loading' ? (
                <div className="sheet empty-note">Loading deliveries…</div>
              ) : tab === 0 ? (
                <Feed balls={rows} />
              ) : tab === 1 ? (
                <Scorebook balls={rows} s={s} />
              ) : (
                <Overs balls={rows} />
              )}
            </div>
            {tab !== 5 && <Insights s={s} balls={rows} open={() => choose(2)} />}
          </div>
          {cacheFailed && (
            <p className="saved-status" role="status">
              Offline history unavailable. Check browser storage.
            </p>
          )}
          <div className="meta">
            Match {archive ?? cycle} · {s.deliveries} deliveries this innings ·{' '}
            {formatOver(s.legal_balls)} overs
          </div>
        </>
      )}
    </main>
  )
}
