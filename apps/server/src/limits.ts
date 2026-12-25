import type { Redis } from 'ioredis'
import { randomUUID } from 'node:crypto'
import { digest } from './security'
// Redis time and one atomic script keep both API nodes on the same rolling window.
const windowScript = `
local t=redis.call('TIME')
local now=t[1]*1000+math.floor(t[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-ARGV[2])
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[3]) then
  local first=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')
  return math.max(1,math.ceil((first[2]+ARGV[2]-now)/1000))
end
redis.call('ZADD',KEYS[1],now,ARGV[1])
redis.call('PEXPIRE',KEYS[1],ARGV[2])
return 0`
export async function throttle(redis: Redis, ip: string) {
  return Number(
    await redis.eval(windowScript, 1, 'krikbuzz:auth:' + digest(ip), randomUUID(), 60000, 10),
  )
}
export async function askLimit(redis: Redis, user: string) {
  return Number(await redis.eval(windowScript, 1, 'krikbuzz:ask:' + user, randomUUID(), 60000, 10))
}
export async function chatLimit(redis: Redis, match: string, user: string) {
  return Number(
    await redis.eval(
      windowScript,
      1,
      'krikbuzz:chat:' + match + ':' + user,
      randomUUID(),
      10000,
      5,
    ),
  )
}
