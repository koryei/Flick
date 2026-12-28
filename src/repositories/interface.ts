import type {
  AppRecord,
  CategoryCount,
  EntryQuery,
  EntryRecord,
  KindCount,
  PagedResult,
  StatsSummary,
  TagCount,
  TaxonomyCount,
} from "../types.ts";

export interface IndexRepository {
  searchEntries(query: EntryQuery): Promise<PagedResult<EntryRecord>>;
  getEntryByCode(code: string): Promise<EntryRecord | null>;
  getRelatedEntries(entry: EntryRecord, limit: number): Promise<EntryRecord[]>;
  listApps(params: { q?: string; category?: string; limit: number; offset: number }): Promise<PagedResult<AppRecord>>;
  getAppBySlug(slug: string): Promise<AppRecord | null>;
  getEntriesByAppSlug(slug: string, limit: number, offset: number): Promise<PagedResult<EntryRecord>>;
  listTags(params: { q?: string; limit: number }): Promise<{ items: TagCount[]; total: number }>;
  listCategories(): Promise<{ categories: CategoryCount[]; kinds: KindCount[] }>;
  getStats(): Promise<StatsSummary>;
  listTaxonomyCounts(): Promise<TaxonomyCount[]>;
}
