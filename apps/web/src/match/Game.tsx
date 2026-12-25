import { useState, useEffect, useRef } from 'react'
import { Target, Trophy, Check, Timer } from 'lucide-react'
import { gameState, ranges, type AuthResponse, type GameState } from '@krikbuzz/shared'
import { api, authorized, HttpError } from '../session'
import type { Score } from './model'
import './game.css'

export type AuthProps = {
  session?: AuthResponse | null
  setSession: (s: AuthResponse | null) => void
}
type Props = AuthProps & { id: string; cycle: number; score: Score; online: boolean }
function Clock({ until }: { until: number }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.ceil((until - now) / 1000)
  return (
    <span
      className="picktime"
      title="Estimated time until the first delivery. Extras may extend it."
    >
      <Timer size={16} />
      {seconds > 0 ? '~' + seconds + 's' : 'Closing'}
    </span>
  )
}
export default function Game({ id, cycle, score: s, online, session, setSession }: Props) {
  const base = 'matches/' + id + '/'
  const storage = 'kb:choice:' + id
  const [choice, select] = useState(() => sessionStorage.getItem(storage) || '')
  const [board, load] = useState<GameState>()
  const [busy, wait] = useState(false)
  const [problem, report] = useState('')
  const [refresh, reload] = useState(0)
  const [unavailable, fail] = useState(false)
  const [expanded, expand] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const closed = s.complete || s.legal_balls === s.lastOver * 6
  const extras = s.deliveries - s.legal_balls
  useEffect(() => {
    let valid = true
    async function read() {
      try {
        const path = base + 'leaderboard'
        const data = session
          ? await authorized(session, path)
          : { result: await api(path, 'GET'), session: null }
        if (!valid) return
        if (data.session && data.session.token !== session?.token) setSession(data.session)
        const value = gameState.parse(data.result)
        if (value.window) value.window.estimatedLockAt += Date.now() - value.serverTime
        load(value)
        fail(false)
      } catch (e) {
        if (!valid) return
        if (e instanceof HttpError && e.status === 401) setSession(null)
        else fail(true)
      }
    }
    void read()
    const timer = setInterval(read, 30000)
    return () => {
      valid = false
      clearInterval(timer)
    }
  }, [base, session, cycle, s.innings, s.lastOver, closed, extras, online, refresh, setSession])
  const game = board?.cycle === cycle ? board : undefined
  const w = game?.window
  const active =
    online &&
    !unavailable &&
    w &&
    w.innings === s.innings &&
    w.over === s.lastOver + 1 &&
    !s.complete
      ? w
      : null
  const prefix = active ? [cycle, active.innings, active.over, ''].join(':') : ''
  const selected = ranges.find((b) => prefix && choice === prefix + b)
  const mine = game?.predictions.find(
    (p) => p.innings === active?.innings && p.over === active.over,
  )
  const inPlay = game?.predictions.find(
    (p) => p.status === 'pending' && p.innings === s.innings && p.over === s.lastOver,
  )
  const last = game?.predictions.find((p) => p.status !== 'pending')
  const stale = !!choice && !!game && online && !unavailable && !selected
  async function submit() {
    if (!active || !selected || busy) return
    if (!session) {
      sessionStorage.setItem('kb:play', id)
      location.hash = 'account'
      return
    }
    wait(true)
    report('')
    try {
      const data = await authorized(
        session,
        base + 'predictions',
        { cycle, innings: active.innings, over: active.over, bucket: selected },
        'POST',
      )
      if (!alive.current) return
      if (data.session.token !== session.token) setSession(data.session)
      sessionStorage.removeItem(storage)
      select('')
      load((prev) =>
        prev?.cycle === cycle
          ? {
              ...prev,
              predictions: [
                { ...data.result.prediction, runs: null },
                ...prev.predictions.filter((p) => p.id !== data.result.prediction.id),
              ],
            }
          : prev,
      )
    } catch (e) {
      if (!alive.current) return
      if (e instanceof HttpError && e.status === 401) setSession(null)
      report(
        e instanceof HttpError
          ? e.message
          : 'Could not confirm your pick. Check your picks before retrying.',
      )
    } finally {
      wait(false)
      reload((n) => n + 1)
    }
  }
  return (
    <div role="region" className="sheet playbox" aria-label="Over predictions">
      <div className="playrow">
        <div>
          <h2>
            <Target size={21} />{' '}
            {active ? 'Over ' + active.over + ' · Predict runs' : 'Predict runs'}
            {active && !mine && <Clock until={active.estimatedLockAt} />}
          </h2>
          <small>
            {!online
              ? 'Play resumes with the live match.'
              : unavailable
                ? 'Predictions unavailable.'
                : !game
                  ? 'Checking picks…'
                  : s.complete
                    ? 'Innings complete'
                    : s.lastOver === 5
                      ? 'Final over · Picks closed'
                      : active
                        ? '10 pts for exact range · 3 for adjacent'
                        : 'Waiting for the next window'}
          </small>
        </div>
        {active && !mine && (
          <div className="pickactions">
            <div role="group" aria-label="Run range">
              {ranges.map((b) => (
                <button
                  type="button"
                  disabled={busy}
                  key={b}
                  aria-pressed={selected === b}
                  onClick={() => {
                    select(prefix + b)
                    sessionStorage.setItem(storage, prefix + b)
                    report('')
                  }}
                >
                  {b.replace('-', '–')}
                </button>
              ))}
            </div>
            <button
              className="lockpick"
              disabled={!selected || busy || session === undefined}
              onClick={submit}
            >
              {busy ? 'Saving…' : session ? 'Lock pick' : 'Sign in to play'}
            </button>
          </div>
        )}
        {mine && (
          <strong role="status">
            <Check size={18} /> Locked in · {mine.bucket} runs
          </strong>
        )}
        {unavailable && <button onClick={() => reload((n) => n + 1)}>Retry</button>}
        <button className="ranks" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <Trophy size={17} />
          {game?.me ? '#' + game.me.rank + ' · ' + game.me.points + ' pts' : 'Leaderboard'}{' '}
          {expanded ? '−' : '+'}
        </button>
      </div>
      {(problem || stale) && (
        <div className="pickmsg" role="status">
          {problem || 'Your selected over closed. Make a fresh pick when a window opens.'}
          <button
            onClick={() => {
              report('')
              select('')
              sessionStorage.removeItem(storage)
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      {inPlay && (
        <div className="pickmsg">
          Over {inPlay.over} · Your pick {inPlay.bucket} · {s.overRuns} runs so far
        </div>
      )}
      {last && (
        <div className="pickmsg" role="status">
          {last.innings === 1 ? 'IND' : 'AUS'} · Over {last.over} · Your pick {last.bucket} ·{' '}
          {last.status === 'void'
            ? 'Over not played · Void'
            : last.runs + ' runs · +' + last.points + ' pts'}
        </div>
      )}
      {expanded && game && (
        <div className="rankgrid">
          <div>
            <h2>Top 20 · Match {cycle}</h2>
            {!game.entries.length && <p>Ranks appear after the first pick is scored.</p>}
            {game.entries.map((e, i) => (
              <div className="rankline" key={i}>
                <b>#{e.rank}</b>
                <span>{e.name}</span>
                <b>{e.points} pts</b>
              </div>
            ))}
          </div>
          <div>
            <h2>Your picks</h2>
            {!game.predictions.length && (
              <p>{session ? 'No picks yet this match.' : 'Sign in to compete.'}</p>
            )}
            {game.predictions.map((p) => (
              <div key={p.id} className="rankline">
                <b>
                  {p.innings === 1 ? 'IND' : 'AUS'} · Ov {p.over}
                </b>
                <span>
                  {p.bucket} {p.runs !== null ? '→ ' + p.runs + ' runs' : ''}
                </span>
                <b>{p.status === 'scored' ? '+' + p.points + ' pts' : p.status}</b>
              </div>
            ))}
            <p>
              Picks close on the first delivery, including a wide or no-ball. All extras count. A
              range two steps away earns 0. Ranks reset each match.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
