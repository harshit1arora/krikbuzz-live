import { z } from 'zod'
const n = z.number().int().nonnegative()
const person = z.object({ id: z.string(), name: z.string(), runs: n })
export const scoreSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  batting: z.string(),
  target: n.nullable(),
  runs: n,
  wickets: n,
  overs: z.string(),
  legal_balls: n,
  runRate: z.number(),
  requiredRate: z.number().nullable(),
  needed: n.nullable(),
  remaining: n,
  striker: n.max(10),
  nonStriker: n.max(10),
  batters: z.array(person.extend({ balls: n, fours: n, sixes: n, out: z.boolean() })).length(11),
  bowlers: z.array(person.extend({ legal_balls: n, wickets: n })).length(5),
  extraRuns: n,
  overRuns: n,
  lastOver: n.max(5),
  partnership: z.object({ runs: n, balls: n }),
  complete: z.boolean(),
  result: z.string().nullable(),
  deliveries: n,
})
export const ballSchema = z.object({
  seq: n,
  cycle: n,
  innings: n,
  over: n,
  ball_in_over: n,
  legal: z.boolean(),
  batter: z.string(),
  bowler: z.string(),
  bat_runs: n,
  extras: n,
  total_runs: n,
  extra_type: z.enum(['wide', 'no-ball', 'bye', 'leg-bye']).nullable(),
  wicket: z.object({ kind: z.string(), dismissedPlayerId: z.string() }).nullable(),
  commentary: z.string().nullable(),
  ts: z.string(),
  score: scoreSchema,
})
export type Score = z.infer<typeof scoreSchema>
export type Ball = z.infer<typeof ballSchema>
export const pageSchema = z.object({ balls: z.array(ballSchema) })
export function merge(previous: Ball[], incoming: Ball[]) {
  const rows = new Map(previous.map((b) => [b.seq, b]))
  for (const b of incoming) {
    const saved = rows.get(b.seq)
    rows.set(
      b.seq,
      !b.commentary && saved?.commentary && saved.ts === b.ts
        ? { ...b, commentary: saved.commentary }
        : b,
    )
  }
  return [...rows.values()].sort((a, b) => a.seq - b.seq).slice(-200)
}
export const total = (s: Score) => s.runs + '/' + s.wickets
export const formatOver = (n: number) => Math.floor(n / 6) + '.' + (n % 6)
export const team = (s: Score) => (s.innings === 1 ? 'IND' : 'AUS')
export function label(b: Ball) {
  if (b.wicket) return 'W'
  switch (b.extra_type) {
    case 'wide':
      return b.extras > 1 ? b.extras + 'Wd' : 'Wd'
    case 'no-ball':
      return b.bat_runs ? b.bat_runs + 'Nb' : 'Nb'
    case 'bye':
      return b.extras + 'B'
    case 'leg-bye':
      return b.extras + 'Lb'
    default:
      return b.bat_runs === 0 ? '•' : String(b.bat_runs)
  }
}
export function summary(b: Ball) {
  if (b.commentary) return b.commentary
  const runs = (value: number) => value + ' run' + (value === 1 ? '' : 's')
  const name = b.batter.split(' ').at(-1)
  if (b.wicket) {
    const out = b.score.batters.find((p) => p.id === b.wicket?.dismissedPlayerId)
    if (b.wicket.kind === 'run-out')
      return (
        (out?.name ?? b.batter) +
        ' run out.' +
        (b.total_runs ? ' ' + runs(b.total_runs) + ' completed.' : '')
      )
    return (
      (b.wicket.kind === 'caught' ? 'Caught! ' : 'Bowled! ') +
      name +
      ' departs for ' +
      (out?.runs ?? 0) +
      '.'
    )
  }
  switch (b.extra_type) {
    case 'wide':
      return 'Wide. ' + runs(b.extras) + ' added to the total. Still ' + b.score.overs + ' overs.'
    case 'no-ball':
      return 'No-ball. ' + runs(b.bat_runs) + ' off the bat plus one extra.'
    case 'bye':
      return b.extras === 1 ? 'One bye. The batters change ends.' : b.extras + ' byes.'
    case 'leg-bye':
      return b.extras === 1 ? 'One leg bye. The batters change ends.' : b.extras + ' leg byes.'
  }
  const bat = b.score.batters.find((p) => p.name === b.batter)
  if (b.bat_runs === 4)
    return 'Four! ' + name + ' finds the boundary and moves to ' + bat?.runs + '.'
  if (b.bat_runs === 6)
    return (
      'Six! ' + name + ' clears the rope. ' + b.score.batting + ' reach ' + total(b.score) + '.'
    )
  if (b.bat_runs === 0) return 'Dot ball. No run for ' + name + '.'
  return b.bat_runs === 1 ? name + ' takes a single.' : runs(b.bat_runs) + ' for ' + name + '.'
}
export function chase(s: Score) {
  if (s.result) return s.result
  if (s.innings === 1)
    return s.complete ? 'Australia need ' + (s.runs + 1) + ' runs to win' : 'India batting first'
  return (
    'Australia need ' +
    s.needed +
    ' run' +
    (s.needed === 1 ? '' : 's') +
    ' from ' +
    s.remaining +
    ' ball' +
    (s.remaining === 1 ? '' : 's')
  )
}
export function groups(balls: Ball[]) {
  const list: Array<{ key: string; balls: Ball[] }> = []
  for (const b of balls) {
    const key = b.innings + '-' + b.over
    if (list.at(-1)?.key !== key) list.push({ key, balls: [] })
    list.at(-1)!.balls.push(b)
  }
  return list
}
export const isBig = (b: Ball) => !!b.wicket || b.bat_runs === 4 || b.bat_runs === 6
