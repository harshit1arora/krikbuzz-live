import { z } from 'zod'
export const chatMessage = z.object({
  id: z.string().uuid(),
  user: z.string(),
  text: z.string(),
  ts: z.string().datetime(),
})
export const chatEvent = z.discriminatedUnion('type', [
  chatMessage.extend({ type: z.literal('chat') }),
  z.object({ type: z.literal('chat_removed'), id: z.string().uuid() }),
])
export const reviewRow = chatMessage.extend({
  status: z.enum(['allowed', 'held', 'blocked']),
  reason: z.string().nullable(),
})
export type Message = z.infer<typeof chatMessage>
export type ChatEvent = z.infer<typeof chatEvent>
