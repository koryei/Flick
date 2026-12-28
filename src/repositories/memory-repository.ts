import { toFacetFilters } from "../lib/entry-filters.ts";
import { taxonomySlugify } from "../lib/taxonomy-vocab.ts";
import type {
  AppRecord,
  CategoryCount,
  EntryKind,
  EntryQuery,
  EntryRecord,
  EntryTaxonomy,
  KindCount,
  PagedResult,
  RawIndexEntry,
  StatsSummary,
  TagCount,
  TaxonomyCount,
} from "../types.ts";
import type { IndexRepository } from "./interface.ts";

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

const UNCLASSIFIED: EntryTaxonomy = {
  app_category: null,
  user_flow: null,
  screen_type: null,
  ui_elements: [],
  interaction_types: [],
};

function facetValues(e: EntryRecord): Record<string, Array<string | null>> {
  return {
    kind: [e.kind],
    app: [e.app_slug],
    category: [e.category],
    app_category: [e.app_category],
    user_flow: [e.user_flow],
    screen_type: [e.screen_type],
    tag: e.tags,
    ui_element: e.ui_elements,
    interaction_type: e.interaction_types,
    has_video: [e.has_video ? "1" : "0"],
  };
}

function normalizeEntry(raw: RawIndexEntry, taxonomy: EntryTaxonomy = UNCLASSIFIED): EntryRecord {
  const kind = (raw.k === "motion" || raw.k === "appsites" || raw.k === "apps" ? raw.k : "shots") as EntryKind;
  return {
    reference_code: raw.code,
    kind,
    app: raw.app,
    app_slug: raw.as || slugify(raw.app),
    title: raw.t,
    category: raw.c ?? null,
    description: raw.d || "",
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    poster_path: raw.p ?? null,
    video_path: raw.v ?? null,
    guide_path: raw.g ?? null,
    width: raw.w ?? null,
    height: raw.h ?? null,
    duration_seconds: raw.s ?? null,
    date_ms: raw.dt ?? null,
    has_video: Boolean(raw.v),
    app_category: taxonomy.app_category,
    user_flow: taxonomy.user_flow,
    screen_type: taxonomy.screen_type,
    ui_elements: taxonomy.ui_elements,
    interaction_types: taxonomy.interaction_types,
  };
}

export class MemoryRepository implements IndexRepository {
  private readonly entries: EntryRecord[];
  private readonly byCode = new Map<string, EntryRecord>();
  private readonly searchText = new Map<string, string>();
  private readonly apps: AppRecord[];
  private readonly appBySlug = new Map<string, AppRecord>();
  private readonly tags: TagCount[];
  private readonly categories: CategoryCount[];
  private readonly kinds: KindCount[];
  private readonly stats: StatsSummary;

