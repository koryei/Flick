/** The web addresses of browser login: reads requests, checks their shape, picks the answer. */
import { readCookie, SESSION_COOKIE } from "../auth/cookies.ts";
import { hashToken } from "../auth/crypto.ts";
import { resolveSite, type Site } from "../auth/domains.ts";
import type { AuthRepository, User } from "../auth/repository.ts";
import { loginPathFor } from "../auth/return-path.ts";
import { CORS_HEADERS, preflightResponse, securityHeaders } from "../http/cors.ts";
import { getClientKey, type RateLimiter } from "../lib/rate-limit.ts";
import { canonicalResource, issuerFor, requestResource, type Issuer } from "./addresses.ts";
import { findClient, redirectUriMatches, registerClient, type Client } from "./clients.ts";
import { consentPage, errorPage } from "./consent-page.ts";
import type { OAuthRepository } from "./repository.ts";
import { approve, exchangeCode, refreshTokens, revoke, type TokenResult } from "./service.ts";

const MAX_BODY_CHARS = 8 * 1024;
const PROTECTED_RESOURCE = "/.well-known/oauth-protected-resource";
const SERVER_METADATA = "/.well-known/oauth-authorization-server";

export interface OAuthDeps {
  repo: OAuthRepository;
  accounts: AuthRepository;
  docsUrl: string;
  rateLimiter: RateLimiter;
  fetcher: typeof fetch;
  now: () => number;
}

export function isOAuthPath(pathname: string): boolean {
  return (
    pathname.startsWith("/oauth/") ||
    pathname.startsWith(PROTECTED_RESOURCE) ||
    pathname.startsWith(SERVER_METADATA) ||
    pathname.startsWith("/.well-known/openid-configuration")
  );
}

/** Metadata and token answers are read by tools, including browser-based ones, so they allow CORS. */
function json(status: number, body: Record<string, unknown>, cacheControl = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      ...CORS_HEADERS,
      ...securityHeaders(),
    },
  });
}

const oauthError = (status: number, error: string, description: string) =>
  json(status, { error, error_description: description });

const notFound = () => oauthError(404, "not_found", "Nothing here.");

/** RFC 9728: tells a tool which sign-in server covers this MCP address. */
function protectedResourceMetadata(url: URL, deps: OAuthDeps): Response {
  const issuer = issuerFor(url);
  const resourceUrl = new URL(url);
  resourceUrl.pathname = url.pathname.slice(PROTECTED_RESOURCE.length) || "/";
  const resource = requestResource(resourceUrl);
  if (!issuer?.resources.includes(resource)) return notFound();
  return json(
    200,
    {
      resource,
      authorization_servers: [issuer.origin],
      bearer_methods_supported: ["header"],
      resource_name: "Flick",
      resource_documentation: deps.docsUrl,
    },
    "public, max-age=3600"
  );
}

/** RFC 8414: tells a tool where to send the person and where to swap the code for tokens. */
function serverMetadata(origin: string, deps: OAuthDeps): Response {
  return json(
    200,
    {
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
      service_documentation: deps.docsUrl,
    },
    "public, max-age=3600"
  );
}

async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_CHARS) return null;
  const text = await request.text();
  return text.length > MAX_BODY_CHARS ? null : text;
}

async function register(request: Request, deps: OAuthDeps): Promise<Response> {
  const body = await readBody(request);
  let metadata: unknown;
  try {
    metadata = JSON.parse(body ?? "");
  } catch {
    return oauthError(400, "invalid_client_metadata", "Send a JSON object of 8 KB or less.");
  }
  const result = registerClient(metadata);
  if (!result.ok) return oauthError(400, result.error, result.description);
  return json(201, {
    client_id: result.client.id,
    client_id_issued_at: Math.floor(deps.now() / 1000),
    client_name: result.client.name,
    redirect_uris: result.client.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    // Flick never issues client secrets, whatever was asked for (RFC 7591 allows this).
    token_endpoint_auth_method: "none",
  });
}

