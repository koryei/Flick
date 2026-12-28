import assert from "node:assert/strict";
import { describe, it } from "node:test";

// @ts-ignore: plain JavaScript build script
import { buildSeedSql } from "../scripts/seed-sql.mjs";
// @ts-ignore: plain JavaScript build script
import { buildTaxonomyPayload } from "../scripts/build-taxonomy.mjs";
import { createConfig } from "../src/config.ts";
import { handleApiRequest } from "../src/http/api-router.ts";
import { createMemoryRateLimiter } from "../src/lib/rate-limit.ts";
import { getTaxonomyTerm } from "../src/lib/taxonomy-vocab.ts";
import { handleMcpRequest } from "../src/mcp/server.ts";
import { D1Repository } from "../src/repositories/d1-repository.ts";
import { MemoryRepository } from "../src/repositories/memory-repository.ts";
import { GuideService } from "../src/services/guide-service.ts";
import { KIT_ENTRY_LIMIT, LibraryService } from "../src/services/library-service.ts";
import { SAMPLE_ENTRIES } from "./fixtures.ts";
import { bearer, createApp, createTestDatabase, signIn } from "./helpers.ts";

const CONFIG_ENV = {
  SITE_URL: "https://design.aarav.wtf",
  API_URL: "https://api.design.aarav.wtf",
  MCP_URL: "https://mcp.design.aarav.wtf",
  REMOVAL_CONTACT: "https://github.com/koryei/Flick/blob/main/REMOVALS.txt",
};

const APP_FACETS = {
  apps: [
    {
      slug: "bevel",
      name: "Bevel",
      entry_count: 2,
      video_count: 1,
      categories: ["Health & Fitness"],
      guide_path: "guides/apps/bevel-a2a7fc6a/DESIGN.md",
      featured: false,
    },
    {
      slug: "chatgpt",
      name: "ChatGPT",
      entry_count: 1,
      video_count: 1,
      categories: ["Productivity"],
      guide_path: null,
      featured: false,
    },
    {
      slug: "lg-electronics",
      name: "LG Electronics",
      entry_count: 1,
      video_count: 1,
      categories: [],
      guide_path: null,
      featured: false,
    },
  ],
  tags: [],
  categories: [],
};

function setupMemory() {
  const config = createConfig(CONFIG_ENV);
  const taxonomy = buildTaxonomyPayload(SAMPLE_ENTRIES);
  const repo = new MemoryRepository(SAMPLE_ENTRIES, taxonomy.entries);
  const library = new LibraryService(repo, config);
  const guides = new GuideService({
    repo,
    config,
    fetchFn: async () => new Response("# Guide", { status: 200 }),
  });
  return { config, taxonomy, repo, library, guides };
}

function seedSqlite(sqlite: any) {
  const taxonomy = buildTaxonomyPayload(SAMPLE_ENTRIES);
  sqlite.exec(buildSeedSql({ meta: {}, entries: SAMPLE_ENTRIES }, APP_FACETS, taxonomy));
  return taxonomy;
}

