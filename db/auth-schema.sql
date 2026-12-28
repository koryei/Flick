-- Accounts, sessions and API keys.
-- Kept apart from schema.sql on purpose: that file drops and rebuilds the index
-- on every re-sync, and these tables must survive it. Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  github_id INTEGER NOT NULL UNIQUE,
  login TEXT NOT NULL,
  name TEXT,
  avatar_url TEXT,
  signup_domain TEXT NOT NULL CHECK (signup_domain IN ('aarav', 'koryei')),
  created_at INTEGER NOT NULL,
  -- Today's request counter lives on the user row, so one write counts a
  -- request and there are no old counter rows to clean up.
  usage_day TEXT NOT NULL DEFAULT '',
  usage_count INTEGER NOT NULL DEFAULT 0,
  bonus_until INTEGER NOT NULL DEFAULT 0,
  bonus_month TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  last4 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys (user_id);
