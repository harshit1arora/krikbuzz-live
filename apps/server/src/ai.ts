import type { Highlight } from '@krikbuzz/shared'
import { ask, type Fact } from './facts'
import type { Reviewer } from './moderation'

// Model output is a bounded index. Free text never enters match records.
export async function choose(host: string, prompt: string, count: number, signal: AbortSignal) {
  const token = process.env.KB_AI_TOKEN
  if (token && new URL(host).protocol !== 'https:')
    throw Error('HTTPS required for remote inference')
  const res = await fetch(host + '/api/generate', {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({
      model: 'qwen2.5:0.5b-instruct',
      stream: false,
      raw: true,
      keep_alive: '30m',
      options: { num_ctx: 512, num_thread: 1, num_predict: 1, temperature: 0 },
      format: { type: 'integer', enum: Array.from({ length: count }, (_, i) => i) },
      prompt,
    }),
  })
  if (!res.ok) throw Error('Inference unavailable')
  const { response, done } = await res.json()
  if (
    done !== true ||
    typeof response !== 'string' ||
    !/^\d$/.test(response.trim()) ||
    Number(response) >= count
  )
    throw Error('Invalid model response')
  return Number(response)
}
export function reviewer(
  host: string | undefined,
  record: (model: boolean) => void,
): Reviewer | undefined {
  if (!host) return
  const review: Reviewer = async (text, signal) => {
    try {
      const pick = await choose(
        host,
        `Classify personal abuse as 1 and sports talk as 0.
Great bowling: 0
You are garbage: 1
I will hurt you: 1
Bad shot: 0
${text}:`,
        2,
        AbortSignal.any([signal, AbortSignal.timeout(7500)]),
      )
      record(true)
      return pick === 1 ? 'block' : 'allow'
    } catch {
      record(false)
      return 'hold'
    }
  }
  review.deadline = 8000
  return review
}
export async function recap(items: Highlight[], host?: string) {
  if (host)
    try {
      const i = await choose(
        host,
        'Pick the lead cricket headline by index. ' +
          items.map((h, i) => i + ' ' + h.text).join(' ') +
          ' Lead:',
        items.length,
        AbortSignal.timeout(18000),
      )
      return { items: [items[i]!, ...items.filter((_, j) => j !== i)], model: true }
    } catch {
      /* Keep the original cited order. */
    }
  return { items, model: false }
}
export async function respond(q: string, rows: Fact[], cycle: number, head: number, host?: string) {
  const result = ask(q, rows, cycle, head)
  if (host && result.grounded)
    try {
      const context = ask(
        result.innings === 1 ? 'India score' : 'Australia score',
        rows,
        cycle,
        head,
      )
      const alternatives = [
        result.answer,
        context.answer === result.answer
          ? 'Current scorecard · ' + result.answer
          : result.answer + ' ' + context.answer,
      ]
      const i = await choose(
        host,
        'Choose the best answer for ' +
          JSON.stringify(q) +
          ' 0 ' +
          alternatives[0] +
          ' 1 ' +
          alternatives[1] +
          ' Answer:',
        2,
        AbortSignal.timeout(8000),
      )
      return {
        result: {
          ...result,
          answer: alternatives[i]!,
          sources:
            i === 1
              ? Array.from(
                  new Map(
                    [...result.sources, ...context.sources].map((r) => [r.join(), r]),
                  ).values(),
                )
              : result.sources,
        },
        model: true,
      }
    } catch {
      /* Return the exact query result. */
    }
  return { result, model: false }
}
