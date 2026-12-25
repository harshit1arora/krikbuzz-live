import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import type { Redis } from 'ioredis'
import { z } from 'zod'
import { failure, chatMessage, type Account, type ChatEvent } from '@krikbuzz/shared'
import { transaction, withClient } from './cricket/store'
import { chatLimit } from './limits'
import { clean, moderate, rules, type Reviewer } from './moderation'

type Row = {
  id: string
  user: string
  text: string
  ts: Date
  status: string
  reason: string | null
}
const fields = 'c.id,u.name as "user",c.text,c.created_at ts,c.status,c.reason'
const source = ' from chat_messages c join users u on u.id=c.user_id '
function visible(row: Row) {
  const name = clean(row.user)
  return chatMessage.parse({
    id: row.id,
    user: name && rules(name).status === 'allowed' ? name : 'Cricket fan',
    text: row.text,
    ts: row.ts.toISOString(),
  })
}
export async function recentChat(db: Pool | PoolClient, id: string) {
  const result = await db.query<Row>(
    `select ${fields} ${source} where c.match_id=$1 and c.status='allowed' order by c.created_at desc,c.id desc limit 50`,
    [id],
  )
  return result.rows.reverse().map(visible)
}
// Notifications contain only an ID. Recheck visibility on each API node.
export async function chatUpdate(pool: Pool, match: string, id: string): Promise<ChatEvent | null> {
  const row = (
    await pool.query<Row>(`select ${fields} ${source} where c.match_id=$1 and c.id=$2`, [match, id])
  ).rows[0]
  if (row?.status === 'removed') return { type: 'chat_removed', id }
  return row?.status === 'allowed' ? { type: 'chat', ...visible(row) } : null
}
type Route = { Params: { id: string; message: string } }
const input = z.object({ text: z.string().max(4096) }).strict()
export function chatRoutes(
  app: FastifyInstance,
  pool: Pool,
  redis: Redis,
  authenticate: (req: FastifyRequest) => Promise<Account | null>,
  review?: Reviewer,
) {
  const path = '/api/matches/:id/chat'
  const missing = failure('MATCH_NOT_FOUND', 'Unknown match.')
  const denied = failure('UNAUTHENTICATED', 'Sign in to post in chat.')
  const known = (id: string) => id === 'demo' || id === 'practice'
  async function notify(match: string, id: string) {
    await redis
      .publish('match:' + match, 'chat:' + id)
      .catch(() => app.log.warn('Chat notification delayed'))
  }
  app.get<Route>(path, async (req, r) => {
    if (!known(req.params.id)) return r.code(404).send(missing)
    return { chat: await recentChat(pool, req.params.id) }
  })
  app.post<Route>(path, async (req, r) => {
    const id = req.params.id
    if (!known(id)) return r.code(404).send(missing)
    const user = await authenticate(req)
    if (!user) return r.code(401).send(denied)
    const retry = await chatLimit(redis, id, user.id).catch(() => null)
    if (retry === null)
      return r
        .code(503)
        .send(failure('CHAT_PAUSED', 'Chat posting is temporarily paused. Your draft is saved.'))
    if (retry)
      return r
        .header('Retry-After', retry)
        .code(429)
        .send(failure('RATE_LIMITED', 'Wait before sending another message.'))
    const parsed = input.safeParse(req.body)
    const text = parsed.success ? clean(parsed.data.text) : ''
    if (!text || Array.from(text).length > 280)
      return r.code(400).send(failure('INVALID_INPUT', 'Enter 1–280 characters.'))
    const decision = await moderate(text, review)
    const row = await withClient(pool, (c) =>
      transaction(c, async () => {
        await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [
          'chat:' + id + ':' + user.id,
        ])
        if (
          decision.status === 'allowed' &&
          (
            await c.query(
              `select 1 from chat_messages where match_id=$1 and user_id=$2 and status='allowed' and created_at>now()-interval '10 seconds' and lower(text)=lower($3) limit 1`,
              [id, user.id, text],
            )
          ).rowCount
        ) {
          decision.status = 'blocked'
          decision.reason = 'Please avoid repeated messages.'
        }
        return (
          await c.query<Row>(
            `insert into chat_messages(match_id,user_id,text,status,reason) values($1,$2,$3,$4,$5) returning id,text,created_at ts,status,reason`,
            [id, user.id, text, decision.status, decision.reason],
          )
        ).rows[0]!
      }),
    )
    if (row.status !== 'allowed')
      return r.code(422).send(failure('MODERATION_BLOCKED', row.reason!))
    await notify(id, row.id)
    return r.code(201).send({ message: visible({ ...row, user: user.name }) })
  })
  async function admin(req: FastifyRequest) {
    const actor = await authenticate(req)
    return actor?.role === 'admin' ? actor.id : actor ? 'forbidden' : null
  }
  app.get<Route>(path + '/review', async (req, r) => {
    const actor = await admin(req)
    if (!actor) return r.code(401).send(denied)
    if (actor === 'forbidden')
      return r.code(403).send(failure('FORBIDDEN', 'Moderator access required.'))
    if (!known(req.params.id)) return r.code(404).send(missing)
    if ((req.query as { view?: string }).view === 'recent')
      return { chat: await recentChat(pool, req.params.id) }
    const result = await pool.query<Row>(
      `select ${fields} ${source} where c.match_id=$1 and (c.status in ('held','blocked') or (c.status='allowed' and c.reason is not null)) order by (c.status='blocked'),c.created_at desc limit 50`,
      [req.params.id],
    )
    return {
      items: result.rows.map((row) => ({
        ...visible(row),
        status: row.status,
        reason: row.reason,
      })),
    }
  })
  app.post<Route>(path + '/:message/moderate', async (req, r) => {
    const actor = await admin(req)
    if (!actor) return r.code(401).send(denied)
    if (actor === 'forbidden')
      return r.code(403).send(failure('FORBIDDEN', 'Moderator access required.'))
    const { id, message } = req.params
    if (!known(id)) return r.code(404).send(missing)
    const body = z
      .object({ action: z.enum(['approve', 'remove']) })
      .strict()
      .safeParse(req.body)
    if (!body.success || !z.string().uuid().safeParse(message).success)
      return r.code(400).send(failure('INVALID_INPUT', 'Choose a message and action.'))
    const action = body.data.action
    const changed = await withClient(pool, (c) =>
      transaction(c, async () => {
        const update = await c.query(
          `update chat_messages set status=$3,reason=null where match_id=$1 and id=$2 and status in ('allowed','held') and ($3='removed' or reason is not null) returning id`,
          [id, message, action === 'approve' ? 'allowed' : 'removed'],
        )
        if (!update.rowCount) return false
        await c.query('insert into audit(match_id,user_id,action) values($1,$2,$3)', [
          id,
          actor,
          'chat:' + action + ':' + message,
        ])
        return true
      }),
    )
    if (!changed)
      return r
        .code(409)
        .send(failure('REVIEW_CLOSED', 'This message is no longer available for that action.'))
    await notify(id, message)
    return { ok: true }
  })
}
