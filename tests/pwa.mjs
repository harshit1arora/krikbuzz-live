/* global indexedDB, caches, document, localStorage, navigator, URL */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const base = process.env.BASE_URL || 'http://127.0.0.1:4188'
let preview
if (!process.env.BASE_URL) {
  const { preview: start } = await import('vite')
  preview = await start({
    root: 'apps/web',
    configFile: false,
    preview: {
      port: 4188,
      host: '127.0.0.1',
      strictPort: true,
      proxy: {
        '/api': 'http://127.0.0.1:4380',
        '/ws': {
          target: 'ws://127.0.0.1:4380',
          ws: true,
          configure(proxy) {
            proxy.on('proxyReqWs', (req) => req.setHeader('origin', 'http://127.0.0.1:4380'))
          },
        },
      },
    },
  })
}
const browser = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  timeout: 90000,
  viewport: { width: 390, height: 844 },
  isMobile: true,
})
try {
  const ctx = browser
  const p = await ctx.newPage()
  p.setDefaultTimeout(50000)
  const faults = []
  p.on('pageerror', (err) => faults.push(err.message))
  p.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      console.log(m.text().slice(0, 150))
  })
  const resumed = []
  let seenCursor
  function monitor(page) {
    page.on('websocket', (ws) => {
      const since = new URL(ws.url()).searchParams.get('since')
      if (since) seenCursor = Number(since)
      ws.on('framereceived', ({ payload }) => {
        const m = JSON.parse(String(payload))
        if (m.type === 'ball') resumed.push(m.seq)
      })
    })
  }
  const dev = await ctx.newCDPSession(p)
  await dev.send('Page.enable')
  await p.goto(base + '/#scorecard', { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await p.locator('.scorebook').first().waitFor()
  const meta = await dev.send('Page.getAppManifest')
  assert.equal(JSON.parse(meta.data).display, 'standalone')
  assert.equal(meta.errors.filter((e) => e.critical).length, 0)
  const install = await dev.send('Page.getInstallabilityErrors')
  console.log('Installability', install)
  assert.deepEqual(install.installabilityErrors, [])
  const data = () =>
    new Promise((resolve, reject) => {
      const db = indexedDB.open('krikbuzz-public')
      db.onerror = () => reject(db.error)
      db.onsuccess = () => {
        const all = db.result.transaction('history').objectStore('history').getAll()
        all.onsuccess = () => {
          resolve(all.result.map((b) => b.seq))
          db.result.close()
        }
      }
    })
  await p.waitForFunction(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('krikbuzz-public')
      req.onsuccess = () => resolve(req.result)
    })
    try {
      return await new Promise((resolve) => {
        const q = db.transaction('history').objectStore('history').count()
        q.onsuccess = () => resolve(q.result >= 100)
      })
    } finally {
      db.close()
    }
  })
  const urls = await p.evaluate(async () => {
    const cache = await caches.open(
      (await caches.keys()).find((k) => k.startsWith('krikbuzz-shell-')),
    )
    return (await cache.keys()).map((r) => new URL(r.url).pathname)
  })
  assert(
    urls.includes('/') && urls.includes('/icon-512.png') && !urls.some((s) => s.startsWith('/api')),
  )
  await ctx.setOffline(true)
  await p.locator('.offline-strip').waitFor()
  const cursor = () => JSON.parse(localStorage.getItem('kb:stream:v1:demo')).seq
  const before = await p.evaluate(cursor)
  const score = await p.locator('.tally b').first().innerText()
  await p.reload({ waitUntil: 'domcontentloaded' })
  await p.locator('.offline-strip').waitFor()
  await p.locator('.scorebook').first().waitFor()
  assert.equal(await p.locator('.tally b').first().innerText(), score)
  assert.equal(await p.evaluate(cursor), before)
  const saved = await p.evaluate(data)
  assert(saved.length > 0 && saved.length <= 200)
  await p.getByRole('tab', { name: 'Commentary' }).click()
  await p.locator('.feed').waitFor()
  await p.getByRole('tab', { name: 'Overs' }).click()
  await p.getByRole('tab', { name: 'Analytics' }).click()
  await p.locator('.analysis-view').waitFor()
  await p.getByRole('tab', { name: 'Scorecard' }).click()
  await p.getByRole('button', { name: 'Choose match' }).click()
  const savedMatches = p.locator('.saved-game')
  const count = await savedMatches.count()
  assert(count > 0)
  await savedMatches.first().click()
  await p.locator('.notice.result').waitFor()
  await p.getByRole('button', { name: 'Latest score' }).click()
  await p.getByRole('tab', { name: 'Scorecard' }).click()
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  )
  if (process.env.PWA_SCREENSHOT) await p.screenshot({ path: process.env.PWA_SCREENSHOT })
  console.log('Offline', {
    score,
    before,
    history: saved.length,
    results: count,
    assets: urls.length,
  })
  await sleep(7400)
  monitor(p)
  await ctx.setOffline(false)
  await p.waitForFunction(
    (n) => JSON.parse(localStorage.getItem('kb:stream:v1:demo')).seq >= n + 2,
    before,
  )
  await p.locator('.offline-strip').waitFor({ state: 'hidden' })
  await sleep(3800)
  assert.equal(seenCursor, before)
  assert(resumed.length >= 2)
  resumed.forEach((seq, i) => assert.equal(seq, before + i + 1))
  const updated = await p.evaluate(data)
  assert(updated.includes(before + 1) && updated.length <= 200)
  assert.equal(new Set(updated).size, updated.length)
  assert.deepEqual(faults, [])
  console.log('Recovered', { since: seenCursor, received: resumed.length, head: updated.at(-1) })
} catch (error) {
  console.error(String(error).slice(0, 500))
  process.exitCode = 1
} finally {
  await browser.close()
  if (preview) process.exit(process.exitCode || 0)
}
