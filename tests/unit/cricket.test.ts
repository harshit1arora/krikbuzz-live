import { expect, test } from 'vitest'
import {
  applyBall,
  initialScore,
  advance,
  generate,
  overs,
  rate,
  type Score,
  type Extra,
  type Delivery,
} from '../../apps/server/src/cricket/engine'
function ball(
  bat_runs = 0,
  extra_type: Extra | null = null,
  extras = extra_type ? 1 : 0,
): Delivery {
  return { bat_runs, extras, extra_type, wicket: null }
}
function wicket(s: Score, kind: 'run-out' | 'bowled' | 'caught' = 'bowled'): Delivery {
  return { ...ball(), wicket: { kind, dismissedPlayerId: s.batters[s.striker]!.id } }
}
test('phase 1 fixture produces 14/1 with 3 extras from 8 deliveries', () => {
  let s = initialScore()
  for (const d of [ball(0, 'wide'), ball(4, 'no-ball'), ball(), ball(0, 'bye'), ball(2)])
    s = applyBall(s, d)
  s = applyBall(s, wicket(s))
  s = applyBall(applyBall(s, ball(4)), ball(1))
  expect(s).toMatchObject({
    runs: 14,
    wickets: 1,
    legal_balls: 6,
    overs: '1.0',
    overRuns: 14,
    runRate: 14,
    extraRuns: 3,
    deliveries: 8,
    striker: 2,
    nonStriker: 0,
  })
  expect(s.bowlers[0]).toMatchObject({ runs: 13, legal_balls: 6, wickets: 1 })
  expect(s.batters.map((b) => b.runs).slice(0, 3)).toEqual([4, 2, 5])
  expect(s.partnership).toEqual({ runs: 5, balls: 2 })
  expect(applyBall(applyBall(s, ball(0, 'wide')), ball(6, 'no-ball')).overRuns).toBe(8)
})
test('penalties do not rotate strike and leg byes are not charged to bowler', () => {
  const start = initialScore()
  const a = applyBall(start, ball(0, 'wide', 2))
  expect(a).toMatchObject({ striker: 1, runRate: 0, legal_balls: 0, runs: 2 })
  const b = applyBall(a, ball(1, 'no-ball'))
  expect(b).toMatchObject({ striker: 0, overs: '0.0', runs: 4 })
  const c = applyBall(b, ball(0, 'leg-bye'))
  expect(c.bowlers[0]?.runs).toBe(4)
  expect(c).toMatchObject({ striker: 1, overs: '0.1', runs: 5, extraRuns: 4 })
  expect(start).toEqual(initialScore())
  expect(rate(7, 3)).toBe(14)
  expect(rate(13, 7)).toBe(11.14)
  expect(overs(20)).toBe('3.2')
})
test('run-out carries completed run and no bowler wicket', () => {
  const s = initialScore()
  const after = applyBall(s, { ...wicket(s, 'run-out'), bat_runs: 1 })
  expect(after).toMatchObject({ striker: 1, nonStriker: 2, wickets: 1, runs: 1 })
  expect(after.bowlers[0]?.wickets).toBe(0)
  expect(after.batters[0]?.out).toBe(true)
  expect(() => applyBall(s, { ...wicket(s), extra_type: 'no-ball', extras: 1 })).toThrow()
  expect(() => applyBall(s, ball(1, 'wide'))).toThrow()
})
test('ten wickets end innings and target is one above first total', () => {
  let s = initialScore()
  for (let i = 0; i < 10; i++) s = applyBall(s, wicket(s, 'caught'))
  expect(s.complete).toBe(true)
  expect(() => applyBall(s, ball())).toThrow()
  expect(advance(s, 1).before).toEqual(initialScore(2, 1))
})
test('partial chase, tie, defending win and next cycle', () => {
  let s = applyBall(initialScore(2, 1), ball(0, 'wide'))
  expect(s).toMatchObject({
    complete: true,
    result: 'Australia won by 10 wickets',
    needed: 0,
    legal_balls: 0,
    requiredRate: null,
  })
  expect(advance(s, 8)).toMatchObject({ cycle: 9, over: 1, slot: 1, before: initialScore() })
  for (const target of [1, 2]) {
    s = initialScore(2, target)
    for (let i = 0; i < 30; i++) s = applyBall(s, ball())
    expect(s.result).toBe(target === 1 ? 'Match tied' : 'India won by 1 run')
  }
})
test('seed and persisted position reproduce 100 full simulations', () => {
  let s = initialScore(),
    cycle = 1,
    count = 0
  while (cycle <= 100 && count++ < 9000) {
    const next = advance(s, cycle)
    expect(generate(next.cycle, JSON.parse(JSON.stringify(next.before)))).toEqual(next.delivery)
    s = next.score
    cycle = next.cycle
    expect(s.batters.reduce((n, b) => n + b.runs, s.extraRuns)).toBe(s.runs)
    expect(s.bowlers.reduce((n, b) => n + b.legal_balls, 0)).toBe(s.legal_balls)
    if (!s.complete)
      expect([s.batters[s.striker]?.out, s.batters[s.nonStriker]?.out]).toEqual([false, false])
  }
  expect(cycle).toBe(101)
}, 30000)
