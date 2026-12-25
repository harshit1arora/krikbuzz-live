export function clean(raw: string) {
  return raw
    .normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, (c) => (/\s/.test(c) ? ' ' : ''))
    .replace(/\s+/gu, ' ')
    .trim()
}
export type Reviewer = ((
  text: string,
  signal: AbortSignal,
) => Promise<'allow' | 'hold' | 'block'>) & { deadline?: number }
type Decision = { status: 'allowed' | 'blocked' | 'held'; reason: string | null }
export function rules(text: string): Decision {
  const plain = text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  const words = plain
    .replace(/[4@]/g, 'a')
    .replace(/[1|]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/[5$]/g, 's')
    .replace(/3/g, 'e')
    .replace(/7/g, 't')
    .replace(/[^a-z]+/g, ' ')
    .trim()
  const flat = words.replaceAll(' ', '').replace(/(.)\1+/g, '$1')
  const raw = text.toLowerCase()
  const block = (reason: string): Decision => ({ status: 'blocked', reason })
  if (
    /(?:\b[a-z0-9-]+\.[a-z]{2,24}\b|https?\s*[:/]|www\s*\.|[\p{L}\d-]+\s*(?:\.|\[dot\]|\(dot\)| dot )\s*(?:com|org|net|io|in|me|co|ly|gg|app|bet|xyz|club|live|site|ru|ai|dev|tv|info|link|online|shop|vip|top|cc|pro|uk|us)\b|(?:\d{1,3}\.){3}\d{1,3})/iu.test(
      plain,
    )
  )
    return block('Links are not allowed in match chat.')
  if (
    /(fuck|fukyou|bitch|as[h]+ole|motherf|chutiya|chutiye|chutia|madarch|maderch|bhench|behench|banchod|bsdk|bhosd|gandu|gandmar|हरामखोर|मादरचोद|बहनचोद|चूतिया)/u.test(
      flat + ' ' + raw,
    ) ||
    /\b(?:shut up loser|you are pathetic|you are a loser|shit|idiot|moron|bastard|mc|bc|harami|kamine|kutta|saala)\b/.test(
      words,
    )
  )
    return block('Keep chat respectful. Remove abusive language.')
  if (
    /(?:kilyou|kilu$|kilhim|kilher|kilyourself|kilthem|hurtyou|mardunga|mardalunga|jansa?emar|terimaut|गोली मार|मार दूंगा)/u.test(
      flat + ' ' + raw,
    ) ||
    /\b(?:break your (?:legs?|arms?|neck)|rape|kys|die you|go die|shoot you|kill u|kill urself)\b/.test(
      words,
    )
  )
    return block('Threats are not allowed.')
  if (
    /(.)\1{11,}/u.test(plain) ||
    /\b(\w+)(?:\s+\1){4,}\b/u.test(plain) ||
    /(?:frecash|fremoney|guarantedwin|jointel[e]?gram|betnow|clickhere|promocode|buyfolowers)/.test(
      flat,
    )
  )
    return block('Remove spam, promotions or repeated text.')
  if (/\b(kill|shoot|bomb|weapon|suicide|stab|murder|threat|dox|maardunga|stalk)\b/.test(words))
    return { status: 'held', reason: 'This message needs moderator review.' }
  return { status: 'allowed', reason: null }
}
export async function moderate(text: string, review?: Reviewer): Promise<Decision> {
  const decision = rules(text)
  if (decision.status !== 'allowed' || !review) return decision
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([
      review(text, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(Error('timeout'))
        }, review.deadline ?? 1500)
      }),
    ])
    return result === 'allow'
      ? decision
      : {
          status: result === 'block' ? 'blocked' : 'held',
          reason: 'This message did not pass the additional safety review.',
        }
  } catch {
    return {
      status: review.deadline ? 'held' : 'allowed',
      reason: 'Additional review unavailable. Check manually.',
    }
  } finally {
    clearTimeout(timer)
  }
}
