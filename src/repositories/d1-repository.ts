import { toFacetFilters, type FacetFilter } from "../lib/entry-filters.ts";
import { taxonomySlugify } from "../lib/taxonomy-vocab.ts";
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
  TaxonomyCount,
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
  app_category: string | null;
  user_flow: string | null;
  screen_type: string | null;
  ui_elements_json: string;
  interaction_types_json: string;
}

interface Candidate {
  reference_code: string;
  title: string;
  app: string;
  duration_seconds: number | null;
  sort_key: number;
  rank: number;
}

interface CandidateRow {
  reference_code: string;
  kind: string;
  app: string;
  app_slug: string;
  title: string;
  category: string | null;
  tags_json: string;
  duration_seconds: number | null;
  sort_key: number;
  has_video: number;
  app_category: string | null;
  user_flow: string | null;
  screen_type: string | null;
  ui_elements_json: string;
  interaction_types_json: string;
  rank: number;
}

/** Most matches counted and ranked for one search, to bound database reads. */
export const MATCH_CAP = 500;

/** Full-text matches examined before filters when a search combines text and filters. */
export const FTS_SCAN_CAP = 1000;

const ENTRY_COLUMNS = [
  "reference_code", "kind", "app", "app_slug", "title", "category", "description", "tags_json",
  "poster_path", "video_path", "guide_path", "width", "height", "duration_seconds", "date_ms",
  "has_video", "app_category", "user_flow", "screen_type", "ui_elements_json", "interaction_types_json",
].map((column) => `e.${column}`).join(", ");

const SORTERS: Record<NonNullable<EntryQuery["sort"]> | "relevance", (a: Candidate, b: Candidate) => number> = {
  newest: (a, b) => a.sort_key - b.sort_key || a.reference_code.localeCompare(b.reference_code),
  title: (a, b) => a.title.localeCompare(b.title),
  app: (a, b) => a.app.localeCompare(b.app) || a.title.localeCompare(b.title),
  duration: (a, b) => (b.duration_seconds ?? 0) - (a.duration_seconds ?? 0),
  relevance: (a, b) => a.rank - b.rank || a.sort_key - b.sort_key,
};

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

/** D1 rejects LIKE patterns over 50 bytes; 46 leaves room for quotes and wildcards. */
function likeTerm(value: string): string {
  let term = value.trim().toLowerCase();
  while (new TextEncoder().encode(term).length > 46) term = term.slice(0, -1);
  return term;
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
    app_category: row.app_category,
    user_flow: row.user_flow,
    screen_type: row.screen_type,
    ui_elements: safeJsonArray(row.ui_elements_json),
    interaction_types: safeJsonArray(row.interaction_types_json),
  };
}

function toCandidate(row: CandidateRow): Candidate {
  return {
    reference_code: row.reference_code,
    title: row.title,
    app: row.app,
    duration_seconds: row.duration_seconds,
    sort_key: row.sort_key,
    rank: row.rank,
  };
}

