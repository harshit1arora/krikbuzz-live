import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronRight, X, Trophy, Radio } from 'lucide-react'
import Stadium from '../Stadium'
import { Mark } from './Scorebook'
import { team, total, chase, formatOver, type Score, type Ball } from './model'
type Props = {
  s: Score
  balls: Ball[]
  day: boolean
  status: string
  flash: Ball | null
  dismiss: () => void
}
function Flag({ india }: { india: boolean }) {
  return (
    <svg viewBox="0 0 36 24" className="nation" aria-hidden="true">
      {india ? (
        <>
          <path fill="#ff9933" d="M0 0h36v8H0z" />
          <path fill="white" d="M0 8h36v8H0z" />
          <path fill="#16834b" d="M0 16h36v8H0z" />
          <circle cx="18" cy="12" r="3.4" fill="none" stroke="#163d90" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 15 + ' 18 12)'}
              stroke="#163d90"
              strokeWidth=".25"
              d="M18 9v6"
            />
          ))}
        </>
      ) : (
        <>
          <path fill="#18366b" d="M0 0h36v24H0z" />
          <path stroke="white" strokeWidth="2" d="M0 0l18 12M0 12L18 0" />
          <path stroke="white" strokeWidth="4" d="M9 0v12M0 6h18" />
          <path stroke="#e32d43" strokeWidth="2" d="M9 0v12M0 6h18" />
          {[
            [9, 18],
            [26, 5],
            [22, 11],
            [32, 9],
            [27, 19],
            [29, 13],
          ].map(([x, y], i) => (
            <path
              key={i}
              transform={'translate(' + x + ' ' + y + ') scale(' + (i === 0 ? 1 : 0.55) + ')'}
              fill="white"
              d="M0-4 1-1 4 0 1 1 0 4-1 1-4 0-1-1Z"
            />
          ))}
        </>
      )}
    </svg>
  )
}
function Players({ s, balls }: { s: Score; balls: Ball[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [who, set] = useState('')
  const over = s.lastOver || 1
  const bowler = s.bowlers[over - 1]!
  const pair = [s.batters[s.striker]!, s.batters[s.nonStriker]!]
  const members = [...pair, bowler]
  const bat = s.batters.find((p) => p.id === who)
  const bowl = s.bowlers.find((p) => p.id === who)
  const player = bat || bowl
  const figures = bat
    ? [
        ['Runs', bat.runs],
        ['Balls', bat.balls],
        ['Strike rate', bat.balls ? ((bat.runs * 100) / bat.balls).toFixed(1) : '—'],
        ['Fours', bat.fours],
        ['Sixes', bat.sixes],
        ['Boundaries', bat.fours + bat.sixes],
      ]
    : bowl
      ? [
          ['Wickets', bowl.wickets],
          ['Runs', bowl.runs],
          ['Overs', formatOver(bowl.legal_balls)],
          ['Economy', bowl.legal_balls ? ((6 * bowl.runs) / bowl.legal_balls).toFixed(2) : '—'],
        ]
      : []
  const recent = balls.filter((b) => b.innings === s.innings && b.over === over)
  return (
    <>
      <div className="lineup">
        {members.map((p, i) => (
          <button
            key={p.id}
            aria-haspopup="dialog"
            onClick={() => {
              set(p.id)
              dialog.current?.showModal()
            }}
          >
            <span className="monogram">
              {p.name
                .split(' ')
                .map((part) => part[0])
                .join('')
                .slice(0, 2)}
            </span>
            <span className="player-info">
              <small>
                {'out' in p
                  ? p.out
                    ? 'Dismissed'
                    : s.complete
                      ? 'Not out'
                      : i
                        ? 'Non-striker'
                        : 'On strike'
                  : 'Bowler'}
              </small>
              <b>{p.name}</b>
            </span>
            <span className="fig">
              {'balls' in p ? (
                <>
                  {p.runs} <small>({p.balls})</small>
                </>
              ) : (
                p.wickets + '/' + p.runs
              )}
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="over-sequence">
        <span>
          Over {over}{' '}
          <small>
            · {s.overRuns} {s.overRuns === 1 ? 'run' : 'runs'}
          </small>
        </span>
        <div className="marks">
          {recent.map((b) => (
            <Mark key={b.seq} ball={b} />
          ))}
          {Array.from({ length: Math.max(0, 6 - recent.filter((b) => b.legal).length) }, (_, i) => (
            <Mark key={'blank' + i} />
          ))}
        </div>
        <small>
          Partnership{' '}
          <b>
            {s.partnership.runs} ({s.partnership.balls})
          </b>
        </small>
      </div>
      <dialog ref={dialog} className="player-dialog" aria-label="Player figures">
        <button
          aria-label="Close player figures"
          className="dismiss"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <small>
          {bat ? s.batting : s.innings === 1 ? 'Australia' : 'India'} ·{' '}
          {bat ? (bat.out ? 'Dismissed' : 'Batting') : 'Bowling'}
        </small>
        <h2>{player?.name}</h2>
        <dl>
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </dialog>
    </>
  )
}
export default function Board({ s, balls, day, status, flash, dismiss }: Props) {
  const panel = useRef<HTMLElement>(null)
  const [compact, toggle] = useState(false)
  useEffect(() => {
    const el = panel.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) toggle(entry.boundingClientRect.bottom <= 0)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const first = balls.filter((b) => b.innings === 1).at(-1)?.score
  const india = s.innings === 1
  const last = balls.at(-1)
  const progress = s.target ? Math.min(1, s.runs / s.target) : s.legal_balls / 30
  const title = s.result || (!india ? chase(s) : s.complete ? chase(s) : 'India batting first')
  return (
    <>
      <article ref={panel} className="score-panel arena" aria-label="Match scoreboard">
        <div className="panorama" key={s.innings}>
          <Stadium day={day} />
          <div className="broadcast">
            <span className={status === 'Live' ? 'onair' : ''}>
              <Radio />
              {status}
            </span>
            {india ? '1st' : '2nd'} innings
          </div>
          <div className="rival">
            <Flag india={!india} />
            {india ? 'AUS' : 'IND'}{' '}
            <b>{india ? 'Yet to bat' : first ? total(first) : (s.target ?? 1) - 1}</b>
          </div>
          <div className="batting">
            <Flag india={india} />
            {s.batting}
            <small>{s.overs} / 5 ov</small>
          </div>
          <div className="tally">
            <b key={total(s)}>
              {s.runs}
              <span>/</span>
              {s.wickets}
            </b>
            <div>
              <span title="Current run rate">
                CRR <b>{s.runRate.toFixed(2)}</b>
              </span>
              {s.requiredRate !== null && (
                <span title="Required run rate">
                  RRR <b>{s.requiredRate.toFixed(2)}</b>
                </span>
              )}
            </div>
          </div>
          <div className="matchline">
            {s.result && <Trophy />}
            {title}
          </div>
          <div className="track">
            <progress
              aria-label={india ? 'Legal balls bowled' : 'Runs towards target'}
              value={progress}
              max="1"
            />
            <span>
              {s.result
                ? 'Final'
                : s.complete
                  ? 'Innings break'
                  : india
                    ? s.remaining + ' balls left'
                    : 'Target ' + s.target}
            </span>
          </div>
          {flash && (
            <button
              className={'burst ' + (flash.wicket ? 'loss' : flash.bat_runs === 6 ? 'maximum' : '')}
              onClick={dismiss}
              key={flash.seq}
              aria-label="Dismiss celebration"
            >
              <b>{flash.wicket ? 'Wicket' : flash.bat_runs === 6 ? 'Six' : 'Four'}</b>
              <X />
            </button>
          )}
        </div>
        <Players s={s} balls={balls} key={s.innings} />
      </article>
      <div className="pin">
        {compact && (
          <button
            className="mini-board"
            onClick={() => panel.current?.scrollIntoView({ block: 'start' })}
            aria-label={
              'Return to scoreboard. ' +
              status +
              '. ' +
              s.batting +
              ' ' +
              total(s) +
              ' after ' +
              s.overs +
              ' overs'
            }
          >
            <Flag india={india} />
            <b>
              {team(s)} {total(s)}
            </b>
            <span>{s.overs} ov</span>
            <small>{status === 'Live' && !india ? s.needed + ' off ' + s.remaining : status}</small>
            {last && <Mark ball={last} />}
            <ArrowUp />
          </button>
        )}
      </div>
    </>
  )
}
