/** Browser login for AI tools: the flow, and every protection around it. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hashToken, pkceChallenge, randomToken } from "../src/auth/crypto.ts";
import { redirectUriMatches } from "../src/oauth/clients.ts";
import { bearer, createApp, KORYEI, SITE, signIn, stubGitHub, type App } from "./helpers.ts";

const MCP = "https://mcp.design.aarav.wtf";
const CALLBACK = "http://localhost/callback";
const CALLBACK_WITH_PORT = "http://localhost:51234/callback";

const count = (app: App, table = "oauth_grants") =>
  (app.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const used = (app: App) => (app.sqlite.prepare("SELECT usage_count AS n FROM users WHERE github_id = 1").get() as { n: number }).n;

const register = (app: App, metadata: unknown, origin = SITE) =>
  app.call(`${origin}/oauth/register`, { method: "POST", body: JSON.stringify(metadata) });

async function newClient(app: App, redirectUris = [CALLBACK], name = "Test Tool", origin = SITE): Promise<string> {
  const response = await register(app, { client_name: name, redirect_uris: redirectUris }, origin);
  assert.equal(response.status, 201);
  return ((await response.json()) as { client_id: string }).client_id;
}

async function authorizeUrl(clientId: string, changes: Record<string, string | null> = {}, origin = SITE) {
  const verifier = randomToken();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK_WITH_PORT,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: "S256",
    resource: origin === SITE ? MCP : "https://mcp.design.koryei.tech",
    state: "tool-state",
  });
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  return { url: `${origin}/oauth/authorize?${params}`, params, verifier };
}

type User = Awaited<ReturnType<typeof signIn>>;

/** Reads the hidden fields of the consent form, the way a browser would submit them. */
function formFields(html: string): Record<string, string> {
  const unescape = (value: string) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  return Object.fromEntries(
    [...html.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/g)].map((m) => [m[1], unescape(m[2])])
  );
}

const answer = (app: App, headers: Record<string, string>, fields: Record<string, string>, origin = SITE) =>
  app.call(`${origin}/oauth/authorize`, { method: "POST", headers, body: new URLSearchParams(fields).toString() });

/** Opens the consent page and presses Allow. */
async function allow(app: App, user: User, clientId: string, changes: Record<string, string | null> = {}, origin = SITE) {
  const authorization = await authorizeUrl(clientId, changes, origin);
  const page = await app.call(authorization.url, { headers: user.headers });
  const html = await page.text();
  assert.equal(page.status, 200, html);
  const response = await answer(app, user.headers, { ...formFields(html), decision: "allow" }, origin);
  assert.equal(response.status, 303);
  const redirect = new URL(response.headers.get("Location")!);
  return { ...authorization, redirect, code: redirect.searchParams.get("code")! };
}

const tokenRequest = (app: App, fields: Record<string, string>, origin = SITE) =>
  app.call(`${origin}/oauth/token`, { method: "POST", body: new URLSearchParams(fields).toString() });

const exchange = (app: App, clientId: string, grant: { code: string; verifier: string }, changes: Record<string, string> = {}, origin = SITE) =>
  tokenRequest(app, {
    grant_type: "authorization_code",
    client_id: clientId,
    code: grant.code,
    code_verifier: grant.verifier,
    redirect_uri: CALLBACK_WITH_PORT,
    ...changes,
  }, origin);

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

/** A signed-in person with one connected tool. */
async function connect(app: App = createApp(), githubId = 1) {
  const user = await signIn(app, SITE, githubId);
  const clientId = await newClient(app);
  const grant = await allow(app, user, clientId);
  const response = await exchange(app, clientId, grant);
  assert.equal(response.status, 200);
  return { app, user, clientId, grant, tokens: (await response.json()) as Tokens };
}

const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const countedCall = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "list_categories", arguments: {} },
};
const callMcp = (app: App, token: string, url = MCP, body: unknown = countedCall) =>
  app.call(url, { method: "POST", headers: bearer(token), body: JSON.stringify(body) });

