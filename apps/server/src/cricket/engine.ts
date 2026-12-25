export const sides = ['India', 'Australia'] as const
const squads = [
  [
    'R. Sharma',
    'S. Gill',
    'V. Kohli',
    'S. Yadav',
    'R. Pant',
    'H. Pandya',
    'R. Jadeja',
    'A. Patel',
    'J. Bumrah',
    'M. Siraj',
    'A. Singh',
  ],
  [
    'T. Head',
    'M. Marsh',
    'S. Smith',
    'G. Maxwell',
    'J. Inglis',
    'T. David',
    'M. Stoinis',
    'P. Cummins',
    'M. Starc',
    'A. Zampa',
    'J. Hazlewood',
  ],
]
export const players = squads.flatMap((names, side) =>
  names.map((name, position) => ({
    id: '00000000-0000-4000-8000-' + String(1 + 11 * side + position).padStart(12, '0'),
    name,
    team: sides[side]!,
    position: position + 1,
  })),
)
export type Extra = 'wide' | 'no-ball' | 'bye' | 'leg-bye'
export type Delivery = {
  bat_runs: number
  extras: number
  extra_type: Extra | null
  wicket: { kind: 'caught' | 'bowled' | 'run-out'; dismissedPlayerId: string } | null
}
export const legal = (d: Delivery) => d.extra_type !== 'wide' && d.extra_type !== 'no-ball'
export const overs = (n: number) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs: number, n: number) => (n ? Number(((runs * 6) / n).toFixed(2)) : 0)
export const overOf = (score: Score) => Math.floor(score.legal_balls / 6) + 1
export function initialScore(innings: 1 | 2 = 1, target: number | null = null) {
  if (innings === 2 ? !Number.isSafeInteger(target) || !target || target < 1 : target !== null)
    throw Error('Invalid target')
  const batting = sides[innings - 1]!
  const batters = players
    .filter((p) => p.team === batting)
    .map(({ id, name }) => ({ id, name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }))
  const bowlers = players
    .filter((p) => p.team !== batting)
    .slice(-5)
    .reverse()
    .map(({ id, name }) => ({ id, name, runs: 0, legal_balls: 0, wickets: 0 }))
  return {
    innings,
    batting,
    target,
    runs: 0,
    wickets: 0,
    legal_balls: 0,
    overs: '0.0',
    runRate: 0,
    requiredRate: target === null ? null : (rate(target, 30) as number | null),
    needed: target,
    remaining: 30,
    striker: 0,
    nonStriker: 1,
    batters,
    bowlers,
    extraRuns: 0,
    overRuns: 0,
    lastOver: 0,
    partnership: { runs: 0, balls: 0 },
    complete: false,
    result: null as string | null,
    deliveries: 0,
  }
}
export type Score = ReturnType<typeof initialScore>
function validate(s: Score, d: Delivery) {
  const { bat_runs: r, extras: e, extra_type: x, wicket: w } = d
  if (s.complete) throw Error('Innings already closed')
  if (
    !Number.isSafeInteger(r) ||
    r < 0 ||
    !Number.isSafeInteger(e) ||
    e < 0 ||
    (x === null && e !== 0) ||
    (x !== null && e === 0) ||
    (x !== null && x !== 'no-ball' && r !== 0) ||
    (x === 'no-ball' && e !== 1)
  )
    throw Error('Inconsistent run attribution')
  if (w) {
    const onStrike = s.batters[s.striker]!.id === w.dismissedPlayerId
    if (
      (!onStrike && s.batters[s.nonStriker]!.id !== w.dismissedPlayerId) ||
      (w.kind !== 'run-out' && (!onStrike || r + e !== 0 || !legal(d))) ||
      (s.target !== null && s.runs + r + e >= s.target)
    )
      throw Error('Invalid dismissal')
  }
}
// Every live score and history rebuild passes through this reducer. No I/O or randomness.
export function applyBall(before: Score, d: Delivery): Score {
  validate(before, d)
  const s = structuredClone(before),
    o = overOf(s),
    bat = s.batters[s.striker]!,
    bowler = s.bowlers[o - 1]!
  const isLegal = legal(d),
    total = d.bat_runs + d.extras
  s.deliveries++
  s.runs += total
  s.extraRuns += d.extras
  s.overRuns = (s.lastOver !== o ? 0 : s.overRuns) + total
  s.lastOver = o
  bat.runs += d.bat_runs
  if (d.extra_type !== 'wide') bat.balls++
  if (d.bat_runs === 4) bat.fours++
  if (d.bat_runs === 6) bat.sixes++
  bowler.runs += d.bat_runs + (isLegal ? 0 : d.extras)
  if (isLegal) {
    s.legal_balls++
    bowler.legal_balls++
  }
  s.partnership.runs += total
  s.partnership.balls += Number(isLegal)
  function swap() {
    ;[s.striker, s.nonStriker] = [s.nonStriker, s.striker]
  }
  // The compulsory wide or no-ball penalty never changes ends.
  if ((total - Number(!isLegal)) % 2) swap()
  if (d.wicket) {
    const dismissed = d.wicket.dismissedPlayerId
    const end = s.batters[s.striker]!.id === dismissed ? 'striker' : 'nonStriker'
    s.batters[s[end]]!.out = true
    s.wickets++
    if (d.wicket.kind !== 'run-out') bowler.wickets++
    if (s.wickets < 10) s[end] = s.wickets + 1
    s.partnership = { runs: 0, balls: 0 }
  }
  s.overs = overs(s.legal_balls)
  s.runRate = rate(s.runs, s.legal_balls)
  s.remaining = 30 - s.legal_balls
  s.needed = s.target === null ? null : Math.max(0, s.target - s.runs)
  s.complete = s.wickets === 10 || s.remaining === 0 || s.needed === 0
  if (s.needed !== null) {
    s.requiredRate = s.complete ? null : rate(s.needed, s.remaining)
    if (s.complete)
      s.result =
        s.needed === 0
          ? 'Australia won by ' + (10 - s.wickets) + ' wicket' + (s.wickets === 9 ? '' : 's')
          : s.needed === 1
            ? 'Match tied'
            : 'India won by ' + (s.needed - 1) + ' run' + (s.needed === 2 ? '' : 's')
  }
  if (isLegal && s.legal_balls % 6 === 0 && !s.complete) swap()
  return s
}
export function startDelivery(s: Score) {
  if (!s.complete) return s
  if (s.innings === 1) return initialScore(2, s.runs + 1)
  return initialScore()
}
export function generate(cycle: number, s: Score): Delivery {
  // Index by all deliveries, including illegal ones, so restarts cannot repeat an extra.
  let v = (Math.imul(cycle, 0x9e3779b1) ^ Math.imul(s.innings, 0x85ebca6b) ^ s.deliveries) >>> 0
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d)
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b)
  const r = ((v ^ (v >>> 16)) >>> 0) % 100
  const extra_type = r < 4 ? 'wide' : r < 5 ? 'no-ball' : r < 7 ? 'bye' : r < 9 ? 'leg-bye' : null
  const wicket =
    r >= 9 && r < 14
      ? {
          kind: r < 11 ? ('caught' as const) : r < 13 ? ('bowled' as const) : ('run-out' as const),
          dismissedPlayerId: s.batters[s.striker]!.id,
        }
      : null
  const bat_runs = r === 4 ? 2 : r < 52 ? 0 : r < 80 ? 1 : r < 86 ? 2 : r < 96 ? 4 : 6
  return { bat_runs, extras: extra_type ? 1 : 0, extra_type, wicket }
}
export function advance(previous: Score, cycle: number) {
  const nextCycle = previous.complete && previous.innings === 2 ? cycle + 1 : cycle
  const before = startDelivery(previous),
    delivery = generate(nextCycle, before)
  const over = overOf(before),
    slot = (before.legal_balls % 6) + 1
  const score = applyBall(before, delivery)
  const closed = score.complete || (legal(delivery) && slot === 6)
  return { cycle: nextCycle, before, delivery, over, slot, score, closed }
}
