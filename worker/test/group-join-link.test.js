// Spec: worker/src/groups.js
//
// The join link: only the owner gets the token, the public lookup gives the
// name and nothing else, and joining claims a waiting email invitation
// instead of adding a second row for the same person.
import { describe, it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { joinInfo } from '../src/groups.js'

describe('group join link', () => {
  it('schema 009 adds a nullable, unique join_token', () => {
    const db = new DatabaseSync(':memory:')
    db.exec(`CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL)`)
    db.exec(readFileSync(new URL('../schema/009_group_join_link.sql', import.meta.url), 'utf8'))
    db.exec(`INSERT INTO groups VALUES ('a','A','u','t',NULL), ('b','B','u','t',NULL), ('c','C','u','t','tok')`)
    expect(() => db.exec(`INSERT INTO groups VALUES ('d','D','u','t','tok')`)).toThrow()
  })

  it('the public lookup returns the name only, and 404 for an unknown token', async () => {
    const env = (row) => ({ DB: { prepare: () => ({ bind: () => ({ first: async () => row }) }) } })
    const ok = await joinInfo(env({ name: 'Marketing' }), 'tok')
    expect(await ok.json()).toEqual({ name: 'Marketing' })
    expect((await joinInfo(env(null), 'nope')).status).toBe(404)
  })
})
