// Spec: docs/architecture/backend.md
//
// The daily routine's own summary, mailed to the operator.
//
// The routine runs in a container with no mailbox and is told never to send
// mail. It ends its run by writing one to three plain sentences between two
// markers in its comment on the private growth log, then pokes
// POST /hooks/routine-summary. This reads the text back from that issue and
// mails it. The caller supplies nothing: an open endpoint that mailed
// whatever it was handed would be a way to put any text in the operator's
// inbox under Cèrcol's name. The worst a stranger can do here is make
// today's real summary arrive, once.
//
// The address is the secret ROUTINE_SUMMARY_TO, never in this repository.

const OPEN = '<!-- resum -->'
const CLOSE = '<!-- /resum -->'
const MAX_CHARS = 700

/** The text between the markers of the newest comment that has them, or null. */
export function extractSummary(comments) {
  for (const c of [...comments].reverse()) {
    const body = String(c?.body || '')
    const a = body.indexOf(OPEN)
    const b = body.indexOf(CLOSE, a + OPEN.length)
    if (a < 0 || b < 0) continue
    const text = body.slice(a + OPEN.length, b).replace(/\s+/g, ' ').trim()
    if (text) return text.slice(0, MAX_CHARS)
  }
  return null
}

const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))

export async function runRoutineSummary(env, { now = new Date() } = {}) {
  if (!env.ROUTINE_SUMMARY_TO || !env.GITHUB_TOKEN || !env.RESEND_API_KEY || !env.DB) return { sent: false, reason: 'not configured' }
  const day = now.toISOString().slice(0, 10)
  const key = `routine-summary:${day}`
  // The once-a-day claim lives in D1, not KV: see worker/schema/010.
  const taken = await env.DB.prepare(`SELECT 1 AS x FROM sent_once WHERE key = ?`).bind(key).first()
  if (taken) return { sent: false, reason: 'already sent today' }

  const repo = env.OPS_REPO || 'Cercol/cercol-ops'
  const issue = env.GROWTH_LOG_ISSUE || '130'
  const res = await fetch(`https://api.github.com/repos/${repo}/issues/${issue}/comments?since=${day}T00:00:00Z&per_page=100`, {
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'cercol-api' },
  })
  if (!res.ok) return { sent: false, reason: `github ${res.status}` }
  const text = extractSummary(await res.json())
  if (!text) return { sent: false, reason: 'no summary written today' }

  // Take the claim before sending, so two calls at once cannot both send;
  // give it back if the mail does not go, so the next call can try again.
  const claim = await env.DB.prepare(`INSERT OR IGNORE INTO sent_once (key, created_at) VALUES (?, ?)`).bind(key, now.toISOString()).run()
  if (!claim.meta?.changes) return { sent: false, reason: 'already sent today' }
  const release = () => env.DB.prepare(`DELETE FROM sent_once WHERE key = ?`).bind(key).run()

  const mail = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: 'Cèrcol <noreply@cercol.team>',
      to: [env.ROUTINE_SUMMARY_TO],
      subject: `Cèrcol · rutina del ${day}`,
      text,
      html: `<p style="font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;margin:0">${esc(text)}</p>`,
    }),
  })
  if (!mail.ok) { await release(); return { sent: false, reason: `resend ${mail.status}` } }
  return { sent: true }
}