const refresh = (app: App, clientId: string, refreshToken: string, extra: Record<string, string> = {}) =>
  tokenRequest(app, { grant_type: "refresh_token", client_id: clientId, refresh_token: refreshToken, ...extra });

const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

describe("finding out how to sign in", () => {
  const addresses = [
    [MCP, `${MCP}/.well-known/oauth-protected-resource`, SITE],
    [`${MCP}/mcp`, `${MCP}/.well-known/oauth-protected-resource/mcp`, SITE],
    [`${SITE}/mcp`, `${SITE}/.well-known/oauth-protected-resource/mcp`, SITE],
    ["https://mcp.design.koryei.tech", "https://mcp.design.koryei.tech/.well-known/oauth-protected-resource", KORYEI],
  ];

  test("an unsigned MCP request says where to look, and each domain stays on itself", async () => {
    const app = createApp();
    for (const [resource, metadataUrl, issuer] of addresses) {
      const refused = await app.call(resource, { method: "POST", body: JSON.stringify(listTools) });
      assert.equal(refused.status, 401);
      assert.equal(refused.headers.get("WWW-Authenticate"), `Bearer resource_metadata="${metadataUrl}"`);
      assert.match(refused.headers.get("Access-Control-Expose-Headers")!, /WWW-Authenticate/);

      const metadata = (await (await app.call(metadataUrl)).json()) as any;
      assert.equal(metadata.resource, resource);
      assert.deepEqual(metadata.authorization_servers, [issuer]);

      const server = (await (await app.call(`${issuer}/.well-known/oauth-authorization-server`)).json()) as any;
      assert.equal(server.issuer, issuer);
      for (const endpoint of ["authorization_endpoint", "token_endpoint", "registration_endpoint", "revocation_endpoint"]) {
        assert.ok(server[endpoint].startsWith(`${issuer}/oauth/`), endpoint);
      }
      assert.deepEqual(server.code_challenge_methods_supported, ["S256"]);
      assert.equal(server.client_id_metadata_document_supported, true);
      assert.equal(server.authorization_response_iss_parameter_supported, true);
    }
  });

  test("only the website hosts act as the sign-in server", async () => {
    const app = createApp();
    for (const url of [`${MCP}/.well-known/oauth-authorization-server`, `${MCP}/.well-known/openid-configuration`, `${SITE}/.well-known/oauth-protected-resource`]) {
      assert.equal((await app.call(url)).status, 404, url);
    }
    assert.equal((await register(app, { redirect_uris: [CALLBACK] }, MCP)).status, 404);
  });

  test("the REST API still takes keys only", async () => {
    const { app, tokens } = await connect();
    for (const url of ["https://api.design.aarav.wtf/v1/categories", `${SITE}/api/v1/categories`]) {
      const response = await app.call(url, { headers: bearer(tokens.access_token) });
      assert.equal(response.status, 401, url);
      assert.equal(await errorOf(response), "invalid_api_key");
    }
  });
});

