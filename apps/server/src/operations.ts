import { hostname } from 'node:os'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import type { Redis } from 'ioredis'
import { z } from 'zod'
import { failure, heartbeatKey, nodeStats, operations, auditPage } from '@krikbuzz/shared'
import type { AuthOptions } from './auth'

const registry = 'kb:ops:nodes'
const node = hostname() + '-' + process.pid
const key = (id: string) => 'kb:ops:node:' + id
function sample(opts: AuthOptions) {
  return nodeStats.parse({
    node,
    sockets: 0,
    rooms: [],
    ...opts.realtime?.(),
    uptimeSeconds: Math.floor(process.uptime()),
    databaseConnections: opts.pool.totalCount,
  })
}
export function publishStats(redis: Redis, opts: AuthOptions) {
  async function beat() {
    if (redis.status !== 'ready') return
    const now = Date.now()
    await redis
      .multi()
      .set(key(node), JSON.stringify(sample(opts)), 'EX', 15)
      .zadd(registry, now, node)
      .zremrangebyscore(registry, '-inf', now - 15000)
      .exec()
      .catch(() => null)
  }
  void beat()
  const timer = setInterval(beat, 4000)
  return () => clearInterval(timer)
}
async function services(opts: AuthOptions) {
  const redis = opts.chatRedis
  const local = sample(opts)
  const fallback = { redis: false, worker: false, nodes: [local] }
  if (!redis || redis.status !== 'ready') return fallback
  try {
    const peers = (await redis.zrangebyscore(registry, Date.now() - 15000, '+inf')).filter(
      (id) => id !== node,
    )
    const [beat, ...values] = await redis.mget(heartbeatKey, ...peers.map(key))
    const nodes = [
      local,
      ...values.filter(Boolean).map((x) => nodeStats.parse(JSON.parse(x!))),
    ].sort((a, b) => a.node.localeCompare(b.node))
    return { redis: true, worker: !!beat, nodes }
  } catch {
    return fallback
  }
}
const query = z
  .object({ match: z.enum(['demo', 'practice']).optional(), before: z.string().uuid().optional() })
  .strict()
export function operationsRoutes(
  app: FastifyInstance,
  opts: AuthOptions,
  adminOnly: (req: FastifyRequest, r: FastifyReply) => Promise<unknown>,
) {
  const guard = { preHandler: adminOnly }
  app.get('/api/admin/operations', guard, async () => {
    const [health, matches, jobs] = await Promise.all([
      services(opts),
      opts.pool.query(`
 select m.id,m.status,m.generation::int generation,m.current_cycle cycle,m.last_seq seq,
 (m.simulation->>'speed')::int speed,m.simulation->'score'->>'batting' batting,
 (m.simulation->'score'->>'innings')::int innings,m.simulation->'score'->>'overs' overs,
 concat(m.simulation->'score'->>'runs','/',m.simulation->'score'->>'wickets') score,
 (select greatest(0,floor(extract(epoch from(now()-b.created_at))*1000))::float8 from balls b
 where b.match_id=m.id and b.seq=m.last_seq and b.cycle=m.current_cycle) age,
 exists(select 1 from pg_locks l where l.locktype='advisory' and l.granted and l.objsubid=1 and l.mode='ExclusiveLock'
 and l.database=(select oid from pg_database where datname=current_database())
 and l.classid::bigint=((hashtextextended(m.id,5)>>32)&4294967295) and l.objid::bigint=(hashtextextended(m.id,5)&4294967295)) leader,
 (select count(*)::int from predictions p where p.match_id=m.id and p.cycle=m.current_cycle and not p.void and p.scored_at is null) pending,
 (select count(*)::int from chat_messages c where c.match_id=m.id and (c.status='held' or (c.status='allowed' and c.reason is not null))) review
 from matches m where m.id in ('demo','practice') order by m.id`),
      opts.pool.query(
        "select count(*)::int n from outbox where sent_at is null and kind in ('ball','commentary','innings_closed')",
      ),
    ])
    return operations.parse({
      ...health,
      matches: matches.rows,
      jobs: jobs.rows[0].n,
      at: new Date().toISOString(),
    })
  })
  app.get('/api/admin/audit', guard, async (req, r) => {
    const input = query.safeParse(req.query)
    if (!input.success) return r.code(400).send(failure('INVALID_INPUT', 'Invalid audit filter.'))
    const { match, before } = input.data
    const { rows } = await opts.pool.query(
      `select a.id,a.match_id as match,a.action,u.name actor,a.user_id as "actorId",a.created_at as "at"
 from audit a join users u on u.id=a.user_id where ($1::text is null or a.match_id=$1)
 and ($2::uuid is null or (a.created_at,a.id)<(select created_at,id from audit where id=$2))
 order by a.created_at desc,a.id desc limit 26`,
      [match ?? null, before ?? null],
    )
    return auditPage.parse({
      entries: rows.slice(0, 25).map((row) => ({ ...row, at: row.at.toISOString() })),
      next: rows.length > 25 ? rows[24].id : null,
    })
  })
}
