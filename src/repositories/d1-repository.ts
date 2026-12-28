import type {
  AppRecord,
  CategoryCount,
  D1Database,
  EntryKind,
  EntryQuery,
  EntryRecord,
  KindCount,
  PagedResult,
  StatsSummary,
  TagCount,
} from "../types.ts";
import type { IndexRepository } from "./interface.ts";

interface EntryRow {
  reference_code: string;
  kind: string;
  app: string;
  app_slug: string;
  title: string;
  category: string | null;
  description: string;
  tags_json: string;
  poster_path: string | null;
  video_path: string | null;
  guide_path: string | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  date_ms: number | null;
  has_video: number;
}

interface AppRow {
  slug: string;
  name: string;
  entry_count: number;
  video_count: number;
  categories_json: string;
  guide_path: string | null;
  featured: number;
}

function safeJsonArray(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

function mapEntryRow(row: EntryRow): EntryRecord {
  const kind = (row.kind === "motion" || row.kind === "appsites" || row.kind === "apps" ? row.kind : "shots") as EntryKind;
  return {
    reference_code: row.reference_code,
    kind,
    app: row.app,
    app_slug: row.app_slug,
    title: row.title,
    category: row.category,
    description: row.description,
    tags: safeJsonArray(row.tags_json),
    poster_path: row.poster_path,
    video_path: row.video_path,
    guide_path: row.guide_path,
    width: row.width,
    height: row.height,
    duration_seconds: row.duration_seconds,
    date_ms: row.date_ms,
    has_video: row.has_video === 1,
  };
}

function mapAppRow(row: AppRow): AppRecord {
  return {
    slug: row.slug,
    name: row.name,
    entry_count: row.entry_count,
    video_count: row.video_count,
    categories: safeJsonArray(row.categories_json),
    guide_path: row.guide_path,
    featured: row.featured === 1,
  };
}

/**
 * Turns user search input into safe quoted FTS5 prefix terms so special
 * characters never trigger SQLite FTS syntax errors or operator injection.
 */
export function buildFtsMatchQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/[^a-zA-Z0-9]/g, ""))
    .filter((token) => token.length > 0)
    .slice(0, 8);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(" AND ");
}

export class D1Repository implements IndexRepository {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  async searchEntries(query: EntryQuery): Promise<PagedResult<EntryRecord>> {
    const where: string[] = [];
    const params: unknown[] = [];
    let fromClause = "entries e";

    const ftsQuery = query.q ? buildFtsMatchQuery(query.q) : null;
    if (ftsQuery) {
      fromClause = "entries e INNER JOIN entries_fts f ON f.reference_code = e.reference_code";
      where.push("entries_fts MATCH ?");
      params.push(ftsQuery);
    }

    if (query.kind) {
      where.push("e.kind = ?");
      params.push(query.kind.toLowerCase().trim());
    }

    if (query.app) {
      const slug = slugify(query.app);
      where.push("(e.app_slug = ? OR LOWER(e.app) = LOWER(?))");
      params.push(slug, query.app.trim());
    }

    if (query.category) {
      where.push("LOWER(e.category) = LOWER(?)");
      params.push(query.category.trim());
    }

    if (typeof query.has_video === "boolean") {
      where.push("e.has_video = ?");
      params.push(query.has_video ? 1 : 0);
    }

    const tags = (query.tags || []).map((t) => t.trim()).filter(Boolean).slice(0, 6);
    for (const tag of tags) {
      where.push(
        "EXISTS (SELECT 1 FROM entry_tags et WHERE et.reference_code = e.reference_code AND LOWER(et.tag) = LOWER(?))"
      );
      params.push(tag);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const orderSql =
      query.sort === "title"
        ? "ORDER BY e.title ASC"
        : query.sort === "app"
          ? "ORDER BY e.app ASC, e.title ASC"
          : query.sort === "duration"
            ? "ORDER BY COALESCE(e.duration_seconds, 0) DESC"
            : ftsQuery
              ? "ORDER BY bm25(entries_fts), COALESCE(e.date_ms, 0) DESC"
              : "ORDER BY COALESCE(e.date_ms, 0) DESC, e.reference_code ASC";

    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS total FROM ${fromClause} ${whereSql}`)
      .bind(...params)
      .first<{ total: number }>();

    const rows = await this.db
      .prepare(
        `SELECT e.reference_code, e.kind, e.app, e.app_slug, e.title, e.category, e.description, ` +
          `e.tags_json, e.poster_path, e.video_path, e.guide_path, e.width, e.height, ` +
          `e.duration_seconds, e.date_ms, e.has_video ` +
          `FROM ${fromClause} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`
      )
      .bind(...params, query.limit, query.offset)
      .all<EntryRow>();

    return {
      items: rows.results.map(mapEntryRow),
      total: Number(countRow?.total || 0),
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getEntryByCode(code: string): Promise<EntryRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT reference_code, kind, app, app_slug, title, category, description, tags_json, ` +
          `poster_path, video_path, guide_path, width, height, duration_seconds, date_ms, has_video ` +
          `FROM entries WHERE reference_code = ?`
      )
      .bind(code)
      .first<EntryRow>();
    return row ? mapEntryRow(row) : null;
  }

