/**
 * BlogArticlePage — dynamic article page at /blog/:slug.
 * Fetches article by slug from the API, renders markdown content.
 * Language-aware: shows current locale content, falling back to English.
 * Features: cover banner, ToC, related articles, reading time, custom marked renderer.
 */
import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { marked } from 'marked'
import { getBlogPost, getBlogPosts, trackBlogView, trackEvent } from '../../lib/api'
import { normalizeUnsplashUrl } from '../../utils/unsplash'
import BlogTestCTA from '../../components/BlogTestCTA'
import { LOCALIZED_PATHS } from '../../lib/navigation'
import { DisplayHeading } from '../../components/ui'
import { BRAND_BLUE_GRADIENT } from '../../design/gradients'
import { buildFaqSchema } from '../../utils/faq-schema'
import { withScoresOffer } from '../../lib/scoresOffer'

// Configure marked with custom renderers once at module load time
marked.use({
  gfm: true,
  breaks: true,
  renderer: {
    // Wrap tables in a scrollable container for responsive overflow
    table(token) {
      // Build header cells
      const headerCells = token.header
        .map(cell => {
          const align = cell.align ? ` align="${cell.align}"` : ''
          const text = this.parser.parseInline(cell.tokens)
          return `<th${align}>${text}</th>`
        })
        .join('')
      const headerRow = `<tr>${headerCells}</tr>`

      // Build body rows
      const bodyRows = token.rows
        .map(row => {
          const cells = row
            .map(cell => {
              const align = cell.align ? ` align="${cell.align}"` : ''
              const text = this.parser.parseInline(cell.tokens)
              return `<td${align}>${text}</td>`
            })
            .join('')
          return `<tr>${cells}</tr>`
        })
        .join('')

      return `<div class="table-wrapper"><table><thead>${headerRow}</thead><tbody>${bodyRows}</tbody></table></div>`
    },

    // Add id attributes to headings so ToC anchor links work
    heading(token) {
      const text = this.parser.parseInline(token.tokens)
      const id = text
        .toLowerCase()
        .replace(/<[^>]+>/g, '') // strip any inner HTML tags
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/^-|-$/g, '')
      return `<h${token.depth} id="${id}">${text}</h${token.depth}>\n`
    },

    // Append a trailing slash to internal blog article links so the body
    // points at the canonical URL. GitHub Pages 301-redirects /blog/<slug>
    // to /blog/<slug>/, and Search Console was seeing both forms because the
    // markdown bodies linked the non-slash variant. Matches /blog/<slug> and
    // /<lang>/blog/<slug>; anchors, external links and non-article internal
    // links are left untouched.
    link(token) {
      const text = this.parser.parseInline(token.tokens)
      const title = token.title ? ` title="${token.title}"` : ''
      let href = token.href
      if (/^\/(?:[a-z]{2}\/)?blog\/[a-z0-9-]+$/.test(href)) {
        href = `${href}/`
      }
      return `<a href="${href}"${title}>${text}</a>`
    },
  },
})

/** Translations for the "only available in English" notice. */
const ONLY_ENGLISH_NOTICE = {
  en: '',
  ca: 'Aquest article només està disponible en anglès.',
  es: 'Este artículo solo está disponible en inglés.',
  fr: "Cet article n'est disponible qu'en anglais.",
  de: 'Dieser Artikel ist nur auf Englisch verfügbar.',
  da: 'Denne artikel er kun tilgængelig på engelsk.',
}

/** Translations for "Related articles" section heading. */
const RELATED_LABEL = {
  en: 'Related articles',
  ca: 'Articles relacionats',
  es: 'Artículos relacionados',
  fr: 'Articles liés',
  de: 'Verwandte Artikel',
  da: 'Relaterede artikler',
}

/** Translations for "Back to blog" breadcrumb. */
const BACK_LABEL = {
  en: '← Back to blog',
  ca: '← Tornar al blog',
  es: '← Volver al blog',
  fr: '← Retour au blog',
  de: '← Zurück zum Blog',
  da: '← Tilbage til blog',
}

/** Translations for "Contents" ToC toggle (mobile). */
const CONTENTS_LABEL = {
  en: 'Contents',
  ca: 'Contingut',
  es: 'Contenido',
  fr: 'Sommaire',
  de: 'Inhalt',
  da: 'Indhold',
}

