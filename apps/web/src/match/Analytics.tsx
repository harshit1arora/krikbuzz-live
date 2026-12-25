import { useState, type ReactNode } from 'react'
import {
  Activity,
  ChartSpline,
  ChartPie,
  UsersRound,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Medal,
} from 'lucide-react'
import { formatOver, label, total, summary, type Ball, type Score } from './model'
import { composition, consistent, momentum, segment, stands } from './figures'
import './analytics.css'

const teams = ['India', 'Australia']
const colors = ['var(--india)', 'var(--aus)', 'var(--accent)', 'var(--muted)']
function Data({ title, columns, rows }: { title: string; columns: string[]; rows: ReactNode[][] }) {
  return (
    <details className="stats-data">
      <summary>{title}</summary>
      <div tabIndex={0} role="region" aria-label={title}>
        <table>
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {v}
                    </th>
                  ) : (
                    <td key={j}>{v}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
function Plot({
  sets,
  point,
  select,
}: {
  sets: Ball[][]
  point: Ball
  select: (seq: number) => void
}) {
  const [bars, mode] = useState(false)
  const overs = sets.map((rows) =>
    Array.from({ length: 5 }, (_, i) => rows.filter((b) => b.over === i + 1)),
  )
  const peak = Math.max(
    8,
    ...(bars
      ? overs.flat().map((g) => segment(g).runs)
      : sets.map((g) => g.at(-1)?.score.runs ?? 0)),
  )
  const step = Math.ceil(peak / 4 / (bars ? 1 : 5)) * (bars ? 1 : 5)
  const y = (v: number) => 200 - (v * 50) / step
  const x = (b: Ball) => b.score.legal_balls * 20
  const compare = sets[1]!.length > 0
  const active = sets[point.innings - 1]!
  return (
    <div className="sheet viz plot">
      <div className="viz-title">
        <h2>
          <ChartSpline />
          Run comparison
        </h2>
        <div className="segmented">
          {['Total', 'By over'].map((m, i) => (
            <button key={m} aria-pressed={bars === !!i} onClick={() => mode(!!i)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        {sets.map((team, i) => (
          <span key={i}>
            <i style={{ background: colors[i] }} />
            {teams[i]} <b>{team.length ? total(team.at(-1)!.score) : 'Yet to bat'}</b>
          </span>
        ))}
        {!bars && <span>× Wicket</span>}
      </div>
      <div className="plotfield" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span className="ylabel" key={i} style={{ bottom: i * 25 + '%' }}>
            {i * step}
          </span>
        ))}
        {[0, 1, 2, 3, 4, 5].map(
          (i) =>
            (!bars || i > 0) && (
              <span className="xlabel" key={i} style={{ left: (i - (bars ? 0.5 : 0)) * 20 + '%' }}>
                {i}
              </span>
            ),
        )}
        <svg
          className="data-graphic"
          viewBox="0 0 600 200"
          preserveAspectRatio="none"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const f = (e.clientX - rect.left) / rect.width
            const target = bars ? Math.min(5, Math.floor(f * 5) + 1) : Math.round(f * 30)
            const value = (b: Ball) => (bars ? b.over : b.score.legal_balls)
            select(
              active.reduce((a, b) =>
                Math.abs(value(b) - target) <= Math.abs(value(a) - target) ? b : a,
              ).seq,
            )
          }}
        >
          <defs>
            <linearGradient id="scorefill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={colors[point.innings - 1]} stopOpacity=".23" />
              <stop offset="1" stopColor={colors[point.innings - 1]} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={i}
              x1={0}
              x2={600}
              y1={i * 50}
              y2={i * 50}
              stroke="var(--line)"
              strokeDasharray={i === 4 ? '' : '4 4'}
            />
          ))}
          {bars ? (
            <>
              {overs.map((groups, i) =>
                groups.map(
                  (g, j) =>
                    g.length > 0 && (
                      <rect
                        key={i + '-' + j}
                        x={j * 120 + (compare ? (i === 0 ? 23 : 64) : 32)}
                        y={y(segment(g).runs)}
                        width={compare ? 33 : 56}
                        height={200 - y(segment(g).runs)}
                        rx="4"
                        fill={colors[i]}
                        opacity={point.over === j + 1 ? 1 : 0.74}
                      />
                    ),
                ),
              )}
              <rect
                x={(point.over - 1) * 120 + 4}
                y={0}
                width={112}
                height={200}
                rx={6}
                fill="none"
                stroke="var(--muted)"
                strokeDasharray="4 4"
              />
            </>
          ) : (
            <>
              {sets.map((rows, i) => {
                const path =
                  'M0 200 ' + rows.map((b) => 'L' + x(b) + ' ' + y(b.score.runs)).join(' ')
                const last = rows.at(-1)
                if (!last) return null
                return (
                  <g key={i}>
                    {point.innings === i + 1 && (
                      <path d={path + ' L' + x(last) + ' 200 Z'} fill="url(#scorefill)" />
                    )}
                    <path
                      d={path}
                      stroke={colors[i]}
                      strokeWidth="3"
                      strokeLinejoin="round"
                      fill="none"
                      strokeDasharray={i ? '7 4' : ''}
                      vectorEffect="non-scaling-stroke"
                    />
                    {rows
                      .filter((b) => b.wicket)
                      .map((b) => (
                        <path
                          key={b.seq}
                          d="M-5 -5L5 5 M-5 5L5 -5"
                          transform={'translate(' + x(b) + ' ' + y(b.score.runs) + ')'}
                          stroke="var(--out)"
                          strokeWidth="3"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                  </g>
                )
              })}
              <line
                x1={x(point)}
                x2={x(point)}
                y1={0}
                y2={200}
                stroke="var(--muted)"
                strokeDasharray="4 4"
              />
              <circle
                cx={x(point)}
                cy={y(point.score.runs)}
                r="6"
                fill={colors[point.innings - 1]}
                stroke="var(--paper)"
                strokeWidth={2}
              />
            </>
          )}
        </svg>
      </div>
      <div className="plotfoot">
        {bars
          ? 'Over number · Includes partial overs'
          : 'Overs · Wides and no-balls add runs without advancing the over'}
      </div>
      <Data
        title={bars ? 'Over totals table' : 'Delivery totals table'}
        columns={
          bars
            ? ['Team', 'Over', 'Balls', 'Runs', 'Wickets']
            : ['Team', 'Seq', 'Overs', 'Runs', 'Score', 'Wicket']
        }
        rows={
          bars
            ? overs.flatMap((groups, i) =>
                groups
                  .filter((g) => g.length)
                  .map((g) => {
                    const a = segment(g)
                    return [teams[i], g[0]!.over, a.balls, a.runs, a.wickets]
                  }),
              )
            : sets.flatMap((a, i) =>
                a.map((b) => [
                  teams[i],
                  b.seq,
                  b.score.overs,
                  b.total_runs,
                  total(b.score),
                  b.wicket?.kind ?? '–',
                ]),
              )
        }
      />
    </div>
  )
}
function Momentum({ rows }: { rows: Ball[] }) {
  const { current: c, previous: p } = momentum(rows)
  const delta = c.runs - p.runs
  const full = p.balls === 6
  const count = rows.at(-1)!.score.legal_balls
  return (
    <div className="sheet viz pulsebox">
      <h2>
        <Activity />
        Momentum
      </h2>
      <p>{c.balls === 6 ? 'Last 6 legal balls' : 'Opening spell · ' + c.balls + ' legal balls'}</p>
      <div className="bigstat">
        {c.runs}
        <small> runs</small>
      </div>
      <div className="trend">
        {full
          ? delta === 0
            ? 'Level with the previous six'
            : (delta > 0 ? '+' : '') + delta + ' runs vs previous six'
          : 'Comparison after 12 legal balls'}
      </div>
      <div className="recent-dots">
        {rows
          .filter((b) => b.score.legal_balls + Number(!b.legal) > Math.max(0, count - 6))
          .map((b) => (
            <span
              key={b.seq}
              title={summary(b)}
              className={b.wicket ? 'fall' : b.bat_runs >= 4 ? 'rope' : ''}
            >
              {label(b)}
            </span>
          ))}
      </div>
      <div className="statline">
        {[
          ['Dots', c.dots],
          ['Boundaries', c.boundaries],
          ['Wickets', c.wickets],
        ].map(([k, v]) => (
          <div key={k}>
            <b>{v}</b>
            {k}
          </div>
        ))}
      </div>
      <Data
        title="Momentum table"
        columns={['Window', 'Balls', 'Runs', 'Dots', '4s + 6s', 'Wkts']}
        rows={[
          ['Latest', c.balls, c.runs, c.dots, c.boundaries, c.wickets],
          ['Previous', p.balls, p.runs, p.dots, p.boundaries, p.wickets],
        ]}
      />
    </div>
  )
}
function Breakdown({ rows }: { rows: Ball[] }) {
  const parts = composition(rows),
    runs = rows.at(-1)!.score.runs
  const names = ['Fours', 'Sixes', 'Other bat runs', 'Extras']
  return (
    <div className="sheet viz">
      <h2>
        <ChartPie />
        Scoring mix
      </h2>
      <div className="mix">
        <div className="mixring">
          <svg className="data-graphic" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--soft)" strokeWidth="12" />
            {parts.map(
              (val, i) =>
                val > 0 && (
                  <circle
                    key={i}
                    cx="50"
                    cy="50"
                    r="42"
                    pathLength="100"
                    transform="rotate(-90 50 50)"
                    fill="none"
                    stroke={colors[i]}
                    strokeWidth="12"
                    strokeDasharray={(val * 100) / runs + ' 100'}
                    strokeDashoffset={(-parts.slice(0, i).reduce((a, b) => a + b, 0) * 100) / runs}
                  />
                ),
            )}
          </svg>
          <b>
            {runs}
            <small>Runs</small>
          </b>
        </div>
        <div>
          {parts.map((v, i) => (
            <div className="mixkey" key={i}>
              <i style={{ background: colors[i] }} />
              {names[i]}
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
      <Data
        title="Scoring mix table"
        columns={['Source', 'Runs', 'Share']}
        rows={parts.map((v, i) => [names[i], v, runs ? ((100 * v) / runs).toFixed(1) + '%' : '–'])}
      />
    </div>
  )
}
function Pairs({ rows }: { rows: Ball[] }) {
  const list = stands(rows)
  const max = Math.max(1, ...list.map((p) => p.runs))
  return (
    <div className="sheet viz">
      <h2>
        <UsersRound />
        Partnerships
      </h2>
      <p>Runs by batter and extras · Bar length shows runs relative to the largest stand.</p>
      {list.map((p, i) => (
        <div key={p.start} className="pairrow">
          <div>
            <b>
              {i + 1}. {p.names.join(' & ')}
            </b>
            <span>
              {p.runs} off {p.balls}
            </span>
          </div>
          <div className="pairbar" aria-hidden="true">
            {[...p.shares, p.extras].map((v, j) => (
              <i key={j} style={{ width: (v * 100) / max + '%', background: colors[j] }} />
            ))}
          </div>
          <div>
            {[...p.shares, p.extras].map((v, j) => (
              <small key={j}>
                <i style={{ background: colors[j] }} />
                {p.names[j]?.split(' ').at(-1) ?? 'Extras'} {v}
              </small>
            ))}
          </div>
        </div>
      ))}
      <Data
        title="Partnership table"
        columns={['Batters', 'First', 'Second', 'Extras', 'Runs', 'Balls']}
        rows={list.map((p) => [p.names.join(' & '), ...p.shares, p.extras, p.runs, p.balls])}
      />
    </div>
  )
}
function Players({ rows }: { rows: Ball[] }) {
  const s = rows.at(-1)!.score
  const batting = s.batters
    .filter((p) => rows.some((b) => b.batter === p.name))
    .sort((a, b) => b.runs - a.runs)
  const bowling = s.bowlers
    .filter((p) => rows.some((b) => b.bowler === p.name))
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
  return (
    <div className="sheet viz performers">
      <h2>
        <Medal />
        Player impact
      </h2>
      <div className="playergrid">
        <Data
          title="Batting leaders"
          columns={['Batter', 'Runs', 'Balls', '4s', '6s', 'SR']}
          rows={batting.map((b) => [
            b.name,
            b.runs,
            b.balls,
            b.fours,
            b.sixes,
            b.balls ? ((b.runs * 100) / b.balls).toFixed(1) : '–',
          ])}
        />
        <Data
          title="Bowling leaders"
          columns={['Bowler', 'Overs', 'Runs', 'Wkts', 'Dots', 'Econ']}
          rows={bowling.map((b) => [
            b.name,
            formatOver(b.legal_balls),
            b.runs,
            b.wickets,
            segment(rows.filter((x) => x.bowler === b.name)).dots,
            b.legal_balls ? ((6 * b.runs) / b.legal_balls).toFixed(2) : '–',
          ])}
        />
      </div>
    </div>
  )
}
export default function Analytics({
  balls,
  score,
  archived,
  retry,
}: {
  balls: Ball[]
  score: Score
  archived: boolean
  retry: () => void
}) {
  const [cursor, seek] = useState<number | null>(null)
  if (!balls.length && !score.deliveries)
    return <div className="sheet empty-note">Analytics will appear after the first delivery.</div>
  if (!consistent(balls, score))
    return (
      <div className="notice" role="status">
        Waiting for the complete scorebook. <button onClick={retry}>Reconnect</button>
      </div>
    )
  const sets = [balls.filter((b) => b.innings === 1), balls.filter((b) => b.innings === 2)]
  const point = balls.find((b) => b.seq === cursor) ?? balls.at(-1)!
  const selected = sets[point.innings - 1]!
  const index = selected.indexOf(point)
  const rows = selected.slice(0, index + 1)
  const s = point.score
  return (
    <div className="analytics">
      <div className="sheet lens">
        <div className="viz-title">
          <div className="segmented">
            {sets.map((team, i) => (
              <button
                key={i}
                aria-pressed={point.innings === i + 1}
                disabled={!team.length}
                onClick={() => seek(i + 1 === score.innings ? null : team.at(-1)!.seq)}
              >
                {teams[i]}
              </button>
            ))}
          </div>
          <b>
            {total(s)} · {s.overs} ov
          </b>
          <button className="latestpoint" onClick={() => seek(null)} disabled={cursor === null}>
            <ChevronsRight size={17} />
            {archived ? 'Final' : cursor === null ? 'Latest' : 'Go to latest'}
          </button>
        </div>
        <div className="scrub">
          <button
            aria-label="Previous delivery"
            disabled={index === 0}
            onClick={() => seek(selected[index - 1]!.seq)}
          >
            <ChevronLeft />
          </button>
          <input
            type="range"
            aria-label="Inspect delivery"
            aria-valuetext={s.batting + ' delivery ' + (index + 1) + ', ' + total(s)}
            min={1}
            max={selected.length}
            value={index + 1}
            onChange={(e) => seek(selected[Number(e.target.value) - 1]!.seq)}
          />
          <button
            aria-label="Next delivery"
            disabled={index === selected.length - 1}
            onClick={() => seek(selected[index + 1]!.seq)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="inspect">
          <b>
            #{point.seq} · {point.bowler} to {point.batter}
          </b>{' '}
          {summary(point)}
        </div>
      </div>
      <div className="vizgrid">
        <Plot sets={sets} point={point} select={seek} />
        <Momentum rows={rows} />
      </div>
      <div className="vizgrid">
        <Pairs rows={rows} />
        <Breakdown rows={rows} />
      </div>
      <Players rows={rows} />
    </div>
  )
}
