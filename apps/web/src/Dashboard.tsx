import { watchMatch, type StreamState } from './realtime'
import { useEffect, useState } from 'react'

import { Database, Server, Layers, Activity, RefreshCw } from 'lucide-react'

import { readiness, type Readiness } from '@krikbuzz/shared'

export function Dashboard() {
  const [stream, setStream] = useState<StreamState>({ status: 'Connecting', last: null })
  useEffect(() => watchMatch('demo', setStream), [])
  const [state, update] = useState<Readiness | null | undefined>()
  const [refresh, recheck] = useState(0)
  useEffect(() => {
    let active = true
    async function check() {
      try {
        const response = await fetch('/api/ready', {
          cache: 'no-store',
          signal: AbortSignal.timeout(5500),
        })
        const data = readiness.parse(await response.json())
        if (active) update(data)
      } catch {
        if (active) update(null)
      }
    }
    void check()
    const poll = setInterval(check, 10000)
    return () => {
      active = false
      clearInterval(poll)
    }
  }, [refresh])
  const services = [
    ['API', Server, !!state],
    ['PostgreSQL', Database, state?.database],
    ['Redis', Layers, state?.redis],
    ['Job worker', Activity, state?.worker],
  ] as const
  return (
    <>
      <main>
        <p className="eyebrow">KRIKBUZZ LIVE</p>
        <h1>System status</h1>
        <p aria-live="polite">
          {state === undefined
            ? 'Checking connections…'
            : state === null
              ? 'API unreachable. Check the local stack.'
              : state.status === 'ok'
                ? 'All four services are ready.'
                : 'Some services need attention.'}
        </p>
        <section>
          {services.map(([name, Service, ok]) => (
            <div className="flex items-center gap-4" key={name}>
              <Service size={21} />
              <b>{name}</b>
              <span className="ml-auto" data-ok={ok}>
                {state === undefined
                  ? 'Checking'
                  : ok
                    ? 'Ready'
                    : ok === undefined
                      ? 'Unknown'
                      : 'Offline'}
              </span>
            </div>
          ))}
          <div className="flex items-center gap-4">
            <Activity size={21} />
            <b>
              Demo stream
              <br />
              <small>{stream.last ? 'Delivery ' + stream.last.seq : 'Awaiting score'}</small>
            </b>
            <span className="ml-auto" data-ok={stream.status === 'Live'}>
              {stream.status}
            </span>
          </div>
        </section>
        <div className="flex items-center justify-between gap-2">
          <small>Refreshes every 10 seconds</small>
          <button
            onClick={() => {
              update(undefined)
              recheck((x) => x + 1)
            }}
          >
            <RefreshCw size={16} />
            Check now
          </button>
        </div>
      </main>
    </>
  )
}
