/**
 * Public write endpoints: funnel events, view counts, results, feedback.
 *
 * # Spec: docs/architecture/backend.md
 *
 * Each one mirrors its api/main.py or api/blog.py counterpart, including
 * the parts that look incidental and are not: the automated-client filter
 * that keeps Lighthouse out of the visitor count, the ten-minute
 * idempotency window on results, the Full Moon entitlement gate.
 */

import { bearerFrom, verifyAccessToken } from './jwt.js'
import { ensureProfile, httpError, jsonBody, now, uuid } from './db.js'

// api/blog.py: _EVENT_NAMES, plus test_progress, which the FastAPI never had.
// test_progress carries the milestone in `slug` as a bare percentage
// ('10'..'90'): it is the only free text column on `events`, one number does
// not earn a D1 migration, and no other event name uses slug for anything but
// an article. See src/hooks/useTrackTestStart.js.
// witness_cta is the "take your own test" click on the Witness thank-you
// screen (plan step tg11). Its own name, not a cta_click: cta_click means an
// instrument card clicked from an article, and the witness-to-taker loop has
// to be countable without a path filter.
// save_result_cta is the "save this result" click on a results page (plan
// step tg13, the anonymous-to-account bridge). Also its own name: whether
// the offer of an account convinces anyone is the number the step watches.
// witness_invite_cta is the Full Moon nudge click on a solo finisher's
// results page (the how-others-see-you card). The front end of the witness
// funnel, where witness_cta is its back end; the day-15 review found the
// funnel had no entry lever at all.
// share_click is the share button on a results page (slug 'result') or the
// send-the-comparison-back button (slug 'compare'); share_cta is the test
// button on the /share landing. Together they say whether a result brings a
// second person, which nothing measured before 2026-12-15.
// team_cta is the team-doorway click on a results page toward /groups.
const EVENT_NAMES = new Set(['article_view', 'cta_click', 'test_start', 'test_progress', 'page_view', 'witness_cta', 'save_result_cta', 'witness_invite_cta', 'share_click', 'share_cta', 'team_cta'])

// api/blog.py: _AUTOMATED_UA. Every entry is a self-identifying token; a bare
// "bot" is deliberately absent because it matches the CUBOT phone brand.
const AUTOMATED_UA = [
  'chrome-lighthouse', 'pagespeed', 'headless',
  'crawler', 'spider', 'slurp',
  'googlebot', 'bingbot', 'duckduckbot', 'yandexbot', 'baiduspider',
  'applebot', 'facebookexternalhit', 'twitterbot', 'linkedinbot',
  'slackbot', 'telegrambot', 'discordbot', 'whatsapp', 'petalbot',
  'google-notebooklm', 'gptbot', 'oai-searchbot', 'chatgpt-user',
  // 'claude/' is the desktop app's in-app browser, which is an agent
  // session and not a visitor: without it, every time the site is driven
  // from one it books a page view, a test start and a drop-off the daily
  // brief then asks somebody to go and investigate.
  'claudebot', 'claude-web', 'claude/', 'anthropic-ai', 'perplexitybot', 'ccbot',
  'amazonbot', 'bytespider', 'meta-externalagent',
  'semrushbot', 'ahrefsbot', 'mj12bot', 'dotbot', 'screaming frog',
  'curl/', 'wget', 'python-requests', 'go-http-client', 'httpx', 'axios',
]

/**
 * Networks that rent servers, not home or mobile connections. A renderer
 * with an ordinary browser user agent names itself nowhere, and the
 * client-side wait for a sign of a person (whenEngaged in src/lib/api.js)
 * lets through anything that scrolls or simply stays fifteen seconds: over
 * the 16 days to 2026-12-03, 631 of 672 article readers saw one page and
 * left, arriving at the same rate at every hour of the day (146 between
 * 00:00 and 04:00 UTC, 134 between 12:00 and 16:00), against roughly 140
 * Search Console clicks in the same days. Of the 41 who opened a second
 * page, 10 started a test. People do not read from a cloud region.
 *
 * Cloudflare, Akamai and Fastly are deliberately absent: iCloud Private
 * Relay exits through them, and those are real Safari readers.
 *
 * ponytail: a fixed list of the large hosts, chosen without seeing which
 * networks the single-page readers come from (nothing stores it). Events
 * carry their network since 2026-12-04 (networkOf below, schema 008), and
 * the first two days showed the rest of the one-page readers to be a long
 * tail of home carriers, one visitor each: people, who read and leave.
 */
