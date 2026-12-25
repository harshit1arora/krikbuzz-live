import { test, expect } from 'vitest'
import { parseTheme } from '@krikbuzz/ui'
import { settings } from '@krikbuzz/config'
import { probeJob } from '@krikbuzz/shared'
test('night by default and valid day preference survives', () => {
  expect(parseTheme(null)).toBe('night')
  expect(parseTheme('invalid')).toBe('night')
  expect(parseTheme('day')).toBe('day')
})
test('invalid environment never prints secrets', () => {
  expect(() => settings({ DATABASE_URL: 'sensitive', PORT: '0' })).toThrow(
    'Invalid configuration for PORT, DATABASE_URL, REDIS_URL',
  )
  expect(
    settings({ DATABASE_URL: 'postgres://localhost/kb', REDIS_URL: 'redis://localhost' }).PORT,
  ).toBe(4300)
})
test('probe rejects unknown jobs', () =>
  expect(probeJob.safeParse({ kind: 'other' }).success).toBe(false))
