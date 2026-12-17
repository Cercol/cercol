/**
 * scripts/generate-sitemap.mjs
 *
 * Generates public/sitemap.xml from live API data.
 * Run after `vite build` and before prerendering.
 *
 * Usage: node scripts/generate-sitemap.mjs
 */

import { writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(__dirname, '../public/sitemap.xml')
const BASE = 'https://cercol.team'
const LANGS = ['en', 'ca', 'es', 'fr', 'de', 'da']

const STATIC_PAGES = [
  { path: '/',          priority: '1.0', changefreq: 'weekly' },
  { path: '/about',     priority: '0.8', changefreq: 'monthly' },
  { path: '/instruments',priority:'0.8', changefreq: 'monthly' },
  { path: '/roles',     priority: '0.8', changefreq: 'monthly' },
  { path: '/science',   priority: '0.9', changefreq: 'monthly' },
  { path: '/faq',       priority: '0.7', changefreq: 'monthly' },
  { path: '/privacy',   priority: '0.4', changefreq: 'yearly' },
  { path: '/for-organizations', priority: '0.6', changefreq: 'monthly' },
  { path: '/for-facilitators',  priority: '0.6', changefreq: 'monthly' },
  // The two public instrument pages are the conversion destination, so they
  // carry the highest priority after the home, in every language since
  // 2026-12-03. /full-moon is not listed: it redirects an anonymous visitor
  // to /auth. Keep this list in step with STATIC_ROUTES in prerender.mjs.
  { path: '/new-moon',      priority: '0.9', changefreq: 'monthly' },
  { path: '/first-quarter', priority: '0.9', changefreq: 'monthly' },
]

// Trailing slash required: GitHub Pages serves <path>/index.html and
// 301-redirects any URL without a trailing slash. Sitemap entries pointing
// at the redirected URL show up as "Discovered: not indexed" in Search
// Console, so every <loc> and every hreflang href must end with `/`.
function withTrailingSlash(path) {
  if (!path) return '/'
  return path.endsWith('/') ? path : `${path}/`
}

function langUrl(path, lang) {
  const p = withTrailingSlash(path)
  // Every page (top-level and blog) is now a real per-locale path; English
  // is unprefixed. No more ?lang= in the sitemap.
  return lang === 'en' ? `${BASE}${p}` : `${BASE}/${lang}${p}`
}

function hreflangAlts(path, langs = LANGS) {
  const p = withTrailingSlash(path)
  return langs.map(l =>
    `    <xhtml:link rel="alternate" hreflang="${l}" href="${langUrl(p, l)}"/>`
  ).join('\n') +
  `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE}${p}"/>`
}

function urlEntry(path, { priority, changefreq, lastmod, loc, langs }) {
  const p = withTrailingSlash(path)
  const locUrl = loc || `${BASE}${p}`
  const lm = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''
  const altBlock = `\n${hreflangAlts(p, langs)}`
  return `  <url>
    <loc>${locUrl}</loc>${lm}
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>${altBlock}
  </url>`
}

async function fetchPosts() {
  // Network failure degrades to [] (the URL-set invariant check downstream
  // catches the resulting shrink, so a shrunken sitemap is never committed).
  let posts
  try {
    const res = await fetch(`${BASE.replace('cercol.team', 'api.cercol.team')}/blog`)
    posts = await res.json()
  } catch (e) {
    console.warn('[sitemap] could not fetch posts:', e.message)
    return []
  }
  if (!Array.isArray(posts)) return []
  // Honest lastmod from the real publish date when present; omitted when null.
  // No build-date stamping, no invented dates.
  return posts.map(p => ({
    slug: p.slug,
    lastmod: p.publishedAt ? String(p.publishedAt).slice(0, 10) : undefined,
    // Only the languages a post actually has get a <loc> and an alternate.
    // A language with no text serves the English fallback and canonicals to
    // the English page (BlogArticlePage), so advertising it would invite
    // Google to crawl a duplicate. Posts have been partial since 2026-12-13.
    languages: Array.isArray(p.languages) && p.languages.length
      ? LANGS.filter(l => p.languages.includes(l))
      : LANGS,
  }))
}

async function main() {
  const posts = await fetchPosts()
  // Deterministic emit order: sort by slug so a no-op build yields a no-op diff.
  // (The API returns published_at DESC with no tiebreak, which is unstable
  // across builds for bulk-seeded same-timestamp articles.) Order is SEO-irrelevant.
  posts.sort((a, b) => a.slug.localeCompare(b.slug))
  console.log(`[sitemap] ${posts.length} articles fetched`)

  const parts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`,
    `        xmlns:xhtml="http://www.w3.org/1999/xhtml">`,
    '',
    '  <!-- Static pages -->',
  ]

  // One <loc> per language for every top-level page (path-based), so Google
  // can index the national homes directly, not only as alternates of EN.
  for (const { path, priority, changefreq } of STATIC_PAGES) {
    for (const lang of LANGS) {
      parts.push(urlEntry(path, { priority, changefreq, loc: langUrl(path, lang) }))
    }
  }

  parts.push('', '  <!-- Blog index (one entry per language) -->')
  for (const lang of LANGS) {
    parts.push(urlEntry('/blog', { priority: '0.8', changefreq: 'weekly', loc: langUrl('/blog', lang) }))
  }

  // ── Blog post URLs re-enabled 2026-05-16 ────────────────────────────────────
  // scripts/prerender.mjs generates a static dist/blog/<slug>/index.html and
  // a dist/<lang>/blog/<slug>/index.html for every slug and language, so all
  // 648 pages are served with HTTP 200.
  //
  // Until 2026-08-21 only the English <loc> was emitted, on the assumption,
  // written into this file, that "the hreflang alternates already point
  // Google at every localized article path". They do not. The URL Inspection
  // API answered "URL is unknown to Google" for three of the five worst
  // language gaps the seo-languages job found, including pages that are 200,
  // self-canonical, in real German and carrying a full body. An alternate is
  // a hint about a page Google has already found; it is not a submission.
  //
  // One <loc> per language, like the top-level pages above.
  let postEntries = 0
  if (posts.length > 0) {
    parts.push('', '  <!-- Blog articles, one entry per existing language version -->')
    for (const { slug, lastmod, languages } of posts) {
      for (const lang of languages) {
        parts.push(urlEntry(`/blog/${slug}`, { priority: '0.7', changefreq: 'monthly', lastmod, loc: langUrl(`/blog/${slug}`, lang), langs: languages }))
        postEntries++
      }
    }
  }

  parts.push('', '</urlset>', '')

  const total = (STATIC_PAGES.length + 1) * LANGS.length + postEntries
  writeFileSync(OUT, parts.join('\n'), 'utf8')
  console.log(`[sitemap] written to ${OUT} — ${total} entries`)
}

main().catch(err => {
  console.error('[sitemap] fatal:', err)
  process.exit(1)
})
