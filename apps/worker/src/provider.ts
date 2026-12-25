export type Provider = (choices: string[], signal: AbortSignal) => Promise<string>
// Keep inference on a shared match host single-flight. A slow call gets
// a longer cooldown, while other deliveries immediately use verified facts.
export function pacedProvider(provider: Provider, clock = Date.now) {
  let running = false,
    next = 0
  return async (lines: string[], signal: AbortSignal) => {
    const start = clock()
    if (running || start < next) return null
    running = true
    try {
      return await provider(lines, signal)
    } finally {
      const finish = clock()
      next = finish + (finish - start >= 1200 ? 30000 : 5000)
      running = false
    }
  }
}
export function verifiedWriter(
  provider?: (choices: string[], signal: AbortSignal) => Promise<string | null>,
  deadline = 8000,
) {
  let failures: number[] = [],
    until = 0
  return async (lines: string[]) => {
    const fallback = lines[0]!
    if (!provider || Date.now() < until) return { text: fallback, model: false }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const text = await Promise.race([
        provider([...lines], controller.signal),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort()
            reject(Error('timeout'))
          }, deadline)
        }),
      ])
      if (text === null) return { text: fallback, model: false }
      if (!lines.includes(text) || text.split(/\s+/).length > 25) throw Error('Unverified wording')
      return { text, model: true }
    } catch {
      const now = Date.now()
      failures = failures.filter((t) => now - t < 30000)
      failures.push(now)
      if (failures.length >= 5) {
        until = now + 30000
        failures = []
      }
      return { text: fallback, model: false }
    } finally {
      clearTimeout(timer)
    }
  }
}
