import type { Fact } from './facts'

const numbers = [
  'शून्य',
  'एक',
  'दो',
  'तीन',
  'चार',
  'पाँच',
  'छह',
  'सात',
  'आठ',
  'नौ',
  'दस',
  'ग्यारह',
  'बारह',
]
const surnames: Record<string, string> = {
  शर्मा: 'sharma',
  गिल: 'gill',
  कोहली: 'kohli',
  यादव: 'yadav',
  पंत: 'pant',
  पांड्या: 'pandya',
  जडेजा: 'jadeja',
  पटेल: 'patel',
  बुमराह: 'bumrah',
  शमी: 'shami',
  सिंह: 'singh',
  हेड: 'head',
  मार्श: 'marsh',
  स्मिथ: 'smith',
  मैक्सवेल: 'maxwell',
  इंग्लिस: 'inglis',
  डेविड: 'david',
  स्टोइनिस: 'stoinis',
  कमिंस: 'cummins',
  स्टार्क: 'starc',
  जम्पा: 'zampa',
  हेजलवुड: 'hazlewood',
}
export const teamHindi = (team: string) => (team === 'India' ? 'भारत' : 'ऑस्ट्रेलिया')

// Match complete utterances. Never extract a plausible statistic from an unrelated question.
export function intent(input: string) {
  let q = input
    .replace(/[।?!.,]+$/u, '')
    .trim()
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 2406))
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (s) =>
      String(
        'zero one two three four five six seven eight nine ten eleven twelve'.split(' ').indexOf(s),
      ),
    )
    .replace(/^(?:what's|what is) (?:the )?score of (india|australia)$/, '$1 score')
    .replace(
      /^(?:what happened )?in the (first|second|third|fourth|fifth) over$/,
      (_, n) => 'over ' + 'zero first second third fourth fifth'.split(' ').indexOf(n),
    )
    .replace(
      /^(?:how many runs (?:were scored )?in (?:the )?)(first|second|third|fourth|fifth) over$/,
      (_, n) => 'over ' + 'zero first second third fourth fifth'.split(' ').indexOf(n),
    )
  if (!/[\u0900-\u097f]/.test(q)) return q
  q = q
    .replace(/^कृपया /, '')
    .replace(/^(?:अभी तक|अभी|इस मैच में|इस पारी में) /, '')
    .replace(/ (?:बताओ|बताएं|बताइए|बताना)$/, '')
  const side = q.match(
    /^(भारत|इंडिया|ऑस्ट्रेलिया|पहली पारी|दूसरी पारी|india|australia)(?: की टीम)?(?: का| के| की| ने| में)? /,
  )
  const prefix = side
    ? /^(भारत|इंडिया|पहली पारी|india)$/.test(side[1]!)
      ? 'india '
      : 'australia '
    : ''
  if (side) q = q.slice(side[0].length)
  const queries: [RegExp, string][] = [
    [
      /^(?:(?:लाइव|मैच का|अभी का|कुल|वर्तमान) )?(?:स्कोर|score|स्कोरकार्ड)(?: (?:क्या|कितना))?(?: है| हुआ| हुआ है)?$|^(?:कुल )?कितने रन(?: बने| बनाए| हुए)?(?: हैं| है)?$/,
      'score',
    ],
    [
      /^(?:सबसे (?:ज्यादा|ज़्यादा|अधिक) रन किसने (?:बनाए|बनाये)|किसने सबसे (?:ज्यादा|ज़्यादा|अधिक) रन बनाए|(?:टॉप स्कोरर|टॉप स्कोरर कौन|सबसे बड़ा स्कोरर कौन|शीर्ष बल्लेबाज कौन))(?: हैं| है)?$/,
      'top scorer',
    ],
    [/^(?:रन ?रेट|run rate)(?: क्या| कितना)?(?: है)?$/, 'run rate'],
    [
      /^(?:लक्ष्य|टारगेट|जरूरी रन रेट|आवश्यक रन रेट)(?: कितना| क्या)?(?: है)?$|^(?:जीतने के लिए |जीत के लिए )?कितने रन (?:चाहिए|चाहिये)(?: हैं)?$/,
      'target',
    ],
    [/^(?:कुल )?कितने विकेट(?: गिरे| गिर गए| खोए)?(?: हैं| है)?$/, 'wickets'],
    [
      /^(?:(?:सबसे ज्यादा |सबसे ज़्यादा )?विकेट किसने (?:लिए|लिये|लिया)|किसने (?:सबसे ज्यादा )?विकेट लिए|सबसे अच्छा गेंदबाज कौन)(?: है| हैं)?$/,
      'who took wickets',
    ],
    [/^(?:आखिरी|पिछला|अंतिम) विकेट(?: किसने लिया)?$|^आखिरी बार कौन आउट हुआ$/, 'last wicket'],
    [
      /^(?:कितनी|कितने) (?:बाउंड्री|बाउंड्रीज|बाउंड्रीज़|चौके|छक्के|चौके और छक्के)(?: लगे| लगी| लगीं| मारे)?(?: हैं| है)?$/,
      'boundaries',
    ],
    [/^(?:इस|चालू) ओवर(?: में कितने रन बने)?$/, 'current over'],
    [/^पिछले ओवर(?: में कितने रन बने)?$/, 'last over'],
    [/^(?:पिछली|आखिरी|अंतिम) (?:गेंद|बॉल)(?: पर क्या हुआ)?$/, 'last ball'],
  ]
  for (const [pattern, canonical] of queries) if (pattern.test(q)) return prefix + canonical
  const balls = q.match(/^(?:पिछली|आखिरी|अंतिम) (\S+) (?:गेंदें|गेंदों|गेंद|बॉल|बॉल्स)(?: (?:पर|में) क्या हुआ)?$/)
  if (balls) {
    const n = balls[1]!.replace('पांच', 'पाँच').replace('छः', 'छह')
    return prefix + 'last ' + (numbers.includes(n) ? numbers.indexOf(n) : n) + ' balls'
  }
  const over = q.match(
    /^(?:ओवर ([1-5])|(पहले|दूसरे|तीसरे|चौथे|पांचवें|पाँचवें) ओवर)(?: में (?:कितने रन बने|क्या हुआ))?$/,
  )
  if (over)
    return (
      prefix +
      'over ' +
      (over[1] ??
        ['', 'पहले', 'दूसरे', 'तीसरे', 'चौथे', 'पाँचवें'].indexOf(over[2]!.replace('पांचवें', 'पाँचवें')))
    )
  const player = q.match(/^(?:विराट |रोहित |जसप्रीत )?(\S+) ने कितने (रन बनाए|विकेट लिए)(?: हैं)?$/)
  if (player && Object.hasOwn(surnames, player[1]!))
    return prefix + surnames[player[1]!] + (player[2] === 'रन बनाए' ? ' runs' : ' wickets')
  return q
}
export function hindiBall(b: Fact) {
  const w = b.wicket
  if (w) {
    const name = b.score.batters.find((x) => x.id === w.dismissedPlayerId)?.name ?? b.batter
    const how =
      w.kind === 'run-out'
        ? 'रन आउट'
        : b.bowler + ' की गेंद पर ' + (w.kind === 'caught' ? 'कैच आउट' : 'बोल्ड')
    return (
      name + ' ' + how + (b.bat_runs + b.extras ? '। ' + (b.bat_runs + b.extras) + ' रन' : '') + '।'
    )
  }
  if (b.extra_type)
    return (
      { 'no-ball': 'नो बॉल', wide: 'वाइड', bye: 'बाई', 'leg-bye': 'लेग बाई' }[b.extra_type] +
      ', कुल ' +
      (b.bat_runs + b.extras) +
      ' रन।'
    )
  return b.bat_runs ? b.batter + ' ने ' + b.bat_runs + ' रन बनाए।' : b.bowler + ' की डॉट बॉल।'
}
