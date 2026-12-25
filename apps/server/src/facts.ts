import { intent, teamHindi, hindiBall } from './language'
import type { Score, Delivery } from './cricket/engine'
import type { Answer, Highlight } from '@krikbuzz/shared'
import type { Pool, PoolClient } from 'pg'
export type Fact = Delivery & {
  seq: number
  cycle: number
  innings: number
  over: number
  batter: string
  bowler: string
  score: Score
}
export async function facts(
  db: Pool | PoolClient,
  id: string,
  cycle: number,
  head: number,
  start = 1,
) {
  return (
    await db.query<Fact>(
      `select b.seq,b.cycle,b.innings,b.over_no as "over",p.name batter,q.name bowler,b.bat_runs,b.extras,b.extra_type,b.wicket,b.score_after score
 from balls b join players p on p.id=b.batter join players q on q.id=b.bowler
 where b.match_id=$1 and b.cycle=$2 and b.seq between $3 and $4 order by b.seq`,
      [id, cycle, start, head],
    )
  ).rows
}
const runs = (n: number) => n + ' run' + (n === 1 ? '' : 's')
const total = (s: Score) =>
  s.batting + ' ' + s.runs + '/' + s.wickets + ' after ' + s.overs + ' overs'
const range = (rows: Fact[]): [number, number] => [rows[0]!.seq, rows.at(-1)!.seq]
const sum = (rows: Fact[]) => rows.reduce((n, b) => n + b.bat_runs + b.extras, 0)
function leading(s: Score) {
  const max = Math.max(...s.batters.map((b) => b.runs))
  return max
    ? s.batters
        .filter((b) => b.runs === max)
        .map((b) => b.name)
        .join(', ') +
        ' led with ' +
        runs(max) +
        '.'
    : 'No batter scored off the bat.'
}
export function commentary(b: Fact) {
  const { score: s, batter, bat_runs: n, extra_type: extra, wicket: w } = b
  const name = s.batters.find((x) => x.id === w?.dismissedPlayerId)?.name ?? batter
  const outcome = w
    ? name +
      ' ' +
      (w.kind === 'run-out' ? 'run out' : w.kind + ' off ' + b.bowler) +
      (n + b.extras ? ' with ' + runs(n + b.extras) : '') +
      '.'
    : extra
      ? extra === 'no-ball'
        ? 'No-ball. ' + runs(n) + ' off the bat plus ' + b.extras + ' extra.'
        : b.extras + ' ' + extra + (b.extras > 1 ? 's' : '') + '.'
      : n === 6
        ? 'Six for ' + batter + '!'
        : n === 4
          ? 'Four for ' + batter + '!'
          : n
            ? batter + ' adds ' + runs(n) + '.'
            : 'Dot ball from ' + b.bowler + '.'
  const tail =
    s.result ??
    (s.needed !== null
      ? s.needed + ' needed from ' + s.remaining + (s.remaining === 1 ? ' ball.' : ' balls.')
      : total(s) + '.')
  return [
    outcome + ' ' + tail,
    outcome + ' ' + s.batting + ' move to ' + s.runs + '/' + s.wickets + '.',
    outcome,
  ].filter((x) => x.split(/\s+/).length <= 25)
}
export function highlights(rows: Fact[]): Highlight[] {
  const s = rows.at(-1)!.score,
    all = [range(rows)]
  const best = Array.from(new Set(rows.map((b) => b.over)))
    .map((o) => rows.filter((b) => b.over === o))
    .sort((a, b) => sum(b) - sum(a))[0]!
  return [
    { text: total(s) + '.' + (s.result ? ' ' + s.result + '.' : ''), sources: all },
    { text: leading(s), sources: all },
    {
      text: 'Most productive over: ' + best[0]!.over + ' with ' + runs(sum(best)) + '.',
      sources: [range(best)],
    },
  ]
}
export const normalize = (q: string) =>
  q
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[?.!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export function ask(
  question: string,
  rows: Fact[],
  cycle: number,
  lastSeq: number,
  hi = false,
): Answer {
  let q = intent(normalize(question))
  const first = /\b(india|india's|ind|first innings|1st innings)\b/.test(q)
  const second = /\b(australia|australia's|aus|second innings|2nd innings)\b/.test(q)
  const innings = first
    ? 1
    : second
      ? 2
      : ([...rows].reverse().find((b) => b.cycle === cycle && b.seq <= lastSeq)?.innings ?? 1)
  const list = rows.filter((b) => b.innings === innings && b.cycle === cycle && b.seq <= lastSeq)
  const s = list.at(-1)?.score
  const base = { cycle, lastSeq, innings }
  const no = (
    answer = 'I can only verify this match. Try the score, top scorer or a recorded over.',
  ): Answer => ({
    ...base,
    answer: hi
      ? ({
          'No recorded deliveries for that innings yet.': 'इस पारी में अभी कोई गेंद दर्ज नहीं हुई है।',
          'No wickets have fallen in that innings.': 'इस पारी में कोई विकेट नहीं गिरा है।',
          'That over is not recorded yet.': 'यह ओवर अभी दर्ज नहीं हुआ है।',
          'There are fewer recorded deliveries than requested.': 'इतनी गेंदें अभी दर्ज नहीं हुई हैं।',
        }[answer] ?? 'मैच के रिकॉर्ड से इसकी पुष्टि नहीं हो सकती। स्कोर, रन रेट या किसी ओवर के बारे में पूछें।')
      : answer,
    grounded: false,
    sources: [],
  })
  if (first && second) return no()
  if (!s) return no('No recorded deliveries for that innings yet.')
  const team = teamHindi(s.batting)
  const yes = (answer: string, source = list): Answer => ({
    ...base,
    grounded: true,
    answer,
    sources: [range(source)],
  })
  q = q
    .replace(
      /\b(?:(?:for|in|of) )?(?:the )?(?:india(?:'s)?|ind|australia(?:'s)?|aus|(?:first|second|1st|2nd|this|current) innings)\b/g,
      ' ',
    )
    .trim()
    .replace(/\s+/g, ' ')
  q = q
    .replace(/^(?:show me |tell me |give me |what(?:'s| is| was| are) |who(?:'s| is| was) )/, '')
    .replace(/^the /, '')
    .replace(/ (?:please|now|so far)$/, '')
  if (
    /^(?:(?:current|live|latest|team|match|total) )?(?:score|scorecard|runs|total|how many runs|score right now)$/.test(
      q,
    )
  )
    return yes(
      hi
        ? `${team} ने ${Math.floor(s.legal_balls / 6)} ओवर और ${s.legal_balls % 6} गेंद में ${s.wickets} विकेट पर ${s.runs} रन बनाए हैं।`
        : total(s) + '.',
    )
  if (
    /^(top (?:run )?scorer|highest (?:run )?scorer|leading (?:run )?scorer|who scored (?:the )?most runs|who has (?:the )?most runs|who is leading with the bat|who top scored|top batter)$/.test(
      q,
    )
  ) {
    const max = Math.max(...s.batters.map((b) => b.runs))
    return yes(
      hi
        ? max
          ? `सबसे ज़्यादा रन ${s.batters
              .filter((b) => b.runs === max)
              .map((b) => b.name)
              .join(', ')} ने बनाए, ${max} रन।`
          : 'किसी बल्लेबाज़ ने अभी रन नहीं बनाए हैं।'
        : leading(s),
    )
  }
  if (/^(?:current |scoring )?(?:run rate|rate|crr)$/.test(q))
    return s.legal_balls
      ? yes(
          hi
            ? `${team} का रन रेट ${s.runRate.toFixed(2)} रन प्रति ओवर है।`
            : s.batting + ' run rate: ' + s.runRate.toFixed(2) + ' per over.',
        )
      : no()
  if (/^(required run rate|required rate|rrr|runs needed|target|how many runs needed)$/.test(q))
    return s.target !== null
      ? yes(
          hi
            ? `लक्ष्य ${s.target} रन है। ${s.remaining} गेंदों में ${s.needed} रन चाहिए।` +
                (s.requiredRate !== null ? ` आवश्यक रन रेट ${s.requiredRate.toFixed(2)} है।` : '')
            : 'Target ' +
                s.target +
                '. ' +
                s.needed +
                ' needed from ' +
                s.remaining +
                (s.remaining === 1 ? ' ball.' : ' balls.') +
                (s.requiredRate !== null
                  ? ' Required rate: ' + s.requiredRate.toFixed(2) + '.'
                  : ''),
        )
      : no()
  if (
    /^(?:how many |total )?(?:wickets|wickets lost|wickets down|wickets have fallen|wickets fell)$/.test(
      q,
    )
  )
    return yes(
      hi
        ? `${team} के ${s.wickets} विकेट गिरे हैं।`
        : s.batting + ' lost ' + s.wickets + ' wicket' + (s.wickets === 1 ? '' : 's') + '.',
    )
  if (
    /^(?:who (?:took|has|got) (?:the )?(?:most )?wickets|(?:leading |top )?wicket[ -]?takers?|best bowler|most wickets)$/.test(
      q,
    )
  ) {
    const bowlers = s.bowlers.filter((x) => x.wickets).sort((a, b) => b.wickets - a.wickets)
    return yes(
      hi
        ? bowlers.length
          ? bowlers.map((b) => b.name + ' ने ' + b.wickets + ' विकेट लिए।').join(' ')
          : 'किसी गेंदबाज़ को विकेट नहीं मिला है।'
        : bowlers.length
          ? bowlers.map((b) => b.name + ' ' + b.wickets).join(', ') + ' (bowling wickets).'
          : 'No wickets credited to bowlers.',
    )
  }
  if (
    /^(?:how many |total )?(?:boundaries|fours|sixes|4s|6s|boundary count|fours and sixes)$/.test(q)
  ) {
    const n = (v: number) => list.filter((x) => x.bat_runs === v).length
    return yes(
      hi
        ? `कुल ${n(4) + n(6)} बाउंड्री लगीं, ${n(4)} चौके और ${n(6)} छक्के।`
        : n(4) + n(6) + ' boundaries (' + n(4) + ' fours, ' + n(6) + ' sixes).',
    )
  }
  if (/^(who took (the )?last wicket|last wicket|who got out last)$/.test(q)) {
    const out = [...list].reverse().find((b) => b.wicket)
    return out
      ? yes(hi ? hindiBall(out) : commentary(out).at(-1)!, [out])
      : no('No wickets have fallen in that innings.')
  }
  const over = q.match(
    /^(?:(?:how many runs|runs|total|what happened) (?:in |from )?(?:the )?)?over ([1-5])(?: total| runs)?$/,
  )
  if (over || /^(?:last|current|this) over(?: total)?$/.test(q)) {
    const n = over
      ? Number(over[1])
      : s.lastOver - Number(q.startsWith('last') && !s.complete && s.lastOver * 6 !== s.legal_balls)
    const parts = list.filter((b) => b.over === n)
    return parts.length
      ? yes(
          hi
            ? `ओवर ${n} में ${n === s.lastOver && !s.complete && s.legal_balls !== 6 * n ? 'अब तक ' : ''}${sum(parts)} रन बने।`
            : 'Over ' +
                n +
                ' produced ' +
                runs(sum(parts)) +
                (n === s.lastOver && !s.complete && s.legal_balls !== 6 * n ? ' so far.' : '.'),
          parts,
        )
      : no('That over is not recorded yet.')
  }
  const recent = q.match(
    /^(?:what happened (?:in |on )?(?:the )?)?(?:last|recent|latest|previous)(?: ([1-9]|1[0-2]))? (ball|balls|delivery|deliveries)$/,
  )
  if (recent) {
    const count = Number(recent[1] ?? (recent[2]!.endsWith('s') ? 6 : 1))
    if (count > list.length) return no('There are fewer recorded deliveries than requested.')
    const part = list.slice(-count)
    return yes(
      part.map((b) => (hi ? hindiBall(b) : '#' + b.seq + ' ' + commentary(b).at(-1))).join(' '),
      part,
    )
  }
  for (const b of [...s.batters, ...s.bowlers]) {
    for (const name of [
      b.name.toLowerCase(),
      b.name.toLowerCase().replace('.', ''),
      b.name.split(' ').at(-1)!.toLowerCase(),
    ]) {
      if (
        ![
          name,
          name + ' stats',
          name + "'s stats",
          'stats for ' + name,
          'player stats for ' + name,
          name + ' runs',
          name + "'s runs",
          'how many runs did ' + name + ' score',
          name + ' wickets',
          name + "'s wickets",
          'how many wickets did ' + name + ' take',
        ].includes(q)
      )
        continue
      if ('balls' in b) {
        if (q.includes('wickets') || !list.some((x) => x.batter === b.name)) return no()
        return yes(
          hi
            ? `${b.name} ने ${b.balls} गेंदों में ${b.runs} रन बनाए, ${b.fours} चौके और ${b.sixes} छक्के।`
            : b.name +
                ' scored ' +
                runs(b.runs) +
                ' from ' +
                b.balls +
                ' balls (' +
                b.fours +
                ' fours, ' +
                b.sixes +
                ' sixes).',
        )
      }
      if (q.includes('runs') || !list.some((x) => x.bowler === b.name)) return no()
      return yes(
        hi
          ? `${b.name} ने ${b.runs} रन देकर ${b.wickets} विकेट लिए।`
          : b.name + ' took ' + b.wickets + ' wickets for ' + runs(b.runs) + '.',
      )
    }
  }
  return no()
}
