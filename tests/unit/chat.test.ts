import { expect, test, vi } from 'vitest'
import { clean, moderate, rules } from '../../apps/server/src/moderation'
test('normalizes controls and catches obfuscation without blocking cricket commentary', () => {
  expect(clean('  Ｇreat\nshot\u200b!  ')).toBe('Great shot!')
  for (const text of [
    'What a shot you beauty!',
    'Strong bowling attack',
    'Need 10 off 3.2 overs',
    'Six! 🏏',
  ])
    expect(rules(text).status, text).toBe('allowed')
  for (const text of [
    'f.u.c.k',
    'chut1ya',
    'bhench0d',
    'मादरचोद',
    'I will kill you',
    'https://example.org',
    'join [dot] com',
    'free cash',
    'go go go go go',
  ])
    expect(rules(clean(text)).status, text).toBe('blocked')
  expect(rules('I have a weapon').status).toBe('held')
})
test('only rule-cleared text reaches optional review and timeout flags it privately', async () => {
  vi.useFakeTimers()
  try {
    const review = vi.fn(() => new Promise<'allow'>(() => {}))
    expect((await moderate('go die', review)).status).toBe('blocked')
    expect(review).not.toHaveBeenCalled()
    const pending = moderate('Fine shot', review)
    await vi.advanceTimersByTimeAsync(1501)
    expect(await pending).toMatchObject({ status: 'allowed', reason: expect.any(String) })
  } finally {
    vi.useRealTimers()
  }
})
