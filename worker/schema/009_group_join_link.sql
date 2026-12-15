-- One join link per group, next to the email invitations. Of 42 people
-- invited by email up to 2026-12-15, 17 never accepted, and the one team
-- that arrived on its own (2026-09-03) came by a link pasted somewhere, not
-- by seventeen emails. NULL until the owner first asks for the link.
ALTER TABLE groups ADD COLUMN join_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS groups_join_token_idx ON groups (join_token) WHERE join_token IS NOT NULL;
