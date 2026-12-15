import { describe, it, expect } from 'vitest'
import { parseSide, sideFromScores, buildComparePath, codeFor } from '../compare'
import { buildSharePath } from '../role-share'
import { encodeScores } from '../share-url'

const nm = { presence: 7, bond: 4, discipline: 1, depth: 5.5, vision: 4 }
const fq = { presence: 5, bond: 3, discipline: 1, depth: 2, vision: 3 }

describe('compare', () => {
  it('puts each side on percent of its own scale', () => {
    expect(sideFromScores(nm, 'newMoon').pct).toEqual({ presence: 100, bond: 50, discipline: 0, depth: 75, vision: 50 })
    expect(sideFromScores(fq, 'firstQuarter').pct).toEqual({ presence: 100, bond: 50, discipline: 0, depth: 25, vision: 50 })
  })

  it('refuses a side with no instrument, garbage, or scores off the scale', () => {
    expect(parseSide(encodeScores(nm), null)).toBe(null)
    expect(parseSide(encodeScores(nm), 'xx')).toBe(null)
    expect(parseSide('not base64 !!', 'nm')).toBe(null)
    expect(parseSide(encodeScores(nm), 'fq')).toBe(null) // a 7 does not fit 1-5
  })

  it('names the instrument in the share link, and only when it knows it', () => {
    expect(buildSharePath(nm, 'newMoon')).toMatch(/^\/share\/R\d\d\?r=[^&]+&i=nm$/)
    expect(buildSharePath(fq)).not.toContain('&i=')
    expect(codeFor('fullMoon')).toBe('fm')
  })

  it('round-trips both sides through the compare link', () => {
    const a = sideFromScores(nm, 'newMoon')
    const b = sideFromScores(fq, 'firstQuarter')
    const q = new URLSearchParams(buildComparePath(a, b).split('?')[1])
    expect(parseSide(q.get('a'), q.get('ai'))).toEqual(a)
    expect(parseSide(q.get('b'), q.get('bi'))).toEqual(b)
  })
})
