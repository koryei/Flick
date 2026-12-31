/** The browser-facing endpoints: sign-in, sign-out, keys and the bonus. */
import type { RateLimiter } from "../lib/rate-limit.ts";
import { getClientKey } from "../lib/rate-limit.ts";
import type { OAuthRepository } from "../oauth/repository.ts";
import { clearCookie, OAUTH_COOKIE, readCookie, SESSION_COOKIE, setCookie } from "./cookies.ts";
import { hashToken, pkceChallenge, randomToken } from "./crypto.ts";
import { resolveSite, type Site } from "./domains.ts";
import { authorizeUrl, credentialsFor, fetchGitHubProfile, type OAuthEnv } from "./github.ts";
import { createApiKey } from "./keys.ts";
import { bonusEnd, dailyLimit, MAX_KEYS_PER_USER, utcDay, utcMonth } from "./quota.ts";
import type { AuthRepository, User } from "./repository.ts";
import { isReturnPath } from "./return-path.ts";

const SESSION_SECONDS = 30 * 86_400;
const OAUTH_SECONDS = 600;

export interface AccountDeps {
  repo: AuthRepository;
  oauth: OAuthRepository;
  env: OAuthEnv;
  rateLimiter: RateLimiter;
  fetcher: typeof fetch;
  now: () => number;
}

export function isAccountPath(pathname: string): boolean {
  return pathname.startsWith("/auth/") || pathname === "/api/me" || pathname.startsWith("/api/me/");
}

// No CORS headers on purpose: other websites must not be able to read these.
function reply(status: number, body: Record<string, unknown> | null, headers = new Headers()): Response {
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  if (body) headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(body ? JSON.stringify(body) : null, { status, headers });
}

function fail(status: number, error: string, message: string): Response {
  return reply(status, { error, message });
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return reply(302, null, headers);
}

/** Where to go after sign-in, carried in the sign-in cookie. Base64 keeps "." and ";" out of it. */
const packPath = (path: string) => btoa(path).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function unpackPath(packed: string | undefined): string {
  try {
    const path = atob((packed ?? "").replace(/-/g, "+").replace(/_/g, "/"));
    return isReturnPath(path) ? path : "/";
  } catch {
    return "/";
  }
}

async function startLogin(request: Request, site: Site, deps: AccountDeps): Promise<Response> {
  const credentials = credentialsFor(deps.env, site.domain);
  if (!credentials) return fail(503, "sign_in_unavailable", "GitHub sign-in is not configured.");

  const state = randomToken();
  const verifier = randomToken();
  const location = authorizeUrl(
    credentials.clientId,
    `${site.origin}/auth/github/callback`,
    state,
    await pkceChallenge(verifier)
  );
  const returnTo = new URL(request.url).searchParams.get("return_to") ?? "";
  const cookie = [state, verifier, ...(isReturnPath(returnTo) ? [packPath(returnTo)] : [])].join(".");
  return redirect(location, [setCookie(OAUTH_COOKIE, cookie, OAUTH_SECONDS)]);
}

async function finishLogin(request: Request, site: Site, deps: AccountDeps): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const [state, verifier, returnTo] = (readCookie(request, OAUTH_COOKIE) ?? "").split(".");
  const code = params.get("code");

  // The state must match the cookie set in this same browser, which stops
  // someone else's sign-in link from logging you in to their account.
  if (!state || !verifier || params.get("state") !== state) {
    return fail(400, "invalid_state", "Sign-in expired or was not started here. Try again.");
  }
  if (!code) return redirect(`${site.origin}/?auth_error=cancelled`, [clearCookie(OAUTH_COOKIE)]);

  const credentials = credentialsFor(deps.env, site.domain);
  if (!credentials) return fail(503, "sign_in_unavailable", "GitHub sign-in is not configured.");

  let profile;
  try {
    profile = await fetchGitHubProfile(
      deps.fetcher,
      credentials,
      code,
      `${site.origin}/auth/github/callback`,
      verifier
    );
  } catch {
    return redirect(`${site.origin}/?auth_error=github`, [clearCookie(OAUTH_COOKIE)]);
  }

  const now = deps.now();
  const userId = await deps.repo.upsertUser(profile, site.domain, now);
  const token = randomToken();
  await deps.repo.createSession(await hashToken(token), userId, now + SESSION_SECONDS * 1000, now);
  return redirect(`${site.origin}${unpackPath(returnTo)}`, [
    setCookie(SESSION_COOKIE, token, SESSION_SECONDS),
    clearCookie(OAUTH_COOKIE),
  ]);
}