describe("signing in", () => {
  test("register, sign in with GitHub, Allow, and use the tools on the same quota", async () => {
    const app = createApp();
    const clientId = await newClient(app);
    const authorization = await authorizeUrl(clientId);

    // A visitor who is not signed in goes to GitHub and comes back to the same page.
    const first = await app.call(authorization.url);
    assert.equal(first.status, 302);
    const loginUrl = first.headers.get("Location")!;
    assert.ok(loginUrl.startsWith(`${SITE}/auth/github/login?return_to=`));
    stubGitHub(1);
    const login = await app.call(loginUrl);
    const oauthCookie = login.headers.getSetCookie()[0].split(";")[0];
    const state = new URL(login.headers.get("Location")!).searchParams.get("state");
    const back = await app.call(`${SITE}/auth/github/callback?code=abc&state=${state}`, { headers: { Cookie: oauthCookie } });
    assert.equal(back.headers.get("Location"), authorization.url);

    const user = await signIn(app);
    const grant = await allow(app, user, clientId);
    assert.equal(grant.redirect.origin, "http://localhost:51234");
    assert.equal(grant.redirect.searchParams.get("state"), "tool-state");
    assert.equal(grant.redirect.searchParams.get("iss"), SITE);

    const response = await exchange(app, clientId, grant, { resource: `${MCP}/` });
    const tokens = (await response.json()) as Tokens;
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(tokens.expires_in, 3600);

    const key = await user.createKey();
    assert.equal((await callMcp(app, tokens.access_token)).headers.get("X-Quota-Remaining"), "499");
    assert.equal((await callMcp(app, key)).headers.get("X-Quota-Remaining"), "498");

    app.sqlite.exec("UPDATE users SET usage_count = 500");
    const overQuota = await callMcp(app, tokens.access_token);
    assert.equal(overQuota.status, 429);
    assert.equal(used(app), 500);
  });

  test("codes and tokens are stored only as fingerprints, with short lives", async () => {
    const before = Date.now();
    const { app, grant, tokens } = await connect();
    const row = app.sqlite.prepare("SELECT * FROM oauth_grants").get() as Record<string, any>;
    const stored = JSON.stringify(row);
    for (const secret of [grant.code, grant.verifier, tokens.access_token, tokens.refresh_token]) {
      assert.ok(!stored.includes(secret));
    }
    assert.equal(row.code_hash, await hashToken(grant.code));
    assert.equal(row.access_hash, await hashToken(tokens.access_token));
    assert.equal(row.refresh_hash, await hashToken(tokens.refresh_token));
    assert.ok(row.access_expires_at <= Date.now() + 3600_000 && row.access_expires_at >= before + 3600_000);
    assert.ok(row.expires_at <= Date.now() + 30 * 86_400_000);
  });

  test("an access token stops working when it expires", async () => {
    const { app, tokens } = await connect();
    assert.equal((await callMcp(app, tokens.access_token)).status, 200);
    app.sqlite.prepare("UPDATE oauth_grants SET access_expires_at = ?").run(Date.now() - 1);
    const expired = await callMcp(app, tokens.access_token);
    assert.equal(expired.status, 401);
    assert.match(expired.headers.get("WWW-Authenticate")!, /^Bearer error="invalid_token", resource_metadata="/);
  });

  test("a made-up token is refused, and is never read from X-API-Key", async () => {
    const { app, tokens } = await connect();
    assert.equal((await callMcp(app, "flka_" + "x".repeat(43))).status, 401);
    const viaKeyHeader = await app.call(MCP, { method: "POST", headers: { "X-API-Key": tokens.access_token }, body: JSON.stringify(listTools) });
    assert.equal(viaKeyHeader.status, 401);
  });
});

describe("codes", () => {
  test("a code works once, and a second try disconnects what it produced", async () => {
    const { app, clientId, grant, tokens } = await connect();
    assert.equal(await errorOf(await exchange(app, clientId, grant)), "invalid_grant");
    assert.equal((await callMcp(app, tokens.access_token)).status, 401);
    assert.equal(await errorOf(await refresh(app, clientId, tokens.refresh_token)), "invalid_grant");
  });

  test("a code needs the matching PKCE proof, client and redirect address, and is then spent", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    const other = await newClient(app, [CALLBACK], "Other");
    const wrong: Record<string, string>[] = [
      { code_verifier: randomToken() },
      { code_verifier: "" },
      { client_id: other },
      { redirect_uri: "http://localhost:9999/callback" },
    ];
    for (const change of wrong) {
      const grant = await allow(app, user, clientId);
      assert.equal(await errorOf(await exchange(app, clientId, grant, change)), "invalid_grant", JSON.stringify(change));
      assert.equal((await exchange(app, clientId, grant)).status, 400, "the code must not work afterwards");
    }
  });

  test("a code expires within five minutes", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    const grant = await allow(app, user, clientId);
    const { expires_at } = app.sqlite.prepare("SELECT expires_at FROM oauth_grants").get() as { expires_at: number };
    assert.ok(expires_at <= Date.now() + 300_000);
    app.sqlite.prepare("UPDATE oauth_grants SET expires_at = ?").run(Date.now() - 1);
    assert.equal(await errorOf(await exchange(app, clientId, grant)), "invalid_grant");
  });
});

