import { expect, test } from 'vitest'
import { Queue, QueueEvents } from 'bullmq'
import { settings } from '@krikbuzz/config'
import { queueName } from '@krikbuzz/shared'
test('running worker returns probe via Redis', async () => {
  const connection = { url: settings().REDIS_URL }
  const queue = new Queue(queueName, { connection })
  const events = new QueueEvents(queueName, { connection })
  try {
    await events.waitUntilReady()
    const requestedAt = new Date().toISOString()
    const job = await queue.add(
      'probe',
      { kind: 'probe', requestedAt },
      { removeOnComplete: 20, removeOnFail: 20 },
    )
    expect(await job.waitUntilFinished(events, 10000)).toEqual({ received: requestedAt })
  } finally {
    await events.close()
    await queue.close()
  }
})
