-- Cue Index schema for Cloudflare D1 (SQLite with FTS5).
-- Stores ONLY text metadata and GitHub relative paths; NO videos or images.

DROP TABLE IF EXISTS entry_tags;
DROP TABLE IF EXISTS entry_facets;
DROP TABLE IF EXISTS facet_counts;
DROP TABLE IF EXISTS entries_fts;
DROP TABLE IF EXISTS entries;
DROP TABLE IF EXISTS apps;
DROP TABLE IF EXISTS tags;
DROP TABLE IF EXISTS meta;

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE entries (
  reference_code TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                 -- shots | motion | appsites | apps
  app TEXT NOT NULL,
  app_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT,
  description TEXT NOT NULL,
  tags_json TEXT NOT NULL,            -- JSON string array
  poster_path TEXT,                   -- relative to library/ on GitHub
  video_path TEXT,                    -- relative to library/ on GitHub
  guide_path TEXT,                    -- relative to repo root on GitHub
  width INTEGER,
  height INTEGER,
  duration_seconds REAL,
  date_ms INTEGER,
  has_video INTEGER NOT NULL DEFAULT 0,
  sort_key INTEGER NOT NULL,          -- negated date_ms, so ascending order is newest first
  app_category TEXT,
  user_flow TEXT,
  screen_type TEXT,
  ui_elements_json TEXT NOT NULL,
  interaction_types_json TEXT NOT NULL
);

-- Indexes for the common orders. The app and duration sorts are rare and scan
-- instead, which keeps a full reseed under D1's free daily write limit.
CREATE INDEX idx_entries_newest ON entries (sort_key, reference_code);
CREATE INDEX idx_entries_title ON entries (title);

CREATE TABLE apps (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  entry_count INTEGER NOT NULL DEFAULT 0,
  video_count INTEGER NOT NULL DEFAULT 0,
  categories_json TEXT NOT NULL,
  app_category TEXT,
  guide_path TEXT,
  featured INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_apps_count ON apps (entry_count DESC, name ASC);

CREATE TABLE tags (
  name TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  entry_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_tags_count ON tags (entry_count DESC, name ASC);

-- Every filterable value of every entry. The primary key is both the filter
-- index (walked newest first) and the "does this entry also match" lookup.
CREATE TABLE entry_facets (
  facet TEXT NOT NULL,
  value TEXT NOT NULL,
  sort_key INTEGER NOT NULL,
  reference_code TEXT NOT NULL,
  PRIMARY KEY (facet, value, sort_key, reference_code)
) WITHOUT ROWID;

-- Totals worked out at build time, so the API never has to count rows.
CREATE TABLE facet_counts (
  facet TEXT NOT NULL,
  value TEXT NOT NULL,
  label TEXT NOT NULL,
  entry_count INTEGER NOT NULL,
  PRIMARY KEY (facet, value)
) WITHOUT ROWID;

CREATE VIRTUAL TABLE entries_fts USING fts5(
  reference_code UNINDEXED,
  title,
  app,
  category,
  tags_text,
  description,
  tokenize = 'unicode61 remove_diacritics 2'
);
