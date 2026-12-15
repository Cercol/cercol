// How long the prerendered page may stand in before the app is shown
// regardless (a route that never renders an <h1>, a failed fetch).
const SWAP_TIMEOUT_MS = 4000

/**
 * Is the prerendered markup in the document the page being asked for?
 *
 * A route with no file of its own (/compare, /groups/join/..., /auth/callback,
 * a results page) is answered with index.html, which is the prerendered HOME.
 * Kept on screen, it showed the home page to someone opening a comparison or
 * a team's join link, for as long as the route took to render an <h1>, or the
 * whole timeout when it never renders one. The snapshot's canonical says which
 * page it is; when that is not this address, there is nothing worth keeping.
 * No canonical at all means an unknown shell: keep the old behaviour.
 */
export function shellIsFor(pathname, doc = document) {
  const norm = (p) => p.replace(/\/+$/, '') || '/'
  const href = doc.querySelector('link[rel="canonical"]')?.getAttribute('href')
  if (!href) return true
  try {
    return norm(new URL(href, 'https://cercol.team').pathname) === norm(pathname)
  } catch {
    return true
  }
}

/**
 * Keep the prerendered page on screen until the app has the same page ready.
 *
 * createRoot empties its container before it renders, and every route is a
 * lazy chunk that then fetches its data, so the prerendered HTML was never
 * painted: measured on 2026-12-03, a blog article had its HTML at 0.4 s and
 * its first paint at 1.7 s, blank in between, and under PageSpeed's mobile
 * throttle that gap is what put LCP at 6 s. The 650 prerendered routes were
 * serving crawlers only.
 *
 * So the app mounts in a hidden sibling and the prerendered markup stays
 * until the route has rendered its <h1> (every prerendered route ships
 * exactly one, see docs/policies/conventions.md). Mounting waits one frame
 * so the browser paints what it already has before React takes the thread.
 *
 * ponytail: this is a swap, not hydration. hydrateRoot would also keep the
 * DOM, but the snapshots come from Puppeteer, not renderToString, so they
 * carry no Suspense markers and would mismatch on every lazy route.
 */
export function keepPrerendered(shell, mountApp, { doc = document, Observer = MutationObserver, frame = requestAnimationFrame } = {}) {
  const live = doc.createElement('div')
  live.id = 'root'
  live.hidden = true
  shell.id = 'prerendered'
  shell.after(live)
  let done = false
  const swap = () => {
    if (done) return
    done = true
    observer.disconnect()
    clearTimeout(timer)
    shell.remove()
    live.hidden = false
  }
  const observer = new Observer(() => { if (live.querySelector('h1')) swap() })
  observer.observe(live, { childList: true, subtree: true })
  const timer = setTimeout(swap, SWAP_TIMEOUT_MS)
  frame(() => setTimeout(() => mountApp(live)))
  return swap
}
