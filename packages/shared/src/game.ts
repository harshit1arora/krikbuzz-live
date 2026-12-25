import { z } from 'zod'
export const ranges = ['0-5', '6-10', '11+'] as const
export const pickInput = z
  .object({
    cycle: z.number().int().positive().optional(),
    innings: z.number().int().min(1).max(2),
    over: z.number().int().min(1).max(5),
    bucket: z.enum(ranges),
  })
  .strict()
export function awards(runs: number) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  return {
    result: ranges[actual],
    pointsByBucket: Object.fromEntries(
      ranges.map((key, i) => [key, [10, 3, 0][Math.abs(actual - i)]]),
    ),
  }
}
const entry = z.object({ rank: z.number(), name: z.string(), points: z.number() })
export const gameState = z.object({
  cycle: z.number(),
  serverTime: z.number(),
  entries: z.array(entry),
  me: entry.nullable(),
  window: z
    .object({
      cycle: z.number(),
      innings: z.number(),
      over: z.number(),
      estimatedLockAt: z.number(),
    })
    .nullable(),
  predictions: z.array(
    pickInput.extend({
      id: z.string(),
      cycle: z.number(),
      status: z.enum(['pending', 'void', 'scored']),
      points: z.number().nullable(),
      runs: z.number().nullable(),
    }),
  ),
})
export type GameState = z.infer<typeof gameState>
