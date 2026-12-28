import { REMOVALS } from "../generated/removals.ts";
import { isRemoved } from "../lib/removals.ts";
import { buildGithubBlobUrl, buildLibraryMediaPath, buildRawGithubUrl } from "../lib/safe-url.ts";
import {
  TAXONOMY_SCHEMA_VERSION,
  TAXONOMY_VOCABULARIES,
  getTaxonomyTerm,
  resolveTaxonomySlug,
  taxonomySlugify,
  type TaxonomyDimension,
} from "../lib/taxonomy-vocab.ts";
import type { IndexRepository } from "../repositories/interface.ts";
import type {
  AppConfig,
  AppKit,
  AppRecord,
  CategoryCount,
  EntryQuery,
  EntryRecord,
  KindCount,
  KitGroup,
  PagedResult,
  PublicApp,
  PublicEntry,
  SortOrder,
  StatsSummary,
  TagCount,
} from "../types.ts";

const VALID_KINDS = new Set(["shots", "motion", "appsites", "apps"]);
const VALID_SORTS = new Set<SortOrder>(["newest", "title", "app", "duration"]);

/** Most recordings any app has today is well below this, so one bounded read covers a kit. */
export const KIT_ENTRY_LIMIT = 200;

/** Deep enough to page the whole current index at the default page size (last offset 2,976). */
export const MAX_OFFSET = 3000;

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  // A missing value means "use the default"; Number(null) would read it as 0.
  if (value === null || value === undefined || value === "") return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

const TAXONOMY_FACETS: Record<TaxonomyDimension, string> = {
  app_categories: "app_category",
  user_flows: "user_flow",
  screen_types: "screen_type",
  ui_elements: "ui_element",
  interaction_types: "interaction_type",
};

function splitList(value: string | string[] | null | undefined): string[] {
  return [value ?? []].flat().flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean).slice(0, 6);
}

/** Accepts a slug, label or alias. Unknown words are kept so they match nothing. */
function toSlug(dimension: TaxonomyDimension, value: string): string {
  return resolveTaxonomySlug(dimension, value) ?? taxonomySlugify(value);
}

export class LibraryService {
  private readonly repo: IndexRepository;
  private readonly config: AppConfig;
  private readonly removals: ReadonlySet<string>;

  constructor(repo: IndexRepository, config: AppConfig, removals: ReadonlySet<string> = REMOVALS) {
    this.repo = repo;
    this.config = config;
    this.removals = removals;
  }

  toPublicEntry(entry: EntryRecord): PublicEntry {
    const posterRepoPath = buildLibraryMediaPath(entry.poster_path);
    const videoRepoPath = buildLibraryMediaPath(entry.video_path);

    return {
      ...entry,
      poster_url: buildRawGithubUrl(this.config.sourceRepo, this.config.sourceCommit, posterRepoPath),
      video_url: buildRawGithubUrl(this.config.sourceRepo, this.config.sourceCommit, videoRepoPath),
      github_poster_url: buildGithubBlobUrl(this.config.sourceRepo, this.config.sourceCommit, posterRepoPath),
      github_video_url: buildGithubBlobUrl(this.config.sourceRepo, this.config.sourceCommit, videoRepoPath),
      github_guide_url: buildGithubBlobUrl(this.config.sourceRepo, this.config.sourceCommit, entry.guide_path),
      raw_guide_url: buildRawGithubUrl(this.config.sourceRepo, this.config.sourceCommit, entry.guide_path),
      api_url: `${this.config.apiUrl}/v1/entries/${entry.reference_code}`,
      guide_api_url: `${this.config.apiUrl}/v1/entries/${entry.reference_code}/guide`,
      web_url: `${this.config.siteUrl}/?code=${entry.reference_code}`,
    };
  }

  toPublicApp(app: AppRecord): PublicApp {
    return {
      ...app,
      github_guide_url: buildGithubBlobUrl(this.config.sourceRepo, this.config.sourceCommit, app.guide_path),
      raw_guide_url: buildRawGithubUrl(this.config.sourceRepo, this.config.sourceCommit, app.guide_path),
      api_url: `${this.config.apiUrl}/v1/apps/${encodeURIComponent(app.slug)}`,
      web_url: `${this.config.siteUrl}/?app=${encodeURIComponent(app.name)}`,
    };
  }