/** Mirrors the facet values written to entry_facets by scripts/seed-sql.mjs. */
function matchesFacet(row: CandidateRow, facet: string, wanted: string): boolean {
  switch (facet) {
    case "kind":
      return row.kind === wanted;
    case "app":
      return row.app_slug === wanted;
    case "category":
      return row.category != null && taxonomySlugify(row.category) === wanted;
    case "app_category":
      return row.app_category === wanted;
    case "user_flow":
      return row.user_flow === wanted;
    case "screen_type":
      return row.screen_type === wanted;
    case "tag":
      return safeJsonArray(row.tags_json).some((tag) => taxonomySlugify(tag) === wanted);
    case "ui_element":
      return safeJsonArray(row.ui_elements_json).includes(wanted);
    case "interaction_type":
      return safeJsonArray(row.interaction_types_json).includes(wanted);
    case "has_video":
      return (row.has_video === 1 ? "1" : "0") === wanted;
    default:
      return false;
  }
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
    .split(/[^a-zA-Z0-9]+/)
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
    const filters = toFacetFilters(query);
    const match = query.q ? buildFtsMatchQuery(query.q) : null;
    const sort = query.sort ?? "newest";
    const page = { limit: query.limit, offset: query.offset };

    // Nothing to filter, newest first: walk the index and read only this page.
    if (!match && filters.length === 0 && sort === "newest") {
      const rows = await this.db
        .prepare(`SELECT ${ENTRY_COLUMNS} FROM entries e ORDER BY e.sort_key, e.reference_code LIMIT ? OFFSET ?`)
        .bind(query.limit, query.offset)
        .all<EntryRow>();
      return { items: rows.results.map(mapEntryRow), total: await this.count("stat", "entries"), ...page };
    }

    const ordered = await this.smallestFirst(filters);
    if (!ordered) return { items: [], total: 0, ...page };

    // One filter, newest first: the total is precomputed and the index is already in order.
    if (!match && ordered.length === 1 && sort === "newest") {
      const [facet, value] = ordered[0].filter;
      // Pick the page of ids from the facet index first, so skipped rows never
      // join to entries; then load only the page's entry details.
      const rows = await this.db
        .prepare(
          `WITH page AS MATERIALIZED (` +
            `SELECT sort_key, reference_code FROM entry_facets WHERE facet = ? AND value = ? ` +
            `ORDER BY sort_key, reference_code LIMIT ? OFFSET ?` +
          `) ` +
          `SELECT ${ENTRY_COLUMNS} FROM page CROSS JOIN entries e ON e.reference_code = page.reference_code ` +
          `ORDER BY page.sort_key, page.reference_code`
        )
        .bind(facet, value, query.limit, query.offset)
        .all<EntryRow>();
      return { items: rows.results.map(mapEntryRow), total: ordered[0].count, ...page };
    }

    // Everything else: list matching ids once, then load only the requested page.
    // Every order works on at most the newest MATCH_CAP matches (one extra row
    // tells us there are more), so no single search can scan the whole library.
    const { candidates, overflow: bounded } = await this.findCandidates(
      match,
      ordered.map((o) => o.filter)
    );
    const total = Math.min(candidates.length, MATCH_CAP);
    const overflow = bounded || candidates.length > total;
    candidates.length = total;
    candidates.sort(SORTERS[match && sort === "newest" ? "relevance" : sort]);
    const codes = candidates.slice(query.offset, query.offset + query.limit).map((c) => c.reference_code);

    return {
      items: await this.getEntriesByCodes(codes),
      total,
      ...page,
      ...(overflow ? { total_capped: true } : {}),
    };
  }

  private async count(facet: string, value: string): Promise<number> {
    const row = await this.db
      .prepare(`SELECT entry_count FROM facet_counts WHERE facet = ? AND value = ?`)
      .bind(facet, value)
      .first<{ entry_count: number }>();
    return row?.entry_count ?? 0;
  }

  /** Orders filters rarest first; null means one of them matches nothing. */
  private async smallestFirst(filters: FacetFilter[]) {
    const counted = await Promise.all(
      filters.map(async (filter) => ({ filter, count: await this.count(...filter) }))
    );
    if (counted.some((c) => c.count === 0)) return null;
    return counted.sort((a, b) => a.count - b.count);
  }

  private async findCandidates(
    match: string | null,
    filters: FacetFilter[]
  ): Promise<{ candidates: Candidate[]; overflow: boolean }> {
    if (match) {
      // Filter only a bounded prefix of full-text matches; one extra row tells us
      // whether more full-text matches existed beyond the prefix.
      const scanCap = filters.length > 0 ? FTS_SCAN_CAP : MATCH_CAP;
      const rows = await this.db
        .prepare(
          `WITH fts AS MATERIALIZED (` +
            `SELECT reference_code, bm25(entries_fts) AS rank ` +
            `FROM entries_fts WHERE entries_fts MATCH ? LIMIT ?` +
          `) ` +
            `SELECT e.reference_code, e.kind, e.app, e.app_slug, e.title, e.category, e.tags_json, ` +
            `e.duration_seconds, e.sort_key, e.has_video, e.app_category, e.user_flow, ` +
            `e.screen_type, e.ui_elements_json, e.interaction_types_json, fts.rank ` +
            `FROM fts CROSS JOIN entries e ON e.reference_code = fts.reference_code`
        )
        .bind(match, scanCap + 1)
        .all<CandidateRow>();
      const all = rows.results;
      const candidates = all
        .slice(0, scanCap)
        .filter((row) => filters.every(([facet, wanted]) => matchesFacet(row, facet, wanted)))
        .map(toCandidate);
      return { candidates, overflow: all.length > scanCap };
    }

    // No text search: the rarest filter drives the index walk.
    const [driver, ...rest] = filters;
    const where: string[] = [];
    const params: unknown[] = [];
    let from: string;

    if (!driver) {
      from = "entries e";
    } else {
      from = "entry_facets d CROSS JOIN entries e ON e.reference_code = d.reference_code";
      where.push("d.facet = ?", "d.value = ?");
      params.push(...driver);
    }

    for (const filter of rest) {
      where.push(
        "EXISTS (SELECT 1 FROM entry_facets x WHERE x.facet = ? AND x.value = ? " +
          "AND x.sort_key = e.sort_key AND x.reference_code = e.reference_code)"
      );
      params.push(...filter);
    }

    const rows = await this.db
      .prepare(
        `SELECT e.reference_code, e.title, e.app, e.duration_seconds, e.sort_key, 0 AS rank ` +
          `FROM ${from} ${where.length ? `WHERE ${where.join(" AND ")} ` : ""}` +
          (driver ? "ORDER BY d.sort_key, d.reference_code " : "ORDER BY e.sort_key, e.reference_code ") +
          `LIMIT ?`
      )
      .bind(...params, MATCH_CAP + 1)
      .all<Candidate>();
    return { candidates: rows.results, overflow: rows.results.length > MATCH_CAP };
  }

  private async getEntriesByCodes(codes: string[]): Promise<EntryRecord[]> {
    if (codes.length === 0) return [];
    const rows = await this.db
      .prepare(`SELECT ${ENTRY_COLUMNS} FROM entries e WHERE e.reference_code IN (${codes.map(() => "?").join(",")})`)
      .bind(...codes)
      .all<EntryRow>();
    const byCode = new Map(rows.results.map((row) => [row.reference_code, mapEntryRow(row)]));
    return codes.flatMap((code) => byCode.get(code) ?? []);
  }

  async getEntryByCode(code: string): Promise<EntryRecord | null> {
    const [entry] = await this.getEntriesByCodes([code]);
    return entry ?? null;
  }

  /** Newest from the same app, topped up with newest sharing the first tag. */
  async getRelatedEntries(entry: EntryRecord, limit: number): Promise<EntryRecord[]> {
    const codes: string[] = [];
    const sources: FacetFilter[] = [["app", entry.app_slug]];
    if (entry.tags.length > 0) sources.push(["tag", slugify(entry.tags[0])]);

    for (const [facet, value] of sources) {
      if (codes.length >= limit) break;
      const rows = await this.db
        .prepare(
          `SELECT reference_code FROM entry_facets WHERE facet = ? AND value = ? ` +
            `ORDER BY sort_key, reference_code LIMIT ?`
        )
        .bind(facet, value, limit + codes.length + 1)
        .all<{ reference_code: string }>();
      for (const { reference_code } of rows.results) {
        if (codes.length >= limit) break;
        if (reference_code !== entry.reference_code && !codes.includes(reference_code)) codes.push(reference_code);
      }
    }

    return this.getEntriesByCodes(codes);
  }

  async listApps(params: { q?: string; category?: string; limit: number; offset: number }): Promise<PagedResult<AppRecord>> {
    const where: string[] = [];
    const sqlParams: unknown[] = [];

    if (params.q?.trim()) {
      const pattern = `%${likeTerm(params.q)}%`;
      where.push("(LOWER(name) LIKE ? OR slug LIKE ?)");
      sqlParams.push(pattern, pattern);
    }
    if (params.category?.trim()) {
      // Accepts either the source category name or the canonical app_category.
      where.push("(LOWER(categories_json) LIKE ? OR app_category = ?)");
      sqlParams.push(`%"${likeTerm(params.category)}"%`, slugify(params.category));
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    // Filtered: count in the same pass. Unfiltered: use the precomputed total.
    const rows = await this.db
      .prepare(
        `SELECT slug, name, entry_count, video_count, categories_json, guide_path, featured` +
          `${whereSql ? ", COUNT(*) OVER () AS total" : ""} ` +
          `FROM apps ${whereSql} ORDER BY entry_count DESC, name ASC LIMIT ? OFFSET ?`
      )
      .bind(...sqlParams, params.limit, params.offset)
      .all<AppRow & { total?: number }>();

    return {
      items: rows.results.map(mapAppRow),
      total: whereSql ? Number(rows.results[0]?.total ?? 0) : await this.count("stat", "apps"),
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
      ? [`%${likeTerm(params.q)}%`, `%${likeTerm(params.q)}%`]
      : [];

    const rows = await this.db
      .prepare(
        `SELECT name, slug, entry_count AS count${whereSql ? ", COUNT(*) OVER () AS total" : ""} ` +
          `FROM tags ${whereSql} ORDER BY entry_count DESC, name ASC LIMIT ?`
      )
      .bind(...sqlParams, params.limit)
      .all<TagCount & { total?: number }>();

    return {
      items: rows.results.map(({ name, slug, count }) => ({ name, slug, count })),
      total: whereSql ? Number(rows.results[0]?.total ?? 0) : await this.count("stat", "tags"),
    };
  }

  async listCategories(): Promise<{ categories: CategoryCount[]; kinds: KindCount[] }> {
    const rows = await this.db
      .prepare(`SELECT facet, value, label, entry_count AS count FROM facet_counts WHERE facet IN ('category', 'kind')`)
      .all<{ facet: string; value: string; label: string; count: number }>();
    const sorted = rows.results.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    return {
      categories: sorted
        .filter((r) => r.facet === "category")
        .map((r) => ({ name: r.label, slug: r.value, count: r.count })),
      kinds: sorted.filter((r) => r.facet === "kind").map((r) => ({ name: r.value, count: r.count })),
    };
  }

  async getStats(): Promise<StatsSummary> {
    const rows = await this.db
      .prepare(`SELECT value, entry_count FROM facet_counts WHERE facet = 'stat'`)
      .all<{ value: string; entry_count: number }>();
    const stats = new Map(rows.results.map((r) => [r.value, r.entry_count]));

    return {
      entries: stats.get("entries") ?? 0,
      videos: stats.get("videos") ?? 0,
      apps: stats.get("apps") ?? 0,
      tags: stats.get("tags") ?? 0,
      categories: stats.get("categories") ?? 0,
    };
  }

  async listTaxonomyCounts(): Promise<TaxonomyCount[]> {
    const rows = await this.db
      .prepare(
        `SELECT facet, value, entry_count AS count FROM facet_counts ` +
          `WHERE facet IN ('app_category', 'user_flow', 'screen_type', 'ui_element', 'interaction_type')`
      )
      .all<TaxonomyCount>();
    return rows.results;
  }
}