describe("refresh tokens", () => {
  test("each refresh replaces both tokens", async () => {
    const { app, clientId, tokens } = await connect();
    const next = (await (await refresh(app, clientId, tokens.refresh_token, { resource: MCP })).json()) as Tokens;
    assert.notEqual(next.access_token, tokens.access_token);
    assert.notEqual(next.refresh_token, tokens.refresh_token);
    assert.equal((await callMcp(app, tokens.access_token)).status, 401);
    assert.equal((await callMcp(app, next.access_token)).status, 200);
  });

  test("using an old refresh token again disconnects the app", async () => {
    const { app, clientId, tokens } = await connect();
    const second = (await (await refresh(app, clientId, tokens.refresh_token)).json()) as Tokens;
    const third = (await (await refresh(app, clientId, second.refresh_token)).json()) as Tokens;
    assert.equal(await errorOf(await refresh(app, clientId, tokens.refresh_token)), "invalid_grant");
    assert.equal((await callMcp(app, third.access_token)).status, 401);
    assert.equal(await errorOf(await refresh(app, clientId, third.refresh_token)), "invalid_grant");
    assert.equal(count(app), 0);
  });

  test("two refreshes at the same moment cannot both succeed", async () => {
    const { app, clientId, tokens } = await connect();
    const results = await Promise.all([refresh(app, clientId, tokens.refresh_token), refresh(app, clientId, tokens.refresh_token)]);
    assert.ok(results.filter((r) => r.status === 200).length <= 1);
    assert.equal(count(app), 0);
  });

  test("another client, another address or an expired token gets nothing", async () => {
    const { app, clientId, tokens } = await connect();
    const other = await newClient(app, [CALLBACK], "Other");
    assert.equal(await errorOf(await refresh(app, other, tokens.refresh_token)), "invalid_grant");
    assert.equal(await errorOf(await refresh(app, clientId, tokens.refresh_token, { resource: `${SITE}/mcp` })), "invalid_target");
    assert.equal(await errorOf(await tokenRequest(app, { grant_type: "refresh_token", client_id: clientId, refresh_token: tokens.refresh_token }, KORYEI)), "invalid_target");
    app.sqlite.prepare("UPDATE oauth_grants SET expires_at = ?").run(Date.now() - 1);
    assert.equal(await errorOf(await refresh(app, clientId, tokens.refresh_token)), "invalid_grant");
  });
});

describe("tokens work only on the address they were issued for", () => {
  test("not on the other domain or another path", async () => {
    const { app, tokens } = await connect();
    for (const url of ["https://mcp.design.koryei.tech", `${MCP}/mcp`, `${SITE}/mcp`, `${MCP}/anything`]) {
      assert.equal((await callMcp(app, tokens.access_token, url)).status, 401, url);
    }
    assert.equal((await callMcp(app, tokens.access_token, `${MCP}/`)).status, 200);
  });

  test("the sign-in must name a Flick address on the same domain", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    for (const resource of [null, "https://mcp.design.koryei.tech", "https://evil.example", `${MCP}/other`, `${MCP}?x=1`]) {
      const { url } = await authorizeUrl(clientId, { resource });
      const page = await app.call(url, { headers: user.headers });
      assert.equal(page.status, 400, String(resource));
      assert.equal(page.headers.get("Location"), null);
    }
  });

  test("a code cannot be swapped for a different address", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    const grant = await allow(app, user, clientId);
    assert.equal(await errorOf(await exchange(app, clientId, grant, { resource: `${SITE}/mcp` })), "invalid_target");
  });
});

