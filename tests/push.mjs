/* global navigator,document */
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const origin = process.env.BASE_URL || 'http://127.0.0.1:4380'
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  timeout: 90000,
  viewport: { width: 390, height: 844 },
  isMobile: true,
  args: ['--enable-background-networking'],
  ignoreDefaultArgs: ['--disable-background-networking'],
})
try {
  await ctx.grantPermissions(['notifications'], { origin })
  const observer = ctx.pages()[0]
  const cdp = await ctx.newCDPSession(observer)
  let registrationId
  cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => {
    for (const reg of event.registrations)
      if (reg.scopeURL === origin + '/') registrationId = reg.registrationId
  })
  await cdp.send('ServiceWorker.enable')
  const visit = async () => {
    const p = await ctx.newPage()
    p.setDefaultTimeout(45000)
    await p.goto(origin + '/#match', { waitUntil: 'domcontentloaded' })
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    return p
  }
  let p = await visit()
  const open = async () => {
    await p.getByRole('button', { name: 'Wicket alerts' }).click()
    await p.getByRole('dialog', { name: 'Wicket alerts' }).waitFor()
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
  }
  await open()
  const enable = p.getByRole('button', { name: 'Enable alerts' })
  await p.waitForFunction(() => !document.querySelector('.save-alerts')?.disabled)
  if (process.env.PUSH_SCREENSHOT) await p.screenshot({ path: process.env.PUSH_SCREENSHOT })
  await p.getByLabel('Silent notifications').check()
  if (process.env.REAL_PUSH === '1') {
    await enable.click()
    await p.waitForFunction(() => !document.querySelector('.wicket-bell')?.disabled, null, {
      timeout: 90000,
    })
    const saved = await p.getByText('Saved.', { exact: false }).first().isVisible()
    console.log('Provider subscription', saved)
    assert(saved)
  }
  const shown = []
  // Some headless Chrome builds immediately dismiss OS notifications. Observe
  // successful native showNotification calls while all app windows are closed.
  ctx.on('console', (msg) => {
    if (msg.text().startsWith('kb-shown ')) shown.push(JSON.parse(msg.text().slice(9)))
  })
  await ctx.serviceWorkers()[0].evaluate(() => {
    const reg = globalThis.registration
    const show = reg.showNotification.bind(reg)
    reg.showNotification = async (title, options) => {
      await show(title, options)
      console.log(
        'kb-shown ' +
          JSON.stringify({ tag: options.tag, silent: options.silent, match: options.data.match }),
      )
    }
  })
  await p.close()
  assert(ctx.pages().every((tab) => !tab.url().startsWith(origin)))
  if (process.env.REAL_PUSH === '1') {
    console.log('Waiting for a real simulated match wicket with no app tabs')
    await sleep(Number(process.env.PUSH_WAIT_MS || 90000))
  } else {
    assert(registrationId)
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin,
      registrationId,
      data: JSON.stringify({ match: 'demo', seq: 987654, body: 'Test wicket', silent: true }),
    })
    await sleep(2500)
  }
  console.log('Native notification calls', shown)
  p = await visit()
  const alerts = await p.evaluate(async () => {
    const notes = await (await navigator.serviceWorker.ready).getNotifications()
    return notes.map((n) => {
      n.close()
      return { tag: n.tag, silent: n.silent, match: n.data.match }
    })
  })
  console.log('Notifications after closed-tab test', alerts)
  assert(
    [...alerts, ...shown].some(
      (n) => n.silent && n.match === 'demo' && n.tag.startsWith('wicket-demo-'),
    ),
  )
} finally {
  try {
    const p = await ctx.newPage()
    await p.goto(origin + '/#match', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await p.evaluate(async () => {
      const sub = await (
        await navigator.serviceWorker.getRegistration()
      )?.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/push/device', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'remove', subscription: sub }),
        })
        await sub.unsubscribe()
      }
    })
  } finally {
    await ctx.close()
  }
}
