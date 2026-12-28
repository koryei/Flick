import assert from "node:assert/strict";
import { test } from "node:test";

import { handleApiRequest } from "../src/http/api-router.ts";
import { BadRequestError, toFacetFilters } from "../src/lib/entry-filters.ts";
import { getClientKey } from "../src/lib/rate-limit.ts";
import { D1Repository, FTS_SCAN_CAP, MATCH_CAP } from "../src/repositories/d1-repository.ts";
import { MAX_OFFSET } from "../src/services/library-service.ts";
import { createTestContext } from "./fixtures.ts";
import { bearer, createApp, signIn } from "./helpers.ts";

function seedSearchRows(
  sqlite: any,
  count: number,
  options: { tag?: string; tagFrom?: number } = {}
) {
  const insertEntry = sqlite.prepare(
    `INSERT INTO entries (reference_code, kind, app, app_slug, title, category, description, tags_json, ` +
      `poster_path, video_path, guide_path, width, height, duration_seconds, date_ms, has_video, sort_key, ` +
      `app_category, user_flow, screen_type, ui_elements_json, interaction_types_json) ` +
      `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertFts = sqlite.prepare(
    `INSERT INTO entries_fts (reference_code, title, app, category, tags_text, description) VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertFacet = sqlite.prepare(
    `INSERT INTO entry_facets (facet, value, sort_key, reference_code) VALUES ('tag', ?, ?, ?)`
  );
  for (let i = 0; i < count; i += 1) {
    const code = String(1_000_000_000 + i);
    const title = `Widget ${i}`;
    const tag = options.tag && i >= (options.tagFrom ?? 0) ? options.tag : null;
    const tagsJson = JSON.stringify(tag ? [tag] : []);
    insertEntry.run(
      code, "shots", "Widget App", "widget-app", title, null, "Widget description", tagsJson,
      null, "video.mp4", "guide.md", 100, 100, 1, 1000 - i, 1, i,
      "productivity", "onboarding", "feedback-state", "[]", "[]"
    );
    insertFts.run(code, title, "Widget App", "", tag ?? "", "Widget description");
    if (tag) insertFacet.run(tag, i, code);
  }
  if (options.tag) {
    sqlite
      .prepare(`INSERT INTO facet_counts (facet, value, label, entry_count) VALUES ('tag', ?, ?, ?)`)
      .run(options.tag, options.tag, count - (options.tagFrom ?? 0));
  }
}

const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_tags", arguments: {} } };

test("no MCP path runs tools without a key", async () => {
  const app = createApp();
  for (const path of ["/", "/openapi.json", "/api/openapi.json", "/openapi.json/"]) {
    const res = await app.call(`https://mcp.design.koryei.tech${path}`, { method: "POST", body: JSON.stringify(call) });
    assert.equal(res.status, 401, path);
  }
  assert.equal((await app.call("https://design.koryei.tech/mcp/openapi.json", { method: "POST", body: "{}" })).status, 401);
  assert.equal((await app.call("https://api.design.koryei.tech/openapi.json")).status, 200);
});

test("bad input gets an error response, not a crash", async () => {
  const app = createApp();
  const key = await (await signIn(app)).createKey();
  const res = await app.call("https://api.design.koryei.tech/v1/apps/%", { headers: { "X-API-Key": key } });
  assert.equal(res.status, 400);
  const body = (await res.json()) as any;
  assert.equal(body.error, "bad_request");
});

test("search totals cap at 500 matches and mark total_capped", async () => {
  const app = createApp();
  seedSearchRows(app.sqlite, MATCH_CAP + 20);
  const repo = new D1Repository(app.env.DB!);

  const byText = await repo.searchEntries({ q: "widget", sort: "newest", limit: 10, offset: 0 });
  assert.equal(byText.total, MATCH_CAP);
  assert.equal(byText.total_capped, true);
  assert.equal(byText.items.length, 10);

  const bySort = await repo.searchEntries({ sort: "title", limit: 10, offset: 0 });
  assert.equal(bySort.total, MATCH_CAP);
  assert.equal(bySort.total_capped, true);
  assert.equal(bySort.items.length, 10);
});

test("text search filters only the first full-text matches and sets total_capped when more existed", async () => {
  const app = createApp();
  seedSearchRows(app.sqlite, FTS_SCAN_CAP + 20, { tag: "fade", tagFrom: FTS_SCAN_CAP });
  const repo = new D1Repository(app.env.DB!);

  const result = await repo.searchEntries({ q: "widget", tags: ["fade"], limit: 10, offset: 0 });
  assert.equal(result.total, 0);
  assert.equal(result.total_capped, true);
});

test("repeated filters are dropped before counting toward the 6-filter limit", async () => {
  const filters = toFacetFilters({
    tags: ["Fade", "fade", "FADE"],
    ui_elements: ["button", "button"],
    kind: "shots",
    has_video: true,
    limit: 24,
    offset: 0,
  });
  assert.deepEqual(filters, [
    ["kind", "shots"],
    ["tag", "fade"],
    ["ui_element", "button"],
    ["has_video", "1"],
  ]);

  const app = createApp();
  const key = await (await signIn(app)).createKey();
  const repeated = Array.from({ length: 8 }, (_, i) => `tag=${i % 2 ? "fade" : "Fade"}`).join("&");
  const res = await app.call(`https://api.design.koryei.tech/v1/entries?${repeated}`, {
    headers: bearer(key),
  });
  assert.equal(res.status, 200);
});

test("a search allows 6 distinct filters and rejects a 7th", async () => {
  const six = toFacetFilters({
    app: "Bevel",
    kind: "shots",
    category: "Health & Fitness",
    app_category: "health-fitness",
    user_flow: "onboarding",
    screen_type: "paywall-checkout",
    limit: 24,
    offset: 0,
  });
  assert.equal(six.length, 6);

  assert.throws(
    () =>
      toFacetFilters({
        app: "Bevel",
        kind: "shots",
        category: "Health & Fitness",
        app_category: "health-fitness",
        user_flow: "onboarding",
        screen_type: "paywall-checkout",
        tags: ["Swipe"],
        limit: 24,
        offset: 0,
      }),
    (err: unknown) => err instanceof BadRequestError && /at most 6 filters/.test(err.message)
  );

  const app = createApp();
  const key = await (await signIn(app)).createKey();
  const headers = bearer(key);
  const base =
    "app=Bevel&kind=shots&category=Health%20%26%20Fitness&app_category=health-fitness" +
    "&user_flow=onboarding&screen_type=paywall-checkout";
  assert.equal((await app.call(`https://api.design.koryei.tech/v1/entries?${base}`, { headers })).status, 200);
  const rejected = await app.call(`https://api.design.koryei.tech/v1/entries?${base}&tag=Swipe`, { headers });
  assert.equal(rejected.status, 400);
  const body = (await rejected.json()) as any;
  assert.equal(body.error, "bad_request");
  assert.match(body.message, /at most 6 filters/);
});

test("addresses in one IPv6 /64 share a per-minute limit", () => {
  const key = (ip: string) => getClientKey(new Request("https://x.test/", { headers: { "CF-Connecting-IP": ip } }));
  assert.equal(key("2001:db8:1:2::1"), key("2001:db8:1:2:ffff:eeee:dddd:cccc"));
  assert.notEqual(key("2001:db8:1:2::1"), key("2001:db8:1:3::1"));
  assert.equal(key("203.0.113.7"), "203.0.113.7");
});

test("leaving out limit uses the default page size", async () => {
  const { library } = createTestContext();
  const page = await library.searchEntries({ limit: null, offset: null });
  assert.equal(page.limit, 24);
});

test("offsets are capped at MAX_OFFSET and still reach the last full page of the index", async () => {
  const ctx = createTestContext();
  const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };
  const get = async (path: string) =>
    (await handleApiRequest(new Request(`https://api.design.aarav.wtf${path}`), deps)).json();

  const entries = await get("/v1/entries?limit=24&offset=999999");
  assert.equal(entries.offset, MAX_OFFSET);
  const lastPage = await get("/v1/entries?limit=24&offset=2976");
  assert.equal(lastPage.offset, 2976);
  const apps = await get("/v1/apps?limit=50&offset=999999");
  assert.equal(apps.offset, MAX_OFFSET);
  const app = await get("/v1/apps/bevel?limit=24&offset=999999");
  assert.equal(app.entries.offset, MAX_OFFSET);

  const openapi = await get("/openapi.json");
  for (const path of ["/v1/entries", "/v1/apps", "/v1/apps/{slug}"]) {
    const offset = openapi.paths[path].get.parameters.find((p: { name: string }) => p.name === "offset");
    assert.equal(offset.schema.maximum, MAX_OFFSET, path);
  }
});

test("single-filter newest pages keep their order from D1", async () => {
  const app = createApp();
  seedSearchRows(app.sqlite, 5, { tag: "fade" });
  const repo = new D1Repository(app.env.DB!);
  const page = await repo.searchEntries({ tags: ["fade"], sort: "newest", limit: 2, offset: 2 });
  assert.equal(page.total, 5);
  assert.equal(page.offset, 2);
  assert.deepEqual(
    page.items.map((item) => item.reference_code),
    ["1000000002", "1000000003"]
  );
});