function formatDate(iso, lang) {
  if (!iso) return ''
  const d = new Date(iso)
  const locale = lang === 'ca' ? 'ca-ES'
    : lang === 'es' ? 'es-ES'
    : lang === 'fr' ? 'fr-FR'
    : lang === 'de' ? 'de-DE'
    : lang === 'da' ? 'da-DK'
    : 'en-GB'
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}

/** Estimate reading time from a markdown string (~200 words/min). */
function readingTimeMins(text) {
  if (!text) return null
  const wordCount = text.trim().split(/\s+/).length
  return Math.max(1, Math.ceil(wordCount / 200))
}

/**
 * Read window.__ARTICLE__ if its slug matches the requested one.
 * Exposed for unit testing (see __tests__/getPrerenderedArticle.test.js).
 *
 * Returns the article object or null. Tolerates SSR (no window),
 * absent global, and slug mismatch (client-side navigation between
 * two prerendered articles).
 */
export function getPrerenderedArticle(slug, win = typeof window !== 'undefined' ? window : undefined) {
  if (!win) return null
  const a = win.__ARTICLE__
  if (a && a.slug === slug) return a
  return null
}

/**
 * Rewrite internal /blog/<slug> links in rendered HTML to the active
 * locale, but ONLY when the target article actually has content in that
 * locale. Otherwise the English URL is kept so the reader lands on real
 * content (English fallback) instead of a localized URL that renders the
 * English body under a misleading path.
 *
 * `articles` is window.__BLOG_ARTICLES__ (each entry carries a
 * `languages` array from the API list endpoint). English needs no
 * rewrite because the body already emits /blog/<slug>. External links are
 * left untouched.
 *
 * Links to the other pages that exist per language (LOCALIZED_PATHS: the
 * home, /instruments, /science, /roles, the two test pages, ...) get the
 * prefix too, in the root-relative and the absolute cercol.team form the
 * bodies both use. Until 2026-12-03 only article links were rewritten, so
 * a translated article sent its reader to the English /instruments,
 * /science and /first-quarter from inside its own prose, and gave the
 * localized pages no internal link from the 540 translated articles.
 *
 * Exported for unit testing (see __tests__/localizeBlogLinks.test.js).
 */
export function localizeBlogLinks(html, lang, articles) {
  if (!html || lang === 'en') return html
  const langsBySlug = new Map()
  if (Array.isArray(articles)) {
    for (const a of articles) {
      if (a && a.slug) {
        langsBySlug.set(a.slug, Array.isArray(a.languages) ? a.languages : [])
      }
    }
  }
  return html.replace(/href="\/blog\/([a-z0-9-]+)\/?"/g, (match, slug) => {
    const langs = langsBySlug.get(slug)
    if (langs && langs.includes(lang)) {
      return `href="/${lang}/blog/${slug}/"`
    }
    // Keep the English target (locale fallback) but normalize to the
    // canonical trailing-slash form so crawlers only ever see one URL.
    return `href="/blog/${slug}/"`
  }).replace(/href="(https?:\/\/(?:www\.)?cercol\.team)?(\/[a-z-]*(?:\/[a-z-]+)*)?\/?"/g, (match, origin, path) => {
    if (!origin && !path) return match
    const to = (path || '/').replace(/\/$/, '') || '/'
    if (!LOCALIZED_PATHS.includes(to)) return match
    return `href="/${lang}${to === '/' ? '' : to}/"`
  })
}

/**
 * Classify an in-body link as a prose bridge out of the blog, or null.
 *
 * The article bodies hold 116 links to the bare homepage, 75 to
 * /instruments and 7 to a test page (counted in D1 on 2026-08-22), and
 * none of them fired a funnel event: only the BlogTestCTA cards did. So
 * "897 reads gave 6 clicks" counted the cards and was blind to every
 * bridge the authors actually wrote. This classifier is the seeing half
 * of that fix; proseClickHandler below is the firing half.
 *
 * Accepts the forms the bodies actually contain: absolute cercol.team
 * URLs, root-relative paths, and either with a /ca|es|fr|de|da language
 * prefix. Anchors, other-article links and external links return null.
 *
 * Exported for unit testing (see __tests__/proseClickHandler.test.js).
 */
