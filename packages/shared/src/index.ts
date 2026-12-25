import { z } from 'zod'
export const health = z.object({ status: z.literal('ok') })
export const readiness = z.object({
  status: z.enum(['ok', 'degraded', 'unavailable']),
  database: z.boolean(),
  redis: z.boolean(),
  worker: z.boolean(),
})
export type Readiness = z.infer<typeof readiness>
export const queueName = 'krikbuzz-foundation'
export const heartbeatKey = 'krikbuzz:worker:heartbeat'
export const probeJob = z.object({ kind: z.literal('probe'), requestedAt: z.string().datetime() })
export const failure = (code: string, message: string) => ({ error: { code, message } })
export * from './auth'
export * from './game'
export * from './chat'
export * from './intelligence'
export * from './operations'