describe("App kits", () => {
  it("groups one app's recordings by flow with media and guide links, without the app profile entry", async () => {
    const { library, taxonomy } = setupMemory();
    const kit = await library.getAppKit("bevel");
    assert.ok(kit);
    assert.equal(kit.recording_count, 1);
    assert.equal(kit.groups.length, 1);
    const flow = taxonomy.entries["1641945550"].user_flow;
    assert.equal(kit.groups[0].flow, flow);
    assert.equal(kit.groups[0].flow_label, getTaxonomyTerm("user_flows", flow)?.label);
    const entry = kit.groups[0].entries[0];
    assert.equal(entry.reference_code, "1641945550");
    assert.ok(!kit.groups.some((group) => group.entries.some((item) => item.kind === "apps")));
    assert.ok(entry.poster_url?.includes("/library/by-app/Bevel/"));
    assert.ok(entry.video_url?.endsWith("/video.mp4"));
    assert.ok(entry.raw_guide_url?.endsWith("/guides/references/1641945550/DESIGN.md"));
    assert.ok(entry.github_guide_url?.startsWith("https://github.com/21ar/open-ui/blob/"));
    assert.ok(entry.guide_api_url.endsWith("/v1/entries/1641945550/guide"));
    assert.ok(kit.app.raw_guide_url?.endsWith("/guides/apps/bevel-a2a7fc6a/DESIGN.md"));
    assert.ok(kit.app.github_guide_url?.startsWith("https://github.com/21ar/open-ui/blob/"));
  });

  it("reads one bounded page of entries for a kit", async () => {
    const { config, taxonomy } = setupMemory();
    const calls: Array<{ slug: string; limit: number; offset: number }> = [];
    class SpyRepository extends MemoryRepository {
      override async getEntriesByAppSlug(slug: string, limit: number, offset: number) {
        calls.push({ slug, limit, offset });
        return super.getEntriesByAppSlug(slug, limit, offset);
      }
    }
    const library = new LibraryService(new SpyRepository(SAMPLE_ENTRIES, taxonomy.entries), config);
    await library.getAppKit("bevel");
    assert.deepEqual(calls, [{ slug: "bevel", limit: KIT_ENTRY_LIMIT, offset: 0 }]);
  });

  it("returns the same kit from D1 and memory", async () => {
    const { config, library: memoryLibrary } = setupMemory();
    const { db, sqlite } = createTestDatabase();
    seedSqlite(sqlite);
    const d1Library = new LibraryService(new D1Repository(db), config);

    assert.deepEqual(await d1Library.getAppKit("bevel"), await memoryLibrary.getAppKit("bevel"));
    assert.deepEqual(await d1Library.getAppKit("chatgpt"), await memoryLibrary.getAppKit("chatgpt"));
    assert.equal(await d1Library.getAppKit("missing-app"), null);
  });

  it("serves the kit over REST and MCP with Open UI credit and normal tool errors", async () => {
    const { config, library, guides } = setupMemory();
    const deps = {
      config,
      library,
      guides,
      rateLimiter: createMemoryRateLimiter(60, 60),
    };

    const res = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/apps/bevel/kit"), deps);
    assert.equal(res.status, 200);
    const apiBody = await res.json();
    assert.equal(apiBody.credit.source, "Open UI");
    assert.equal(apiBody.credit.website, "https://openui.lol/");
    assert.equal(apiBody.app.slug, "bevel");
    assert.equal(apiBody.recording_count, 1);
    assert.equal(apiBody.groups[0].entries[0].reference_code, "1641945550");

    const missing = await handleApiRequest(new Request("https://api.design.aarav.wtf/v1/apps/nope/kit"), deps);
    assert.equal(missing.status, 404);
    const missingBody = await missing.json();
    assert.equal(missingBody.error, "not_found");
    assert.equal(missingBody.credit.source, "Open UI");

    const overview = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/"), deps)).json();
    assert.ok(overview.endpoints.includes("/v1/apps/:slug/kit"));

    const openapi = await (await handleApiRequest(new Request("https://api.design.aarav.wtf/openapi.json"), deps)).json();
    assert.ok(openapi.paths["/v1/apps/{slug}/kit"].get);

    const mcpBody = {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_app_kit", arguments: { app: "Bevel" } },
    };
    const mcpRes = await handleMcpRequest(
      new Request("https://mcp.design.aarav.wtf/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify(mcpBody),
      }),
      deps
    );
    const mcpJson = await mcpRes.json();
    assert.equal(mcpJson.result.isError, false);
    assert.equal(mcpJson.result.structuredContent, undefined);
    assert.deepEqual(JSON.parse(mcpJson.result.content[0].text), apiBody);

    const badCall = async (args: Record<string, unknown>) => {
      const response = await handleMcpRequest(
        new Request("https://mcp.design.aarav.wtf/", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "get_app_kit", arguments: args },
          }),
        }),
        deps
      );
      return (await response.json()).result;
    };

    const empty = await badCall({});
    assert.equal(empty.isError, true);
    const emptyBody = JSON.parse(empty.content[0].text);
    assert.match(emptyBody.error, /app is required/);
    assert.equal(emptyBody.credit.source, "Open UI");

    const unknown = await badCall({ app: "nope" });
    assert.equal(unknown.isError, true);
    const unknownBody = JSON.parse(unknown.content[0].text);
    assert.match(unknownBody.error, /No app found/);
  });

  it("allows only one get_app_kit call per MCP batch", async () => {
    const { library, guides } = setupMemory();
    const deps = {
      config: createConfig(CONFIG_ENV),
      library,
      guides,
      rateLimiter: createMemoryRateLimiter(60, 60),
    };
    const batch = Array.from({ length: 20 }, (_, i) => ({
      jsonrpc: "2.0",
      id: i + 1,
      method: "tools/call",
      params: { name: "get_app_kit", arguments: { app: "Bevel" } },
    }));
    const res = await handleMcpRequest(
      new Request("https://mcp.design.aarav.wtf/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify(batch),
      }),
      deps
    );
    assert.equal(res.status, 200);
    const responses = await res.json();
    assert.equal(responses.length, 20);
    assert.equal(responses[0].result.isError, false);
    assert.equal(JSON.parse(responses[0].result.content[0].text).app.slug, "bevel");
    for (const response of responses.slice(1)) {
      assert.equal(response.result.isError, true);
      const body = JSON.parse(response.result.content[0].text);
      assert.match(body.error, /Only one get_app_kit call is allowed per batch/);
      assert.equal(body.credit.source, "Open UI");
    }
  });

  it("counts one kit request against the daily quota through the Worker route", async () => {
    const app = createApp();
    seedSqlite(app.sqlite);
    const user = await signIn(app);
    const key = await user.createKey();

    const res = await app.call("https://api.design.koryei.tech/v1/apps/bevel/kit", { headers: bearer(key) });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-Quota-Limit"), "500");
    assert.equal(res.headers.get("X-Quota-Remaining"), "499");
    const body = (await res.json()) as any;
    assert.equal(body.credit.source, "Open UI");
    assert.equal(body.app.slug, "bevel");
    assert.equal(body.recording_count, 1);
    assert.equal(body.groups[0].entries[0].reference_code, "1641945550");
  });
});
