/* global document,window,URL */
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const base = process.env.BASE_URL || 'http://127.0.0.1:4380'
const browser = await chromium.launch({ channel: 'chrome', timeout: 100000 })
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(60000)
  const faults = []
  page.on('pageerror', (e) => faults.push(e.message))
  const requests = []
  await page.route('**/api/auth/*', (r) =>
    r.fulfill({
      json: {
        user: {
          name: 'Test Fan',
          email: 'fan@example.org',
          role: 'fan',
          avatar: 'ball',
          id: '51072b80-d108-4de9-b81d-185c0f5e25cc',
        },
        token: 'voice-test',
      },
    }),
  )
  await page.route('**/api/matches/demo/ask', (r) => {
    const input = r.request().postDataJSON()
    requests.push(input)
    return r.fulfill({
      json: {
        answer:
          input.language === 'hi'
            ? 'भारत का रन रेट 6.00 रन प्रति ओवर है।'
            : 'India 12/1 after 2.0 overs.',
        cycle: 1,
        innings: 1,
        lastSeq: 12,
        sources: [[1, 12]],
        grounded: true,
      },
    })
  })
  await page.route('**/api/matches/demo/**', async (r) => {
    const path = new URL(r.request().url()).pathname
    if (path.endsWith('/ask')) return r.fallback()
    const headers = r.request().headers()
    delete headers.authorization
    return r.continue({ headers })
  })
  await page.addInitScript(() => {
    window.spoken = []
    window.SpeechRecognition = class {
      start() {
        window.listener = this
      }
      abort() {
        window.listener = null
      }
    }
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [],
        cancel: () => {},
        speak: (u) => window.spoken.push({ text: u.text, lang: u.lang }),
      },
    })
  })
  await page.goto(base + '/#match', { waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Ask', exact: true }).click()
  const mic = page.locator('.mic-action')
  const send = page.locator('.asktop form button').last()
  await mic.click()
  await page.evaluate(() => window.listener.onerror({ error: 'not-allowed' }))
  await page.getByText(/Allow microphone access/).waitFor()
  for (const [language, question] of [
    ['en', 'What is the score?'],
    ['hi', 'रन रेट क्या है?'],
  ]) {
    await page.locator('.voice-options [lang=' + language + ']').click()
    await mic.click()
    assert.equal(await page.evaluate(() => window.listener.lang), language + '-IN')
    await page.evaluate(
      (text) => window.listener.onresult({ results: [{ isFinal: true, 0: { transcript: text } }] }),
      question,
    )
    assert.equal(await page.locator('.asktop form input').inputValue(), question)
    assert(!/Sign in|लॉग इन/.test(await send.innerText()), 'Session not restored')
    await send.click()
    await page.waitForFunction((l) => window.spoken.at(-1)?.lang === l, language + '-IN')
    assert.deepEqual(requests.at(-1), { question, language })
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    await page.locator('.listen-answer').click()
    await page.locator('.listen-answer').click()
    await page.locator('.listen-answer').click()
  }
  const audio = await page.evaluate(() => window.spoken)
  assert.equal(audio.length, 4)
  assert(audio[0].text.includes('12 for 1'))
  assert(audio[3].text.includes('भारत'))
  if (process.env.VOICE_SCREENSHOT)
    await page.locator('.askbox').screenshot({ path: process.env.VOICE_SCREENSHOT })
  await mic.click()
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  await page.waitForFunction(() => window.listener === null)
  assert.deepEqual(faults, [])
  console.log('Mobile voice controls passed with simulated speech and API responses', requests)
} finally {
  await browser.close()
}