export function proseDestination(href) {
  if (!href) return null
  let path = href
  const abs = href.match(/^https?:\/\/([^/?#]+)([/?#].*)?$/)
  if (abs) {
    if (abs[1] !== 'cercol.team' && abs[1] !== 'www.cercol.team') return null
    path = abs[2] || '/'
  }
  if (!path.startsWith('/')) return null
  path = path.split(/[?#]/)[0]
  path = path.replace(/^\/(?:ca|es|fr|de|da)(?=\/|$)/, '') || '/'
  if (path === '/') return 'home'
  const m = path.match(/^\/(new-moon|first-quarter|full-moon|last-quarter|instruments)\/?$/)
  return m ? m[1] : null
}

/**
 * Delegated click handler for the rendered article body.
 *
 * Fires the existing cta_click funnel event for any in-body link that
 * leads to an instrument page, /instruments or the bare homepage. The
 * destination travels inside `instrument` as 'prose:<destination>'
 * ('prose:home', 'prose:instruments', 'prose:first-quarter', ...):
 * every prose value shares the 'prose:' prefix so one LIKE separates
 * prose clicks from the card ones, and `slug` keeps carrying the
 * article slug, which the daily brief's per-article click count groups
 * by and must keep matching.
 *
 * No preventDefault: navigation proceeds and trackEvent's keepalive
 * lets the POST outlive the page, same as the BlogTestCTA handler.
 */
export function proseClickHandler(slug, lang) {
  return (event) => {
    const link = event.target?.closest?.('a[href]')
    if (!link) return
    const destination = proseDestination(link.getAttribute('href'))
    if (!destination) return
    trackEvent('cta_click', {
      slug,
      lang,
      instrument: `prose:${destination}`,
      path: typeof window !== 'undefined' ? (window.location?.pathname ?? null) : null,
    })
  }
}

/**
 * Order the fallback candidates for the related-articles section.
 *
 * The /blog list arrives newest-first, and slicing its head meant every
 * article whose prose links nothing pointed its three fallback slots at the
 * same newest posts: the head of the list collected inbound links from
 * hundreds of pages while most of the corpus received no link from any
 * article page at all. A page no article links to is the commonest cause of
 * "crawled - currently not indexed" on the translated versions (2026-09-08
 * brief: three four-month-old pages with zero in-prose inbound links).
 *
 * Ring order fixes the in-degree: sort the candidates by slug, same
 * category first, then the rest, and start each group just past the current
 * article's slug, wrapping around. Every article is then linked from its
 * ring neighbours, and the choice is stable across renders and prerenders
 * because it depends only on the current slug and the candidate set.
 */
/**
 * Pick the three related articles for the current one.
 *
 * In-prose linked articles come first, but at most two of them: with all
 * three slots given to prose links, a page whose prose links three or more
 * articles contributed no ring link at all, and as prose cross-links
 * accumulated across the corpus the ring stopped rendering on most pages.
 * On 2026-11-07, 39 of 108 articles received no related-section inbound
 * link from any page, and the pages Search Console reported as "crawled -
 * currently not indexed" were all among them.
 *
 * The ring is computed over every candidate, prose-linked or not, and
 * duplicates are dropped at assembly. Excluding prose-linked articles from
 * the ring (as the previous filter did) broke the in-degree guarantee a
 * second way: an article prose-linked BY its ring predecessor vanished
 * from that predecessor's ring, and if it also lost the two prose slots to
 * newer links it received nothing from the one page built to link it.
 * With the ring intact, every article's category predecessor either shows
 * it as a prose card or as its first ring card, so every article keeps at
 * least one related-section inbound link.
 */
export function relatedPicks(current, candidates, linkedSlugs) {
  const others = candidates.filter(p => p.slug !== current.slug)
  const linked = others.filter(p => linkedSlugs.includes(p.slug))
  const out = []
  for (const p of [...linked.slice(0, 2), ...relatedFallback(current, others)]) {
    if (!out.some(q => q.slug === p.slug)) out.push(p)
    if (out.length === 3) break
  }
  return out
}

export function relatedFallback(current, candidates) {
  const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
  const ring = (list) => {
    const sorted = [...list].sort(bySlug)
    const at = sorted.findIndex(p => p.slug > current.slug)
    return at <= 0 ? sorted : [...sorted.slice(at), ...sorted.slice(0, at)]
  }
  const cat = current.category ?? 'general'
  const same = candidates.filter(p => (p.category ?? 'general') === cat)
  const rest = candidates.filter(p => (p.category ?? 'general') !== cat)
  return [...ring(same), ...ring(rest)]
}

/** Parse ## and ### headings from markdown content for ToC. */
function extractHeadings(markdown) {
  if (!markdown) return []
  const lines = markdown.split('\n')
  const headings = []
  for (const line of lines) {
    const m = line.match(/^(#{2,3})\s+(.+)/)
    if (m) {
      const level = m[1].length
      const text = m[2].trim()
      const id = text
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/^-|-$/g, '')
      headings.push({ level, text, id })
    }
  }
  return headings
}

/** Resolve a localised field with English fallback. */
function localise(field, lang) {
  if (!field) return ''
  if (typeof field === 'string') return field
  return field[lang] || field.en || ''
}

export default function BlogArticlePage() {
  const { slug }   = useParams()
  const navigate   = useNavigate()
  const { t, i18n }   = useTranslation()
  const lang       = i18n.language?.slice(0, 2) || 'en'
  const { pathname } = useLocation()
  const BLOG_LANG_PREFIXES = ['ca', 'es', 'fr', 'de', 'da']
  const urlLang = BLOG_LANG_PREFIXES.find(l => pathname.startsWith(`/${l}/`)) || 'en'

  // Read the article from window.__ARTICLE__ injected by prerender.mjs
  // when the slug matches. This eliminates the API dependency at first
  // paint for prerendered routes, which was the root cause of soft 404s
  // in Search Console: a flaky API call during Googlebot's render
  // surfaced "Could not load article" and that fallback got indexed.
  //
  // The slug-match guard handles the case where the user navigates
  // client-side from one article to another: the previous article's
  // global is stale, so we ignore it and fall through to the fetch.
  const initialPost = getPrerenderedArticle(slug)

  const [post,         setPost]         = useState(initialPost)
  const [loading,      setLoading]      = useState(initialPost === null)
  const [error,        setError]        = useState(null)
  const [relatedPosts, setRelatedPosts] = useState([])
  const [tocOpen,      setTocOpen]      = useState(false)
  const articleRef = useRef(null)
  // One delegated handler for every body container, so the in-prose
  // bridges to the instruments count in the funnel like the cards do.
  const onProseClick = proseClickHandler(slug, urlLang)

  // Sync i18n to URL language
  useEffect(() => {
    if (urlLang !== i18n.language.slice(0, 2)) {
      i18n.changeLanguage(urlLang)
    }
  }, [urlLang])

  // Refresh the article from the API. Skipped when window.__ARTICLE__
  // already provided the content for this slug (direct landing on a
  // prerendered route), so the page never depends on a successful
  // fetch to show its body. A late fetch failure is silent: we keep
  // whatever content is already on screen rather than blanking it
  // out with an error.
  useEffect(() => {
    // Direct landing on a prerendered route: the global already
    // matched the slug. Skip the fetch entirely.
    if (typeof window !== 'undefined' && window.__ARTICLE__?.slug === slug) {
      // Still record the view for analytics.
      trackBlogView(slug).catch(() => {})
      return
    }
    setLoading(true)
    setError(null)
    getBlogPost(slug)
      .then(data => {
        setPost(data)
        trackBlogView(slug).catch(() => {})
      })
      .catch(err => {
        if (err.message?.includes('404')) {
          navigate('/blog', { replace: true })
          return
        }
        // Only surface the error if we have no content to show.
        // If `post` is already populated (e.g. from prior render),
        // the user keeps reading; the failed refresh is invisible.
        setPost(prev => {
          if (prev) return prev
          setError(err.message)
          return null
        })
      })
      .finally(() => setLoading(false))
  }, [slug, navigate])

  // Extract internal /blog/[slug] links from all language versions of the content.
  // This drives the "related articles" section automatically — no manual curation needed.
  function extractLinkedSlugs(content) {
    if (!content) return []
    const all = Object.values(content).join('\n')
    const matches = [...all.matchAll(/\(\/blog\/([a-z0-9-]+)\)/g)]
    return [...new Set(matches.map(m => m[1]))]
  }

  // Fetch related posts: up to two articles explicitly linked from the text,
  // then ring-ordered category neighbours (relatedPicks), so every article
  // in the corpus receives at least one related-section inbound link.
  useEffect(() => {
    if (!post) return
    getBlogPosts()
      .then(data => {
        if (!Array.isArray(data)) return
        const linkedSlugs = extractLinkedSlugs(post.content)
        setRelatedPosts(relatedPicks({ slug, category: post.category }, data, linkedSlugs))
      })
      .catch(() => {})
  }, [slug, post])

  // Set document title, meta tags, hreflang, canonical, and JSON-LD when post loads
  useEffect(() => {
    if (!post) return
    const title = localise(post.title, urlLang) || slug
    const description = localise(post.description, urlLang) || ''
    const prevTitle = document.title
    document.title = `${title} · Cèrcol`

    const BASE = 'https://cercol.team'
    // A translation exists only when the post carries body text for that
    // language (partial-language posts exist since 2026-12-13). A URL whose
    // language has no text serves the English fallback, so it canonicals to
    // the English page and is declared as no language's alternate.
    const allLangs = ['en', 'ca', 'es', 'fr', 'de', 'da']
    const availableLangs = allLangs.filter(
      (l) => l === 'en' || (post.content && typeof post.content === 'object' && post.content[l])
    )
    const hasOwnText = urlLang === 'en' || availableLangs.includes(urlLang)
    // Trailing slash required: GitHub Pages 301-redirects path -> path/, so a
    // canonical without slash would point at a redirected URL.
    const canonicalUrl = hasOwnText && urlLang !== 'en'
      ? `${BASE}/${urlLang}/blog/${slug}/`
      : `${BASE}/blog/${slug}/`
    const addedEls = []

    // Remove inherited canonical + hreflang from the shell so we can
    // replace them per route. Old data-blog markers from a prior
    // article are also cleared.
    document.querySelectorAll('link[rel="alternate"][hreflang], link[rel="canonical"]').forEach(el => el.remove())
    document.querySelectorAll('script[type="application/ld+json"][data-blog]').forEach(el => el.remove())

    // The shell's FAQPage answers questions about the product and belongs to
    // the home page. It was shipping on all 648 article routes, so every
    // article in every language claimed to be the site FAQ. Park it while an
    // article is mounted and put it back on unmount.
    const shellFaq = document.querySelector('script[data-shell-faq]')
    if (shellFaq) shellFaq.remove()

    // Mutate (do not duplicate) the meta description. The shell's
    // index.html ships exactly one <meta name="description"> with the
    // generic site description; we override its content for this
    // article and restore on unmount. This is symmetric with how
    // src/hooks/usePageMeta.js handles the top-level pages and
    // eliminates the "two descriptions per blog page" bug that the
    // earlier appendChild-based code introduced.
    const metaDesc = document.querySelector('meta[name="description"]')
    const prevDesc = metaDesc?.getAttribute('content') ?? null
    // The sentence must be in the page's language, which can lag
    // i18n.language by one render, so resolve it against urlLang directly.
    const metaDescription = withScoresOffer(
      description,
      slug,
      i18n.getFixedT(urlLang)('blog.scoresOffer')
    )
    if (metaDescription && metaDesc) {
      metaDesc.setAttribute('content', metaDescription)
    }

    // Open Graph tags. Earlier code did `meta[attr] = key` which sets a
    // JS property that does not exist on HTMLMetaElement for the
    // 'property' attribute; the elements were shipped without
    // property="og:..." so crawlers saw only the shell's generic OG
    // tags. The fix: mutate the existing OG meta tags via
    // setAttribute, mirroring the description path.
    const ogPairs = [
      ['og:title', title],
      ['og:description', description],
      ['og:url', canonicalUrl],
      ['og:type', 'article'],
      ['og:site_name', 'Cèrcol'],
    ]
    const ogPrev = []  // [{el, attr, prevValue}]
    ogPairs.forEach(([property, value]) => {
      if (!value) return
      const sel = `meta[property="${property}"]`
      const el = document.querySelector(sel)
      if (el) {
        ogPrev.push({ el, prev: el.getAttribute('content') })
        el.setAttribute('content', value)
      }
    })

    // Twitter card mirrors OG. Mutate the title and description.
    const twPairs = [
      ['twitter:title', title],
      ['twitter:description', description],
    ]
    const twPrev = []
    twPairs.forEach(([name, value]) => {
      if (!value) return
      const el = document.querySelector(`meta[name="${name}"]`)
      if (el) {
        twPrev.push({ el, prev: el.getAttribute('content') })
        el.setAttribute('content', value)
      }
    })

    // JSON-LD BlogPosting
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: title,
      description,
      url: canonicalUrl,
      datePublished: post.published_at || post.created_at,
      dateModified: post.updated_at || post.published_at || post.created_at,
      author: { '@type': 'Person', name: post.author || 'Miquel Matoses' },
      publisher: {
        '@type': 'Organization',
        name: 'Cèrcol',
        url: BASE,
      },
      inLanguage: urlLang,
    }
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.dataset.blog = '1'
    script.textContent = JSON.stringify(jsonLd)
    document.head.appendChild(script)
    addedEls.push(script)

    // JSON-LD FAQPage, when the article carries a questions section. SEO.md
    // lists this among the structured data Cercol emits and six articles are
    // written for it, but nothing ever produced it, so those sections earned
    // no rich result in any language.
    const faq = buildFaqSchema(
      post.content?.[urlLang] || post.content?.en || '',
      canonicalUrl,
      urlLang,
    )
    if (faq) {
      const faqScript = document.createElement('script')
      faqScript.type = 'application/ld+json'
      faqScript.dataset.blog = '1'
      faqScript.textContent = JSON.stringify(faq)
      document.head.appendChild(faqScript)
      addedEls.push(faqScript)
    }

    // Hreflang alternates, only for the languages this post actually has.
    availableLangs.forEach(l => {
      const el = document.createElement('link')
      el.rel = 'alternate'
      el.hreflang = l
      el.href = l === 'en' ? `${BASE}/blog/${slug}/` : `${BASE}/${l}/blog/${slug}/`
      document.head.appendChild(el)
      addedEls.push(el)
    })
    const xd = document.createElement('link')
    xd.rel = 'alternate'
    xd.hreflang = 'x-default'
    xd.href = `${BASE}/blog/${slug}/`
    document.head.appendChild(xd)
    addedEls.push(xd)
    const canon = document.createElement('link')
    canon.rel = 'canonical'
    canon.href = canonicalUrl
    document.head.appendChild(canon)
    addedEls.push(canon)

    return () => {
      document.title = prevTitle
      // Restore mutated tags so unrelated routes that re-mount under
      // the SPA do not inherit blog-specific copy.
      if (metaDesc && prevDesc !== null) metaDesc.setAttribute('content', prevDesc)
      ogPrev.forEach(({ el, prev }) => prev !== null && el.setAttribute('content', prev))
      twPrev.forEach(({ el, prev }) => prev !== null && el.setAttribute('content', prev))
      addedEls.forEach(el => el.remove())
      // Put the product FAQ back, so the home page still has it after a
      // visitor navigates away from an article. Appended rather than put back
      // between its old siblings: JSON-LD blocks are order independent, and
      // insertBefore against a remembered sibling throws once that sibling
      // has been removed by one of the other tag rewrites above.
      if (shellFaq) document.head.appendChild(shellFaq)
    }
  }, [post, urlLang, slug])

  if (loading) {
    return (
      <main className="py-12 max-w-3xl">
        <div className="animate-pulse space-y-4">
          <div className="h-3 bg-gray-100 rounded w-40" />
          <div className="h-64 bg-gray-100 rounded-2xl" />
          <div className="h-7 bg-gray-100 rounded w-3/4" />
          <div className="h-3 bg-gray-100 rounded w-32" />
          <div className="h-px bg-gray-100 my-6" />
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="h-3 bg-gray-100 rounded w-full" />
          ))}
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className="py-12 text-center">
        <p className="text-sm text-red-500">{t('blog.articleError')}</p>
      </main>
    )
  }

  if (!post) return null

  const title       = localise(post.title, urlLang)
  const description = localise(post.description, urlLang)
  const rawContent  = post.content ? (post.content[urlLang] || post.content.en || '') : ''
  const showNotice  = urlLang !== 'en' && rawContent === (post.content?.en || '') && !post.content?.[urlLang]
  // Strip a leading `# Title` from the markdown body. The article title is
  // already rendered as the single <h1> in the header below; without this,
  // articles whose markdown opens with `# ...` ship two <h1> tags, which
  // Bing flags as a structural issue. Only the FIRST heading is stripped
  // and only if it sits at the very top (after optional whitespace).
  const bodyContent = rawContent.replace(/^\s*#\s+[^\n]+\n+/, '')
  const rawHtml     = bodyContent ? marked.parse(bodyContent) : ''
  // Language-aware internal-link rewrite. Replaces the previous blind
  // prefix (which sent every link to /<lang>/blog/<slug> even when the
  // target had no version in that language). window.__BLOG_ARTICLES__ is
  // injected by prerender.mjs and persists across SPA navigation.
  const articlesGlobal = typeof window !== 'undefined' ? window.__BLOG_ARTICLES__ : undefined
  const htmlContent = localizeBlogLinks(rawHtml, urlLang, articlesGlobal)
  // Split the body at the first H2 so a slim CTA can bridge readers to the free
  // test right after the intro (above the fold), before the end-of-article CTA.
  // Falls back to no early CTA when the article has no H2.
  const _h2At     = htmlContent.indexOf('<h2')
  const introHtml = _h2At > 0 ? htmlContent.slice(0, _h2At) : ''
  const restHtml  = _h2At > 0 ? htmlContent.slice(_h2At) : htmlContent
  const headings    = extractHeadings(rawContent)
  const estTimeMins = readingTimeMins(rawContent)

  return (
    <main className="py-8">

      {/* Breadcrumb */}
      <div className="mb-6 max-w-3xl">
        <Link
          to={urlLang === 'en' ? '/blog' : `/${urlLang}/blog`}
          className="text-sm font-medium hover:underline"
          style={{ color: 'var(--mm-color-blue)' }}
        >
          {BACK_LABEL[urlLang] || BACK_LABEL.en}
        </Link>
      </div>

      {/* Cover banner */}
      <div
        className="relative w-full rounded-2xl overflow-hidden mb-8 max-w-3xl"
        style={{ height: 'clamp(180px, 28vw, 280px)' }}
      >
        {post.coverUrl ? (
          <>
            <img
              src={normalizeUnsplashUrl(post.coverUrl, { w: 760 })}
              srcSet={[480, 760, 1200]
                .map(w => `${normalizeUnsplashUrl(post.coverUrl, { w })} ${w}w`)
                .join(', ')}
              sizes="(min-width: 768px) 768px, 100vw"
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
              width="760"
              height="428"
              fetchpriority="high"
              loading="eager"
            />
            {/* Gradient overlay for readability */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />
          </>
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: BRAND_BLUE_GRADIENT }}
          />
        )}
      </div>

      {/* Article header */}
      <header className="mb-8 max-w-3xl">
        <DisplayHeading as="h1" className="text-3xl font-bold text-gray-900 mb-3 leading-tight">
          {title}
        </DisplayHeading>
        {description && (
          <p className="text-base text-gray-500 mb-3 leading-relaxed">{description}</p>
        )}
        <p className="text-sm text-gray-400 flex flex-wrap gap-x-2 gap-y-1 items-center">
          {post.author && <span>{post.author}</span>}
          {post.author && post.published_at && <span>·</span>}
          {post.published_at && <span>{formatDate(post.published_at, urlLang)}</span>}
          {estTimeMins && <><span>·</span><span>{t('blog.minRead', { mins: estTimeMins })}</span></>}
          {post.view_count != null && <><span>·</span><span>👁 {post.view_count}</span></>}
        </p>
      </header>

      {/* Language notice */}
      {showNotice && ONLY_ENGLISH_NOTICE[urlLang] && (
        <div
          className="mb-6 px-4 py-3 rounded-xl border text-sm flex gap-3 items-start max-w-3xl"
          style={{
            background: 'var(--mm-color-blue-tint)',
            borderColor: 'var(--mm-color-blue)',
            color: '#1a3a6b',
          }}
        >
          {/* Info icon */}
          <svg
            className="flex-shrink-0 mt-0.5"
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
              clipRule="evenodd"
            />
          </svg>
          <span>{ONLY_ENGLISH_NOTICE[urlLang]}</span>
        </div>
      )}

      {/* Two-column layout: article + ToC sidebar on desktop */}
      <div className="flex gap-10 items-start max-w-5xl">

        {/* Main article content */}
        <div className="min-w-0 flex-1">

          {/* Mobile ToC toggle */}
          {headings.length > 0 && (
            <div className="lg:hidden mb-6">
              <button
                type="button"
                onClick={() => setTocOpen(o => !o)}
                className="w-full flex justify-between items-center px-4 py-3 rounded-xl border text-sm font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <span>{CONTENTS_LABEL[urlLang] || CONTENTS_LABEL.en}</span>
                <span className="text-gray-400">{tocOpen ? '▾' : '▸'}</span>
              </button>
              {tocOpen && (
                <nav className="mt-2 px-4 py-3 rounded-xl border bg-white">
                  <ul className="space-y-1">
                    {headings.map(h => (
                      <li
                        key={h.id}
                        style={{ paddingLeft: h.level === 3 ? '1rem' : '0' }}
                      >
                        <a
                          href={`#${h.id}`}
                          onClick={() => setTocOpen(false)}
                          className="text-sm hover:underline block py-0.5"
                          style={{ color: 'var(--mm-color-blue)' }}
                        >
                          {h.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </div>
          )}

          {introHtml ? (
            <>
              <div className="prose-article" onClick={onProseClick} dangerouslySetInnerHTML={{ __html: introHtml }} />
              <BlogTestCTA slug={slug} lang={urlLang} category={post.category} compact />
              <article
                ref={articleRef}
                className="prose-article"
                onClick={onProseClick}
                dangerouslySetInnerHTML={{ __html: restHtml }}
              />
            </>
          ) : (
            <article
              ref={articleRef}
              className="prose-article"
              onClick={onProseClick}
              dangerouslySetInnerHTML={{ __html: htmlContent }}
            />
          )}
        </div>

        {/* Desktop sticky ToC sidebar */}
        {headings.length > 0 && (
          <aside className="hidden lg:block w-56 flex-shrink-0 sticky top-6 self-start">
            <nav
              className="rounded-xl border p-4"
              style={{ borderColor: 'var(--mm-color-gray-200)' }}
            >
              <p
                className="text-xs font-semibold uppercase tracking-widest mb-3"
                style={{ color: 'var(--mm-color-blue)' }}
              >
                {CONTENTS_LABEL[urlLang] || CONTENTS_LABEL.en}
              </p>
              <ul className="space-y-1.5">
                {headings.map(h => (
                  <li
                    key={h.id}
                    style={{ paddingLeft: h.level === 3 ? '0.75rem' : '0' }}
                  >
                    <a
                      href={`#${h.id}`}
                      className="text-xs leading-snug block py-0.5 text-gray-600 hover:text-[var(--mm-color-blue)] hover:underline transition-colors"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
        )}
      </div>

      {/* Free-test CTA: bridge readers from the article to the no-account test */}
      <BlogTestCTA slug={slug} lang={urlLang} category={post.category} />

      {/* Related articles */}
      {relatedPosts.length > 0 && (
        <section className="mt-16 pt-10 border-t max-w-3xl">
          <DisplayHeading as="h2" className="text-xl font-bold text-gray-900 mb-6">
            {RELATED_LABEL[urlLang] || RELATED_LABEL.en}
          </DisplayHeading>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {relatedPosts.map(p => {
              const relatedHref = urlLang === 'en' ? `/blog/${p.slug}` : `/${urlLang}/blog/${p.slug}`
              return (
              <Link
                key={p.slug}
                to={relatedHref}
                className="group block rounded-xl border p-4 hover:shadow-md transition-shadow bg-white"
              >
                <DisplayHeading
                  as="h3"
                  className="text-sm font-semibold text-gray-900 mb-1 group-hover:underline leading-snug"
                >
                  {localise(p.title, urlLang)}
                </DisplayHeading>
                {localise(p.description, urlLang) && (
                  <p className="text-xs text-gray-500 leading-relaxed line-clamp-2">
                    {localise(p.description, urlLang)}
                  </p>
                )}
                <span
                  className="mt-2 inline-block text-xs font-medium hover:underline"
                  style={{ color: 'var(--mm-color-blue)' }}
                >
                  {t('blog.readMore')}
                </span>
              </Link>
              )
            })}
          </div>
        </section>
      )}

    </main>
  )
}