interface AuthorizationRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  state: string | null;
}

/** The checks that need no database or network. Returns a sentence for the person if one fails. */
function readAuthorizationRequest(params: URLSearchParams, issuer: Issuer): AuthorizationRequest | string {
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const codeChallenge = params.get("code_challenge");
  if (!clientId || !redirectUri) return "The sign-in link is missing the app’s details.";
  if (params.get("response_type") !== "code") return "The app asked for a kind of sign-in Flick doesn’t offer.";
  if (!codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge) || params.get("code_challenge_method") !== "S256") {
    return "The app didn’t protect the sign-in (PKCE with S256 is required).";
  }
  const resource = canonicalResource(params.get("resource") ?? "");
  if (!resource || !issuer.resources.includes(resource)) {
    return "The app didn’t say which Flick address it wants, or named a different one (the “resource” value).";
  }
  return { clientId, redirectUri, codeChallenge, resource, state: params.get("state") };
}

/** Looks the app up and checks that it really may send the person to this address. */
async function checkClient(request: AuthorizationRequest, deps: OAuthDeps): Promise<Client | string> {
  const client = await findClient(request.clientId, deps.fetcher);
  if (!client) return "Flick couldn’t read this app’s details.";
  if (!redirectUriMatches(request.redirectUri, client.redirectUris)) {
    return "The app asked to send you to an address it hasn’t registered.";
  }
  return client;
}

