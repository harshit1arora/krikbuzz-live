import { z } from 'zod'
const n = z.number().int().nonnegative()
export const nodeStats = z.object({
  node: z.string(),
  sockets: n,
  uptimeSeconds: n,
  databaseConnections: n,
  rooms: z.array(z.object({ matchId: z.string(), sockets: n, seq: n, resyncs: n, replayed: n })),
})
export const operations = z.object({
  at: z.string(),
  redis: z.boolean(),
  worker: z.boolean(),
  nodes: z.array(nodeStats),
  jobs: n,
  matches: z.array(
    z.object({
      id: z.enum(['demo', 'practice']),
      status: z.string(),
      generation: n,
      cycle: n,
      seq: n,
      speed: n,
      age: n.nullable(),
      leader: z.boolean(),
      pending: n,
      review: n,
      batting: z.string(),
      score: z.string(),
      overs: z.string(),
      innings: n,
    }),
  ),
})
export const auditPage = z.object({
  entries: z.array(
    z.object({
      id: z.string(),
      match: z.string(),
      actor: z.string(),
      actorId: z.string(),
      action: z.string(),
      at: z.string(),
    }),
  ),
  next: z.string().nullable(),
})
export type Operations = z.infer<typeof operations>
export type RoomReport = Operations['matches'][number]
export type AuditPage = z.infer<typeof auditPage>
