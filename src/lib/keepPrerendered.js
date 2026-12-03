// How long the prerendered page may stand in before the app is shown
// regardless (a route that never renders an <h1>, a failed fetch).
const SWAP_TIMEOUT_MS = 4000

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