const HOSTING_ASN = new Set([
  16509, 14618,   // Amazon
  396982,         // Google Cloud
  8075,           // Microsoft Azure
  16276,          // OVH
  24940,          // Hetzner
  14061,          // DigitalOcean
  63949,          // Linode
  20473,          // Vultr
  45102, 37963,   // Alibaba
  132203, 45090,  // Tencent
  136907,         // Huawei Cloud
  31898,          // Oracle
  51167,          // Contabo
  60781, 28753,   // Leaseweb
  12876,          // Scaleway
  // Not a host, but the one network the stored column singled out: in the
  // two days to 2026-12-06 it was 27 of 71 visitors, each a fresh anon_id
  // loading one Catalan, Danish or French article from Henan and nothing
  // else. Real readers on this carrier are lost with it.
  4837,           // China Unicom backbone
  // On 2026-12-12 four anon_ids here posted 170 events in a day, 23 of the
  // week's 35 test starts, and finished none.
  24651,          // SIA GEEDO
])

export function isAutomated(request) {
  const ua = (request.headers.get('user-agent') || '').toLowerCase()
  return AUTOMATED_UA.some((t) => ua.includes(t)) || HOSTING_ASN.has(Number(request.cf?.asn))
}

/**
 * The network a request came from, "<AS number> <organisation>", or null
 * outside Cloudflare (tests, local dev). Stored with each event so the
 * hosting list above can grow from what the one-page readers actually use.
 */
export function networkOf(request) {
  const { asn, asOrganization } = request.cf ?? {}
  return asn ? `${asn} ${asOrganization ?? ''}`.trim().slice(0, 120) : null
}

/** The bearer's payload when present and valid, else null. Never throws. */
export async function optionalUser(env, request) {
  const tok = bearerFrom(request)
  return tok ? verifyAccessToken(env.JWT_SECRET, tok) : null
}

