import { useRef, useEffect, useState } from 'react'
import { Bell, BellRing, X } from 'lucide-react'
import './alerts.css'

type Pref = { demo: boolean; practice: boolean; batting: string; silent: boolean }
async function device(action: string, subscription: PushSubscription, preferences?: Pref) {
  const res = await fetch('/api/push/device', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, subscription, preferences }),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw Error()
  return (await res.json()).preferences as Pref | null
}
const supported =
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window &&
  window.isSecureContext
export default function WicketAlerts({ match }: { match: 'demo' | 'practice' }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [prefs, set] = useState<Pref>({
    demo: match === 'demo',
    practice: match === 'practice',
    batting: 'all',
    silent: false,
  })
  const [enabled, enable] = useState(false)
  const [busy, working] = useState(false)
  const [message, say] = useState('')
  const [key, ready] = useState('')
  const [denied, block] = useState(supported && Notification.permission === 'denied')
  useEffect(() => {
    if (supported && Notification.permission === 'granted')
      void navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => enable(!!s))
        .catch(() => {})
  }, [])
  async function open() {
    dialog.current?.showModal()
    if (!supported) return
    block(Notification.permission === 'denied')
    working(true)
    say('')
    ready('')
    try {
      const res = await fetch('/api/push/key', {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      })
      const registration = await navigator.serviceWorker.getRegistration()
      if (!res.ok || !registration?.active) throw Error()
      const sub = await registration.pushManager.getSubscription()
      const saved = sub ? await device('read', sub) : null
      enable(!!saved)
      if (saved) set(saved)
      ready((await res.json()).key)
    } catch {
      say('Connect to the internet and reopen alerts to load your settings.')
    } finally {
      working(false)
    }
  }
  async function save(remove = false) {
    working(true)
    say('')
    let created: PushSubscription | undefined
    try {
      if (!remove && Notification.permission !== 'granted') {
        const permission = await Notification.requestPermission()
        block(permission === 'denied')
        if (permission !== 'granted') {
          say('Alerts weren’t enabled.')
          return
        }
      }
      const registration = await navigator.serviceWorker.ready
      let sub = await registration.pushManager.getSubscription()
      if (remove) {
        if (sub) {
          await device('remove', sub)
          await sub.unsubscribe()
        }
        enable(false)
        say('Wicket alerts are off on this device.')
      } else {
        if (!sub) {
          created = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          })
          sub = created
        }
        await device('save', sub, prefs)
        enable(true)
        say('Saved. Wicket alerts are on for this device.')
      }
    } catch {
      await created?.unsubscribe().catch(() => {})
      say('Couldn’t save alerts. Check your connection and browser permissions, then retry.')
    } finally {
      working(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className="wicket-bell"
        aria-label="Wicket alerts"
        title="Wicket alerts"
        onClick={open}
        disabled={busy}
      >
        {enabled ? <BellRing color="var(--accent)" /> : <Bell />}
      </button>
      <dialog ref={dialog} className="alerts" aria-label="Wicket alerts">
        <button
          className="dismiss"
          aria-label="Close alerts"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <BellRing color="var(--accent)" />
        <h2>Wicket alerts</h2>
        {!supported ? (
          <p>
            Use a browser with Web Push. On iPhone or iPad, add Krikbuzz to your Home Screen in
            Safari and open it there.
          </p>
        ) : (
          <>
            <p>
              Get a notification on this device even when the app is closed. Simulated matches
              repeat and can send frequent alerts.
            </p>
            {denied && (
              <p>Notifications are blocked. Allow them in site settings and reopen alerts.</p>
            )}
            <fieldset disabled={busy || !key || denied}>
              <legend>Follow matches</legend>
              {(['demo', 'practice'] as const).map((id) => (
                <label key={id}>
                  {id === 'demo' ? 'India vs Australia · Demo' : 'Practice match'}
                  <input
                    type="checkbox"
                    checked={prefs[id]}
                    onChange={(e) => set({ ...prefs, [id]: e.target.checked })}
                  />
                </label>
              ))}
              <label>
                Batting team
                <select
                  value={prefs.batting}
                  onChange={(e) => set({ ...prefs, batting: e.target.value })}
                >
                  <option value="all">Both teams</option>
                  <option>India</option>
                  <option>Australia</option>
                </select>
              </label>
              <label>
                Silent notifications
                <input
                  type="checkbox"
                  checked={prefs.silent}
                  onChange={(e) => set({ ...prefs, silent: e.target.checked })}
                />
              </label>
              <button
                className="save-alerts"
                disabled={!prefs.demo && !prefs.practice}
                onClick={() => save()}
              >
                {enabled ? 'Save preferences' : 'Enable alerts'}
              </button>
            </fieldset>
            {enabled && (
              <button disabled={busy || !key} className="stop-alerts" onClick={() => save(true)}>
                Turn off all alerts
              </button>
            )}
            <div role="status">{busy ? 'Please wait…' : message}</div>
          </>
        )}
      </dialog>
    </>
  )
}
