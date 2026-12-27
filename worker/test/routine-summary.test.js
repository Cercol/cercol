// Spec: worker/src/jobs/summary.js
import { describe, it, expect, vi, afterEach } from 'vitest'
import { extractSummary, runRoutineSummary } from '../src/jobs/summary.js'

afterEach(() => vi.unstubAllGlobals())

const wrap = (t) => `## run\n<!-- resum -->\n${t}\n<!-- /resum -->\nrest`

describe('routine summary', () => {
  it('takes the newest marked text, flattened and capped', () => {
    expect(extractSummary([{ body: wrap('Old.') }, { body: 'no markers' }, { body: wrap('Line one.\nLine two.') }])).toBe('Line one. Line two.')
    expect(extractSummary([{ body: 'nothing' }])).toBe(null)
    expect(extractSummary([{ body: wrap('   ') }])).toBe(null)
    expect(extractSummary([{ body: wrap('x'.repeat(2000)) }])).toHaveLength(700)
  })

  const env = (sent = null) => {
    const store = new Map(sent ? [[sent, '1']] : [])
    return { ROUTINE_SUMMARY_TO: 'op@example.test', GITHUB_TOKEN: 't', RESEND_API_KEY: 'k', NORMS: { get: async (k) => store.get(k) ?? null, put: async (k, v) => store.set(k, v) }, store }
  }
  const now = new Date('2026-12-27T06:00:00Z')

  it('mails the text it read from the issue, to the secret address, once a day', async () => {
    const calls = []
    vi.stubGlobal('fetch', async (url, init) => {
      calls.push({ url: String(url), init })
      return String(url).includes('api.github.com')
        ? new Response(JSON.stringify([{ body: wrap('Tot bé <hui>.') }]), { status: 200 })
        : new Response('{}', { status: 200 })
    })
    const e = env()
    expect(await runRoutineSummary(e, { now })).toEqual({ sent: true })
    expect(calls[0].url).toContain('/issues/130/comments?since=2026-12-27T00:00:00Z')
    const mail = JSON.parse(calls[1].init.body)
    expect(mail.to).toEqual(['op@example.test'])
    expect(mail.text).toBe('Tot bé <hui>.')
    expect(mail.html).toContain('Tot bé &lt;hui&gt;.')
    expect(await runRoutineSummary(e, { now })).toEqual({ sent: false, reason: 'already sent today' })
    expect(calls).toHaveLength(2)
  })

  it('sends nothing and stays retryable when no summary was written', async () => {
    vi.stubGlobal('fetch', async () => new Response('[]', { status: 200 }))
    const e = env()
    expect(await runRoutineSummary(e, { now })).toEqual({ sent: false, reason: 'no summary written today' })
    expect(e.store.size).toBe(0)
  })

  it('does nothing without its address', async () => {
    expect(await runRoutineSummary({ GITHUB_TOKEN: 't', RESEND_API_KEY: 'k' }, { now })).toEqual({ sent: false, reason: 'not configured' })
  })
})
