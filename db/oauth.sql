-- Browser login for AI tools (OAuth). Kept apart from schema.sql because that file
-- drops and rebuilds the index tables; this one only ever adds, so it is safe to
-- run on the live database, as often as you like.

-- One row per connected app: the one-time code while the person is signing in,
-- then the tokens. Only fingerprints of codes and tokens are stored.
CREATE TABLE IF NOT EXISTS oauth_grants (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  return_host TEXT NOT NULL,          -- where the person was sent back to
  resource TEXT NOT NULL,             -- the one MCP address the tokens work on
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  -- Kept after use, so a second use of the same code can be noticed.
  code_hash TEXT NOT NULL UNIQUE,
  code_used INTEGER NOT NULL DEFAULT 0,
  access_hash TEXT UNIQUE,
  access_expires_at INTEGER NOT NULL DEFAULT 0,
  refresh_hash TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL         -- of the code at first, then of the refresh token
);

CREATE INDEX IF NOT EXISTS idx_oauth_grants_user ON oauth_grants (user_id);

-- How many logins and token refreshes each account made today. The cap keeps one
-- account from using up the free daily database writes.
CREATE TABLE IF NOT EXISTS oauth_usage (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  issued INTEGER NOT NULL
);
