import assert from "node:assert/strict";
import { test } from "node:test";
import { hashToken } from "../src/auth/crypto.ts";
import { bearer, createApp, KORYEI, SITE, signIn, startLogin, stubGitHub } from "./helpers.ts";

test("login asks GitHub for no scope, with state, PKCE and this domain's app", async () => {
  const app = createApp();
  for (const [origin, id] of [[SITE, "id-aarav"], [KORYEI, "id-koryei"]]) {
    const { response, authorize } = await startLogin(app, origin);
    assert.equal(response.status, 302);
    assert.equal(authorize.searchParams.get("client_id"), id);
    assert.equal(authorize.searchParams.get("redirect_uri"), `${origin}/auth/github/callback`);
    assert.equal(authorize.searchParams.get("scope"), null);
    assert.ok(authorize.searchParams.get("state"));
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    assert.match(response.headers.get("Set-Cookie")!, /^__Host-oauth=.*Path=\/;.*HttpOnly; Secure; SameSite=Lax/);
  }
});

test("callback refuses a wrong or missing state without contacting GitHub", async () => {
  const app = createApp();
  const sent = stubGitHub();
  const { authorize, cookie } = await startLogin(app);
  const state = authorize.searchParams.get("state");
  const attempts = [
    [`code=abc&state=wrong`, cookie],
    [`code=abc&state=${state}`, ""],
    [`code=abc`, cookie],
  ];
  for (const [query, cookieHeader] of attempts) {
    const response = await app.call(`${SITE}/auth/github/callback?${query}`, { headers: { Cookie: cookieHeader } });
    assert.equal(response.status, 400);
  }
  assert.equal(sent.length, 0);
});

test("sign-in sets a secure session cookie and stores only its hash", async () => {
  const app = createApp();
  const user = await signIn(app);
  assert.equal(user.response.headers.get("Location"), `${SITE}/`);
  assert.match(user.response.headers.get("Set-Cookie")!, /__Host-session=[^;]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax/);
  const token = user.headers.Cookie.split("=")[1];
  const row = app.sqlite.prepare("SELECT token_hash FROM sessions").get() as { token_hash: string };
  assert.equal(row.token_hash, await hashToken(token));

  const me = (await (await user.get()).json()) as any;
  assert.equal(me.user.login, "user1");
  assert.deepEqual(me.keys, []);
  assert.deepEqual(me.usage, { used: 0, limit: 500, bonusUntil: null, canRequestMore: true });
});

test("cancelled or failed GitHub sign-in creates no session", async () => {
  const app = createApp();
  const { authorize, cookie } = await startLogin(app);
  const callback = `${SITE}/auth/github/callback?state=${authorize.searchParams.get("state")}`;

  const cancelled = await app.call(callback, { headers: { Cookie: cookie } });
  assert.equal(cancelled.headers.get("Location"), `${SITE}/?auth_error=cancelled`);

  globalThis.fetch = (async () => Response.json({ error: "bad_verification_code" })) as typeof fetch;
  const failed = await app.call(`${callback}&code=abc`, { headers: { Cookie: cookie } });
  assert.equal(failed.headers.get("Location"), `${SITE}/?auth_error=github`);
  assert.equal((app.sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get() as any).n, 0);
});

test("account endpoints give nothing to anyone signed out, unknown or expired", async () => {
  const app = createApp();
  const user = await signIn(app);
  await user.createKey();
  app.sqlite.exec("UPDATE sessions SET expires_at = 1");

  for (const Cookie of ["", "__Host-session=nope", user.headers.Cookie]) {
    const headers = { Cookie, Origin: SITE };
    // "Who am I?" answers with an empty 204, so the account page logs no error.
    const me = await app.call(`${SITE}/api/me`, { headers });
    assert.equal(me.status, 204, Cookie);
    assert.equal(await me.text(), "");

    for (const [method, path] of [["POST", "/api/me"], ["GET", "/api/me/"], ["GET", "/api/me/keys"], ["POST", "/api/me/keys"], ["DELETE", "/api/me/keys/x"], ["POST", "/api/me/bonus"]]) {
      assert.equal((await app.call(`${SITE}${path}`, { method, headers })).status, 401, `${method} ${path} ${Cookie}`);
    }
  }
});

test("changes from another origin, or with no origin, are refused", async () => {
  const app = createApp();
  const user = await signIn(app);
  for (const [method, path] of [["POST", "/api/me/keys"], ["POST", "/api/me/bonus"], ["POST", "/auth/logout"], ["DELETE", "/api/me/keys/x"]]) {
    for (const origin of ["https://evil.example", KORYEI, undefined]) {
      const headers: Record<string, string> = { Cookie: user.headers.Cookie };
      if (origin) headers.Origin = origin;
      assert.equal((await app.call(`${SITE}${path}`, { method, headers })).status, 403, `${method} ${path} ${origin}`);
    }
  }
  assert.equal((await user.get()).status, 200);
});

test("logout ends the session on the server too", async () => {
  const app = createApp();
  const user = await signIn(app);
  const response = await user.post("/auth/logout");
  assert.equal(response.status, 204);
  assert.match(response.headers.get("Set-Cookie")!, /__Host-session=; .*Max-Age=0/);
  assert.equal((await user.get()).status, 204);
});

test("key prefix follows the sign-up domain, even after signing in on the other one", async () => {
  const app = createApp();
  assert.match(await (await signIn(app, KORYEI, 7)).createKey(), /^koryei-[A-Za-z0-9_-]{43}$/);
  assert.match(await (await signIn(app, SITE, 7)).createKey(), /^koryei-/);
  assert.match(await (await signIn(app, SITE, 8)).createKey(), /^aarav-/);
});

test("keys are shown once, stored hashed, capped, and revocable only by their owner", async () => {
  const app = createApp();
  const owner = await signIn(app, SITE, 1);
  const other = await signIn(app, SITE, 2);
  const key = await owner.createKey();
  assert.ok(!JSON.stringify(app.sqlite.prepare("SELECT * FROM api_keys").all()).includes(key));

  const body = await (await owner.get()).text();
  assert.ok(!body.includes(key));
  const [listed] = JSON.parse(body).keys;
  assert.deepEqual([listed.prefix, listed.last4], ["aarav-", key.slice(-4)]);

  assert.equal((await other.remove(`/api/me/keys/${listed.id}`)).status, 404);
  assert.equal((await app.call(`${SITE}/api/v1/categories`, { headers: bearer(key) })).status, 200);
  assert.equal((await owner.remove(`/api/me/keys/${listed.id}`)).status, 204);
  assert.equal((await app.call(`${SITE}/api/v1/categories`, { headers: bearer(key) })).status, 401);

  const created = await Promise.all(Array.from({ length: 14 }, () => owner.post("/api/me/keys")));
  assert.equal(created.filter((r) => r.status === 201).length, 10);
  assert.equal(created.filter((r) => r.status === 409).length, 4);
});

test("sign-in reports when a domain's GitHub app is not configured", async () => {
  const app = createApp({ GITHUB_CLIENT_SECRET_KORYEI: undefined });
  assert.equal((await app.call(`${KORYEI}/auth/github/login`)).status, 503);
  assert.equal((await app.call("https://api.design.aarav.wtf/auth/github/login")).status, 401);
});