  constructor(rawEntries: RawIndexEntry[], taxonomy: Record<string, EntryTaxonomy> = {}) {
    this.entries = rawEntries.map((raw) => normalizeEntry(raw, taxonomy[raw.code]));

    const appMap = new Map<string, { slug: string; name: string; entry_count: number; video_count: number; categories: Set<string>; guide_path: string | null }>();
    const tagMap = new Map<string, number>();
    const catMap = new Map<string, number>();
    const kindMap = new Map<string, number>();

    let videoCount = 0;
    for (const e of this.entries) {
      this.byCode.set(e.reference_code, e);
      this.searchText.set(
        e.reference_code,
        [e.reference_code, e.title, e.app, e.category || "", e.tags.join(" "), e.description]
          .join(" ")
          .toLowerCase()
      );
      if (e.has_video) videoCount += 1;
      kindMap.set(e.kind, (kindMap.get(e.kind) || 0) + 1);
      if (e.category) catMap.set(e.category, (catMap.get(e.category) || 0) + 1);
      for (const tag of e.tags) tagMap.set(tag, (tagMap.get(tag) || 0) + 1);

      let appRec = appMap.get(e.app_slug);
      if (!appRec) {
        appRec = {
          slug: e.app_slug,
          name: e.app,
          entry_count: 0,
          video_count: 0,
          categories: new Set<string>(),
          guide_path: e.kind === "apps" ? e.guide_path : null,
        };
        appMap.set(e.app_slug, appRec);
      }
      appRec.entry_count += 1;
      if (e.has_video) appRec.video_count += 1;
      if (e.category) appRec.categories.add(e.category);
      if (!appRec.guide_path && e.guide_path && e.guide_path.startsWith("guides/apps/")) {
        appRec.guide_path = e.guide_path;
      }
    }

    this.apps = [...appMap.values()]
      .map((a) => ({
        slug: a.slug,
        name: a.name,
        entry_count: a.entry_count,
        video_count: a.video_count,
        categories: [...a.categories].sort(),
        guide_path: a.guide_path,
        featured: false,
      }))
      .sort((a, b) => b.entry_count - a.entry_count || a.name.localeCompare(b.name));

    for (const a of this.apps) this.appBySlug.set(a.slug, a);

    this.tags = [...tagMap.entries()]
      .map(([name, count]) => ({ name, slug: slugify(name), count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    this.categories = [...catMap.entries()]
      .map(([name, count]) => ({ name, slug: slugify(name), count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    this.kinds = [...kindMap.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    this.stats = {
      entries: this.entries.length,
      videos: videoCount,
      apps: this.apps.length,
      tags: this.tags.length,
      categories: this.categories.length,
    };
  }

  async searchEntries(query: EntryQuery): Promise<PagedResult<EntryRecord>> {
    const terms = (query.q || "")
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const filters = toFacetFilters(query);

    const matched = this.entries.filter((e) => {
      const values = facetValues(e);
      if (!filters.every(([facet, wanted]) => values[facet].some((v) => v && taxonomySlugify(v) === wanted))) {
        return false;
      }
      if (terms.length > 0) {
        const hay = this.searchText.get(e.reference_code) || "";
        for (const term of terms) {
          if (!hay.includes(term)) return false;
        }
      }
      return true;
    });

    const sort = query.sort || "newest";
    matched.sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "app") return a.app.localeCompare(b.app) || a.title.localeCompare(b.title);
      if (sort === "duration") return (b.duration_seconds || 0) - (a.duration_seconds || 0);
      return (b.date_ms || 0) - (a.date_ms || 0) || a.reference_code.localeCompare(b.reference_code);
    });

    return {
      items: matched.slice(query.offset, query.offset + query.limit),
      total: matched.length,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async getEntryByCode(code: string): Promise<EntryRecord | null> {
    return this.byCode.get(code) || null;
  }

  async getRelatedEntries(entry: EntryRecord, limit: number): Promise<EntryRecord[]> {
    const tagSet = new Set(entry.tags.map((t) => t.toLowerCase()));
    const scored: Array<{ item: EntryRecord; score: number }> = [];

    for (const candidate of this.entries) {
      if (candidate.reference_code === entry.reference_code) continue;
      let score = 0;
      if (candidate.app_slug === entry.app_slug) score += 4;
      if (entry.category && candidate.category === entry.category) score += 1;
      for (const tag of candidate.tags) {
        if (tagSet.has(tag.toLowerCase())) score += 2;
      }
      if (candidate.has_video) score += 0.5;
      if (score >= 2) scored.push({ item: candidate, score });
    }

    scored.sort((a, b) => b.score - a.score || (b.item.date_ms || 0) - (a.item.date_ms || 0));
    return scored.slice(0, limit).map((s) => s.item);
  }

  async listApps(params: { q?: string; category?: string; limit: number; offset: number }): Promise<PagedResult<AppRecord>> {
    const q = (params.q || "").toLowerCase().trim();
    const cat = (params.category || "").toLowerCase().trim();
    const filtered = this.apps.filter((a) => {
      if (q && !a.name.toLowerCase().includes(q) && !a.slug.includes(q)) return false;
      if (cat && !a.categories.some((c) => c.toLowerCase() === cat || slugify(c) === slugify(cat))) return false;
      return true;
    });
    return {
      items: filtered.slice(params.offset, params.offset + params.limit),
      total: filtered.length,
      limit: params.limit,
      offset: params.offset,
    };
  }

  async getAppBySlug(slug: string): Promise<AppRecord | null> {
    return this.appBySlug.get(slugify(slug)) || null;
  }

  async getEntriesByAppSlug(slug: string, limit: number, offset: number): Promise<PagedResult<EntryRecord>> {
    const normalized = slugify(slug);
    const items = this.entries.filter((e) => e.app_slug === normalized);
    return {
      items: items.slice(offset, offset + limit),
      total: items.length,
      limit,
      offset,
    };
  }

  async listTags(params: { q?: string; limit: number }): Promise<{ items: TagCount[]; total: number }> {
    const q = (params.q || "").toLowerCase().trim();
    const filtered = q
      ? this.tags.filter((t) => t.name.toLowerCase().includes(q) || t.slug.includes(q))
      : this.tags;
    return {
      items: filtered.slice(0, params.limit),
      total: filtered.length,
    };
  }

  async listCategories(): Promise<{ categories: CategoryCount[]; kinds: KindCount[] }> {
    return { categories: this.categories, kinds: this.kinds };
  }

  async getStats(): Promise<StatsSummary> {
    return this.stats;
  }

  async listTaxonomyCounts(): Promise<TaxonomyCount[]> {
    const counts = new Map<string, TaxonomyCount>();
    for (const entry of this.entries) {
      const values = facetValues(entry);
      for (const facet of ["app_category", "user_flow", "screen_type", "ui_element", "interaction_type"]) {
        for (const value of values[facet]) {
          if (!value) continue;
          const row = counts.get(`${facet}:${value}`) ?? { facet, value, count: 0 };
          row.count += 1;
          counts.set(`${facet}:${value}`, row);
        }
      }
    }
    return [...counts.values()];
  }
}