describe("redirect addresses", () => {
  test("must match exactly, except the port of an app on the same computer", () => {
    const registered = [CALLBACK, "http://127.0.0.1:33418/", "https://vscode.dev/redirect", "http://[::1]/cb"];
    for (const ok of [CALLBACK, CALLBACK_WITH_PORT, "http://127.0.0.1:5/", "https://vscode.dev/redirect", "http://[::1]:80/cb"]) {
      assert.ok(redirectUriMatches(ok, registered), ok);
    }
    const refused = [
      "http://localhost:51234/callback/extra",
      "http://localhost:51234/callback?x=1",
      "http://localhost:51234/Callback",
      "http://127.0.0.1/callback",
      "http://localhost.evil.example/callback",
      "http://localhost@evil.example/callback",
      "http://localhost:80@evil.example/callback",
      "http://localhost:80\\@evil.example/callback",
      "http://localhost/callback#x",
      "https://localhost/callback",
      "https://vscode.dev:444/redirect",
      "https://vscode.dev/redirect/",
      "https://vscode.dev.evil.example/redirect",
      "https://evil.example/redirect",
    ];
    for (const uri of refused) assert.ok(!redirectUriMatches(uri, registered), uri);
  });

  test("an unregistered address gets an error page, never a redirect", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    const broken: Record<string, string | null>[] = [{ redirect_uri: "https://evil.example/cb" }, { client_id: "flkc_nonsense" }, { response_type: "token" }, { code_challenge_method: "plain" }, { code_challenge: null }];
    for (const changes of broken) {
      const { url } = await authorizeUrl(clientId, changes);
      for (const headers of [user.headers, {} as Record<string, string>]) {
        const response = await app.call(url, { headers });
        const location = response.headers.get("Location") ?? "";
        // Signed out, the only redirect allowed is to our own GitHub sign-in.
        assert.ok(location === "" || location.startsWith(`${SITE}/auth/github/login?`), location);
        if (headers.Cookie) assert.equal(response.status, 400, JSON.stringify(changes));
      }
    }
    assert.equal(count(app), 0);
  });

  test("GitHub sign-in returns only to the consent page", async () => {
    const app = createApp();
    for (const returnTo of ["https://evil.example/", "//evil.example/", "/oauth/authorize/../..//evil.example", "/account", "@evil.example"]) {
      stubGitHub(1);
      const login = await app.call(`${SITE}/auth/github/login?return_to=${encodeURIComponent(returnTo)}`);
      const [cookie] = login.headers.getSetCookie()[0].split(";");
      const state = new URL(login.headers.get("Location")!).searchParams.get("state");
      const back = await app.call(`${SITE}/auth/github/callback?code=abc&state=${state}`, { headers: { Cookie: cookie } });
      assert.equal(back.headers.get("Location"), `${SITE}/`, returnTo);
      // A forged cookie gets no further than a forged query.
      const [name, value] = cookie.split("=");
      const forged = `${name}=${value.split(".").slice(0, 2).join(".")}.${btoa(returnTo)}`;
      const again = await app.call(`${SITE}/auth/github/callback?code=abc&state=${state}`, { headers: { Cookie: forged } });
      assert.equal(again.headers.get("Location"), `${SITE}/`, returnTo);
    }
  });
});

describe("the consent page", () => {
  test("names the app and where it sends you, and cannot be framed", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app, ["https://tool.example/cb"], '<img src=x onerror=alert(1)>\u202Eevil');
    const { url } = await authorizeUrl(clientId, { redirect_uri: "https://tool.example/cb", state: '"><script>x</script>' });
    const page = await app.call(url, { headers: user.headers });
    const html = await page.text();

    assert.equal(page.headers.get("X-Frame-Options"), "DENY");
    assert.match(page.headers.get("Content-Security-Policy")!, /default-src 'none';.*frame-ancestors 'none'/);
    assert.equal(page.headers.get("Cache-Control"), "no-store");
    assert.equal(page.headers.get("Access-Control-Allow-Origin"), null);
    assert.ok(html.includes("<strong>tool.example</strong><code>https://tool.example/cb</code>"));
    assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;evil"));
    assert.ok(!html.includes("<img") && !html.includes("<script>x") && !html.includes("\u202E"));
    assert.ok(html.includes("The app chose this name itself"));
    assert.equal(count(app), 0, "looking at the page approves nothing");
  });

  test("Allow is refused unless it comes from this page, in this person's session", async () => {
    const app = createApp();
    const user = await signIn(app, SITE, 1);
    const other = await signIn(app, SITE, 2);
    const clientId = await newClient(app);
    const { url } = await authorizeUrl(clientId);
    const fields = { ...formFields(await (await app.call(url, { headers: user.headers })).text()), decision: "allow" };
    const otherFields = formFields(await (await app.call(url, { headers: other.headers })).text());
    const { Cookie } = user.headers;

    const attempts: [string, Record<string, string>, Record<string, string>][] = [
      ["no Origin", { Cookie }, fields],
      ["another site", { Cookie, Origin: "https://evil.example" }, fields],
      ["the other domain", { Cookie, Origin: KORYEI }, fields],
      ["sandboxed frame", { Cookie, Origin: "null" }, fields],
      ["signed out", { Origin: SITE }, fields],
      ["no token", user.headers, { ...fields, csrf_token: "" }],
      ["someone else's token", user.headers, { ...fields, csrf_token: otherFields.csrf_token }],
    ];
    for (const [name, headers, body] of attempts) {
      const response = await answer(app, headers, body);
      assert.equal(response.status, 403, name);
      assert.equal(response.headers.get("Location"), null, name);
    }
    assert.equal(count(app), 0);

    // Fields changed after the page was shown are checked again.
    const swapped = await answer(app, user.headers, { ...fields, redirect_uri: "https://evil.example/cb" });
    assert.equal(swapped.status, 400);
    assert.equal(count(app), 0);
  });

  test("Cancel sends the refusal back and connects nothing", async () => {
    const app = createApp();
    const user = await signIn(app);
    const { url } = await authorizeUrl(await newClient(app));
    const fields = formFields(await (await app.call(url, { headers: user.headers })).text());
    const response = await answer(app, user.headers, { ...fields, decision: "deny" });
    const location = new URL(response.headers.get("Location")!);
    assert.equal(location.searchParams.get("error"), "access_denied");
    assert.equal(location.searchParams.get("code"), null);
    assert.equal(location.searchParams.get("iss"), SITE);
    assert.equal(count(app), 0);
  });
});

