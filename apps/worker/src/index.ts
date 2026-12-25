import { insights } from './insights'
import { createServer } from 'node:http'
import { Worker } from 'bullmq'
import { Redis } from 'ioredis'
import pino from 'pino'
import { settings } from '@krikbuzz/config'
import { queueName, probeJob, heartbeatKey } from '@krikbuzz/shared'
const config = settings()
const log = pino({ level: config.LOG_LEVEL })
const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null })
connection.on('error', () => log.warn('Worker connection unavailable'))
const stopInsights = insights(config.DATABASE_URL, connection, log)
const worker = new Worker(
  queueName,
  async (job) => {
    const probe = probeJob.parse(job.data)
    return { received: probe.requestedAt }
  },
  { connection, concurrency: 2 },
)
worker.on('error', () => log.warn('Worker queue unavailable'))
worker.on('failed', (job) => log.warn({ id: job?.id }, 'Job failed'))
let last = 0
async function beat() {
  if (connection.status !== 'ready' || !worker.isRunning()) return
  try {
    await connection.set(heartbeatKey, 'ok', 'EX', 15)
    last = Date.now()
  } catch {
    log.warn('Heartbeat failed')
  }
}
const probe = createServer((_, res) => {
  res.statusCode = Date.now() - last < 15000 ? 200 : 503
  res.end()
})
probe.listen(4301, '127.0.0.1')
await worker.waitUntilReady()
await beat()
const timer = setInterval(beat, 5000)
log.info('Worker ready')
async function stop() {
  clearInterval(timer)
  probe.close()
  await stopInsights()
  await worker.close()
  connection.disconnect()
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop)
