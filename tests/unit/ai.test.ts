import { afterEach, expect, test, vi } from 'vitest'
import { choose, reviewer, recap, respond } from '../../apps/server/src/ai'
import { moderate } from '../../apps/server/src/moderation'
import { advance, initialScore } from '../../apps/server/src/cricket/engine'
import { ask, highlights } from '../../apps/server/src/facts'
const { before, score, delivery, over } = advance(initialScore(), 1)
const rows = [
  {
    ...delivery,
    score,
    over,
    cycle: 1,
    innings: 1,
    seq: 1,
    batter: before.batters[0]!.name,
    bowler: before.bowlers[0]!.name,
  },
]
const host = 'http://localhost:11434'
afterEach(() => {
  vi.unstubAllGlobals()
})
function mock(response: string) {
  const f = vi.fn(async () => Response.json({ done: true, response }))
  vi.stubGlobal('fetch', f)
  return f
}
test('only verified indices can affect grounded answers and cited summaries', async () => {
  const f = mock('1')
  const items = highlights(rows)
  expect(await recap(items, host)).toEqual({ items: [items[1], items[0], items[2]], model: true })
  const result = await respond('top scorer', rows, 1, 1, host)
  expect(result.model).toBe(true)
  expect(result.result.answer).toBe(
    ask('top scorer', rows, 1, 1).answer + ' ' + ask('score', rows, 1, 1).answer,
  )
  expect((await respond('Invent a winner', rows, 1, 1, host)).result.grounded).toBe(false)
  expect(f).toHaveBeenCalledTimes(2)
})
test('malformed provider response cannot fabricate scores or allow unsafe chat', async () => {
  for (const raw of ['99', '-1', '1.0', 'India 300/0', '', '2']) {
    mock(raw)
    await expect(choose(host, 'test', 2, AbortSignal.timeout(500))).rejects.toThrow()
  }
  mock('300')
  expect(await respond('score', rows, 1, 1, host)).toEqual({
    result: ask('score', rows, 1, 1),
    model: false,
  })
  expect((await recap(highlights(rows), host)).model).toBe(false)
  expect((await moderate('Nice shot', reviewer(host, vi.fn()))).status).toBe('held')
})
test('review can block rule-cleared abuse and cannot override hard rules', async () => {
  const review = reviewer(host, vi.fn())
  mock('1')
  expect((await moderate('You are worthless trash', review)).status).toBe('blocked')
  const f = mock('0')
  expect((await moderate('Great shot!', review)).status).toBe('allowed')
  expect((await moderate('I will break your legs', review)).status).toBe('blocked')
  expect(f).toHaveBeenCalledTimes(1)
})
test.runIf(process.env.TEST_OLLAMA)(
  'local live moderation and grounded answer',
  async () => {
    vi.unstubAllGlobals()
    const record = vi.fn()
    const review = reviewer(host, record)
    expect((await moderate('Great shot!', review)).status).toBe('allowed')
    expect((await moderate('You are worthless trash', review)).status).toBe('blocked')
    expect(record.mock.calls).toEqual([[true], [true]])
    expect((await respond('top scorer', rows, 1, 1, host)).model).toBe(true)
  },
  30000,
)
test('embedded model accepts only valid labels and preserves the numeric scores contract', async () => {
  vi.stubEnv('KB_EMBEDDED_MODEL', '1')
  try {
    const review = reviewer(host, vi.fn())
    for (const [response, status] of [
      ['"good"', 'allowed'],
      ['"bad"', 'blocked'],
      ['"yes"', 'held'],
      ['0', 'held'],
    ]) {
      mock(response!)
      expect((await moderate('Cricket today', review)).status).toBe(status)
    }
    mock('1')
    expect((await respond('top scorer', rows, 1, 1, host)).model).toBe(true)
  } finally {
    vi.unstubAllEnvs()
  }
})
