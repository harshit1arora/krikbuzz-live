import { hub } from './realtime/hub'
import { schedule } from './cricket/scheduler'
import { seed } from './cricket/store'
import { reads } from './cricket/routes'
import { publishStats } from './operations'
import { authRoutes, type AuthOptions } from './auth'
import { signingKey } from './security'
import { throttle } from './limits'
import { settings } from '@krikbuzz/config'
import { connectDatabase } from '@krikbuzz/database'
import { heartbeatKey } from '@krikbuzz/shared'
import { Redis } from 'ioredis'
import { createApp } from './app'
const config = settings()
const { pool } = connectDatabase(config.DATABASE_URL)
const redis = new Redis(config.REDIS_URL, {
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  commandTimeout: 1500,
})
const app = createApp(async () => {
  const [database, beat] = await Promise.all([
    pool.query('SELECT id FROM matches LIMIT 0').then(
      () => true,
      () => false,
    ),
    redis.get(heartbeatKey).catch(() => undefined),
  ])
  return { database, redis: beat !== undefined, worker: !!beat }
}, config.LOG_LEVEL)
const origins = (process.env.WEB_ORIGINS || 'http://127.0.0.1:4380,http://localhost:4380')
  .split(',')
  .map((s) => s.trim())
const key = signingKey()
await seed(pool)
const realtime = hub(app, pool, redis, origins, key)
const authOptions: AuthOptions = {
  pool,
  key,
  chatRedis: redis,
  realtime: realtime.stats,
  origins,
  secure: origins.every((x) => x.startsWith('https://')),
  behindProxy: process.env.TRUST_GATEWAY === 'true',
  limit: (ip) => throttle(redis, ip),
}
app.register(authRoutes, authOptions)
const stopStats = publishStats(redis, authOptions)
pool.on('error', () => app.log.warn('Idle database connection lost'))
redis.on('error', () => app.log.warn('Redis unavailable'))
app.register(reads, { pool })
const engines = ['demo', 'practice'].map((id) => schedule(pool, id, app.log, realtime.committed))
async function stop() {
  stopStats()
  await Promise.all(engines.map((close) => close()))
  await realtime.close()
  await app.close()
  redis.disconnect()
  await pool.end()
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop)
await app.listen({ host: config.HOST, port: config.PORT })
