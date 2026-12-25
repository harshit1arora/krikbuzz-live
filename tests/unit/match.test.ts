import { expect, it } from 'vitest'
import { advance, initialScore, legal } from '../../apps/server/src/cricket/engine'
import { ballSchema, chase, groups, label, merge, summary } from '../../apps/web/src/match/model'

const { before, score, delivery, over, slot } = advance(initialScore(), 1)
const ball = ballSchema.parse({
  ...delivery,
  seq: 1,
  cycle: 1,
  innings: 1,
  over,
  ball_in_over: slot,
  legal: legal(delivery),
  batter: before.batters[before.striker]!.name,
  bowler: 'Bowler',
  total_runs: score.runs,
  commentary: null,
  ts: new Date().toISOString(),
  score,
})
it('merges repairs in sequence and retains the latest 200 deliveries', () => {
  const rows = merge(
    Array.from({ length: 201 }, (_, i) => ({ ...ball, seq: 201 - i })),
    [{ ...ball, seq: 2, commentary: 'Corrected' }],
  )
  expect(rows).toHaveLength(200)
  expect(rows[0]).toMatchObject({ seq: 2, commentary: 'Corrected' })
  expect(rows.at(-1)?.seq).toBe(201)
})
it('separates the same over number across innings', () => {
  expect(groups([ball, { ...ball, innings: 2 }]).map((g) => g.key)).toEqual(['1-1', '2-1'])
})
it('distinguishes extras from runs off the bat', () => {
  const nb = {
    ...ball,
    wicket: null,
    extra_type: 'no-ball' as const,
    extras: 1,
    bat_runs: 2,
    total_runs: 3,
    legal: false,
  }
  expect(label(nb)).toBe('2Nb')
  expect(summary(nb)).toContain('2 runs off the bat plus one extra')
  expect(summary({ ...nb, extra_type: null, bat_runs: 4 })).toContain('boundary')
})
it('uses the final result in place of the chase', () => {
  const last = { ...ball.score, innings: 2 as const, needed: 1, remaining: 1 }
  expect(chase(last)).toBe('Australia need 1 run from 1 ball')
  expect(chase({ ...last, result: 'Tie' })).toBe('Tie')
})
