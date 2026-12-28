import type { EntryQuery } from "../types.ts";
import { taxonomySlugify } from "./taxonomy-vocab.ts";

export type FacetFilter = readonly [facet: string, value: string];

/** Each distinct filter adds database reads, so one search may only combine a few. */
export const MAX_FILTERS = 6;

export class BadRequestError extends Error {}

/** Turns a query's filters into (facet, value) pairs that must all match. */
export function toFacetFilters(query: EntryQuery): FacetFilter[] {
  const filters: FacetFilter[] = [];
  const add = (facet: string, value: string | undefined) => {
    if (value?.trim()) filters.push([facet, taxonomySlugify(value)]);
  };
  add("kind", query.kind);
  add("app", query.app);
  add("category", query.category);
  add("app_category", query.app_category);
  add("user_flow", query.user_flow);
  add("screen_type", query.screen_type);
  for (const tag of (query.tags ?? []).slice(0, 6)) add("tag", tag);
  for (const value of (query.ui_elements ?? []).slice(0, 6)) add("ui_element", value);
  for (const value of (query.interaction_types ?? []).slice(0, 6)) add("interaction_type", value);
  if (typeof query.has_video === "boolean") filters.push(["has_video", query.has_video ? "1" : "0"]);
  // Repeating a filter changes nothing but the cost, so keep one of each.
  const unique = [...new Map(filters.map((f) => [f.join("\0"), f])).values()];
  if (unique.length > MAX_FILTERS) throw new BadRequestError(`Use at most ${MAX_FILTERS} filters in one search.`);
  return unique;
}
