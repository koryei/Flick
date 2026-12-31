-- Request history for the account page. Kept apart from schema.sql because that
-- file drops and rebuilds the index tables; this file only adds, so it is safe
-- to run on the live database. Run it once on an existing database.

-- The next slot to write in each account's 200-entry ring buffer. It rides on
-- the same UPDATE that counts a request against the daily limit, so keeping
-- request history costs at most one extra D1 row write per counted request.
ALTER TABLE users ADD COLUMN request_slot INTEGER NOT NULL DEFAULT 0;

-- The last 200 counted requests for each account, stored as a ring buffer:
-- slots 0..199 are reused oldest first. The primary key covers both the lookup
-- and the upsert for one account, so no extra index or cleanup job is needed.
CREATE TABLE IF NOT EXISTS request_log (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  source TEXT NOT NULL,               -- connected app's client name, or key prefix + last 4
  action TEXT NOT NULL,               -- tool or endpoint plus what was asked for
  outcome TEXT NOT NULL,              -- result count or error
  PRIMARY KEY (user_id, slot)
) WITHOUT ROWID;
