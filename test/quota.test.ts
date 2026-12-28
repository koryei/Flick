import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { bonusEnd } from "../src/auth/quota.ts";
import { bearer, createApp, SITE, signIn, type App } from "./helpers.ts";

const API = "https://api.design.aarav.wtf/v1/categories";
const NOON = Date.parse("2026-12-27T12:00:00Z");

async function setup(now = NOON) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now });
  const app = createApp();
  const user = await signIn(app);
  return { app, user, key: await user.createKey() };
}

const use = (app: App, used: number) =>
  app.sqlite.prepare("UPDATE users SET usage_day = ?, usage_count = ?").run(new Date().toISOString().slice(0, 10), used);

const get = (app: App, key: string) => app.call(API, { headers: bearer(key) });

test("REST and MCP refuse requests without a valid key, on every host", async () => {
  const app = createApp();
  const urls = [
    API,
    "https://api.design.koryei.tech/v1/entries",
    `${SITE}/api/v1/apps`,
    `${SITE}/mcp`,
    "https://mcp.design.koryei.tech/mcp",
  ];
  for (const url of urls) {
    assert.equal((await app.call(url)).status, 401, url);
    assert.equal((await app.call(url, { headers: bearer("aarav-" + "x".repeat(43)) })).status, 401, url);
    assert.equal((await app.call(url, { headers: bearer("junk") })).status, 401, url);
  }
  assert.equal((await app.call(`${SITE}/openapi.json`)).status, 200);
  assert.equal((await app.call(API, { method: "OPTIONS" })).status, 204);
});

test("a refusal points to the website on the same domain", async () => {
  const response = await createApp().call("https://api.design.koryei.tech/v1/apps");
  assert.match(((await response.json()) as any).message, /https:\/\/design\.koryei\.tech/);
});

test("a key works as a bearer token or X-API-Key, and answers are not publicly cacheable", async () => {
  const { app, key } = await setup();
  const response = await app.call(API, { headers: { "X-API-Key": key } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-Quota-Remaining"), "499");
  assert.match(response.headers.get("Cache-Control")!, /^private/);
  assert.doesNotMatch(response.headers.get("Cache-Control")!, /s-maxage/);
});

test("request 500 succeeds, 501 gets a clear 429, and it resets at UTC midnight", async () => {
  const { app, key } = await setup();
  use(app, 499);
  assert.equal((await get(app, key)).status, 200);

  const refused = await get(app, key);
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get("Retry-After"), String(12 * 3600));
  const body = (await refused.json()) as any;
  assert.equal(body.error, "daily_quota_exceeded");
  assert.match(body.message, /500 requests reached.*2026-12-28T00:00:00.000Z/);

  mock.timers.setTime(Date.parse("2026-12-28T00:00:00Z"));
  assert.equal((await get(app, key)).headers.get("X-Quota-Remaining"), "499");
});

test("the limit is shared by all of a user's keys and is not shared between users", async () => {
  const { app, user, key } = await setup();
  const second = await user.createKey();
  use(app, 499);
  assert.equal((await get(app, key)).status, 200);
  assert.equal((await get(app, second)).status, 429);
  const stranger = await (await signIn(app, SITE, 2)).createKey();
  assert.equal((await get(app, stranger)).status, 200);
});

test("parallel requests cannot go over the limit", async () => {
  const { app, key } = await setup();
  use(app, 495);
  const statuses = (await Promise.all(Array.from({ length: 20 }, () => get(app, key)))).map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 200).length, 5);
  assert.equal(statuses.filter((s) => s === 429).length, 15);
});

test("each call in an MCP batch is counted, and MCP refusals are JSON-RPC errors", async () => {
  const { app, user, key } = await setup();
  const rpc = (body: unknown) =>
    app.call(`${SITE}/mcp`, { method: "POST", headers: bearer(key), body: JSON.stringify(body) });
  const ping = { jsonrpc: "2.0", id: 1, method: "ping" };

  assert.equal((await rpc([ping, ping, ping])).status, 200);
  assert.equal(((await (await user.get()).json()) as any).usage.used, 3);

  use(app, 498);
  const refused = await rpc([ping, ping, ping]);
  assert.equal(refused.status, 429);
  assert.equal(((await refused.json()) as any).error.data.error, "daily_quota_exceeded");
  assert.equal((await rpc([ping, ping])).status, 200);
});

test("the bonus raises the limit to 1000 for 7 UTC days, then drops back", async () => {
  const { app, user, key } = await setup();
  const granted = await user.post("/api/me/bonus");
  assert.equal(granted.status, 200);
  assert.deepEqual(await granted.json(), { bonusUntil: "2027-01-03T00:00:00.000Z", limit: 1000 });

  use(app, 999);
  assert.equal((await get(app, key)).status, 200);
  assert.equal((await get(app, key)).status, 429);

  mock.timers.setTime(Date.parse("2027-01-02T23:59:59Z"));
  use(app, 500);
  assert.equal((await get(app, key)).status, 200);

  mock.timers.setTime(Date.parse("2027-01-03T00:00:00Z"));
  use(app, 500);
  assert.equal((await get(app, key)).status, 429);
});

test("the bonus is granted once per calendar month, even when requested in parallel", async () => {
  const { app } = await setup();
  const user = await signIn(app);
  const results = await Promise.all(Array.from({ length: 10 }, () => user.post("/api/me/bonus")));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 9);

  const me = async (u = user) => ((await (await u.get()).json()) as any).usage;
  assert.equal((await me()).canRequestMore, false);

  mock.timers.setTime(Date.parse("2027-01-01T00:00:00Z"));
  const later = await signIn(app);
  assert.equal((await me(later)).canRequestMore, true);
  assert.equal((await later.post("/api/me/bonus")).status, 200);
  assert.equal((await later.post("/api/me/bonus")).status, 409);
});

test("bonus end counts the request day as the first of seven", () => {
  assert.equal(bonusEnd(Date.parse("2026-12-27T23:59:59Z")), Date.parse("2027-01-03T00:00:00Z"));
});

test("the per-minute limit still answers 429 and costs no daily quota", async () => {
  const { app, user, key } = await setup();
  app.env.API_RATE_LIMITER = { limit: async ({ key: k }) => ({ success: !k.startsWith("api:") }) };
  const response = await get(app, key);
  assert.equal(response.status, 429);
  assert.equal(((await response.json()) as any).error, "rate_limit_exceeded");
  app.env.API_RATE_LIMITER = undefined;
  assert.equal(((await (await user.get()).json()) as any).usage.used, 0);
});

test("if usage cannot be counted, the request is refused rather than served free", async () => {
  const { app, key } = await setup();
  app.sqlite.exec("DROP TABLE api_keys");
  mock.method(console, "error", () => {});
  assert.equal((await get(app, key)).status, 503);
});
