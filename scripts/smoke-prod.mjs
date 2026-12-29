#!/usr/bin/env node
/**
 * smoke-prod.mjs — open the growth pages on the live site and read them.
 *
 * Read-only: it loads pages and looks, it never answers an item or presses a
 * button, so it leaves no result and no event (the Worker drops events from
 * headless clients anyway). It exists because scripts/e2e-local.mjs runs
 * without prerendered HTML, and two defects on 2026-12-15 lived only there:
 * the snapshot of another page standing in front of the real one.
 *
 * Each page must show its text in the VISIBLE app (#root) within the limit,
 * which is well under the four seconds a stale snapshot would stand for.
 *
 *   node scripts/smoke-prod.mjs [https://cercol.team]
 */
import puppeteer from 'puppeteer-core'

const SITE = process.argv[2] || 'https://cercol.team'
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const LIMIT_MS = 3000
const A = 'Miw2LjUsNSwzLDY%3D', B = 'NS41LDQsMyw2LDI%3D'

const pages = [
  // Since 2026-12-28 (#321) a link carrying ?i= gets the plain invitation
  // too; the legacy-link check stays to prove sent links still land well.
  ['/share/R03?r=NS41LDQsMyw2LDI=&i=nm', ['Take the free test']],
  ['/share/R03?r=NS41LDQsMyw2LDI=', ['Take the free test']],
  [`/compare?a=${A}&ai=nm&b=${B}&bi=nm`, ['Two Cèrcol profiles, side by side', 'Who sent this', 'Who it was sent to']],
  ['/blog/history-of-the-big-five-from-allport-to-goldberg/', ['Question 1 of 10', 'Disagree strongly']],
  ['/ca/blog/history-of-the-big-five-from-allport-to-goldberg/', ['Pregunta 1 de 10']],
  ['/groups/join/does-not-exist', ['This link no longer works']],
  ['/groups', ['Sign in to create your team']],
]

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
let failed = 0
try {
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true })
    Object.defineProperty(navigator, 'languages', { value: ['en-US', 'en'], configurable: true })
  })
  for (const [path, needles] of pages) {
    await page.goto(SITE + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    const t0 = Date.now()
    let seen = ''
    let ok = false
    while (!ok && Date.now() - t0 < LIMIT_MS + 3000) {
      // The app's own root, and only once it is the one on screen.
      seen = await page.evaluate(() => {
        const root = document.getElementById('root')
        return root && !root.hidden ? (root.querySelector('main')?.innerText ?? '') : ''
      }).catch(() => '')
      ok = needles.every((n) => seen.toLowerCase().includes(n.toLowerCase()))
      if (!ok) await new Promise((r) => setTimeout(r, 100))
    }
    const ms = Date.now() - t0
    const pass = ok && ms <= LIMIT_MS
    if (!pass) failed++
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${String(ms).padStart(5)} ms  ${path.slice(0, 70)}${pass ? '' : `\n      wanted ${JSON.stringify(needles)}; visible app says: ${seen.slice(0, 160).replace(/\n+/g, ' | ') || '(nothing)'}`}`)
  }
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
