import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.ts";
import type { D1Database, D1PreparedStatement, Env } from "../src/types.ts";

/** A stand-in for Cloudflare D1 that runs the real SQL on in-memory SQLite. */
export function createTestDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["schema.sql", "oauth.sql", "requests.sql"]) sqlite.exec(readFileSync(new URL(`../db/${file}`, import.meta.url), "utf8"));
  const prepare = (query: string, values: any[] = []): D1PreparedStatement => ({
    bind: (...next) => prepare(query, next),
    first: async <T>() => (sqlite.prepare(query).all(...values)[0] ?? null) as T | null,
    all: async <T>() => ({ results: sqlite.prepare(query).all(...values) as T[] }),
  });
  const db: D1Database = { prepare: (query) => prepare(query) };
  return { db, sqlite };
}

export const SITE = "https://design.aarav.wtf";
export const KORYEI = "https://design.koryei.tech";

export function createApp(overrides: Partial<Env> = {}) {
  const { db, sqlite } = createTestDatabase();
  const allow = { limit: async () => ({ success: true }) };
  const env: Env = {
    DB: db,
    API_RATE_LIMITER: allow,
    MCP_RATE_LIMITER: allow,
    GITHUB_CLIENT_ID_AARAV: "id-aarav",
    GITHUB_CLIENT_SECRET_AARAV: "secret-aarav",
    GITHUB_CLIENT_ID_KORYEI: "id-koryei",
    GITHUB_CLIENT_SECRET_KORYEI: "secret-koryei",
    ...overrides,
  };
  const call = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env);
  return { env, sqlite, call };
}

export type App = ReturnType<typeof createApp>;

const cookiePair = (response: Response, name: string) =>
  response.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

/** Fakes GitHub's two endpoints and records what we sent to them. */
export function stubGitHub(id = 1) {
  const sent: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), init });
    return Response.json(
      String(url).includes("access_token") ? { access_token: "gh-token" } : { id, login: `user${id}` }
    );
  }) as typeof fetch;
  return sent;
}

export async function startLogin(app: App, origin = SITE) {
  const response = await app.call(`${origin}/auth/github/login`);
  const authorize = new URL(response.headers.get("Location")!);
  return { response, authorize, cookie: cookiePair(response, "__Host-oauth") };
}

export async function signIn(app: App, origin = SITE, githubId = 1) {
  stubGitHub(githubId);
  const { authorize, cookie } = await startLogin(app, origin);
  const response = await app.call(
    `${origin}/auth/github/callback?code=abc&state=${authorize.searchParams.get("state")}`,
    { headers: { Cookie: cookie } }
  );
  const session = cookiePair(response, "__Host-session");
  const headers = { Cookie: session, Origin: origin };
  return {
    response,
    headers,
    get: () => app.call(`${origin}/api/me`, { headers }),
    post: (path: string) => app.call(`${origin}${path}`, { method: "POST", headers }),
    remove: (path: string) => app.call(`${origin}${path}`, { method: "DELETE", headers }),
    createKey: async () =>
      ((await (await app.call(`${origin}/api/me/keys`, { method: "POST", headers })).json()) as { key: string }).key,
  };
}

export const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });
