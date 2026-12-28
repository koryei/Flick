import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";

// @ts-ignore: plain JavaScript build script
import { buildTaxonomyPayload } from "../scripts/build-taxonomy.mjs";
// @ts-ignore: plain JavaScript build script
import { buildSeedSql } from "../scripts/seed-sql.mjs";
import { D1Repository } from "../src/repositories/d1-repository.ts";
import { MemoryRepository } from "../src/repositories/memory-repository.ts";
import type { D1Database, D1PreparedStatement, EntryQuery } from "../src/types.ts";
import { SAMPLE_ENTRIES } from "./fixtures.ts";

/** Runs the real schema, seed and SQL in SQLite, behind D1's interface. */
async function sqliteRepository() {
  const taxonomy = buildTaxonomyPayload(SAMPLE_ENTRIES);
  const db = new DatabaseSync(":memory:");
  db.exec(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  db.exec(buildSeedSql({ meta: {}, entries: SAMPLE_ENTRIES }, { apps: [], tags: [], categories: [] }, taxonomy));

  const statement = (sql: string, values: any[] = []): D1PreparedStatement => ({
    bind: (...next) => statement(sql, next),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
  });
  const d1: D1Database = { prepare: (sql) => statement(sql) };
  return { d1: new D1Repository(d1), memory: new MemoryRepository(SAMPLE_ENTRIES, taxonomy.entries), taxonomy };
}

describe("taxonomy filtering", () => {
  it("returns the same entries from D1 as from memory for every filter value", async () => {
    const { d1, memory, taxonomy } = await sqliteRepository();
    const queries: Array<Partial<EntryQuery>> = [{}, { sort: "title" }];
    for (const tax of Object.values<any>(taxonomy.entries)) {
      queries.push({ app: tax.app }, { app_category: tax.app_category ?? undefined });
      queries.push({ user_flow: tax.user_flow ?? undefined, screen_type: tax.screen_type ?? undefined });
      queries.push({ ui_elements: tax.ui_elements.slice(0, 2), sort: "title" });
      queries.push({ interaction_types: tax.interaction_types.slice(0, 2), has_video: true });
    }
    queries.push({ q: "carousel" }, { q: "carousel", app: "bevel" }, { user_flow: "no-such-flow" });

    for (const query of queries) {
      const full = { limit: 10, offset: 0, ...query };
      const [fromD1, fromMemory] = await Promise.all([d1.searchEntries(full), memory.searchEntries(full)]);
      assert.deepEqual(
        fromD1.items.map((e) => e.reference_code),
        fromMemory.items.map((e) => e.reference_code),
        JSON.stringify(query)
      );
      assert.equal(fromD1.total, fromMemory.total, JSON.stringify(query));
    }
  });
});
