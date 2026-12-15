// Spec: src/lib/keepPrerendered.js
//
// The prerendered page stays until the app has rendered its <h1>, and never
// longer than the timeout.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepPrerendered, shellIsFor } from '../keepPrerendered'

afterEach(() => vi.useRealTimers())

function page() {
  let ready = false
  let notify = () => {}
  const live = { id: '', hidden: false, querySelector: () => (ready ? {} : null) }
  const shell = { id: 'root', removed: false, after: vi.fn(), remove() { this.removed = true } }
  const deps = {
    doc: { createElement: () => live },
    Observer: class { constructor(fn) { notify = fn } observe() {} disconnect() {} },
    frame: (fn) => fn(),
  }
  return { live, shell, deps, render: (hasH1) => { ready = hasH1; notify() } }
}

describe('shellIsFor', () => {
  const doc = (href) => ({ querySelector: () => (href == null ? null : { getAttribute: () => href }) })

  it('keeps a snapshot of the page being asked for, trailing slash or not', () => {
    expect(shellIsFor('/share/R03/', doc('https://cercol.team/share/R03/'))).toBe(true)
    expect(shellIsFor('/share/R03', doc('https://cercol.team/share/R03/'))).toBe(true)
    expect(shellIsFor('/', doc('https://cercol.team/'))).toBe(true)
  })

  it('drops the home snapshot served for a route with no file of its own', () => {
    expect(shellIsFor('/compare', doc('https://cercol.team/'))).toBe(false)
    expect(shellIsFor('/groups/join/abc', doc('https://cercol.team/'))).toBe(false)
  })

  it('keeps an unknown shell, as before', () => {
    expect(shellIsFor('/compare', doc(null))).toBe(true)
  })
})

describe('keepPrerendered', () => {
  it('mounts the app hidden and swaps when the route has its h1', () => {
    vi.useFakeTimers()
    const { live, shell, deps, render } = page()
    const mount = vi.fn()
    keepPrerendered(shell, mount, deps)
    expect(shell.id).toBe('prerendered')
    expect(live.id).toBe('root')
    expect(live.hidden).toBe(true)
    vi.advanceTimersByTime(0)
    expect(mount).toHaveBeenCalledWith(live)
    // The header and a loading state render first: not ready yet.
    render(false)
    expect(shell.removed).toBe(false)
    render(true)
    expect(shell.removed).toBe(true)
    expect(live.hidden).toBe(false)
  })

  it('shows the app anyway when no h1 ever comes', () => {
    vi.useFakeTimers()
    const { live, shell, deps } = page()
    keepPrerendered(shell, vi.fn(), deps)
    vi.advanceTimersByTime(3999)
    expect(shell.removed).toBe(false)
    vi.advanceTimersByTime(1)
    expect(shell.removed).toBe(true)
    expect(live.hidden).toBe(false)
  })
})
