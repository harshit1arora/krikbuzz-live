import { expect, it } from 'vitest'
import { advance, initialScore, legal } from '../../apps/server/src/cricket/engine'
import {
  composition,
  consistent,
  momentum,
  segment,
  stands,
} from '../../apps/web/src/match/figures'
import { type Ball } from '../../apps/web/src/match/model'
function replay(cycle: number) {
  const rows: Ball[] = []
  let current = initialScore()
  while (!current.result) {
    const { before, delivery, score, slot, over } = advance(current, cycle)
    rows.push({
      ...delivery,
      cycle,
      score,
      over,
      innings: score.innings,
      seq: rows.length + 1,
      ball_in_over: slot,
      legal: legal(delivery),
      batter: before.batters[before.striker]!.name,
      bowler: before.bowlers[over - 1]!.name,
      total_runs: delivery.bat_runs + delivery.extras,
      ts: new Date(0).toISOString(),
      commentary: null,
    })
    current = score
  }
  return rows
}
it('reconciles every checkpoint across 20 matches including extras, run-outs and partial chases', () => {
  const seen = new Set<string>()
  for (let i = 1; i <= 20; i++) {
    const rows: Ball[] = []
    for (const b of replay(i)) {
      rows.push(b)
      const s = b.score,
        inn = rows.filter((r) => r.innings === b.innings)
      if (b.extra_type) seen.add(b.extra_type)
      if (b.wicket) seen.add(b.wicket.kind)
      if (s.complete && s.legal_balls % 6) seen.add('partial')
      expect(consistent(rows, s)).toBe(true)
      const a = segment(inn)
      expect([a.runs, a.balls, a.wickets]).toEqual([s.runs, s.legal_balls, s.wickets])
      const mix = composition(inn)
      expect(mix.reduce((n, v) => n + v, 0)).toBe(s.runs)
      expect(mix[3]).toBe(s.extraRuns)
      const pairs = stands(inn)
      expect(pairs.reduce((n, p) => n + p.runs, 0)).toBe(s.runs)
      expect(pairs.reduce((n, p) => n + p.balls, 0)).toBe(s.legal_balls)
      const active = pairs.at(-1)!
      if (!b.wicket)
        expect([active.runs, active.balls]).toEqual([s.partnership.runs, s.partnership.balls])
      if (s.complete)
        for (const batter of s.batters) {
          expect(pairs.reduce((n, p) => n + (p.shares[p.names.indexOf(batter.name)] ?? 0), 0)).toBe(
            batter.runs,
          )
        }
      const { current, previous } = momentum(inn)
      expect(current.balls).toBe(Math.min(6, s.legal_balls))
      const earlier = (n: number) =>
        n <= 0 ? 0 : inn.find((r) => r.legal && r.score.legal_balls === n)!.score.runs
      expect(current.runs).toBe(s.runs - earlier(s.legal_balls - 6))
      expect(previous.runs).toBe(earlier(s.legal_balls - 6) - earlier(s.legal_balls - 12))
    }
  }
  for (const key of ['wide', 'no-ball', 'bye', 'leg-bye', 'run-out', 'partial'])
    expect(seen.has(key), key).toBe(true)
})
it('rejects stale, incomplete, duplicated and mixed match data', () => {
  const rows = replay(2),
    score = rows.at(-1)!.score
  expect(consistent(rows.slice(1), score)).toBe(false)
  expect(consistent(rows.slice(0, -1), score)).toBe(false)
  expect(consistent([...rows, rows.at(-1)!], score)).toBe(false)
  expect(consistent([{ ...rows[0]!, cycle: 1 }, ...rows.slice(1)], score)).toBe(false)
  expect(consistent([], score)).toBe(false)
})
