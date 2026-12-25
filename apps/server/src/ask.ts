import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Redis } from 'ioredis'
import type { Pool } from 'pg'
import { z } from 'zod'
import { answer, failure, type Account } from '@krikbuzz/shared'
import { respond } from './ai'
import { facts, normalize } from './facts'
import { askLimit } from './limits'
import { digest } from './security'
type Route = { Params: { id: string } }
export function askRoutes(
  app: FastifyInstance,
  pool: Pool,
  redis: Redis,
  authenticate: (req: FastifyRequest) => Promise<Account | null>,
) {
  const missing = failure('MATCH_NOT_FOUND', 'Unknown match.')
  const invalid = failure('INVALID_INPUT', 'Enter a question between 1 and 280 characters.')
  app.get<Route>('/api/matches/:id/summaries', async (req, r) => {
    const id = req.params.id
    const q = z
      .object({ cycle: z.coerce.number().int().min(1).max(2147483647).optional() })
      .safeParse(req.query)
    if (!q.success) return r.code(400).send(failure('INVALID_INPUT', 'Invalid match number.'))
    const m = (await pool.query('select current_cycle from matches where id=$1', [id])).rows[0]
    if (!m) return r.code(404).send(missing)
    const cycle = q.data.cycle ?? m.current_cycle
    return {
      cycle,
      summaries: (
        await pool.query(
          'select cycle,innings,highlights from summaries where match_id=$1 and cycle=$2 order by innings',
          [id, cycle],
        )
      ).rows,
    }
  })
  app.post<Route>('/api/matches/:id/ask', async (req, r) => {
    const user = await authenticate(req)
    if (!user) return r.code(401).send(failure('UNAUTHENTICATED', 'Sign in to ask a question.'))
    const parsed = z
      .object({
        language: z.enum(['hi', 'en']).optional(),
        question: z
          .string()
          .trim()
          .min(1)
          .refine((s) => Array.from(s).length <= 280 && !/[\p{Cc}\p{Cf}]/u.test(s)),
      })
      .strict()
      .safeParse(req.body)
    if (!parsed.success) return r.code(400).send(invalid)
    const retry = await askLimit(redis, user.id).catch(() => null)
    if (retry === null)
      return r.code(503).send(failure('BUSY', 'Questions are temporarily unavailable.'))
    if (retry)
      return r
        .header('Retry-After', retry)
        .code(429)
        .send(failure('RATE_LIMITED', 'Try again shortly.'))
    const id = req.params.id
    const m = (await pool.query('select current_cycle,last_seq from matches where id=$1', [id]))
      .rows[0]
    if (!m) return r.code(404).send(missing)
    const { current_cycle: cycle, last_seq: head } = m
    const q = normalize(parsed.data.question)
    const hi = parsed.data.language ? parsed.data.language === 'hi' : /[\u0900-\u097f]/.test(q)
    const key =
      'kb:ask:v3:' + (hi ? 'hi:' : 'en:') + id + ':' + cycle + ':' + head + ':' + digest(q)
    const cached = await redis.get(key).catch(() => null)
    if (cached) return answer.parse(JSON.parse(cached))
    const { result, model } = await respond(
      q,
      await facts(pool, id, cycle, head),
      cycle,
      head,
      process.env.KB_LOCAL_AI,
      hi,
    )
    app.log.info({ feature: 'ask', model }, 'AI result')
    await redis.set(key, JSON.stringify(result), 'EX', 60).catch(() => null)
    return result
  })
}
