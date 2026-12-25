import { z } from 'zod'
const number = z.number().int().nonnegative()
export const citation = z.tuple([number, number])
export const highlight = z.object({ text: z.string(), sources: z.array(citation) })
export const inningsSummary = z.object({
  cycle: number,
  innings: number,
  highlights: z.array(highlight).length(3),
})
export const answer = z.object({
  answer: z.string(),
  grounded: z.boolean(),
  sources: z.array(citation),
  cycle: number,
  lastSeq: number,
  innings: number,
})
export const insightEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('commentary'), seq: number, text: z.string() }),
  inningsSummary.extend({ type: z.literal('summary') }),
])
export type InsightEvent = z.infer<typeof insightEvent>
export type Answer = z.infer<typeof answer>
export type Highlight = z.infer<typeof highlight>
