import { type Ball, type Score } from './model'

export type Stand = {
  names: [string, string]
  shares: [number, number]
  extras: number
  runs: number
  balls: number
  start: number
  end: number
  wicket: boolean
}
export type Segment = {
  runs: number
  wickets: number
  balls: number
  dots: number
  boundaries: number
}
export function segment(rows: Ball[]): Segment {
  const stats = { runs: 0, wickets: 0, balls: 0, dots: 0, boundaries: 0 }
  for (const b of rows) {
    stats.runs += b.total_runs
    stats.balls += Number(b.legal)
    stats.wickets += Number(!!b.wicket)
    stats.dots += Number(b.legal && b.total_runs === 0)
    stats.boundaries += Number(b.bat_runs === 4 || b.bat_runs === 6)
  }
  return stats
}
// Each wide or no-ball belongs to the next legal delivery's slot.
export function momentum(rows: Ball[]) {
  const count = rows.at(-1)?.score.legal_balls ?? 0
  const split = Math.max(0, count - 6)
  const current: Ball[] = [],
    previous: Ball[] = []
  for (const b of rows) {
    const slot = b.score.legal_balls + Number(!b.legal)
    if (slot > split) current.push(b)
    else if (slot > split - 6) previous.push(b)
  }
  return { current: segment(current), previous: segment(previous) }
}
export function stands(rows: Ball[]) {
  const list: Stand[] = []
  let before: Score | undefined
  for (const b of rows) {
    let pair = list.at(-1)
    if (!pair || pair.wicket) {
      const names = b.score.batters
      pair = {
        names: [names[before?.striker ?? 0]!.name, names[before?.nonStriker ?? 1]!.name],
        shares: [0, 0],
        extras: 0,
        runs: 0,
        balls: 0,
        start: b.seq,
        end: b.seq,
        wicket: false,
      }
      list.push(pair)
    }
    pair.shares[b.batter === pair.names[0] ? 0 : 1] += b.bat_runs
    pair.extras += b.extras
    pair.runs += b.total_runs
    pair.balls += Number(b.legal)
    pair.end = b.seq
    pair.wicket = !!b.wicket
    before = b.score
  }
  return list
}
export function composition(rows: Ball[]) {
  let fours = 0,
    sixes = 0,
    other = 0,
    extras = 0
  for (const b of rows) {
    if (b.bat_runs === 4) fours += 4
    else if (b.bat_runs === 6) sixes += 6
    else other += b.bat_runs
    extras += b.extras
  }
  return [fours, sixes, other, extras]
}
export function consistent(rows: Ball[], s: Score) {
  const tail = rows.at(-1)
  if (
    !tail ||
    tail.innings !== s.innings ||
    tail.score.deliveries !== s.deliveries ||
    tail.score.runs !== s.runs ||
    tail.score.wickets !== s.wickets ||
    tail.score.legal_balls !== s.legal_balls
  )
    return false
  if (s.innings === 2 && !rows.some((x) => x.innings === 1 && x.score.complete)) return false
  let runs = 0,
    wickets = 0,
    legal = 0,
    count = 0
  for (const [i, b] of rows.entries()) {
    const prev = rows[i - 1]
    if (b.cycle !== tail.cycle || (prev && b.seq !== prev.seq + 1)) return false
    if (prev && prev.innings !== b.innings) {
      if (b.innings !== 2 || !prev.score.complete) return false
      runs = wickets = legal = count = 0
    }
    runs += b.total_runs
    legal += Number(b.legal)
    wickets += Number(!!b.wicket)
    count++
    if (
      b.score.innings !== b.innings ||
      b.score.deliveries !== count ||
      b.score.runs !== runs ||
      b.score.wickets !== wickets ||
      b.score.legal_balls !== legal ||
      b.total_runs !== b.extras + b.bat_runs
    )
      return false
  }
  return true
}
