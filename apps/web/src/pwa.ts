export type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}
let deferred: InstallEvent | undefined
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
})
window.addEventListener('appinstalled', () => {
  deferred = undefined
})
export async function offerInstall() {
  if (!deferred) return false
  const event = deferred
  deferred = undefined
  try {
    await event.prompt()
    await event.userChoice
    return true
  } catch {
    return false
  }
}
export let offlineUnavailable = import.meta.env.PROD && !('serviceWorker' in navigator)
function unavailable() {
  offlineUnavailable = true
  window.dispatchEvent(new Event('kb:offline-unavailable'))
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      const worker = registration.installing
      if (registration.active || !worker) return
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant' && !registration.active) unavailable()
      })
    })
    .catch(unavailable)
}
