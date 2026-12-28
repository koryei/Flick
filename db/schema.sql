-- Cue Index schema for Cloudflare D1 (SQLite with FTS5).
-- Stores ONLY text metadata and GitHub relative paths; NO videos or images.

DROP TABLE IF EXISTS entry_tags;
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
  source_id TEXT NOT NULL,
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
  search_text TEXT NOT NULL
);

CREATE INDEX idx_entries_kind ON entries (kind);
CREATE INDEX idx_entries_app_slug ON entries (app_slug);
CREATE INDEX idx_entries_category ON entries (category);
CREATE INDEX idx_entries_date ON entries (date_ms DESC);
CREATE INDEX idx_entries_has_video ON entries (has_video);

CREATE TABLE apps (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  entry_count INTEGER NOT NULL DEFAULT 0,
  video_count INTEGER NOT NULL DEFAULT 0,
  categories_json TEXT NOT NULL,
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

CREATE TABLE entry_tags (
  reference_code TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (tag, reference_code),
  FOREIGN KEY (reference_code) REFERENCES entries (reference_code) ON DELETE CASCADE
);

CREATE VIRTUAL TABLE entries_fts USING fts5(
  reference_code UNINDEXED,
  title,
  app,
  category,
  tags_text,
  description,
  tokenize = 'unicode61 remove_diacritics 2'
);
