import { buildGithubBlobUrl, buildLibraryMediaPath, buildRawGithubUrl } from "../lib/safe-url.ts";
import type { IndexRepository } from "../repositories/interface.ts";
import type {
  AppConfig,
  AppRecord,
  CategoryCount,
  EntryQuery,
  EntryRecord,
  KindCount,
  PagedResult,
  PublicApp,
  PublicEntry,
  SortOrder,
  StatsSummary,
  TagCount,
} from "../types.ts";

const VALID_KINDS = new Set(["shots", "motion", "appsites", "apps"]);
const VALID_SORTS = new Set<SortOrder>(["newest", "title", "app", "duration"]);

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

export class LibraryService {
  private readonly repo: IndexRepository;
  private readonly config: AppConfig;

  constructor(repo: IndexRepository, config: AppConfig) {
    this.repo = repo;
    this.config = config;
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
      has_video: hasVideo,
      sort,
      limit: clampInt(raw.limit, 24, 1, 100),
      offset: clampInt(raw.offset, 0, 0, 10000),
    };

    const result = await this.repo.searchEntries(query);
    return {
      ...result,
      items: result.items.map((e) => this.toPublicEntry(e)),
    };
  }

  async getEntry(code: string): Promise<{ entry: PublicEntry; related: PublicEntry[] } | null> {
    const cleanCode = code.trim();
    if (!/^\d{1,20}$/.test(cleanCode)) return null;
    const entry = await this.repo.getEntryByCode(cleanCode);
    if (!entry) return null;
    const related = await this.repo.getRelatedEntries(entry, 6);
    return {
      entry: this.toPublicEntry(entry),
      related: related.map((r) => this.toPublicEntry(r)),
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
      offset: clampInt(raw.offset, 0, 0, 10000),
    });
    return {
      ...result,
      items: result.items.map((a) => this.toPublicApp(a)),
    };
  }

  async getApp(slug: string, raw: { limit?: string | number | null; offset?: string | number | null } = {}): Promise<{
    app: PublicApp;
    entries: PagedResult<PublicEntry>;
  } | null> {
    const clean = slug.trim().slice(0, 100);
    if (!clean) return null;
    const app = await this.repo.getAppBySlug(clean);
    if (!app) return null;
    const entries = await this.repo.getEntriesByAppSlug(
      app.slug,
      clampInt(raw.limit, 24, 1, 100),
      clampInt(raw.offset, 0, 0, 10000)
    );
    return {
      app: this.toPublicApp(app),
      entries: {
        ...entries,
        items: entries.items.map((e) => this.toPublicEntry(e)),
      },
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

  async getStats(): Promise<StatsSummary> {
    return this.repo.getStats();
  }
}
