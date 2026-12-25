import webpush from 'web-push'
import type { Pool } from 'pg'
import type { Logger } from 'pino'

type Keys = { publicKey: string; privateKey: string }
export async function pushKeys(pool: Pool): Promise<Keys> {
  const read = async () =>
    (
      await pool.query(
        'select public_key as "publicKey",private_key as "privateKey" from push_keys where id=1',
      )
    ).rows[0]
  const existing = await read()
  if (existing) return existing
  const keys = webpush.generateVAPIDKeys()
  await pool.query(
    'insert into push_keys(id,public_key,private_key) values(1,$1,$2) on conflict do nothing',
    [keys.publicKey, keys.privateKey],
  )
  return read()
}
type Device = { endpoint: string; auth: string; p256dh: string; silent: boolean }
type Job = {
  match_id: string
  created_at: Date
  payload: { seq: number; batting: string; body: string }
}
export async function deliver(pool: Pool, keys: Keys, job: Job, send = webpush.sendNotification) {
  const { payload, match_id: match } = job
  const expires = job.created_at.getTime() + 60000
  if (Date.now() >= expires) return
  const devices = (
    await pool.query<Device>(
      `select endpoint,auth,p256dh,silent from push_devices
 where (($1='demo' and demo) or ($1='practice' and practice)) and (batting='all' or batting=$2) and created_at <= $3`,
      [match, payload.batting, job.created_at],
    )
  ).rows
  let failures = 0
  async function next() {
    for (let d = devices.pop(); d; d = devices.pop()) {
      const data = JSON.stringify({ match, seq: payload.seq, body: payload.body, silent: d.silent })
      for (let attempt = 0; attempt < 2; attempt++) {
        const TTL = Math.floor((expires - Date.now()) / 1000)
        if (TTL <= 0) return
        try {
          await send({ endpoint: d.endpoint, keys: { auth: d.auth, p256dh: d.p256dh } }, data, {
            TTL,
            urgency: 'high',
            timeout: 6000,
            vapidDetails: { ...keys, subject: 'https://krikbuzz-live-7mjd.onrender.com' },
          })
          break
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            await pool.query('delete from push_devices where endpoint=$1 and auth=$2', [
              d.endpoint,
              d.auth,
            ])
            break
          }
          if (attempt || (status && status < 500)) {
            failures++
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 1100))
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, devices.length) }, next))
  return failures
}
export function startPush(pool: Pool, log: Logger) {
  let keys: Keys | undefined
  let active: Promise<void> | undefined
  async function scan() {
    keys ??= await pushKeys(pool)
    // Atomic claim across workers. Never delay match commits for a push provider.
    const jobs = await pool.query<Job>(`update outbox set sent_at=clock_timestamp() where id in (
 select id from outbox where kind='wicket' and sent_at is null order by created_at limit 16 for update skip locked)
 returning match_id,payload,created_at`)
    for (const job of jobs.rows) {
      const failed = await deliver(pool, keys, job)
      if (failed) log.warn({ failed }, 'Wicket push delivery failures')
    }
  }
  function run() {
    if (!active)
      active = scan()
        .catch(() => log.warn('Wicket alert scan failed'))
        .finally(() => {
          active = undefined
        })
  }
  run()
  const timer = setInterval(run, 1200)
  return async () => {
    clearInterval(timer)
    await active
  }
}
