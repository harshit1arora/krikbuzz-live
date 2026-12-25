import { memo, useState } from 'react'
import {
  Radio,
  ChartColumn,
  ArrowUpRight,
  UsersRound,
  ChevronDown,
  BookOpen,
  Flag,
} from 'lucide-react'
import {
  type Score,
  type Ball,
  label,
  formatOver,
  team,
  total,
  summary,
  groups,
  isBig,
} from './model'
export function Mark({ ball }: { ball?: Ball }) {
  const value = ball ? label(ball) : ''
  return (
    <span
      className={
        'marker ' +
        (!ball
          ? 'empty'
          : ball.wicket
            ? 'wicket'
            : ball.extra_type
              ? 'extra'
              : ball.bat_runs === 4
                ? 'four'
                : ball.bat_runs === 6
                  ? 'six'
                  : '')
      }
      aria-label={ball ? summary(ball) : 'Ball remaining'}
    >
      {value}
    </span>
  )
}
const Row = memo(function Row({ b }: { b: Ball }) {
  return (
    <div className="delivery">
      <span className="ordinal">
        {b.over - 1}.{b.ball_in_over}
      </span>
      <Mark ball={b} />
      <div>
        <b>
          {b.bowler} to {b.batter}
        </b>
        <p>{summary(b)}</p>
      </div>
      <b>{total(b.score)}</b>
    </div>
  )
})
export function Feed({ balls }: { balls: Ball[] }) {
  const [only, filter] = useState(false)
  const list = (only ? balls.filter(isBig) : balls).slice().reverse()
  return (
    <div className="sheet feed">
      <div className="heading">
        <h2>
          <Radio />
          Ball by ball
        </h2>
        <button className="filter" aria-pressed={only} onClick={() => filter(!only)}>
          <Flag />
          {only ? 'Show all' : 'Highlights'}
        </button>
      </div>
      {!list.length && (
        <p className="empty-note">
          {only ? 'No boundaries or wickets yet.' : 'Waiting for the first ball.'}
        </p>
      )}
      {list.map((b, i) => (
        <div key={b.seq}>
          {list[i - 1]?.innings !== b.innings && (
            <div className="divider">
              {b.score.batting} · {b.innings === 2 ? '2nd' : '1st'} innings{' '}
              <span>{i === 0 ? 'Newest first' : ''}</span>
            </div>
          )}
          <Row b={b} />
        </div>
      ))}
    </div>
  )
}
function InningsCard({ s, balls }: { s: Score; balls: Ball[] }) {
  const wickets = balls.filter((b) => b.wicket)
  const active = s.batters.filter(
    (p, i) => p.out || p.balls || i === s.striker || i === s.nonStriker,
  )
  return (
    <div className="sheet scorebook">
      <div className="heading">
        <h2>
          <BookOpen />
          {s.batting}
        </h2>
        <b>
          {total(s)} <small>({s.overs} ov)</small>
        </b>
      </div>
      <table aria-label={s.batting + ' batting'}>
        <thead>
          <tr>
            {['Batter', 'R', 'B', '4s', '6s', 'SR'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {active.map((p) => {
            const out = wickets.find((w) => w.wicket?.dismissedPlayerId === p.id)
            return (
              <tr key={p.id}>
                <th scope="row">
                  {p.name}
                  {!s.complete && s.batters[s.striker]?.id === p.id ? ' *' : ''}
                  <small>
                    {!p.out
                      ? 'not out'
                      : !out
                        ? 'out'
                        : out.wicket?.kind === 'run-out'
                          ? 'run out'
                          : (out.wicket?.kind === 'caught' ? 'caught · ' : 'b ') + out.bowler}
                  </small>
                </th>
                <td>
                  <b>{p.runs}</b>
                </td>
                <td>{p.balls}</td>
                <td>{p.fours}</td>
                <td>{p.sixes}</td>
                <td>{p.balls ? ((p.runs * 100) / p.balls).toFixed(1) : '–'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        Extras <b>{s.extraRuns}</b> · Run rate <b>{s.runRate.toFixed(2)}</b>
      </p>
      {s.batters.length > active.length && (
        <p>
          <b>{s.complete ? 'Did not bat' : 'Yet to bat'}</b> ·{' '}
          {s.batters
            .filter((p) => !active.includes(p))
            .map((p) => p.name)
            .join(', ')}
        </p>
      )}
      <table aria-label={s.batting + ' innings bowling'}>
        <thead>
          <tr>
            {['Bowler', 'O', 'R', 'W', 'Econ'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.bowlers.slice(0, s.lastOver).map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.name}</th>
              <td>{formatOver(p.legal_balls)}</td>
              <td>{p.runs}</td>
              <td>
                <b>{p.wickets}</b>
              </td>
              <td>{p.legal_balls ? ((p.runs * 6) / p.legal_balls).toFixed(2) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {wickets.length > 0 && (
        <p>
          <b>Fall of wickets</b> ·{' '}
          {wickets.map((b) => total(b.score) + ' (' + b.score.overs + ')').join(', ')}
        </p>
      )}
    </div>
  )
}
export function Scorebook({ balls, s }: { balls: Ball[]; s: Score }) {
  const first = balls.filter((b) => b.innings === 1)
  return (
    <>
      <InningsCard s={s} balls={balls.filter((b) => b.innings === s.innings)} />
      {s.innings === 2 && first.length > 0 && <InningsCard s={first.at(-1)!.score} balls={first} />}
    </>
  )
}
export function Overs({ balls }: { balls: Ball[] }) {
  return (
    <div className="sheet over-list">
      <div className="heading">
        <h2>
          <ChartColumn />
          Over by over
        </h2>
        <small>Newest first</small>
      </div>
      {!balls.length && <p className="empty-note">Waiting for the first over.</p>}
      {groups(balls)
        .reverse()
        .map((g) => {
          const b = g.balls.at(-1)!
          return (
            <details key={g.key}>
              <summary>
                <div>
                  <b>
                    {team(b.score)} · Over {b.over}
                  </b>
                  <small>{b.bowler}</small>
                </div>
                <div className="marks">
                  {g.balls.map((x) => (
                    <Mark key={x.seq} ball={x} />
                  ))}
                </div>
                <div>
                  <b>
                    {b.score.overRuns} {b.score.overRuns === 1 ? 'run' : 'runs'}
                  </b>
                  <small>{total(b.score)}</small>
                </div>
                <ChevronDown />
              </summary>
              {g.balls.map((x) => (
                <Row key={x.seq} b={x} />
              ))}
            </details>
          )
        })}
    </div>
  )
}
export function Insights({ s, balls, open }: { s: Score; balls: Ball[]; open: () => void }) {
  const { partnership } = s
  const innings = balls.filter((b) => b.innings === s.innings)
  const totals = groups(innings).map((g) => g.balls.at(-1)!.score.overRuns)
  const top = Math.max(...totals, 12)
  const pair = [s.batters[s.striker]!, s.batters[s.nonStriker]!]
  const parts = pair.map((p) =>
    partnership.balls === 0 && partnership.runs === 0
      ? 0
      : innings
          .slice(innings.map((b) => !!b.wicket).lastIndexOf(true) + 1)
          .reduce((n, b) => n + (p.name === b.batter ? b.bat_runs : 0), 0),
  )
  const extras = Math.max(0, partnership.runs - parts[0]! - parts[1]!)
  return (
    <aside>
      <div className="sheet tracker">
        <div className="heading">
          <h2>
            <ChartColumn />
            Runs by over
          </h2>
          <small>{team(s)}</small>
        </div>
        <div className="chart">
          {Array.from({ length: 5 }, (_, i) => {
            const value = totals[i]
            return (
              <div key={i} className={i === s.lastOver - 1 ? 'current' : ''}>
                <b>{value ?? '–'}</b>
                <i style={{ height: value === undefined ? 0 : Math.max(3, (84 * value) / top) }} />
                <small>Ov {i + 1}</small>
              </div>
            )
          })}
        </div>
        <button className="text-link" onClick={open}>
          View over details <ArrowUpRight />
        </button>
      </div>
      <div className="sheet partnership">
        <h2>
          <UsersRound />
          {s.complete ? 'Innings summary' : 'Partnership'}
        </h2>
        {s.complete ? (
          <p>
            {s.batting} finished on {total(s)} in {s.overs} overs.
          </p>
        ) : (
          <>
            <div className="stand">
              {partnership.runs} <small>runs off {partnership.balls} balls</small>
            </div>
            <div className="split" aria-hidden="true">
              {[...parts, extras].map((v, i) => (
                <i key={i} style={{ flexGrow: v }} />
              ))}
            </div>
            <div className="shares">
              {pair.map((p, i) => (
                <span key={p.id}>
                  {p.name} <b>{parts[i]}</b>
                </span>
              ))}
            </div>
            {extras > 0 && <small>Extras · {extras}</small>}
          </>
        )}
      </div>
    </aside>
  )
}