/** Sends the person back to their app. Only ever called after they pressed a button. */
function returnToApp(request: AuthorizationRequest, issuer: Issuer, answer: Record<string, string>): Response {
  const location = new URL(request.redirectUri);
  for (const [name, value] of Object.entries(answer)) location.searchParams.set(name, value);
  if (request.state !== null) location.searchParams.set("state", request.state);
  // RFC 9207: names the server that answered, so a tool cannot be tricked into mixing two up.
  location.searchParams.set("iss", issuer.origin);
  return new Response(null, {
    status: 303,
    headers: { Location: location.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

interface Session {
  user: User;
  /** Only our own pages can put this in a form, which is what stops forged approvals. */
  csrfToken: string;
}

async function readSession(request: Request, deps: OAuthDeps): Promise<Session | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const user = await deps.accounts.findSessionUser(await hashToken(token), deps.now());
  return user ? { user, csrfToken: await hashToken(`consent:${token}`) } : null;
}

async function showConsent(request: Request, issuer: Issuer, deps: OAuthDeps): Promise<Response> {
  const url = new URL(request.url);
  const authorization = readAuthorizationRequest(url.searchParams, issuer);
  if (typeof authorization === "string") return errorPage(400, authorization);

  const session = await readSession(request, deps);
  if (!session) {
    // Sign in with GitHub first, then come back to this same address.
    const login = loginPathFor(url.pathname + url.search);
    return login
      ? new Response(null, { status: 302, headers: { Location: `${issuer.origin}${login}`, "Cache-Control": "no-store" } })
      : errorPage(400, "The sign-in link is too long.");
  }

  const client = await checkClient(authorization, deps);
  if (typeof client === "string") return errorPage(400, client);

  return consentPage({
    client,
    redirectUri: authorization.redirectUri,
    login: session.user.login,
    fields: {
      response_type: "code",
      client_id: authorization.clientId,
      redirect_uri: authorization.redirectUri,
      code_challenge: authorization.codeChallenge,
      code_challenge_method: "S256",
      resource: authorization.resource,
      ...(authorization.state === null ? {} : { state: authorization.state }),
      csrf_token: session.csrfToken,
    },
  });
}

const REFUSALS = {
  too_many_connections: "You already have 20 connected apps. Disconnect one on your account page, then try again.",
  too_many_today: "Too many sign-ins today. Try again tomorrow.",
};

async function decide(request: Request, site: Site, issuer: Issuer, deps: OAuthDeps): Promise<Response> {
  // Both checks stop another website from pressing Allow for you.
  if (request.headers.get("Origin") !== site.origin) return errorPage(403, "This must be answered on the Flick website.");
  const params = new URLSearchParams((await readBody(request)) ?? "");
  const session = await readSession(request, deps);
  if (!session || params.get("csrf_token") !== session.csrfToken) {
    return errorPage(403, "Your sign-in on this page expired.");
  }

  // The form came from the browser, so everything in it is checked again.
  const authorization = readAuthorizationRequest(params, issuer);
  if (typeof authorization === "string") return errorPage(400, authorization);
  const client = await checkClient(authorization, deps);
  if (typeof client === "string") return errorPage(400, client);

  if (params.get("decision") !== "allow") return returnToApp(authorization, issuer, { error: "access_denied" });

  const approval = await approve(
    deps.repo,
    { userId: session.user.id, client, ...authorization },
    deps.now()
  );
  return "code" in approval
    ? returnToApp(authorization, issuer, { code: approval.code })
    : errorPage(429, REFUSALS[approval.refused]);
}

function tokenAnswer(result: TokenResult): Response {
  return result.ok ? json(200, { ...result.tokens }) : oauthError(result.status, result.error, result.description);
}

async function token(request: Request, issuer: Issuer, deps: OAuthDeps): Promise<Response> {
  const params = new URLSearchParams((await readBody(request)) ?? "");
  const clientId = params.get("client_id") ?? "";
  const resource = params.get("resource");
  switch (params.get("grant_type")) {
    case "authorization_code":
      return tokenAnswer(
        await exchangeCode(
          deps.repo,
          {
            code: params.get("code") ?? "",
            clientId,
            redirectUri: params.get("redirect_uri"),
            codeVerifier: params.get("code_verifier") ?? "",
            resource,
          },
          issuer,
          deps.now()
        )
      );
    case "refresh_token":
      return tokenAnswer(
        await refreshTokens(
          deps.repo,
          { refreshToken: params.get("refresh_token") ?? "", clientId, resource },
          issuer,
          deps.now()
        )
      );
    default:
      return oauthError(400, "unsupported_grant_type", "Use authorization_code or refresh_token.");
  }
}

async function routeOAuthRequest(request: Request, deps: OAuthDeps): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;
  // Only the website signs people in. The API and MCP hosts just point to it.
  const site = resolveSite(url);
  const issuer = issuerFor(url);

  if (method === "OPTIONS" && pathname !== "/oauth/authorize") return preflightResponse();
  if (method === "GET" && pathname.startsWith(PROTECTED_RESOURCE)) return protectedResourceMetadata(url, deps);
  if (!site || !issuer) return notFound();
  if (method === "GET" && pathname === SERVER_METADATA) return serverMetadata(issuer.origin, deps);
  if (!pathname.startsWith("/oauth/")) return notFound();

  const rate = await deps.rateLimiter.check(`oauth:${getClientKey(request)}`);
  if (!rate.allowed) return oauthError(429, "temporarily_unavailable", "Too many requests. Wait a minute and retry.");

  if (pathname === "/oauth/authorize" && method === "GET") return showConsent(request, issuer, deps);
  if (pathname === "/oauth/authorize" && method === "POST") return decide(request, site, issuer, deps);
  if (pathname === "/oauth/register" && method === "POST") return register(request, deps);
  if (pathname === "/oauth/token" && method === "POST") return token(request, issuer, deps);
  if (pathname === "/oauth/revoke" && method === "POST") {
    const params = new URLSearchParams((await readBody(request)) ?? "");
    await revoke(deps.repo, params.get("token") ?? "", params.get("client_id") ?? "");
    return json(200, {});
  }
  return notFound();
}

export async function handleOAuthRequest(request: Request, deps: OAuthDeps): Promise<Response> {
  try {
    return await routeOAuthRequest(request, deps);
  } catch (err) {
    console.error("Browser login request failed", err);
    return oauthError(503, "temporarily_unavailable", "Something went wrong on our side. Try again later.");
  }
}
