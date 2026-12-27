-- A claim that something was done once: a row per key, taken with
-- INSERT OR IGNORE. KV cannot hold this: a read right after a write, and a
-- miss cached for a minute at the edge, both answer "not yet", and on
-- 2026-12-27 the daily summary went out twice to two calls three seconds
-- apart. D1 answers from the one database.
CREATE TABLE IF NOT EXISTS sent_once (
  key         TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL
);
