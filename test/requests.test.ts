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
  const longAction = `GET /v1/entries · “${"x".repeat(59)}…”`;
  assert.equal(body.requests.length, 5);
  assert.deepEqual(
    body.requests.map((r: any) => [r.source, r.action, r.outcome]),
    [
      [source, "GET /v1/entries/9999999999", "Error: 404 not_found"],
      [source, longAction, "0 results"],
      [source, "GET /v1/apps/bevel", "0 results"],
      [source, "GET /v1/entries · “swipe” in Bevel", "0 results"],
      [source, "GET /v1/apps · “bev”", "1 result"],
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
      [keySource, "tools/call · get_interaction · code: 1641945550"],
      [keySource, "tools/call · search_interactions · “paywall” in Bevel"],
      [keySource, "tools/call · list_apps · “bev”"],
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
  assert.equal(updated.requests[0].action, "tools/call · list_categories");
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
    new URL(`${MCP}/`),
    64 * 1024
  );
  assert.equal(batch.cost, 2);
  assert.equal(batch.entries.length, 2);
  assert.ok(batch.entries[0].action.length <= ACTION_MAX);
  assert.match(batch.entries[0].action, /^tools\/call · search_interactions · “swipe/);
  assert.equal(batch.entries[1].action, "tools/call · get_app_kit · app: Bevel");
});
