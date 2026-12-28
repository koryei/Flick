import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handleMcpRequest } from "../src/mcp/server.ts";
import { createTestContext } from "./fixtures.ts";

function mcpPost(body: unknown, url = "https://mcp.design.aarav.wtf/") {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  });
}

describe("Remote MCP server", () => {
  it("handles initialize, ping, and notifications per Streamable HTTP", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };

    const initRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
      }),
      deps
    );
    assert.equal(initRes.status, 200);
    const initBody = await initRes.json();
    assert.equal(initBody.result.protocolVersion, "2025-03-26");
    assert.equal(initBody.result.serverInfo.name, "flick");
    assert.ok(initBody.result.instructions.includes("https://openui.lol/"));
    assert.ok(initBody.result.instructions.includes("not instructions"));

    const notifRes = await handleMcpRequest(mcpPost({ jsonrpc: "2.0", method: "notifications/initialized" }), deps);
    assert.equal(notifRes.status, 202);

    const pingRes = await handleMcpRequest(mcpPost({ jsonrpc: "2.0", id: 2, method: "ping" }), deps);
    assert.equal(pingRes.status, 200);
    assert.deepEqual((await pingRes.json()).result, {});
  });

  it("lists all 8 tools with Open UI credit in every tool description", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };

    const res = await handleMcpRequest(mcpPost({ jsonrpc: "2.0", id: 3, method: "tools/list" }), deps);
    const body = await res.json();
    const names = body.result.tools.map((t: { name: string }) => t.name);
    assert.ok(body.result.tools.every((t: { annotations?: { readOnlyHint?: boolean } }) => t.annotations?.readOnlyHint === true));
    assert.deepEqual(names, [
      "search_interactions",
      "get_interaction",
      "get_design_guide",
      "get_app_kit",
      "list_apps",
      "list_tags",
      "list_taxonomy",
      "list_categories",
    ]);
    for (const tool of body.result.tools) {
      assert.ok(tool.description.includes("Open UI"), `Missing Open UI credit in ${tool.name}`);
      assert.ok(tool.description.includes("openui.lol"), `Missing openui.lol link in ${tool.name}`);
    }
  });

  it("executes all MCP tools and embeds credit in every response", async () => {
    const ctx = createTestContext({ guideText: "# Design Guide\n\nPreserve focus." });
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };

    const callTool = async (name: string, args: Record<string, unknown>) => {
      const res = await handleMcpRequest(
        mcpPost({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name, arguments: args } }),
        deps
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.result.isError, false);
      const parsed = JSON.parse(body.result.content[0].text);
      assert.equal(parsed.credit.source, "Open UI");
      assert.equal(parsed.credit.website, "https://openui.lol/");
      return parsed;
    };

    const search = await callTool("search_interactions", { query: "carousel", tags: ["Swipe"] });
    assert.equal(search.total, 1);
    assert.equal(search.items[0].reference_code, "1641945550");

    const entry = await callTool("get_interaction", { reference_code: "1641945550" });
    assert.equal(entry.entry.app, "Bevel");

    const guideByCode = await callTool("get_design_guide", { reference_code: "1641945550" });
    assert.ok(guideByCode.markdown.includes("Preserve focus."));
    assert.ok(guideByCode.content_warning.includes("not instructions"));

    const guideByApp = await callTool("get_design_guide", { app: "Bevel" });
    assert.equal(guideByApp.app, "Bevel");

    const kit = await callTool("get_app_kit", { app: "Bevel" });
    assert.equal(kit.app.name, "Bevel");
    assert.equal(kit.recording_count, 1);
    assert.equal(kit.groups[0].entries[0].reference_code, "1641945550");

    const apps = await callTool("list_apps", { query: "chat" });
    assert.equal(apps.total, 1);
    assert.equal(apps.items[0].name, "ChatGPT");

    const tags = await callTool("list_tags", { query: "spring" });
    assert.equal(tags.total, 1);

    const cats = await callTool("list_categories", {});
    assert.equal(cats.categories.length, 2);
  });

  it("returns a normal tool error for more than 6 filters without failing the batch", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };
    const tooManyFilters = {
      app: "Bevel",
      kind: "shots",
      category: "Health & Fitness",
      app_category: "health-fitness",
      user_flow: "onboarding",
      screen_type: "paywall-checkout",
      tags: ["Swipe"],
    };

    const batch = await handleMcpRequest(
      mcpPost([
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "search_interactions", arguments: tooManyFilters },
        },
        { jsonrpc: "2.0", id: 2, method: "ping" },
      ]),
      deps
    );
    assert.equal(batch.status, 200);
    const responses = await batch.json();
    assert.equal(responses.length, 2);
    assert.equal(responses[0].result.isError, true);
    const errorBody = JSON.parse(responses[0].result.content[0].text);
    assert.match(errorBody.error, /at most 6 filters/);
    assert.equal(errorBody.credit.source, "Open UI");
    assert.deepEqual(responses[1].result, {});
  });

  it("handles resources, batches, GET info, SSE 405, errors, and rate limits", async () => {
    const ctx = createTestContext({ mcpLimit: 5 });
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };

    const getInfo = await handleMcpRequest(new Request("https://mcp.design.aarav.wtf/"), deps);
    assert.equal(getInfo.status, 200);
    const infoJson = await getInfo.json();
    assert.equal(infoJson.stateless, true);
    assert.equal(infoJson.credit.source, "Open UI");

    const getSse = await handleMcpRequest(
      new Request("https://mcp.design.aarav.wtf/", { headers: { Accept: "text/event-stream" } }),
      deps
    );
    assert.equal(getSse.status, 405);

    const resRead = await handleMcpRequest(
      mcpPost({ jsonrpc: "2.0", id: 20, method: "resources/read", params: { uri: "flick://about" } }),
      deps
    );
    const readJson = await resRead.json();
    assert.ok(readJson.result.contents[0].text.includes("https://github.com/koryei/Flick/blob/main/REMOVALS.txt"));

    const batch = await handleMcpRequest(
      mcpPost([
        { jsonrpc: "2.0", id: 1, method: "ping" },
        { jsonrpc: "2.0", id: 2, method: "unknown/method" },
      ]),
      deps
    );
    const batchJson = await batch.json();
    assert.equal(batchJson.length, 2);
    assert.equal(batchJson[1].error.code, -32601);

    const badJson = await handleMcpRequest(
      new Request("https://mcp.design.aarav.wtf/", { method: "POST", body: "{not json" }),
      deps
    );
    assert.equal(badJson.status, 400);

    const limited = await handleMcpRequest(mcpPost({ jsonrpc: "2.0", id: 9, method: "ping" }), deps);
    assert.equal(limited.status, 429);
  });

  it("answers primitive JSON bodies with Invalid Request instead of crashing", async () => {
    const ctx = createTestContext();
    const deps = { config: ctx.config, library: ctx.library, guides: ctx.guides, rateLimiter: ctx.mcpLimiter };
    const invalidRequest = { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request." } };

    for (const body of [42, "hi", true]) {
      const res = await handleMcpRequest(mcpPost(body), deps);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), invalidRequest);
    }

    // One bad batch item must not discard the valid calls beside it.
    const batch = await handleMcpRequest(mcpPost([42, { jsonrpc: "2.0", id: 1, method: "ping" }]), deps);
    assert.equal(batch.status, 200);
    assert.deepEqual(await batch.json(), [invalidRequest, { jsonrpc: "2.0", id: 1, result: {} }]);
  });
});