describe("registration", () => {
  test("stores nothing, so strangers cannot fill the database", async () => {
    const app = createApp();
    const changes = () => (app.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
    const before = changes();
    for (let i = 0; i < 20; i++) await newClient(app, [CALLBACK], `Tool ${i}`);
    assert.equal(changes(), before);
  });

  test("nothing else a stranger can send writes to the database either", async () => {
    const { app, clientId } = await connect();
    const changes = () => (app.sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
    const before = changes();
    const post = (path: string, fields: Record<string, string>) =>
      app.call(`${SITE}${path}`, { method: "POST", headers: { Origin: SITE }, body: new URLSearchParams(fields).toString() });
    const fake = randomToken();
    const grantId = crypto.randomUUID();
    await post("/oauth/token", { grant_type: "authorization_code", client_id: clientId, code: fake, code_verifier: fake });
    await post("/oauth/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: `flkr_${grantId}.${fake}` });
    await post("/oauth/revoke", { client_id: clientId, token: `flka_${fake}` });
    await post("/oauth/revoke", { client_id: clientId, token: `flkr_${grantId}.${fake}` });
    await post("/oauth/authorize", { decision: "allow", client_id: clientId });
    await app.call((await authorizeUrl(clientId)).url);
    await callMcp(app, `flka_${fake}`);
    assert.equal(changes(), before);
    assert.equal(count(app), 1);
  });

  test("refuses addresses that could leak the code, and oversized requests", async () => {
    const app = createApp();
    const bad = [["http://evil.example/cb"], ["javascript:alert(1)"], ["cursor://callback"], ["https://a.example/cb#x"], ["https://u:p@a.example/cb"], [], Array(6).fill(CALLBACK), [CALLBACK, "http://evil.example/"]];
    for (const redirect_uris of bad) {
      const response = await register(app, { redirect_uris });
      assert.equal(response.status, 400, JSON.stringify(redirect_uris));
      assert.equal(await errorOf(response), "invalid_redirect_uri");
    }
    assert.equal((await register(app, { redirect_uris: [CALLBACK], client_name: "x".repeat(9000) })).status, 400);
    const secret = await register(app, { redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_post" });
    const body = (await secret.json()) as any;
    assert.equal(body.token_endpoint_auth_method, "none");
    assert.equal(body.client_secret, undefined);
  });

  test("accepts Grok Build's app address exactly, and nothing that only looks like it", async () => {
    const app = createApp();
    const exact = "cursor://anysphere.cursor-mcp/oauth/callback";
    assert.equal((await register(app, { redirect_uris: [exact, CALLBACK] })).status, 201);
    for (const near of [`${exact}/x`, `${exact}?a=1`, "cursor://evil/oauth/callback", "cursor://anysphere.cursor-mcp/other", "vscode://anysphere.cursor-mcp/oauth/callback"]) {
      assert.equal((await register(app, { redirect_uris: [near] })).status, 400, near);
    }
    const user = await signIn(app);
    const clientId = await newClient(app, [exact]);
    const { url } = await authorizeUrl(clientId, { redirect_uri: exact });
    const page = await app.call(url, { headers: user.headers });
    const html = await page.text();
    assert.match(html, /Grok Build or Cursor app on this computer/);
    const allowed = await answer(app, user.headers, { ...formFields(html), decision: "allow" }, SITE);
    assert.ok(allowed.headers.get("Location")?.startsWith(`${exact}?code=`));
  });

  test("a hand-made client ID is held to the same rules", async () => {
    const app = createApp();
    const user = await signIn(app);
    const forged = "flkc_" + Buffer.from(JSON.stringify(["x", ["http://evil.example/cb"]])).toString("base64url");
    const { url } = await authorizeUrl(forged, { redirect_uri: "http://evil.example/cb" });
    assert.equal((await app.call(url, { headers: user.headers })).status, 400);
  });
});

describe("client metadata documents", () => {
  const URL_ID = "https://tool.example/oauth/client.json";
  const document = { client_id: URL_ID, client_name: "Published Tool", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" };

  function serve(response: () => Response) {
    const fetched: { url: string; init?: RequestInit }[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      fetched.push({ url: String(url), init });
      return response();
    }) as typeof fetch;
    return fetched;
  }

  test("a published tool connects without registering", async () => {
    const app = createApp();
    const user = await signIn(app);
    const fetched = serve(() => Response.json(document));
    const grant = await allow(app, user, URL_ID);
    assert.equal((await exchange(app, URL_ID, grant)).status, 200);
    assert.equal(fetched[0].url, URL_ID);
    assert.equal(fetched[0].init?.redirect, "manual");
    const { url } = await authorizeUrl(URL_ID);
    assert.ok((await (await app.call(url, { headers: user.headers })).text()).includes("Details published by tool.example."));
  });

  test("nothing is fetched for visitors who are not signed in", async () => {
    const app = createApp();
    const fetched = serve(() => Response.json(document));
    await app.call((await authorizeUrl(URL_ID)).url);
    assert.equal(fetched.length, 0);
  });

  test("addresses that could reach something private are never fetched", async () => {
    const app = createApp();
    const user = await signIn(app);
    const fetched = serve(() => Response.json(document));
    for (const id of ["http://tool.example/c.json", "https://127.0.0.1/c.json", "https://[::1]/c.json", "https://localhost/c.json", "https://db.internal/c.json", "https://2130706433/c.json", "https://tool.example/", "https://tool.example/a/../c.json", "https://u@tool.example/c.json"]) {
      const { url } = await authorizeUrl(id);
      assert.equal((await app.call(url, { headers: user.headers })).status, 400, id);
    }
    assert.equal(fetched.length, 0);
  });

  test("a document that does not check out is refused", async () => {
    const app = createApp();
    const user = await signIn(app);
    const bad: [string, () => Response][] = [
      ["claims another address", () => Response.json({ ...document, client_id: "https://other.example/c.json" })],
      ["redirects elsewhere", () => new Response(null, { status: 302, headers: { Location: "https://evil.example/" } })],
      ["too large", () => Response.json({ ...document, padding: "x".repeat(6000) })],
      ["wants a secret", () => Response.json({ ...document, token_endpoint_auth_method: "client_secret_post" })],
      ["no usable address", () => Response.json({ ...document, redirect_uris: ["http://evil.example/cb"] })],
      ["not JSON", () => new Response("<html>")],
    ];
    for (const [name, respond] of bad) {
      serve(respond);
      const { url } = await authorizeUrl(URL_ID);
      assert.equal((await app.call(url, { headers: user.headers })).status, 400, name);
    }
  });
});

describe("connected apps", () => {
  test("the account page lists them, and Disconnect stops them at once", async () => {
    const { app, user, clientId, tokens } = await connect();
    const other = await signIn(app, SITE, 2);
    const me = (await (await user.get()).json()) as any;
    assert.deepEqual(me.connections.map((c: any) => [c.name, c.returnHost]), [["Test Tool", "localhost:51234"]]);
    assert.ok(!JSON.stringify(me).includes(tokens.access_token));
    assert.deepEqual(((await (await other.get()).json()) as any).connections, []);

    const path = `/api/me/connections/${me.connections[0].id}`;
    assert.equal((await other.remove(path)).status, 404);
    assert.equal((await app.call(`${SITE}${path}`, { method: "DELETE", headers: { Cookie: user.headers.Cookie } })).status, 403);
    assert.equal((await callMcp(app, tokens.access_token)).status, 200);

    assert.equal((await user.remove(path)).status, 204);
    assert.equal((await callMcp(app, tokens.access_token)).status, 401);
    assert.equal(await errorOf(await refresh(app, clientId, tokens.refresh_token)), "invalid_grant");
  });

  test("a tool can sign itself out, but not another tool", async () => {
    const { app, clientId, tokens } = await connect();
    const revoke = (client_id: string, token: string) =>
      app.call(`${SITE}/oauth/revoke`, { method: "POST", body: new URLSearchParams({ client_id, token }).toString() });
    await revoke("flkc_other", tokens.refresh_token);
    await revoke("flkc_other", tokens.access_token);
    assert.equal(count(app), 1);
    assert.equal((await revoke(clientId, tokens.refresh_token)).status, 200);
    assert.equal(count(app), 0);
  });

  test("one account cannot pile up connections or database writes", async () => {
    const app = createApp();
    const user = await signIn(app);
    const clientId = await newClient(app);
    for (let i = 0; i < 20; i++) await allow(app, user, clientId);
    const { url } = await authorizeUrl(clientId);
    const fields = { ...formFields(await (await app.call(url, { headers: user.headers })).text()), decision: "allow" };
    assert.equal((await answer(app, user.headers, fields)).status, 429);
    assert.equal(count(app), 20);

    app.sqlite.exec("DELETE FROM oauth_grants");
    const grant = await allow(app, user, clientId);
    const tokens = (await (await exchange(app, clientId, grant)).json()) as Tokens;
    app.sqlite.exec("UPDATE oauth_usage SET issued = 200");
    const limited = await refresh(app, clientId, tokens.refresh_token);
    assert.equal(limited.status, 429);
    assert.equal(await errorOf(limited), "temporarily_unavailable");
    assert.equal((await answer(app, user.headers, fields)).status, 429);
    assert.equal(count(app), 1);

    // The token is kept, and works again the next day.
    app.sqlite.exec("UPDATE oauth_usage SET day = '2000-01-01'");
    assert.equal((await refresh(app, clientId, tokens.refresh_token)).status, 200);
  });
});
