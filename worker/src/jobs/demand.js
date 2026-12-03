/**
 * What people search for that the site does not win yet, per language.
 *
 * # Spec: docs/architecture/seo-pipeline.md
 *
 * The content wave starts from a page and asks how to repair it. This
 * starts from the query. Search Console already says which words people
 * typed when the site was shown and lost: shown past the first screen, or
 * shown on it and not clicked. Those are the only demand figures the
 * project holds first-hand, and until 2026-12-03 nothing read them by
 * language: Danish had 2,100 impressions in ninety days at an average
 * position of 12.4, with "big five test dansk" at 35 and no page written
 * to answer it.
 *
 * Runs weekly on the Sunday 03:00 trigger and files one issue on the
 * routine's queue ("Cèrcol demand - <date>"). The routine decides, query
 * by query, whether an existing article should be rewritten toward it or
 * whether nothing on the site answers it and a new one should be drafted.
 * That judgement needs reading the article, which this job cannot do.
 *
 * ponytail: no memory of what was already worked. A
 * query the routine has answered drops out on its own once the page
 * ranks; if the same lines return week after week unanswered, give this a
 * ledger like the wave's.
 */

import { query as bq } from '../bigquery.js'

export const LANGS = ['en', 'ca', 'es', 'fr', 'de', 'da']
// Impressions in 28 days below which a query is one or two people.
export const MIN_IMPRESSIONS = 10
// Past this average position the page is off the first screen.
export const LOSING_POSITION = 8
export const PER_LANG = 12

/**
 * The opportunities worth a line, best first inside each language.
 *
 * A query the site is clicked for from the first screen is already won
 * and is left out; everything else with enough impressions is kept.
 *
 * @param {Array<{lang, query, impressions, clicks, pos, url}>} rows
 * @returns {Object<string, Array>} lang to rows
 */
export function opportunities(rows, { minImpressions = MIN_IMPRESSIONS, losing = LOSING_POSITION, perLang = PER_LANG } = {}) {
  const out = {}
  for (const r of rows || []) {
    const impressions = Number(r.impressions) || 0, clicks = Number(r.clicks) || 0
    const pos = r.pos == null ? null : Math.round(Number(r.pos) * 10) / 10
    if (!r.query || impressions < minImpressions) continue
    if (clicks > 0 && pos != null && pos <= losing) continue
    ;(out[r.lang] ||= []).push({ lang: r.lang, query: r.query, impressions, clicks, pos, url: r.url })
  }
  for (const lang of Object.keys(out)) out[lang] = out[lang].sort((a, b) => b.impressions - a.impressions).slice(0, perLang)
  return out
}

/**
 * Bing's keyword research, for the words the site is not shown for at all.
 *
 * Search Console only knows queries the site already appears for. Bing
 * Webmaster's GetRelatedKeywords returns, for a seed and a market, the
 * searches around it with their impressions on Bing: a real volume, for a
 * smaller engine, and the only free one that reaches past the site's own
 * footprint. Two seeds per language: the head term a person looking for a
 * test types, and the language's best unanswered query.
 *
 * ponytail: written from the .NET reference alone (method, parameter names
 * and the Keyword fields are documented; the market codes and the date
 * format a GET takes are not), with no key at hand to try it. Every call
 * fails soft and the issue prints what Bing answered, so a wrong format
 * shows up as one line on Sunday instead of as a missing issue.
 */
export const MARKET = {
  en: { country: 'us', language: 'en-US', seed: 'personality test' },
  ca: { country: 'es', language: 'ca-ES', seed: 'test de personalitat' },
  es: { country: 'es', language: 'es-ES', seed: 'test de personalidad' },
  fr: { country: 'fr', language: 'fr-FR', seed: 'test de personnalité' },
  de: { country: 'de', language: 'de-DE', seed: 'persönlichkeitstest' },
  da: { country: 'dk', language: 'da-DK', seed: 'personlighedstest' },
}
export const BING_PER_SEED = 8

/** Bing's {d: [{Query, Impressions, BroadImpressions}]} to rows, biggest first. */
export function parseKeywords(payload, limit = BING_PER_SEED) {
  return (payload?.d || [])
    .map((k) => ({ query: String(k.Query || '').trim(), impressions: Number(k.Impressions ?? k.BroadImpressions ?? 0) || 0 }))
    .filter((k) => k.query)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, limit)
}