  async searchEntries(raw: {
    q?: string | null;
    app?: string | null;
    kind?: string | null;
    category?: string | null;
    tag?: string | string[] | null;
    has_video?: string | boolean | null;
    sort?: string | null;
    limit?: string | number | null;
    offset?: string | number | null;
    app_category?: string | null;
    user_flow?: string | null;
    screen_type?: string | null;
    ui_element?: string | string[] | null;
    interaction_type?: string | string[] | null;
  }): Promise<PagedResult<PublicEntry>> {
    const kind = raw.kind && VALID_KINDS.has(raw.kind.toLowerCase()) ? raw.kind.toLowerCase() : undefined;
    const sort: SortOrder =
      raw.sort && VALID_SORTS.has(raw.sort.toLowerCase() as SortOrder)
        ? (raw.sort.toLowerCase() as SortOrder)
        : "newest";

    let tags: string[] = [];
    if (Array.isArray(raw.tag)) {
      tags = raw.tag.flatMap((t) => t.split(",")).map((t) => t.trim()).filter(Boolean);
    } else if (typeof raw.tag === "string" && raw.tag.trim()) {
      tags = raw.tag.split(",").map((t) => t.trim()).filter(Boolean);
    }

    let hasVideo: boolean | undefined;
    if (raw.has_video === true || raw.has_video === "true" || raw.has_video === "1") {
      hasVideo = true;
    } else if (raw.has_video === false || raw.has_video === "false" || raw.has_video === "0") {
      hasVideo = false;
    }

    const query: EntryQuery = {
      q: raw.q?.trim().slice(0, 120) || undefined,
      app: raw.app?.trim().slice(0, 80) || undefined,
      kind,
      category: raw.category?.trim().slice(0, 80) || undefined,
      tags: tags.slice(0, 6),
      app_category: raw.app_category?.trim() ? toSlug("app_categories", raw.app_category) : undefined,
      user_flow: raw.user_flow?.trim() ? toSlug("user_flows", raw.user_flow) : undefined,
      screen_type: raw.screen_type?.trim() ? toSlug("screen_types", raw.screen_type) : undefined,
      ui_elements: splitList(raw.ui_element).map((v) => toSlug("ui_elements", v)),
      interaction_types: splitList(raw.interaction_type).map((v) => toSlug("interaction_types", v)),
      has_video: hasVideo,
      sort,
      limit: clampInt(raw.limit, 24, 1, 100),
      offset: clampInt(raw.offset, 0, 0, MAX_OFFSET),
    };

    const result = await this.repo.searchEntries(query);
    return {
      ...result,
      items: result.items.filter((e) => !isRemoved(this.removals, e)).map((e) => this.toPublicEntry(e)),
    };
  }

  async getEntry(code: string): Promise<{ entry: PublicEntry; related: PublicEntry[] } | null> {
    const cleanCode = code.trim();
    if (!/^\d{1,20}$/.test(cleanCode) || this.removals.has(cleanCode)) return null;
    const entry = await this.repo.getEntryByCode(cleanCode);
    if (!entry || isRemoved(this.removals, entry)) return null;
    const related = await this.repo.getRelatedEntries(entry, 6);
    return {
      entry: this.toPublicEntry(entry),
      related: related.filter((r) => !isRemoved(this.removals, r)).map((r) => this.toPublicEntry(r)),
    };
  }

  async listApps(raw: {
    q?: string | null;
    category?: string | null;
    limit?: string | number | null;
    offset?: string | number | null;
  }): Promise<PagedResult<PublicApp>> {
    const result = await this.repo.listApps({
      q: raw.q?.trim().slice(0, 80) || undefined,
      category: raw.category?.trim().slice(0, 80) || undefined,
      limit: clampInt(raw.limit, 50, 1, 200),
      offset: clampInt(raw.offset, 0, 0, MAX_OFFSET),
    });
    return {
      ...result,
      items: result.items.filter((a) => !this.removals.has(a.slug.toLowerCase())).map((a) => this.toPublicApp(a)),
    };
  }

