// Spec: worker/src/jobs/daily.js (ENGAGED_READERS_SQL)
//
// A take-off line is only worth sending when at least one of the slug's
// readers that day did anything beyond loading the article: a crawler that
// executes JS and rotates its anon_id per fetch produces exactly N distinct
// readers whose whole history is one page_view plus one article_view of the
// same path, and N of those must not read as a spike.
import { describe, it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'

import { ENGAGED_READERS_SQL } from '../src/jobs/daily.js'

const dir = new URL('../schema/', import.meta.url)

function schemaDb() {
  const db = new DatabaseSync(':memory:')
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'))
  return db
}

const Y0 = '2026-12-03T00:00:00+00:00'
const Y1 = '2026-12-04T00:00:00+00:00'
const SLUG = 'some-article'
const PATH = '/fr/blog/some-article/'

let seq = 0
function ev(db, anon, name, { slug = null, path = null, at = '2026-12-03T02:00:00+00:00' } = {}) {
  db.prepare(`INSERT INTO events (id, name, slug, instrument, lang, path, anon_id, created_at)
              VALUES (?, ?, ?, NULL, 'fr', ?, ?, ?)`).run(`e${seq++}`, name, slug, path, anon, at)
}

function landingPair(db, anon) {
  ev(db, anon, 'page_view', { path: PATH })
  ev(db, anon, 'article_view', { slug: SLUG, path: PATH })
}

const engaged = (db) => db.prepare(ENGAGED_READERS_SQL).get(SLUG, Y0, Y1).n

describe('take-off engagement filter', () => {
  it('counts nobody when every reader is a lone landing pair', () => {
    const db = schemaDb()
    for (const a of ['a1', 'a2', 'a3', 'a4', 'a5']) landingPair(db, a)
    expect(engaged(db)).toBe(0)
  })

  it('counts a reader who went on to a second page', () => {
    const db = schemaDb()
    landingPair(db, 'a1')
    landingPair(db, 'a2')
    ev(db, 'a2', 'page_view', { path: '/fr/first-quarter' })
    expect(engaged(db)).toBe(1)
  })

  it('counts a reader who clicked a CTA or started a test', () => {
    const db = schemaDb()
    landingPair(db, 'a1')
    ev(db, 'a1', 'cta_click', { slug: SLUG, path: PATH })
    landingPair(db, 'a2')
    ev(db, 'a2', 'test_start', { path: '/fr/full-moon' })
    expect(engaged(db)).toBe(2)
  })

  it('ignores engagement outside the day window', () => {
    const db = schemaDb()
    landingPair(db, 'a1')
    ev(db, 'a1', 'page_view', { path: '/fr/first-quarter', at: '2026-12-04T09:00:00+00:00' })
    expect(engaged(db)).toBe(0)
  })

  it('probes each reader through the anon_id index, not a window scan', () => {
    const db = schemaDb()
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${ENGAGED_READERS_SQL}`).all()
      .map((r) => r.detail).join('\n')
    expect(plan).toMatch(/SEARCH o (EXISTS )?USING (COVERING )?INDEX events_anon_created_idx \(anon_id=\?/)
  })
})