async function bingRelated(env, byLang, now = Date.now()) {
  const key = env.BING_WMT_API_KEY
  if (!key) return { note: 'Bing keyword research skipped: no BING_WMT_API_KEY.' }
  const day = (t) => new Date(t).toISOString().slice(0, 10)
  const out = {}
  const errors = []
  for (const lang of LANGS) {
    const m = MARKET[lang]
    const seeds = [...new Set([m.seed, byLang[lang]?.[0]?.query].filter(Boolean))]
    for (const seed of seeds) {
      const url = `https://ssl.bing.com/webmaster/api.svc/json/GetRelatedKeywords?q=${encodeURIComponent(seed)}&country=${m.country}&language=${m.language}&startDate=${day(now - 90 * 86400e3)}&endDate=${day(now)}&apikey=${encodeURIComponent(key)}`
      try {
        const res = await fetch(url)
        if (!res.ok) { errors.push(`${lang} "${seed}": HTTP ${res.status} ${(await res.text()).slice(0, 120)}`); continue }
        const rows = parseKeywords(await res.json())
        if (rows.length) (out[lang] ||= []).push({ seed, rows })
      } catch (e) { errors.push(`${lang} "${seed}": ${e.message}`) }
    }
  }
  return { byLang: out, errors }
}

/** The Bing block of one language, as markdown lines. */
export function bingSection(lang, bing) {
  const sets = bing?.byLang?.[lang]
  if (!sets?.length) return []
  const out = [`Around it on Bing (${MARKET[lang].country}, impressions over 90 days; a smaller engine, so read the order, not the size):`, '']
  for (const { seed, rows } of sets) out.push(`- \`${seed}\` → ${rows.map((r) => `${r.query} (${r.impressions})`).join(', ')}`)
  out.push('')
  return out
}

const NAME = { en: 'English', ca: 'Catalan', es: 'Spanish', fr: 'French', de: 'German', da: 'Danish' }

/** The issue body, as markdown. Empty string when there is nothing to say. */
export function demandBody(byLang, dayIso, bing = null) {
  const langs = LANGS.filter((l) => byLang[l]?.length || bing?.byLang?.[l]?.length)
  if (!langs.length) return ''
  const out = [
    `Search Console, 28 days to ${dayIso}: queries the site was shown for and did not win (past position ${LOSING_POSITION}, or shown and never clicked), by the language of the page Google showed.`,
    '',
    'For each line: read the page it landed on. If that page is about the query, rewrite it toward the query. If nothing on the site answers the query, it is a candidate for a new article in that language. Tick a line when it is handled and say how.',
    '',
  ]
  for (const lang of langs) {
    out.push(`## ${NAME[lang]} (${lang})`, '')
    for (const r of byLang[lang] || []) {
      const path = String(r.url || '').replace(/^https?:\/\/[^/]+/, '')
      out.push(`- [ ] \`${r.query}\`: ${r.impressions} impr, ${r.clicks} clicks, pos ${r.pos ?? 'unknown'}, shown on ${path || 'unknown'}`)
    }
    out.push('', ...bingSection(lang, bing))
  }
  if (bing?.note) out.push(bing.note, '')
  if (bing?.errors?.length) out.push('Bing keyword research failed for:', '', ...bing.errors.map((e) => `- ${e}`), '')
  return out.join('\n')
}

export async function runDemand(env, { send = true } = {}) {
  const pj = env.BIGQUERY_PROJECT || 'cercol', gsc = env.BIGQUERY_DATASET_GSC || 'searchconsole'
  const gt = `\`${pj}.${gsc}.searchdata_url_impression\``
  // The language is the page's, read from its path. One row per language
  // and query, with the page that took most of that query's impressions.
  const rows = await bq(env, `WITH q AS (
      SELECT IFNULL(REGEXP_EXTRACT(url, r'^https?://[^/]+/(ca|es|fr|de|da)/'), 'en') AS lang, query, url,
        SUM(impressions) AS i, SUM(clicks) AS c, SUM(sum_position) AS sp
      FROM ${gt}
      WHERE data_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 28 DAY) AND query IS NOT NULL
      GROUP BY lang, query, url)
    SELECT lang, query, SUM(i) AS impressions, SUM(c) AS clicks, SAFE_DIVIDE(SUM(sp), SUM(i)) AS pos,
      ARRAY_AGG(url ORDER BY i DESC LIMIT 1)[OFFSET(0)] AS url
    FROM q GROUP BY lang, query HAVING SUM(i) >= ${MIN_IMPRESSIONS}
    ORDER BY impressions DESC LIMIT 600`)
  const byLang = opportunities(rows)
  const dayIso = new Date().toISOString().slice(0, 10)
  // Not on a dry run: twelve requests to a third party for a body nobody files.
  const bing = send ? await bingRelated(env, byLang) : null
  const body = demandBody(byLang, dayIso, bing)
  const lines = Object.values(byLang).reduce((n, a) => n + a.length, 0)
  if (!send || !body || !env.GITHUB_TOKEN) return { lines, filed: null, byLang }
  const repo = env.GITHUB_REPO || 'Cercol/cercol'
  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'cercol-api', 'content-type': 'application/json' },
    body: JSON.stringify({ title: `Cèrcol demand — ${dayIso}: ${lines} queries`, body }),
  })
  if (!res.ok) throw new Error(`github ${res.status}`)
  return { lines, filed: (await res.json()).number }
}
