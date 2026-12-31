import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { hashToken, randomToken } from "../src/auth/crypto.ts";
import { ACTION_MAX, cleanText, isMcpSetupMessage, planApiRequest, planMcpRequest } from "../src/auth/request-log.ts";
import { bearer, createApp, SITE, signIn, type App } from "./helpers.ts";

const NOON = Date.parse("2026-12-27T12:00:00Z");
const API = "https://api.design.aarav.wtf";
const MCP = "https://mcp.design.aarav.wtf";

async function setup() {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: NOON });
  const app = createApp();
  app.sqlite
    .prepare("INSERT INTO apps (slug, name, entry_count, video_count, categories_json) VALUES (?, ?, 0, 0, '[]')")
    .run("bevel", "Bevel");
  const user = await signIn(app);
  const key = await user.createKey();
  return { app, user, key };
}

type TestUser = Awaited<ReturnType<typeof signIn>>;

const logRows = (app: App) =>
  app.sqlite.prepare("SELECT user_id, slot, created_at, source, action, outcome FROM request_log ORDER BY user_id, slot").all() as any[];

const getRequests = (app: App, user: TestUser) =>
  app.call(`${SITE}/api/me/requests`, { headers: { Cookie: user.headers.Cookie } });

test("REST requests are summarised without keys, IPs or full text, and clear works", async () => {
  const { app, user, key } = await setup();
  const headers = { ...bearer(key), "CF-Connecting-IP": "203.0.113.9" };

  mock.timers.setTime(NOON);
  assert.equal((await app.call(`${API}/v1/apps?q=bev`, { headers })).status, 200);
  mock.timers.setTime(NOON + 1000);
  assert.equal((await app.call(`${API}/v1/entries?q=swipe&app=Bevel`, { headers })).status, 200);
  mock.timers.setTime(NOON + 2000);
  assert.equal((await app.call(`${API}/v1/apps/bevel`, { headers })).status, 200);
  mock.timers.setTime(NOON + 3000);
  const longQuery = "x".repeat(500);
  assert.equal((await app.call(`${API}/v1/entries?q=${longQuery}`, { headers })).status, 200);
  mock.timers.setTime(NOON + 4000);
  assert.equal((await app.call(`${API}/v1/entries/9999999999`, { headers })).status, 404);

  const response = await getRequests(app, user);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  const body = (await response.json()) as any;
  const source = `aarav-…${key.slice(-4)}`;
  const longAction = `Searched “${"x".repeat(59)}…”`;
  assert.equal(body.requests.length, 5);
  assert.deepEqual(
    body.requests.map((r: any) => [r.source, r.action, r.outcome]),
    [
      [source, "Opened reference 9999999999", "Error: 404 not_found"],
      [source, longAction, "0 results"],
      [source, "Opened the Bevel app", "0 results"],
      [source, "Searched “swipe” in Bevel", "0 results"],
      [source, "Searched apps for “bev”", "1 result"],
    ]
  );
  assert.equal(body.requests[1].at, "2026-12-27T12:00:03.000Z");
  assert.ok(body.requests[1].action.length <= ACTION_MAX);

  const stored = JSON.stringify(logRows(app));
  assert.ok(!stored.includes(key));
  assert.ok(!stored.includes("203.0.113.9"));
  assert.ok(!stored.includes(longQuery));

  // Unauthenticated requests never write to D1; nor do refused (429) requests.
  const changes = () => (app.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  const before = changes();
  assert.equal((await app.call(`${API}/v1/categories`)).status, 401);
  assert.equal(changes(), before);

  app.sqlite.prepare("UPDATE users SET usage_day = ?, usage_count = 500").run(new Date().toISOString().slice(0, 10));
  const rowsBefore = logRows(app).length;
  assert.equal((await app.call(`${API}/v1/categories`, { headers })).status, 429);
  assert.equal(logRows(app).length, rowsBefore);

  // Clear is scoped to the signed-in person and requires the website origin.
  assert.equal((await app.call(`${SITE}/api/me/requests`, { method: "DELETE", headers: { Cookie: user.headers.Cookie } })).status, 403);
  assert.equal(
    (await app.call(`${SITE}/api/me/requests`, { method: "DELETE", headers: { Cookie: user.headers.Cookie, Origin: "https://evil.example" } })).status,
    403
  );
  assert.equal((await user.remove("/api/me/requests")).status, 204);
  assert.deepEqual(((await (await getRequests(app, user)).json()) as any).requests, []);
});

test("each account keeps its last 200 requests as a ring buffer, newest first", async () => {
  const { app, user, key } = await setup();
  const headers = bearer(key);
  for (let i = 0; i < 205; i++) {
    mock.timers.setTime(NOON + i * 1000);
    const response = await app.call(`${API}/v1/apps?q=q${i}`, { headers });
    assert.equal(response.status, 200);
  }
  const rows = logRows(app);
  assert.equal(rows.length, 200);
  assert.equal(new Set(rows.map((r) => r.slot)).size, 200);
  assert.equal(Math.min(...rows.map((r) => r.slot)), 0);
  assert.equal(Math.max(...rows.map((r) => r.slot)), 199);

  const body = (await (await getRequests(app, user)).json()) as any;
  assert.equal(body.requests.length, 200);
  assert.match(body.requests[0].action, /q204”$/);
  assert.match(body.requests[199].action, /q5”$/);
  assert.ok(!body.requests.some((r: any) => /q[0-4]”$/.test(r.action)));

  // A charged request writes the usage row plus at most one request-log row.
  const changes = () => (app.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
  mock.timers.setTime(NOON + 300_000);
  const before = changes();
  assert.equal((await app.call(`${API}/v1/apps?q=after`, { headers })).status, 200);
  assert.equal(changes() - before, 2);
});

test("one account cannot read or clear another account's requests", async () => {
  const { app, user, key } = await setup();
  const other = await signIn(app, SITE, 2);
  const otherKey = await other.createKey();

  mock.timers.setTime(NOON);
  assert.equal((await app.call(`${API}/v1/apps?q=mine`, { headers: bearer(key) })).status, 200);
  mock.timers.setTime(NOON + 1000);
  assert.equal((await app.call(`${API}/v1/apps?q=theirs`, { headers: bearer(otherKey) })).status, 200);

  const mine = (await (await getRequests(app, user)).json()) as any;
  const theirs = (await (await getRequests(app, other)).json()) as any;
  assert.equal(mine.requests.length, 1);
  assert.match(mine.requests[0].action, /mine”$/);
  assert.equal(theirs.requests.length, 1);
  assert.match(theirs.requests[0].action, /theirs”$/);

  assert.equal((await other.remove("/api/me/requests")).status, 204);
  assert.deepEqual(((await (await getRequests(app, other)).json()) as any).requests, []);
  assert.equal(((await (await getRequests(app, user)).json()) as any).requests.length, 1);

  // Signed out sees nothing.
  assert.equal((await app.call(`${SITE}/api/me/requests`)).status, 401);
  assert.equal((await app.call(`${SITE}/api/me/requests`, { headers: { Cookie: "__Host-session=nope" } })).status, 401);
});

test("MCP tool calls log the tool, its search words and result count; set-up messages are not logged", async () => {
  const { app, user, key } = await setup();
  const rpc = (body: unknown, headers: Record<string, string> = bearer(key), url = `${SITE}/mcp`) =>
    app.call(url, { method: "POST", headers, body: JSON.stringify(body) });

  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })).status, 200);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).status, 200);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 3, method: "ping" })).status, 200);
  assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  assert.equal(logRows(app).length, 0);

  mock.timers.setTime(NOON + 1000);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "list_apps", arguments: { query: "bev" } } })).status, 200);
  mock.timers.setTime(NOON + 2000);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "search_interactions", arguments: { query: "paywall", app: "Bevel" } } })).status, 200);
  mock.timers.setTime(NOON + 3000);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_interaction", arguments: { reference_code: "1641945550" } } })).status, 200);

  const body = (await (await getRequests(app, user)).json()) as any;
  const keySource = `aarav-…${key.slice(-4)}`;
  assert.equal(body.requests.length, 3);
  assert.deepEqual(
    body.requests.map((r: any) => [r.source, r.action]),
    [
      [keySource, "Opened reference 1641945550"],
      [keySource, "Searched “paywall” in Bevel"],
      [keySource, "Searched apps for “bev”"],
    ]
  );
  assert.match(body.requests[2].outcome, /result/);
  assert.equal(body.requests[0].outcome, 'Error: No interaction found for reference code "1641945550".');

  // Browser-login tokens log the connected app's client name, never the token.
  const token = `flka_${randomToken()}`;
  app.sqlite
    .prepare(
      `INSERT INTO oauth_grants (id, user_id, client_id, client_name, return_host, resource, redirect_uri,
         code_challenge, code_hash, access_hash, access_expires_at, created_at, expires_at)
       VALUES (?, 1, 'client', 'Claude Code', 'localhost', ?, 'http://localhost/cb', 'c', 'ch', ?, ?, ?, ?)`
    )
    .run(crypto.randomUUID(), MCP, await hashToken(token), NOON + 3600_000, NOON, NOON + 3600_000);
  mock.timers.setTime(NOON + 4000);
  assert.equal(
    (await rpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "list_categories", arguments: {} } }, bearer(token), MCP)).status,
    200
  );
  const updated = (await (await getRequests(app, user)).json()) as any;
  assert.equal(updated.requests[0].source, "Claude Code");
  assert.equal(updated.requests[0].action, "Listed categories");
  assert.ok(!JSON.stringify(updated).includes(token));
  assert.ok(!JSON.stringify(logRows(app)).includes(token));
});

