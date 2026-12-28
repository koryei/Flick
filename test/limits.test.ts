import assert from "node:assert/strict";
import { test } from "node:test";

import { getClientKey } from "../src/lib/rate-limit.ts";
import { createApp } from "./helpers.ts";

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
  const res = await app.call("https://api.design.koryei.tech/v1/apps/%", { headers: { "X-API-Key": `koryei-${"a".repeat(43)}` } });
  assert.ok(res.status === 400 || res.status === 401, String(res.status));
});

test("addresses in one IPv6 /64 share a per-minute limit", () => {
  const key = (ip: string) => getClientKey(new Request("https://x.test/", { headers: { "CF-Connecting-IP": ip } }));
  assert.equal(key("2001:db8:1:2::1"), key("2001:db8:1:2:ffff:eeee:dddd:cccc"));
  assert.notEqual(key("2001:db8:1:2::1"), key("2001:db8:1:3::1"));
  assert.equal(key("203.0.113.7"), "203.0.113.7");
});