/** POST /events — one first-party funnel event, anonymous by design. */
export async function recordEvent(env, request) {
  const body = await jsonBody(request)
  if (!body || typeof body.name !== 'string') return httpError(422, 'Invalid body')
  if (!EVENT_NAMES.has(body.name)) return httpError(400, 'Unknown event name')
  if (isAutomated(request)) return Response.json({ ok: true, stored: false })
  await env.DB.prepare(
    `INSERT INTO events (id, name, slug, instrument, lang, path, anon_id, created_at, network)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(uuid(), body.name, body.slug ?? null, body.instrument ?? null, body.lang ?? null,
         body.path ?? null, body.anon_id ?? null, now(), networkOf(request)).run()
  return Response.json({ ok: true, stored: true })
}

/** POST /blog/<slug>/view — bump the reader counter, silent on unknown slug. */
export async function incrementView(env, request, slug) {
  if (!isAutomated(request)) {
    await env.DB.prepare(`UPDATE blog_posts SET view_count = view_count + 1 WHERE slug = ?`)
      .bind(slug).run()
  }
  return Response.json({ ok: true })
}

const INSTRUMENTS = new Set(['newMoon', 'firstQuarter', 'fullMoon'])
const LANGS = new Set(['en', 'ca', 'es', 'fr', 'de', 'da'])
const DOMAINS = ['presence', 'bond', 'discipline', 'depth', 'vision']

/**
 * Validate a result body the way LogResultBody does: known instrument,
 * known language, and scores inside the instrument's own range
 * (New Moon is a 1..7 scale, the other two are 1..5). Returns an error
 * string or null.
 */
export function validateResult(b) {
  if (!b || !INSTRUMENTS.has(b.instrument)) return 'instrument'
  if (b.language != null && !LANGS.has(b.language)) return 'language'
  const hi = b.instrument === 'newMoon' ? 7 : 5
  for (const d of DOMAINS) {
    const v = b[d]
    if (v == null) continue
    if (typeof v !== 'number' || Number.isNaN(v) || v < 1 || v > hi) return d
  }
  if (b.facets != null && (typeof b.facets !== 'object' || Array.isArray(b.facets))) return 'facets'
  // A version is a small positive integer or nothing. Nothing is not an error:
  // a visitor on a bundle older than versioning cannot send one, and a row with
  // no version is still a real answer. See docs/policies/dataset-versions.md.
  if (b.instrument_version != null && (!Number.isInteger(b.instrument_version) || b.instrument_version < 1)) return 'instrument_version'
  return null
}

/** POST /results — log an instrument completion, anonymous or signed in. */
export async function logResult(env, request) {
  const body = await jsonBody(request)
  const bad = validateResult(body)
  if (bad) return httpError(422, `Invalid ${bad}`)

  const user = await optionalUser(env, request)
  const userId = user?.sub ?? null
  const db = env.DB

  if (userId) await ensureProfile(db, userId, user.email)

  // Full Moon persistence is premium-only (ADR 0018); beta accounts keep it.
  if (body.instrument === 'fullMoon') {
    const p = userId
      ? await db.prepare(`SELECT premium, is_beta FROM profiles WHERE id = ?`).bind(userId).first()
      : null
    if (!p || !(p.premium || p.is_beta)) return httpError(403, 'Forbidden')
  }

  // Idempotency: same identity, same instrument, same five scores inside ten
  // minutes is a resubmission (double click, reload), not a retest.
  if (userId || body.anon_id) {
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString().replace('Z', '+00:00')
    const dup = await db.prepare(
      `SELECT id FROM results
        WHERE instrument = ?1
          AND user_id IS ?2 AND anon_id IS ?3
          AND presence IS ?4 AND bond IS ?5 AND discipline IS ?6 AND depth IS ?7 AND vision IS ?8
          AND created_at > ?9
        ORDER BY created_at DESC LIMIT 1`
    ).bind(body.instrument, userId, body.anon_id ?? null,
           body.presence ?? null, body.bond ?? null, body.discipline ?? null,
           body.depth ?? null, body.vision ?? null, cutoff).first()
    if (dup) return Response.json({ id: dup.id, duplicate: true })
  }

  const id = uuid()
  await db.prepare(
    `INSERT INTO results (id, created_at, instrument, language, presence, bond, discipline, depth,
                          vision, facets, user_id, anon_id, utm_source, utm_medium, utm_campaign, referrer,
                          instrument_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, now(), body.instrument, body.language ?? null,
         body.presence ?? null, body.bond ?? null, body.discipline ?? null, body.depth ?? null,
         body.vision ?? null, body.facets == null ? null : JSON.stringify(body.facets),
         userId, body.anon_id ?? null, body.utm_source ?? null, body.utm_medium ?? null,
         body.utm_campaign ?? null, body.referrer ?? null,
         body.instrument_version ?? null).run()
  return Response.json({ id })
}

/** POST /translation-feedback — a reader's suggested correction. */
export async function translationFeedback(env, request) {
  const body = await jsonBody(request)
  if (!body || typeof body.language !== 'string' || typeof body.suggestion !== 'string') {
    return httpError(422, 'Invalid body')
  }
  const suggestion = body.suggestion.trim().slice(0, 4000)
  if (!suggestion) return httpError(400, 'suggestion is required')
  const user = await optionalUser(env, request)
  await env.DB.prepare(
    `INSERT INTO translation_feedback
       (id, created_at, language, instrument, context, suggestion, item_id, item_text, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(uuid(), now(), body.language.slice(0, 12), body.instrument ?? null,
         (body.context || '').slice(0, 300), suggestion,
         Number.isInteger(body.itemId) ? body.itemId : null,
         (body.itemText || '').slice(0, 500) || null, user?.sub ?? null).run()
  return Response.json({ ok: true })
}

/** POST /results/<id>/accuracy — write-once 1..5, anonymous by design. */
export async function rateAccuracy(env, request, resultId) {
  const body = await jsonBody(request)
  const rating = body?.rating
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return httpError(400, 'rating must be between 1 and 5')
  const r = await env.DB.prepare(
    `UPDATE results SET accuracy_rating = ?, accuracy_rated_at = ? WHERE id = ? AND accuracy_rating IS NULL`
  ).bind(rating, now(), resultId).run()
  if (!r.meta?.changes) return httpError(409, 'Already rated')
  return Response.json({ ok: true })
}