test("a failed request log write does not fail the request", async () => {
  const { app, key } = await setup();
  app.sqlite.exec("DROP TABLE request_log");
  const errorMock = mock.method(console, "error", () => {});
  const response = await app.call(`${API}/v1/apps`, { headers: bearer(key) });
  assert.equal(response.status, 200);
  assert.equal(errorMock.mock.callCount(), 1);
  errorMock.mock.restore();
});

test("request summaries stay bounded and skip set-up messages", async () => {
  assert.equal(isMcpSetupMessage({ jsonrpc: "2.0", id: 1, method: "initialize" }), true);
  assert.equal(isMcpSetupMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }), true);
  assert.equal(isMcpSetupMessage({ jsonrpc: "2.0", id: 1, method: "ping" }), true);
  assert.equal(isMcpSetupMessage({ jsonrpc: "2.0", method: "notifications/initialized" }), true);
  assert.equal(isMcpSetupMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "ping" } }), false);
  assert.equal(isMcpSetupMessage({ method: "initialize" }), false);
  assert.equal(cleanText("a\nb\t c", 20), "a b c");
  assert.equal(cleanText("x".repeat(50), 10).length, 10);

  const longApi = planApiRequest(new URL(`${API}/v1/entries?q=${encodeURIComponent("z".repeat(400))}`));
  assert.equal(longApi.cost, 1);
  assert.ok(longApi.entries[0].action.length <= ACTION_MAX);
  assert.match(longApi.entries[0].action, /…”$/);

  const batch = await planMcpRequest(
    new Request(`${MCP}/`, {
      method: "POST",
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "ping" },
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "search_interactions", arguments: { query: "swipe" + "q".repeat(200), app: "Bevel" + "a".repeat(100) } },
        },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_app_kit", arguments: { app: "Bevel" } } },
      ]),
    }),
    64 * 1024
  );
  assert.equal(batch.cost, 2);
  assert.equal(batch.entries.length, 2);
  assert.ok(batch.entries[0].action.length <= ACTION_MAX);
  assert.match(batch.entries[0].action, /^Searched “swipe/);
  assert.equal(batch.entries[1].action, "Opened the Bevel app kit");
});