  async getApp(slug: string, raw: { limit?: string | number | null; offset?: string | number | null } = {}): Promise<{
    app: PublicApp;
    entries: PagedResult<PublicEntry>;
  } | null> {
    const clean = slug.trim().slice(0, 100);
    if (!clean || this.removals.has(clean.toLowerCase())) return null;
    const app = await this.repo.getAppBySlug(clean);
    if (!app || this.removals.has(app.slug.toLowerCase())) return null;
    const entries = await this.repo.getEntriesByAppSlug(
      app.slug,
      clampInt(raw.limit, 24, 1, 100),
      clampInt(raw.offset, 0, 0, MAX_OFFSET)
    );
    return {
      app: this.toPublicApp(app),
      entries: {
        ...entries,
        items: entries.items.filter((e) => !isRemoved(this.removals, e)).map((e) => this.toPublicEntry(e)),
      },
    };
  }

  /** Every recording for one app, grouped by user flow, in one bounded read. */
  async getAppKit(slug: string): Promise<AppKit | null> {
    const clean = slug.trim().slice(0, 100);
    if (!clean || this.removals.has(clean.toLowerCase())) return null;
    const app = await this.repo.getAppBySlug(clean);
    if (!app || this.removals.has(app.slug.toLowerCase())) return null;
    const page = await this.repo.getEntriesByAppSlug(app.slug, KIT_ENTRY_LIMIT, 0);
    const entries = page.items
      .filter((e) => e.kind !== "apps" && !isRemoved(this.removals, e))
      .sort(
        (a, b) =>
          (b.date_ms ?? 0) - (a.date_ms ?? 0) ||
          (a.reference_code < b.reference_code ? -1 : a.reference_code > b.reference_code ? 1 : 0)
      );
    const byFlow = new Map<string, EntryRecord[]>();
    for (const entry of entries) {
      const flow = entry.user_flow?.trim() || "";
      byFlow.set(flow, [...(byFlow.get(flow) ?? []), entry]);
    }
    const groups: KitGroup[] = [...byFlow.entries()]
      .map(([flow, items]) => ({
        flow: flow || null,
        flow_label: flow ? getTaxonomyTerm("user_flows", flow)?.label ?? flow : "Everything else",
        entries: items,
      }))
      .sort(
        (a, b) =>
          Number(a.flow === null) - Number(b.flow === null) ||
          b.entries.length - a.entries.length ||
          a.flow_label.localeCompare(b.flow_label)
      )
      .map((group) => ({ ...group, entries: group.entries.map((entry) => this.toPublicEntry(entry)) }));

    return {
      app: this.toPublicApp(app),
      groups,
      recording_count: entries.length,
      ...(page.total > KIT_ENTRY_LIMIT ? { total_capped: true } : {}),
    };
  }

  async listTags(raw: { q?: string | null; limit?: string | number | null }): Promise<{
    items: TagCount[];
    total: number;
  }> {
    return this.repo.listTags({
      q: raw.q?.trim().slice(0, 80) || undefined,
      limit: clampInt(raw.limit, 100, 1, 300),
    });
  }

  async listCategories(): Promise<{ categories: CategoryCount[]; kinds: KindCount[] }> {
    return this.repo.listCategories();
  }

  /** The controlled vocabulary for each filter, with how many entries use each term. */
  async listTaxonomy() {
    const rows = await this.repo.listTaxonomyCounts();
    const counts = new Map(rows.map((r) => [`${r.facet}:${r.value}`, r.count]));
    const dimensions = Object.entries(TAXONOMY_FACETS).map(([dimension, facet]) => [
      facet,
      TAXONOMY_VOCABULARIES[dimension as TaxonomyDimension]
        .map(({ slug, label }) => ({ slug, label, count: counts.get(`${facet}:${slug}`) ?? 0 }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    ]);
    return { schema_version: TAXONOMY_SCHEMA_VERSION, filters: Object.fromEntries(dimensions) };
  }

  async getStats(): Promise<StatsSummary> {
    return this.repo.getStats();
  }
}
