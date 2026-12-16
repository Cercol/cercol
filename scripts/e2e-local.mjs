#!/usr/bin/env node
/**
 * e2e-local.mjs — the growth loops, end to end, on this machine.
 *
 * Starts the Worker on a throwaway local D1 (schema applied from
 * worker/schema/), starts Vite against it, and drives a real browser as
 * several separate people, signed in through the real magic-link flow (the
 * token is read from the local database, since no mail is sent). Nothing
 * here touches production.
 *
 *   node scripts/e2e-local.mjs
 *
 * Ports 5173 and 8787 must be free: the Worker only allows the dev origin.
 * Set CHROME_PATH if Chrome is not in the default macOS location.
 */
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'

const WEB = 'http://localhost:5173'
const API = 'http://localhost:8787'
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const en = JSON.parse(readFileSync(new URL('../src/locales/en.json', import.meta.url), 'utf8'))
const state = mkdtempSync(join(tmpdir(), 'cercol-e2e-'))
const D1 = ['wrangler', 'd1', 'execute', 'cercol', '--local', '--persist-to', state, '--config', 'worker/wrangler.jsonc']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const children = []
let failed = 0

function check(label, ok, detail = '') {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `\n      ${detail}`}`)
}

/** Rows of one statement against the local database. */
function db(sql) {
  const out = execFileSync('npx', [...D1, '--json', '--command', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.slice(out.indexOf('[')))[0].results
}

async function waitFor(fn, label, ms = 20000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last } catch (e) { last = e.message }
    await sleep(250)
  }
  throw new Error(`timed out waiting for ${label} (last: ${JSON.stringify(last)})`)
}

function start(cmd, args, env = {}) {
  const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore' })
  children.push(p)
  return p
}

async function up(url, label) {
  await waitFor(() => fetch(url).then((r) => r.status < 500), label, 90000)
}

// ── Browser helpers ──────────────────────────────────────────────────────────

/** A separate person: own storage, own anon id. */
async function person(browser) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setUserAgent(UA) // the Worker drops events from "headless" clients
  await page.setViewport({ width: 1100, height: 800 })
  // No share sheet in a test: take the clipboard branch and keep what it got.
  await page.evaluateOnNewDocument(() => {
    // Every person reads English, whatever this machine's locale is.
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true })
    Object.defineProperty(navigator, 'languages', { value: ['en-US', 'en'], configurable: true })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t) => { window.__copied = t; return Promise.resolve() } }, configurable: true,
    })
  })
  await page.goto(`${WEB}/`, { waitUntil: 'networkidle2' })
  return page
}

/** In-app navigation: the dev server answers only "/", like any SPA shell. */
async function nav(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await sleep(600)
}

const path = (page) => page.evaluate(() => window.location.pathname)
const text = (page) => page.evaluate(() => document.querySelector('main')?.innerText ?? '')
async function sees(page, s, ms) {
  try {
    // Case-insensitive: section labels are upper-cased by CSS.
    await waitFor(async () => (await text(page)).toLowerCase().includes(s.toLowerCase()), `text "${s}"`, ms)
  } catch (e) {
    throw new Error(`${e.message}\n      at ${await page.evaluate(() => window.location.href)}\n      page says: ${(await text(page)).slice(0, 300).replace(/\n+/g, ' | ')}`)
  }
}

async function clickText(page, selector, s) {
  await waitFor(() => page.evaluate((sel, t) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(t) && !e.disabled)
    if (!el) return false
    el.scrollIntoView({ block: 'center' })
    el.click()
    return true
  }, selector, s), `${selector} "${s}"`)
  await sleep(400)
}

/** Answer every remaining item of the ten-item test with the keyboard. */
async function answerRest(page, key) {
  for (let i = 0; i < 12 && (await path(page)).replace(/\/$/, '').endsWith('/new-moon'); i++) {
    await page.keyboard.press(key)
    await sleep(120)
    await page.keyboard.press('Enter')
    await sleep(250)
  }
  await waitFor(async () => (await path(page)).includes('/new-moon/results'), 'results page')
}

/** Real magic-link sign-in; the token comes from the local database. */
async function signIn(page, email) {
  await nav(page, '/auth')
  await page.waitForSelector('input[type=email]')
  await page.type('input[type=email]', email)
  await page.keyboard.press('Enter')
  const token = await waitFor(() => db(`SELECT token FROM magic_tokens WHERE email = '${email}' ORDER BY created_at DESC LIMIT 1`)[0]?.token, `magic token for ${email}`)
  await nav(page, `/auth/callback?type=magic&token=${token}`)
  await waitFor(() => page.evaluate(() => Boolean(localStorage.getItem('cercol_rt'))), `session for ${email}`)
  await sleep(800)
}

const events = (name, extra = '') => db(`SELECT count(*) AS n FROM events WHERE name = '${name}' ${extra}`)[0].n

// ── The run ──────────────────────────────────────────────────────────────────

async function main() {
  for (const f of readdirSync('worker/schema').sort()) {
    execFileSync('npx', [...D1, '--file', `worker/schema/${f}`], { stdio: 'ignore' })
  }
  const body = JSON.stringify({ en: 'An opening paragraph, long enough to stand before the first heading.\n\n## A section\n\n' + 'Body text. '.repeat(200) })
  db(`INSERT INTO blog_posts (id, slug, status, title, description, content, author, published_at, created_at, updated_at)
      VALUES ('e2e', 'e2e-article', 'published', '{"en":"E2E article"}', '{"en":"An article for the local run."}', '${body.replace(/'/g, "''")}', 'e2e', datetime('now'), datetime('now'), datetime('now'))`)

  start('npx', ['wrangler', 'dev', '--config', 'worker/wrangler.jsonc', '--local', '--persist-to', state, '--port', '8787',
    '--var', 'JWT_SECRET:e2e-local-secret-not-used-anywhere-else', '--var', 'WRITES_LIVE:1', '--var', `FRONTEND_URL:${WEB}`])
  start('npx', ['vite', '--port', '5173', '--strictPort'], { VITE_API_URL: API })
  await up(`${API}/health`, 'the Worker')
  await up(`${WEB}/`, 'Vite')

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--lang=en-US'] })
  try {
    // 1. A reader answers the first item on an article card and finishes the test.
    const ana = await person(browser)
    await nav(ana, '/blog/e2e-article')
    await ana.waitForSelector('button[aria-label^="5:"]', { timeout: 20000 })
    await ana.evaluate(() => document.querySelector('button[aria-label^="5:"]').scrollIntoView({ block: 'center' }))
    await ana.click('button[aria-label^="5:"]')
    await waitFor(async () => (await path(ana)).endsWith('/new-moon'), 'the test page')
    await sees(ana, 'Question 2 of 10')
    check('article card: the answer opens the test on the second item', true)
    check('article card: the test opens at the top of the page', (await ana.evaluate(() => window.scrollY)) === 0)
    await clickText(ana, 'main button', en.newMoon.back)
    check('article card: Back reaches item 1 with the answer kept',
      await ana.evaluate(() => [...document.querySelectorAll('main button')].some((b) => b.style.backgroundColor && b.textContent.trim().startsWith('5'))))
    await ana.keyboard.press('Enter')
    await sleep(300)
    await answerRest(ana, '3')
    await sees(ana, en.newMoonResults.compare)
    await waitFor(() => db(`SELECT count(*) AS n FROM results WHERE instrument = 'newMoon'`)[0].n === 1, 'the result row')
    check('ten-item test: the result is stored once', true)
    await waitFor(() => events('cta_click') >= 1 && events('test_start') >= 1, 'cta_click and test_start')
    check('events: cta_click and test_start recorded', true)

    // 2. The result becomes a comparison link.
    await clickText(ana, 'main button', en.newMoonResults.compareCta)
    check('result page: one filled button for what comes next', (await ana.evaluate(() => [...document.querySelectorAll('main button')].filter((b) => getComputedStyle(b).backgroundColor === 'rgb(0, 71, 186)').length)) === 1)
    const shareUrl = await waitFor(() => ana.evaluate(() => window.__copied), 'the share link')
    check('result page: "Compare with someone" copies a link that names the instrument', /\/share\/R\d\d\?r=[^&]+&i=nm$/.test(shareUrl), shareUrl)
    await waitFor(() => events('share_click', `AND slug = 'result'`) >= 1, 'share_click')
    check('events: share_click recorded', true)

    // 3. A second person opens it, takes the test, sees both, sends it back.
    const bo = await person(browser)
    await nav(bo, shareUrl.replace(WEB, ''))
    await sees(bo, en.share.compareCta)
    check('share page: invites to compare', (await text(bo)).includes(en.share.compareTagline))
    const startsBefore = events('test_start')
    await clickText(bo, 'main a', en.share.compareCta)
    await sees(bo, en.newMoon.intro.heading)
    await bo.mouse.click(5, 300) // a person is here; the intro is still up
    await sleep(2500)
    check('test_start: not fired while the intro is up', events('test_start') === startsBefore)
    await clickText(bo, 'main button', en.newMoon.intro.cta)
    await waitFor(() => events('test_start') === startsBefore + 1, 'test_start after Begin')
    check('test_start: fired on Begin', true)
    await answerRest(bo, '6')
    await sees(bo, en.compare.title)
    const boText = (await text(bo)).toLowerCase()
    check('result page: shows both people side by side', boText.includes(`\n${en.compare.you.toLowerCase()}\n`) && boText.includes(`\n${en.compare.them.toLowerCase()}\n`))
    await clickText(bo, 'main button', en.compare.sendBack)
    const compareUrl = await waitFor(() => bo.evaluate(() => window.__copied), 'the compare link')
    check('result page: "Send the comparison back" copies a /compare link', /\/compare\?a=.+&ai=nm&b=.+&bi=nm$/.test(compareUrl), compareUrl)
    await waitFor(() => events('share_cta') >= 1 && events('share_click', `AND slug = 'compare'`) >= 1, 'share_cta and compare share_click')
    check('events: share_cta and the compare share_click recorded', true)
    await nav(ana, compareUrl.replace(WEB, ''))
    await sees(ana, en.compare.pageTitle)
    const anaText = (await text(ana)).toLowerCase()
    check('compare page: the first person sees both profiles', anaText.includes(en.compare.sender.toLowerCase()) && anaText.includes(en.compare.receiver.toLowerCase()))

    // The finisher is pointed at the team product, and a signed-out visitor
    // who follows it is told what a team gets before being asked to sign in.
    await nav(ana, '/new-moon/results?r=' + shareUrl.split('r=')[1].split('&')[0])
    await sees(ana, en.nudge.team.cta)
    check('result page: points a finisher at the team product', true)
    const fay = await person(browser)
    await nav(fay, '/groups')
    await sees(fay, en.groupsIntro.cta)
    check('groups page: signed out, it explains how a team works', (await text(fay)).includes(en.groupsIntro.step1))
    await clickText(fay, 'main a', en.groupsIntro.cta)
    await signIn(fay, 'fay@e2e.test')
    await waitFor(async () => (await path(fay)) === '/groups', 'the return to /groups')
    await sees(fay, en.groups.newGroup)
    check('groups page: sign-in returns to it', true)

    // 4. A team: owner creates it, copies the join link; two people join by it.
    await signIn(ana, 'owner@e2e.test')
    await nav(ana, '/groups')
    await clickText(ana, 'main button', en.groups.newGroup)
    await ana.waitForSelector('main form input')
    const inputs = await ana.$$('main form input, main form textarea')
    await inputs[0].type('E2E team')
    if (inputs[1]) await inputs[1].type('carla@e2e.test')
    await ana.keyboard.press('Enter')
    const gid = await waitFor(() => db(`SELECT id FROM groups WHERE name = 'E2E team'`)[0]?.id, 'the group')
    check('groups: the owner creates a team', true)
    await nav(ana, `/groups/${gid}`)
    await clickText(ana, 'main button', en.groupTools.linkButton)
    const joinUrl = await waitFor(() => ana.evaluate(() => document.querySelector('main input[readonly]')?.value), 'the join link')
    check('groups: the owner gets a join link', new RegExp(`^${WEB}/groups/join/[\\w-]{20,}$`).test(joinUrl), joinUrl)
    const joinPath = joinUrl.replace(WEB, '')

    // Signed out: sees the team, signs in, comes back to the link, joins.
    const dan = await person(browser)
    await nav(dan, joinPath)
    await sees(dan, 'E2E team')
    check('join page: a signed-out visitor sees which team it is', (await text(dan)).includes(en.join.signIn))
    await clickText(dan, 'main a', en.join.signIn)
    await signIn(dan, 'dan@e2e.test')
    await waitFor(async () => (await path(dan)) === joinPath, 'the return to the join link')
    check('join page: sign-in returns to the link', true)
    await clickText(dan, 'main button', en.join.cta)
    await waitFor(async () => (await path(dan)) === `/groups/${gid}`, 'the team page')
    check('join page: joining lands on the team page', true)

    // Invited by email earlier: the link claims that invitation, no second row.
    const carla = await person(browser)
    await signIn(carla, 'carla@e2e.test')
    await nav(carla, joinPath)
    await clickText(carla, 'main button', en.join.cta)
    await waitFor(async () => (await path(carla)) === `/groups/${gid}`, 'the team page')
    const members = db(`SELECT gm.status, gm.invited_email, au.email FROM group_members gm LEFT JOIN auth_users au ON au.id = gm.user_id WHERE gm.group_id = '${gid}'`)
    check('groups: three members, all active, nobody twice',
      members.length === 3 && members.every((m) => m.status === 'active') && new Set(members.map((m) => m.email)).size === 3,
      JSON.stringify(members))

    // A link that does not exist says so.
    const eve = await person(browser)
    await nav(eve, '/groups/join/does-not-exist')
    await sees(eve, en.join.missing)
    check('join page: an unknown link says it no longer works', true)
  } finally {
    await browser.close()
  }
}

main()
  .catch((e) => { failed++; console.log(`FAIL  ${e.message}`) })
  .finally(() => {
    for (const p of children) p.kill('SIGTERM')
    rmSync(state, { recursive: true, force: true })
    console.log(failed ? `\n${failed} failed` : '\nall passed')
    process.exit(failed ? 1 : 0)
  })