test("plain wording covers every API endpoint and MCP tool, with a fallback for unknown ones", async () => {
  const api = (path: string) => planApiRequest(new URL(`${API}${path}`)).entries[0].action;
  assert.deepEqual(
    [
      api("/"),
      api("/v1"),
      api("/openapi.json"),
      api("/v1/health"),
      api("/health"),
      api("/v1/entries"),
      api("/v1/entries?q=segmented%20control"),
      api("/v1/entries?q=checkout&app=Shopify"),
      api("/v1/entries?app=bevel"),
      api("/v1/entries/1641945550"),
      api("/v1/entries/1641945550/guide"),
      api("/v1/apps"),
      api("/v1/apps?q=fintech"),
      api("/v1/apps/duolingo"),
      api("/v1/apps/duolingo/kit"),
      api("/v1/tags"),
      api("/v1/tags?q=spring"),
      api("/v1/taxonomy"),
      api("/v1/categories"),
      api("/api/v1/apps"),
      api("/v1/not-a-real-endpoint"),
    ],
    [
      "Checked the API",
      "Checked the API",
      "Read the API schema",
      "Checked API health",
      "Checked API health",
      "Listed references",
      "Searched “segmented control”",
      "Searched “checkout” in Shopify",
      "Searched in Bevel",
      "Opened reference 1641945550",
      "Read the design guide for reference 1641945550",
      "Listed apps",
      "Searched apps for “fintech”",
      "Opened the Duolingo app",
      "Opened the Duolingo app kit",
      "Listed tags",
      "Searched tags for “spring”",
      "Listed filters",
      "Listed categories",
      "Listed apps",
      "Made an API request",
    ]
  );

  const mcp = async (message: unknown) => {
    const plan = await planMcpRequest(
      new Request(`${MCP}/`, { method: "POST", body: JSON.stringify(message) }),
      64 * 1024
    );
    return plan.entries[0]?.action;
  };
  const tool = (name: string, args: Record<string, unknown> = {}) =>
    mcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

  assert.deepEqual(
    await Promise.all([
      tool("search_interactions", { query: "checkout", app: "Shopify" }),
      tool("search_interactions", { query: "segmented control" }),
      tool("search_interactions", { app: "bevel" }),
      tool("search_interactions"),
      tool("get_interaction", { reference_code: "1641945550" }),
      tool("get_interaction"),
      tool("get_design_guide", { reference_code: "1641945550" }),
      tool("get_design_guide", { app: "linear" }),
      tool("get_design_guide"),
      tool("get_app_kit", { app: "duolingo" }),
      tool("get_app_kit"),
      tool("list_apps"),
      tool("list_apps", { query: "fintech" }),
      tool("list_tags"),
      tool("list_tags", { query: "spring" }),
      tool("list_taxonomy"),
      tool("list_categories"),
      tool("made_up_tool", { query: "x" }),
      mcp({ jsonrpc: "2.0", id: 1, method: "resources/list" }),
      mcp({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "flick://about" } }),
      mcp({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "flick://other" } }),
      mcp({ jsonrpc: "2.0", id: 1, method: "unknown/method" }),
      mcp({ jsonrpc: "2.0", id: 1 }),
    ]),
    [
      "Searched “checkout” in Shopify",
      "Searched “segmented control”",
      "Searched in Bevel",
      "Listed references",
      "Opened reference 1641945550",
      "Opened a reference",
      "Read the design guide for reference 1641945550",
      "Read the design guide for Linear",
      "Read a design guide",
      "Opened the Duolingo app kit",
      "Opened an app kit",
      "Listed apps",
      "Searched apps for “fintech”",
      "Listed tags",
      "Searched tags for “spring”",
      "Listed filters",
      "Listed categories",
      "Used an unknown tool",
      "Listed resources",
      "Read the attribution policy",
      "Read a resource",
      "Made an MCP request",
      "Sent an invalid MCP request",
    ]
  );

  const getInfo = await planMcpRequest(new Request(`${MCP}/`), 64 * 1024);
  assert.equal(getInfo.entries[0].action, "Opened the MCP server info");
  const malformed = await planMcpRequest(
    new Request(`${MCP}/`, { method: "POST", body: "{" }),
    64 * 1024
  );
  assert.equal(malformed.entries[0].action, "Made an MCP request");
});
