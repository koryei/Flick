import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

// @ts-ignore: plain JavaScript build script
import { buildSeedSql } from "../scripts/seed-sql.mjs";
// @ts-ignore: plain JavaScript build script
import { buildTaxonomyPayload } from "../scripts/build-taxonomy.mjs";
import { REMOVALS } from "../src/generated/removals.ts";
import { isRemoved, parseRemovals } from "../src/lib/removals.ts";
import { MemoryRepository } from "../src/repositories/memory-repository.ts";
import { GuideService } from "../src/services/guide-service.ts";
import { LibraryService } from "../src/services/library-service.ts";
import { createConfig } from "../src/config.ts";
import { SAMPLE_ENTRIES } from "./fixtures.ts";

describe("REMOVALS.txt workflow", () => {
  it("parses slugs and reference codes while ignoring comments and blanks", () => {
    const parsed = parseRemovals(`
      # comment line

      Example-App   # trailing comment
      1641945550
    `);
    assert.deepEqual([...parsed].sort(), ["1641945550", "example-app"]);
    assert.equal(isRemoved(parsed, { code: "1641945550", as: "bevel" }), true);
    assert.equal(isRemoved(parsed, { code: "9999999999", as: "example-app" }), true);
    assert.equal(isRemoved(parsed, { code: "9999999999", as: "other-app" }), false);
  });

  it("keeps src/generated/removals.ts in sync with REMOVALS.txt", async () => {
    const fileText = await readFile(new URL("../REMOVALS.txt", import.meta.url), "utf8");
    assert.deepEqual([...REMOVALS].sort(), [...parseRemovals(fileText)].sort());
  });

  it("hides removed entries and apps from LibraryService and GuideService", async () => {
    const removals = parseRemovals("bevel\n4425726747\n");
    const repo = new MemoryRepository(SAMPLE_ENTRIES);
    const config = createConfig();
    const library = new LibraryService(repo, config, removals);
    const guides = new GuideService({
      repo,
      config,
      removals,
      fetchFn: async () => new Response("# Guide", { status: 200 }),
    });

    assert.equal(await library.getEntry("1641945550"), null);
    assert.equal(await library.getEntry("4425726747"), null);
    assert.equal(await library.getApp("bevel"), null);
    assert.equal(await library.getAppKit("bevel"), null);
    assert.equal(await guides.getGuideByCode("1641945550"), null);

    const search = await library.searchEntries({ limit: 20 });
    assert.deepEqual(search.items.map((e) => e.reference_code), ["1182766116"]);

    const apps = await library.listApps({ limit: 20 });
    assert.ok(!apps.items.some((a) => a.slug === "bevel"));
  });

  it("hides removed entries from app kits", async () => {
    const removals = parseRemovals("1182766116\n");
    const repo = new MemoryRepository(SAMPLE_ENTRIES);
    const library = new LibraryService(repo, createConfig(), removals);
    const kit = await library.getAppKit("chatgpt");
    assert.ok(kit);
    assert.equal(kit.recording_count, 0);
    assert.deepEqual(kit.groups, []);
  });

  it("skips removed entries and apps when generating seed.sql", () => {
    const removals = parseRemovals("bevel\n4425726747\n");
    const taxonomy = buildTaxonomyPayload(SAMPLE_ENTRIES);
    const facets = {
      apps: [
        { slug: "bevel", name: "Bevel", entry_count: 2, video_count: 1, categories: [], guide_path: null, featured: false },
        { slug: "chatgpt", name: "ChatGPT", entry_count: 1, video_count: 1, categories: [], guide_path: null, featured: false },
      ],
      tags: [],
      categories: [],
    };
    const sql = buildSeedSql({ meta: {}, entries: SAMPLE_ENTRIES }, facets, taxonomy, removals);
    assert.ok(!sql.includes("'1641945550'"));
    assert.ok(!sql.includes("'4425726747'"));
    assert.ok(!sql.includes("'bevel'"));
    assert.ok(sql.includes("'1182766116'"));
  });
});
