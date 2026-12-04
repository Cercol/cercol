-- The network an event was posted from, as Cloudflare names it
-- ("12345 Example Telecom"): the AS number and organisation, never the IP.
-- The hosting-network filter of 2026-12-03 (HOSTING_ASN in
-- worker/src/writes.js) was a list chosen blind. It cut stored visitors from
-- 3.9 to 2.1 an hour, yet 54 of the 56 that remained still saw one page and
-- left, the same 96% as before. This column shows which networks those
-- come from, so the list can be extended from evidence.
ALTER TABLE events ADD COLUMN network TEXT;
