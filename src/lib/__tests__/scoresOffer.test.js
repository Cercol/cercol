// Spec: src/lib/scoresOffer.js
//
// The treated/control split hangs on the slug alone and must never move:
// the same slug always lands on the same side, both sides are populated,
// and only treated slugs get the offer sentence prepended.

import { describe, expect, it } from 'vitest'
import { isTreatedSlug, withScoresOffer } from '../scoresOffer'

describe('isTreatedSlug', () => {
  it('is a pure function of the slug', () => {
    expect(isTreatedSlug('what-is-the-big-five')).toBe(isTreatedSlug('what-is-the-big-five'))
  })

  it('pins known slugs to their side so the split cannot drift', () => {
    // char-code sums: even = treated, odd = control
    expect(isTreatedSlug('what-is-the-big-five')).toBe(false) // sum 1889, odd
    expect(isTreatedSlug('ab')).toBe(false) // 97 + 98 = 195, odd
    expect(isTreatedSlug('ac')).toBe(true) // 97 + 99 = 196, even
  })

  it('splits a realistic corpus into two non-empty groups', () => {
    const slugs = [
      'what-is-the-big-five',
      'history-of-the-big-five-from-allport-to-goldberg',
      'mbti-vs-big-five-which-should-your-team-use',
      'how-personality-test-scores-are-calculated',
      'what-is-a-facet-in-personality-psychology',
      'personality-and-job-fit-how-to-think-about-person-environment-fit',
      'gender-and-personality-what-big-five-research-says',
      'what-is-the-ipip',
    ]
    const treated = slugs.filter(isTreatedSlug)
    expect(treated.length).toBeGreaterThan(0)
    expect(treated.length).toBeLessThan(slugs.length)
  })

  it('handles empty input', () => {
    expect(isTreatedSlug('')).toBe(false)
    expect(isTreatedSlug(undefined)).toBe(false)
  })
})

describe('withScoresOffer', () => {
  const offer = 'See your own five scores in a free 2-minute test.'

  it('prepends the offer on a treated slug', () => {
    expect(withScoresOffer('Plain description.', 'ac', offer)).toBe(
      'See your own five scores in a free 2-minute test. Plain description.'
    )
  })

  it('leaves a control slug untouched', () => {
    expect(withScoresOffer('Plain description.', 'ab', offer)).toBe('Plain description.')
  })

  it('returns the plain description when the offer string is missing', () => {
    expect(withScoresOffer('Plain description.', 'ac', '')).toBe('Plain description.')
  })

  it('returns the offer alone when the description is empty', () => {
    expect(withScoresOffer('', 'ac', offer)).toBe(offer)
  })
})
