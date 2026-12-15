/**
 * compare.js — two results side by side, with no account and no server.
 *
 * A share link already carries the sharer's five scores in ?r=. Adding the
 * instrument they came from (?i=) is all it takes to put a second person's
 * result next to them: the scales differ (1-7 for New Moon, 1-5 for the
 * others), so each side is reduced to percent of its own scale.
 *
 * The other person's side rides in sessionStorage from the share page to the
 * results page, so the test in between needs no knowledge of it.
 */
import { decodeScores, encodeScores } from './share-url'
import { computeRole } from './role-scoring'
import { DOMAIN_KEYS } from '../data/domains'

export const INSTRUMENT_CODES = {
  nm: { instrument: 'newMoon', max: 7 },
  fq: { instrument: 'firstQuarter', max: 5 },
  fm: { instrument: 'fullMoon', max: 5 },
}

/** The short URL code for an instrument key, or null. */
export function codeFor(instrument) {
  return Object.keys(INSTRUMENT_CODES).find((c) => INSTRUMENT_CODES[c].instrument === instrument) ?? null
}

/**
 * One side of a comparison from its URL form, or null when either half is
 * missing or the scores do not fit the instrument's scale.
 * @param {string|null} r  encoded scores (share-url.js)
 * @param {string|null} i  instrument code
 */
export function parseSide(r, i) {
  const meta = INSTRUMENT_CODES[i]
  const scores = r ? decodeScores(r) : null
  if (!meta || !scores) return null
  if (!DOMAIN_KEYS.every((k) => Number.isFinite(scores[k]) && scores[k] >= 1 && scores[k] <= meta.max)) return null
  const pct = Object.fromEntries(
    DOMAIN_KEYS.map((k) => [k, Math.round(((scores[k] - 1) / (meta.max - 1)) * 100)]),
  )
  return { r, i, scores, pct, role: computeRole(scores, meta.instrument).role }
}

/** One side of a comparison from a result the reader has just been given. */
export function sideFromScores(scores, instrument) {
  return parseSide(encodeScores(scores), codeFor(instrument))
}

/** "/compare?a=…&ai=…&b=…&bi=…": a is whoever sends the link, b who receives it. */
export function buildComparePath(a, b) {
  return `/compare?a=${encodeURIComponent(a.r)}&ai=${a.i}&b=${encodeURIComponent(b.r)}&bi=${b.i}`
}

const KEY = 'cercol_vs'

/** Remember whose result the reader arrived from, for this tab only. */
export function saveVs(r, i) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ r, i })) } catch { /* private mode */ }
}

/** The side saved by saveVs, or null. */
export function readVs() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY))
    return v ? parseSide(v.r, v.i) : null
  } catch {
    return null
  }
}
