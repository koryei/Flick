export type EntryKind = "shots" | "motion" | "appsites" | "apps";

export interface RawIndexEntry {
  code: string;
  k: string;
  app: string;
  as: string;
  t: string;
  c: string | null;
  d: string;
  tags: string[];
  p: string | null;
  v: string | null;
  g: string | null;
  w: number | null;
  h: number | null;
  s: number | null;
  dt: number | null;
}

export interface EntryRecord {
  reference_code: string;
  kind: EntryKind;
  app: string;
  app_slug: string;
  title: string;
  category: string | null;
  description: string;
  tags: string[];
  poster_path: string | null;
  video_path: string | null;
  guide_path: string | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  date_ms: number | null;
  has_video: boolean;
  app_category: string | null;
  user_flow: string | null;
  screen_type: string | null;
  ui_elements: string[];
  interaction_types: string[];
}

export interface PublicEntry extends EntryRecord {
  poster_url: string | null;
  video_url: string | null;
  github_poster_url: string | null;
  github_video_url: string | null;
  github_guide_url: string | null;
  raw_guide_url: string | null;
  api_url: string;
  guide_api_url: string;
  web_url: string;
}

export interface AppRecord {
  slug: string;
  name: string;
  entry_count: number;
  video_count: number;
  categories: string[];
  guide_path: string | null;
  featured: boolean;
}

export interface PublicApp extends AppRecord {
  github_guide_url: string | null;
  raw_guide_url: string | null;
  api_url: string;
  web_url: string;
}

export interface KitGroup {
  flow: string | null;
  flow_label: string;
  entries: PublicEntry[];
}

export interface AppKit {
  app: PublicApp;
  groups: KitGroup[];
  recording_count: number;
  total_capped?: boolean;
}

export interface TagCount {
  name: string;
  slug: string;
  count: number;
}

export interface CategoryCount {
  name: string;
  slug: string;
  count: number;
}

export interface KindCount {
  name: string;
  count: number;
}

export type SortOrder = "newest" | "title" | "app" | "duration";

export interface EntryQuery {
  q?: string;
  app?: string;
  kind?: string;
  category?: string;
  tags?: string[];
  has_video?: boolean;
  app_category?: string;
  user_flow?: string;
  screen_type?: string;
  ui_elements?: string[];
  interaction_types?: string[];
  sort?: SortOrder;
  limit: number;
  offset: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  /** True when more entries match than were counted; total is then a floor. */
  total_capped?: boolean;
}

export type EntryTaxonomy = Pick<
  EntryRecord,
  "app_category" | "user_flow" | "screen_type" | "ui_elements" | "interaction_types"
>;

export interface TaxonomyCount {
  facet: string;
  value: string;
  count: number;
}

export interface CreditInfo {
  source: string;
  author: string;
  website: string;
  repository: string;
  commit: string;
  note: string;
  media_policy: string;
  data_safety_note: string;
  removal_contact: string;
}

export interface AppConfig {
  siteUrl: string;
  apiUrl: string;
  mcpUrl: string;
  sourceRepo: string;
  sourceWebsite: string;
  sourceCommit: string;
  sourceCommitDate: string;
  syncedAt: string;
  removalContact: string;
  apiRateLimit: { limit: number; periodSeconds: number };
  mcpRateLimit: { limit: number; periodSeconds: number };
}

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  DB?: D1Database;
  API_RATE_LIMITER?: RateLimitBinding;
  MCP_RATE_LIMITER?: RateLimitBinding;
  SITE_URL?: string;
  API_URL?: string;
  MCP_URL?: string;
  REMOVAL_CONTACT?: string;
  SOURCE_REPO?: string;
  SOURCE_WEBSITE?: string;
  // Secrets, set with `wrangler secret put`. See docs/AUTH.md.
  GITHUB_CLIENT_ID_AARAV?: string;
  GITHUB_CLIENT_SECRET_AARAV?: string;
  GITHUB_CLIENT_ID_KORYEI?: string;
  GITHUB_CLIENT_SECRET_KORYEI?: string;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface GuideResult {
  reference_code: string;
  app: string;
  title: string;
  guide_path: string;
  raw_guide_url: string;
  github_guide_url: string;
  markdown: string;
  cached: boolean;
  content_warning: string;
}

export interface StatsSummary {
  entries: number;
  videos: number;
  apps: number;
  tags: number;
  categories: number;
}
