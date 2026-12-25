// Outbound-only model runner. No public Ollama port or database credentials.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
const url = new globalThis.URL('/_model', process.env.KB_APP)
assert(url.protocol === 'https:' && process.env.KB_WORKER_SECRET?.length >= 40)
url.protocol = 'wss:'
async function generate(task) {
  const n = task.format?.enum?.length
  assert([1, 2, 3].includes(n) && typeof task.prompt === 'string' && task.prompt.length <= 4096)
  const r = await fetch('http://model:11434/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'qwen2.5:0.5b-instruct',
      stream: false,
      raw: true,
      keep_alive: '30m',
      options: { num_ctx: 512, num_thread: 1, num_predict: 1, temperature: 0 },
      format: { type: 'integer', enum: Array.from({ length: n }, (_, i) => i) },
      prompt: task.prompt,
    }),
    signal: AbortSignal.timeout(17000),
  })
  const out = await r.json()
  assert(r.ok && out.done === true && typeof out.response === 'string')
  return out.response.trim()
}
while (true) {
  await new Promise((resolve) => {
    const socket = new globalThis.WebSocket(url)
    socket.onopen = () => socket.send(JSON.stringify({ secret: process.env.KB_WORKER_SECRET }))
    socket.onclose = resolve
    socket.onerror = () => socket.close()
    socket.onmessage = async ({ data }) => {
      try {
        const { id, task } = JSON.parse(data)
        const choice = await generate(task).catch(() => null)
        if (socket.readyState === 1) socket.send(JSON.stringify({ id, choice }))
      } catch {
        socket.close()
      }
    }
  })
  await pause(5000)
}
