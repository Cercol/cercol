/**
 * first-answer.js — carry the reader's answer to the first item of the
 * ten-item test from an article card to the test page, for this tab only.
 * The test page takes it once and starts on the second item.
 */
const KEY = 'cercol_nm_first'

/** @param {number} value 1..7 */
export function saveFirstAnswer(value) {
  try { sessionStorage.setItem(KEY, String(value)) } catch { /* private mode */ }
}

/** The saved answer (1..7) or null; reading it removes it. */
export function takeFirstAnswer() {
  try {
    const v = Number(sessionStorage.getItem(KEY))
    sessionStorage.removeItem(KEY)
    return Number.isInteger(v) && v >= 1 && v <= 7 ? v : null
  } catch {
    return null
  }
}