async function describeAccount(user: User, deps: AccountDeps): Promise<Response> {
  const now = deps.now();
  const keys = await deps.repo.listKeys(user.id);
  const connections = await deps.oauth.listConnections(user.id, now);
  return reply(200, {
    user: {
      id: user.id,
      login: user.login,
      name: user.name,
      avatarUrl: user.avatar_url,
      signupDomain: user.signup_domain,
    },
    keys: keys.map((key) => ({
      id: key.id,
      prefix: key.prefix,
      last4: key.last4,
      createdAt: new Date(key.created_at).toISOString(),
    })),
    connections: connections.map((connection) => ({
      id: connection.id,
      name: connection.client_name,
      returnHost: connection.return_host,
      connectedAt: new Date(connection.created_at).toISOString(),
    })),
    usage: {
      used: user.usage_day >= utcDay(now) ? user.usage_count : 0,
      limit: dailyLimit(user.bonus_until, now),
      bonusUntil: user.bonus_until > now ? new Date(user.bonus_until).toISOString() : null,
      canRequestMore: user.bonus_month < utcMonth(now),
    },
  });
}

export async function handleAccountRequest(request: Request, deps: AccountDeps): Promise<Response> {
  try {
    return await routeAccountRequest(request, deps);
  } catch (err) {
    console.error("Account request failed", err);
    return fail(503, "account_unavailable", "Something went wrong on our side. Try again later.");
  }
}

async function routeAccountRequest(request: Request, deps: AccountDeps): Promise<Response> {
  const url = new URL(request.url);
  const site = resolveSite(url);
  if (!site) return fail(404, "not_found", "Sign-in is only available on the website.");

  const rate = await deps.rateLimiter.check(`account:${getClientKey(request)}`);
  if (!rate.allowed) return fail(429, "rate_limit_exceeded", "Too many requests. Wait a minute and retry.");

  const { pathname } = url;
  const method = request.method;

  if (method === "GET" && pathname === "/auth/github/login") return startLogin(request, site, deps);
  if (method === "GET" && pathname === "/auth/github/callback") return finishLogin(request, site, deps);

  // CSRF protection: anything that changes data must come from our own pages.
  if (method !== "GET" && request.headers.get("Origin") !== site.origin) {
    return fail(403, "bad_origin", "This request must be made from the website.");
  }

  const token = readCookie(request, SESSION_COOKIE);

  if (method === "POST" && pathname === "/auth/logout") {
    if (token) await deps.repo.deleteSession(await hashToken(token));
    return reply(204, null, new Headers({ "Set-Cookie": clearCookie(SESSION_COOKIE) }));
  }

  const user = token ? await deps.repo.findSessionUser(await hashToken(token), deps.now()) : null;
  // The account page asks this on every visit to find out who is there. "Nobody" is a normal
  // answer, so it gets an empty 204: a 401 would show up as an error in the browser console.
  if (!user && method === "GET" && pathname === "/api/me") return reply(204, null);
  if (!user) return fail(401, "signed_out", "Sign in with GitHub first.");

  if (method === "GET" && pathname === "/api/me") return describeAccount(user, deps);

  if (method === "GET" && pathname === "/api/me/requests") {
    const requests = await deps.repo.listRequests(user.id);
    return reply(200, {
      requests: requests.map((entry) => ({
        at: new Date(entry.created_at).toISOString(),
        source: entry.source,
        action: entry.action,
        outcome: entry.outcome,
      })),
    });
  }

  if (method === "DELETE" && pathname === "/api/me/requests") {
    await deps.repo.clearRequests(user.id);
    return reply(204, null);
  }

  if (method === "POST" && pathname === "/api/me/keys") {
    const key = await createApiKey(deps.repo, user, deps.now());
    return key
      ? reply(201, { key })
      : fail(409, "key_limit", `You can have ${MAX_KEYS_PER_USER} keys. Delete one first.`);
  }

  const keyId = pathname.match(/^\/api\/me\/keys\/([A-Za-z0-9-]{1,64})$/)?.[1];
  if (method === "DELETE" && keyId) {
    return (await deps.repo.deleteKey(user.id, keyId)) ? reply(204, null) : fail(404, "not_found", "No such key.");
  }

  const connectionId = pathname.match(/^\/api\/me\/connections\/([A-Za-z0-9-]{1,64})$/)?.[1];
  if (method === "DELETE" && connectionId) {
    return (await deps.oauth.deleteConnection(user.id, connectionId))
      ? reply(204, null)
      : fail(404, "not_found", "No such connected app.");
  }

  if (method === "POST" && pathname === "/api/me/bonus") {
    const now = deps.now();
    const until = bonusEnd(now);
    return (await deps.repo.grantBonus(user.id, utcMonth(now), until))
      ? reply(200, { bonusUntil: new Date(until).toISOString(), limit: dailyLimit(until, now) })
      : fail(409, "bonus_already_used", "You can request more once per calendar month.");
  }

  return fail(404, "not_found", "Unknown account endpoint.");
}
