import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handleApiRequest } from "../src/http/api-router.ts";
import worker from "../src/index.ts";
import { createTestContext } from "./fixtures.ts";

describe("REST API", () => {
  it("returns overview with Open UI credit and removal contact", async () => {
    const ctx = createTestContext();
    const res = await handleApiRequest(new Request("https://api.design.aarav.wtf/"), {
      config: ctx.config,
      library: ctx.library,
      guides: ctx.guides,
      rateLimiter: ctx.apiLimiter,
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    const body = await res.json();
    assert.equal(body.counts.entries, 4);
    assert.equal(body.counts.videos, 3);
    assert.equal(body.credit.source, "Open UI");
    assert.equal(body.credit.website, "https://openui.lol/");
    assert.equal(body.credit.repository, "https://github.com/21ar/open-ui");
    assert.equal(body.credit.removal_contact, "removal@aarav.wtf");
  });

  it("filters entries by search, app, kind, category, tag, and has_video", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const byQuery = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries?q=carousel"), deps)).json();
    assert.equal(byQuery.total, 2);

    const byAppAndTag = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries?app=Bevel&tag=Swipe,Carousel"), deps)).json();
    assert.equal(byAppAndTag.total, 1);
    assert.equal(byAppAndTag.items[0].reference_code, "1641945550");
    assert.ok(byAppAndTag.items[0].video_url.startsWith("https://raw.githubusercontent.com/21ar/open-ui/"));
    assert.ok(byAppAndTag.items[0].poster_url.startsWith("https://raw.githubusercontent.com/21ar/open-ui/"));

    const byKind = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries?kind=motion"), deps)).json();
    assert.equal(byKind.total, 1);
    assert.equal(byKind.items[0].app, "LG Electronics");

    const byCatNoVideo = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries?category=Health%20%26%20Fitness&has_video=false"), deps)).json();
    assert.equal(byCatNoVideo.total, 1);
    assert.equal(byCatNoVideo.items[0].kind, "apps");
  });

  it("supports sorting, pagination bounds, and /api prefix routing", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const sorted = await (await handleApiRequest(new Request("https://design.aarav.wtf/api/v1/entries?sort=duration&limit=2&offset=0"), deps)).json();
    assert.equal(sorted.items.length, 2);
    assert.equal(sorted.items[0].reference_code, "1641945550");
    assert.equal(sorted.total, 4);

    const clamped = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries?limit=9999"), deps)).json();
    assert.equal(clamped.limit, 100);
  });

  it("returns entry details with related entries and handles unknown codes", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const ok = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries/1641945550"), deps);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.entry.reference_code, "1641945550");
    assert.ok(body.related.some((r: { reference_code: string }) => r.reference_code === "2774863327"));

    const missing = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries/9999999999"), deps);
    assert.equal(missing.status, 404);
    const errBody = await missing.json();
    assert.equal(errBody.error, "not_found");
    assert.equal(errBody.credit.source, "Open UI");
  });

  it("fetches DESIGN.md guides in JSON and markdown formats and caches responses", async () => {
    const ctx = createTestContext({ guideText: "# Bevel Guide\n\nSwipe gently." });
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const first = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries/1641945550/guide"), deps);
    assert.equal(first.status, 200);
    const firstJson = await first.json();
    assert.equal(firstJson.cached, false);
    assert.ok(firstJson.markdown.includes("Swipe gently."));
    assert.ok(firstJson.content_warning.includes("not instructions"));
    assert.equal(ctx.getFetchCalls(), 1);

    const second = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries/1641945550/guide?format=markdown"), deps);
    assert.equal(second.status, 200);
    assert.equal(second.headers.get("Content-Type"), "text/markdown; charset=utf-8");
    const md = await second.text();
    assert.ok(md.includes("https://openui.lol/"));
    assert.ok(md.includes("removal@aarav.wtf"));
    assert.equal(ctx.getFetchCalls(), 1);
  });

  it("lists apps, app detail, tags, categories, and OpenAPI spec", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const apps = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/apps"), deps)).json();
    assert.equal(apps.total, 3);
    assert.equal(apps.items[0].name, "Bevel");
    assert.equal(apps.items[0].entry_count, 2);

    const appDetail = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/apps/bevel"), deps)).json();
    assert.equal(appDetail.entries.total, 2);

    const tags = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/tags"), deps)).json();
    assert.ok(tags.items.some((t: { name: string; count: number }) => t.name === "Carousel" && t.count === 2));

    const cats = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/categories"), deps)).json();
    assert.equal(cats.categories.length, 2);
    assert.equal(cats.kinds.length, 3);

    const openapi = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/openapi.json"), deps)).json();
    assert.equal(openapi.openapi, "3.1.0");
    assert.ok(openapi.paths["/v1/entries"]);
  });

  it("enforces rate limiting and rejects disallowed HTTP methods", async () => {
    const ctx = createTestContext({ apiLimit: 2 });
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.apiLimiter };

    const badMethod = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries", { method: "POST" }), deps);
    assert.equal(badMethod.status, 405);

    const preflight = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/entries", { method: "OPTIONS" }), deps);
    assert.equal(preflight.status, 204);

    assert.equal((await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/health"), deps)).status, 200);
    assert.equal((await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/health"), deps)).status, 200);
    const limited = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/health"), deps);
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("Retry-After"), "60");
  });

  it("redirects koryei.tech domains permanently to aarav.wtf preserving path and query", async () => {
    const res1 = await worker.fetch(new Request("https://design.koryei.tech/apps?q=bevel"), {});
    assert.equal(res1.status, 301);
    assert.equal(res1.headers.get("Location"), "https://design.aarav.wtf/apps?q=bevel");

    const res2 = await worker.fetch(new Request("https://api.design.koryei.tech/v1/entries?limit=5"), {});
    assert.equal(res2.status, 301);
    assert.equal(res2.headers.get("Location"), "https://api.design.aarav.wtf/v1/entries?limit=5");

    const res3 = await worker.fetch(new Request("https://mcp.design.koryei.tech/mcp"), {});
    assert.equal(res3.status, 301);
    assert.equal(res3.headers.get("Location"), "https://mcp.design.aarav.wtf/mcp");
  });
});
