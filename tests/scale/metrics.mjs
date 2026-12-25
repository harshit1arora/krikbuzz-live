import { setInterval } from 'node:timers'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import WebSocket from 'ws'
const delay = monitorEventLoopDelay({ resolution: 10 })
delay.enable()
let head = 0,
  firstAt = 0,
  lastAt = 0
const original = WebSocket.prototype.send
WebSocket.prototype.send = function (payload, ...args) {
  if (typeof payload === 'string' && payload.startsWith('{"seq":')) {
    const seq = Number(payload.split(',', 1)[0].slice(7))
    if (seq > head) {
      head = seq
      firstAt = Date.now()
    }
    if (seq === head) lastAt = Date.now()
  }
  return original.call(this, payload, ...args)
}
setInterval(() => {
  const { rss, heapUsed } = process.memoryUsage()
  console.log(
    JSON.stringify({
      kind: 'sample',
      at: Date.now(),
      rss,
      heapUsed,
      loop99: Math.round(delay.percentile(99) / 1e6),
      loopMax: Math.round(delay.max / 1e6),
      head,
      firstAt,
      lastAt,
    }),
  )
  delay.reset()
}, 5000).unref()