  async getRelatedEntries(entry: EntryRecord, limit: number): Promise<EntryRecord[]> {
    const sameApp = await this.db
      .prepare(
        `SELECT reference_code, kind, app, app_slug, title, category, description, tags_json, ` +
          `poster_path, video_path, guide_path, width, height, duration_seconds, date_ms, has_video ` +
          `FROM entries WHERE app_slug = ? AND reference_code != ? ` +
          `ORDER BY has_video DESC, COALESCE(date_ms, 0) DESC LIMIT ?`
      )
      .bind(entry.app_slug, entry.reference_code, limit)
      .all<EntryRow>();

    const results = sameApp.results.map(mapEntryRow);
    if (results.length >= limit || entry.tags.length === 0) {
      return results.slice(0, limit);
    }

    const exclude = new Set([entry.reference_code, ...results.map((r) => r.reference_code)]);
    const topTag = entry.tags[0];
    const remaining = limit - results.length;
    const byTag = await this.db
      .prepare(
        `SELECT e.reference_code, e.kind, e.app, e.app_slug, e.title, e.category, e.description, e.tags_json, ` +
          `e.poster_path, e.video_path, e.guide_path, e.width, e.height, e.duration_seconds, e.date_ms, e.has_video ` +
          `FROM entries e INNER JOIN entry_tags et ON et.reference_code = e.reference_code ` +
          `WHERE LOWER(et.tag) = LOWER(?) AND e.reference_code != ? ` +
          `ORDER BY e.has_video DESC, COALESCE(e.date_ms, 0) DESC LIMIT ?`
      )
      .bind(topTag, entry.reference_code, remaining + exclude.size)
      .all<EntryRow>();

    for (const row of byTag.results) {
      if (results.length >= limit) break;
      if (exclude.has(row.reference_code)) continue;
      exclude.add(row.reference_code);
      results.push(mapEntryRow(row));
    }

    return results;
  }

  async listApps(params: { q?: string; category?: string; limit: number; offset: number }): Promise<PagedResult<AppRecord>> {
    const where: string[] = [];
    const sqlParams: unknown[] = [];

    if (params.q?.trim()) {
      const pattern = `%${params.q.trim().toLowerCase()}%`;
      where.push("(LOWER(name) LIKE ? OR slug LIKE ?)");
      sqlParams.push(pattern, pattern);
    }
    if (params.category?.trim()) {
      where.push("LOWER(categories_json) LIKE ?");
      sqlParams.push(`%"${params.category.trim().toLowerCase()}"%`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS total FROM apps ${whereSql}`)
      .bind(...sqlParams)
      .first<{ total: number }>();

    const rows = await this.db
      .prepare(
        `SELECT slug, name, entry_count, video_count, categories_json, guide_path, featured ` +
          `FROM apps ${whereSql} ORDER BY entry_count DESC, name ASC LIMIT ? OFFSET ?`
      )
      .bind(...sqlParams, params.limit, params.offset)
      .all<AppRow>();

    return {
      items: rows.results.map(mapAppRow),
      total: Number(countRow?.total || 0),
      limit: params.limit,
      offset: params.offset,
    };
  }

  async getAppBySlug(slug: string): Promise<AppRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT slug, name, entry_count, video_count, categories_json, guide_path, featured ` +
          `FROM apps WHERE slug = ?`
      )
      .bind(slugify(slug))
      .first<AppRow>();
    return row ? mapAppRow(row) : null;
  }

  async getEntriesByAppSlug(slug: string, limit: number, offset: number): Promise<PagedResult<EntryRecord>> {
    return this.searchEntries({ app: slug, limit, offset, sort: "newest" });
  }

  async listTags(params: { q?: string; limit: number }): Promise<{ items: TagCount[]; total: number }> {
    const whereSql = params.q?.trim() ? "WHERE LOWER(name) LIKE ? OR slug LIKE ?" : "";
    const sqlParams = params.q?.trim()
      ? [`%${params.q.trim().toLowerCase()}%`, `%${params.q.trim().toLowerCase()}%`]
      : [];

    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS total FROM tags ${whereSql}`)
      .bind(...sqlParams)
      .first<{ total: number }>();

    const rows = await this.db
      .prepare(
        `SELECT name, slug, entry_count AS count FROM tags ${whereSql} ` +
          `ORDER BY entry_count DESC, name ASC LIMIT ?`
      )
      .bind(...sqlParams, params.limit)
      .all<TagCount>();

    return {
      items: rows.results,
      total: Number(countRow?.total || 0),
    };
  }

  async listCategories(): Promise<{ categories: CategoryCount[]; kinds: KindCount[] }> {
    const [catRows, kindRows] = await Promise.all([
      this.db
        .prepare(
          `SELECT category AS name, COUNT(*) AS count FROM entries ` +
            `WHERE category IS NOT NULL AND category != '' ` +
            `GROUP BY category ORDER BY count DESC, name ASC`
        )
        .all<{ name: string; count: number }>(),
      this.db
        .prepare(`SELECT kind AS name, COUNT(*) AS count FROM entries GROUP BY kind ORDER BY count DESC`)
        .all<{ name: string; count: number }>(),
    ]);

    return {
      categories: catRows.results.map((r) => ({ name: r.name, slug: slugify(r.name), count: r.count })),
      kinds: kindRows.results,
    };
  }

  async getStats(): Promise<StatsSummary> {
    const [entryStats, appCount, tagCount, catCount] = await Promise.all([
      this.db
        .prepare(`SELECT COUNT(*) AS entries, SUM(has_video) AS videos FROM entries`)
        .first<{ entries: number; videos: number }>(),
      this.db.prepare(`SELECT COUNT(*) AS count FROM apps`).first<{ count: number }>(),
      this.db.prepare(`SELECT COUNT(*) AS count FROM tags`).first<{ count: number }>(),
      this.db
        .prepare(`SELECT COUNT(DISTINCT category) AS count FROM entries WHERE category IS NOT NULL AND category != ''`)
        .first<{ count: number }>(),
    ]);

    return {
      entries: Number(entryStats?.entries || 0),
      videos: Number(entryStats?.videos || 0),
      apps: Number(appCount?.count || 0),
      tags: Number(tagCount?.count || 0),
      categories: Number(catCount?.count || 0),
    };
  }
}
