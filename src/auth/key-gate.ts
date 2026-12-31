/** Middleware in front of the REST API and MCP server: no valid key or login, no data. */
import { errorResponse } from "../http/cors.ts";
import { getClientKey, type RateLimiter } from "../lib/rate-limit.ts";
import { MAX_BODY_BYTES } from "../mcp/server.ts";
import { issuerFor, requestResource, resourceMetadataUrl } from "../oauth/addresses.ts";
import { ACCESS_PATTERN, ACCESS_PREFIX } from "../oauth/service.ts";
import type { AppConfig } from "../types.ts";
import { siteUrlFor } from "./domains.ts";
import { accessTokenCredential, chargeRequest, KEY_PATTERN, keyCredential, readApiKey, readBearer, type ChargeResult, type Credential } from "./keys.ts";
import { REQUEST_LOG_SIZE } from "./quota.ts";
import { normalizeSource, planApiRequest, planMcpRequest, type RequestPlan } from "./request-log.ts";
import type { AuthRepository } from "./repository.ts";

export interface GateDeps {
  repo: AuthRepository;
  config: AppConfig;
  rateLimiter: RateLimiter;
  now: () => number;
}

type Handler = (request: Request, rateLimiter: RateLimiter) => Promise<Response>;

// Preflights carry no key, and the API description is documentation. The MCP
// server answers on every path, so no MCP request may be waved through by path.
function isPublic(request: Request, isMcp: boolean): boolean {
  if (request.method === "OPTIONS") return true;
  if (isMcp || (request.method !== "GET" && request.method !== "HEAD")) return false;
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  return path === "/openapi.json" || path === "/api/openapi.json";
}

function refuse(
  isMcp: boolean,
  deps: GateDeps,
  status: number,
  error: string,
  message: string,
  headers: Record<string, string> = {}
): Response {
  const response = errorResponse(status, error, message, deps.config, headers);
  if (!isMcp) return response;
  const body = { jsonrpc: "2.0", id: null, error: { code: -32000, message, data: { error } } };
  return new Response(JSON.stringify(body), { status, headers: response.headers });
}

/** Stops shared caches from handing one person's authorised answer to someone without a key. */
function makePrivate(response: Response, quotaHeaders: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  const cacheControl = headers.get("Cache-Control") ?? "no-store";
  headers.set("Cache-Control", cacheControl.replace("public", "private").replace(/,\s*s-maxage=\d+/, ""));
  headers.set("Vary", "Authorization, X-API-Key");
  for (const [name, value] of Object.entries(quotaHeaders)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

interface McpLogin {
  /** The MCP address being called. A token only works on the address it was issued for. */
  resource: string;
  metadataUrl: string;
}

/** Browser login covers the MCP server only; the REST API takes keys. */
function mcpLogin(url: URL): McpLogin | null {
  const resource = requestResource(url);
  return issuerFor(url)?.resources.includes(resource) ? { resource, metadataUrl: resourceMetadataUrl(resource) } : null;
}

/** RFC 9728: the 401 tells a tool where to read how to sign in. */
function challenge(login: McpLogin | null, error?: "invalid_token"): Record<string, string> {
  const details = [error && `error="${error}"`, login && `resource_metadata="${login.metadataUrl}"`].filter(Boolean);
  return { "WWW-Authenticate": details.length ? `Bearer ${details.join(", ")}` : "Bearer" };
}

/** One row per counted request in the account's ring buffer. A failed write never fails the request. */
async function recordRequestLog(
  repo: AuthRepository,
  plan: RequestPlan,
  result: Extract<ChargeResult, { status: "ok" }>,
  source: string,
  now: number,
  outcomes: string[]
): Promise<void> {
  if (plan.entries.length === 0) return;
  const start = (((result.slotCursor - plan.cost) % REQUEST_LOG_SIZE) + REQUEST_LOG_SIZE) % REQUEST_LOG_SIZE;
  try {
    for (let i = 0; i < plan.entries.length; i++) {
      const slot = (start + i) % REQUEST_LOG_SIZE;
      await repo.logRequest(result.userId, slot, now, source, plan.entries[i].action, outcomes[i] ?? "OK");
    }
  } catch (err) {
    console.error("Request log write failed", err);
  }
}

export async function withApiKey(
  request: Request,
  isMcp: boolean,
  deps: GateDeps,
  handler: Handler
): Promise<Response> {
  // The per-minute limit runs once, here, before any database work. The handler
  // is then told the outcome, so it neither counts twice nor loses its own 429.
  const rate = await deps.rateLimiter.check(`${isMcp ? "mcp" : "api"}:${getClientKey(request)}`);
  const checked: RateLimiter = { check: async () => rate };
  if (!rate.allowed || isPublic(request, isMcp)) return handler(request, checked);

  const url = new URL(request.url);
  const siteUrl = siteUrlFor(url, deps.config.siteUrl);
  const login = isMcp ? mcpLogin(url) : null;
  // A login token is only for the MCP server, and only read from the Authorization header.
  const bearerToken = isMcp ? readBearer(request) : null;
  const accessToken = bearerToken?.startsWith(ACCESS_PREFIX) ? bearerToken : null;
  const key = accessToken ? null : readApiKey(request);
  if (!accessToken && !key) {
    const how = login
      ? `Sign in through your app's browser login, or send an API key from ${siteUrl} as "Authorization: Bearer <key>".`
      : `An API key is required. Get one at ${siteUrl} and send it as "Authorization: Bearer <key>".`;
    return refuse(isMcp, deps, 401, "missing_api_key", how, challenge(login));
  }

  const invalid = () =>
    accessToken
      ? refuse(isMcp, deps, 401, "invalid_token", "This sign-in has expired or was disconnected.", challenge(login, "invalid_token"))
      : refuse(isMcp, deps, 401, "invalid_api_key", "This API key is not valid or was revoked.", challenge(login, "invalid_token"));
  // Anything malformed is refused without touching the database.
  const wellFormed = accessToken ? ACCESS_PATTERN.test(accessToken) && login !== null : KEY_PATTERN.test(key!);
  if (!wellFormed) return invalid();

  const now = deps.now();
  let credential: Credential | null = null;
  let plan: RequestPlan;
  let result: ChargeResult;
  try {
    credential = accessToken
      ? await accessTokenCredential(deps.repo, accessToken, login!.resource)
      : await keyCredential(deps.repo, key!);
    plan = isMcp ? await planMcpRequest(request, url, MAX_BODY_BYTES) : planApiRequest(url);
    result = await chargeRequest(credential, plan.cost, now);
  } catch (err) {
    // If usage cannot be counted (for example the free database allowance ran
    // out), refuse rather than serve uncounted traffic.
    console.error("Quota check failed", err);
    return refuse(isMcp, deps, 503, "quota_unavailable", "Usage could not be checked. Try again later.");
  }

  if (result.status === "invalid_key") return invalid();

  const resetsAt = new Date(result.resetAt).toISOString();
  const quotaHeaders = {
    "X-Quota-Limit": String(result.limit),
    "X-Quota-Remaining": String(Math.max(result.limit - result.used, 0)),
    "X-Quota-Reset": resetsAt,
  };
  if (result.status === "over_quota") {
    // Refused requests are not charged and never enter the request log.
    return refuse(
      isMcp,
      deps,
      429,
      "daily_quota_exceeded",
      `Daily limit of ${result.limit} requests reached (${result.used} used). It resets at ${resetsAt}. You can request more at ${siteUrl}.`,
      { ...quotaHeaders, "Retry-After": String(Math.ceil((result.resetAt - now) / 1000)) }
    );
  }

  // Free MCP set-up messages are neither logged nor charged.
  if (plan.cost <= 0) {
    return makePrivate(await handler(request, checked), quotaHeaders);
  }

  let source = "Unknown";
  try {
    source = normalizeSource(await credential!.describe(now));
  } catch (err) {
    console.error("Request source lookup failed", err);
  }

  let response: Response;
  try {
    response = await handler(request, checked);
  } catch (err) {
    await recordRequestLog(deps.repo, plan, result, source, now, plan.entries.map(() => "Error: internal_error"));
    throw err;
  }

  let outcomes: string[] = [];
  try {
    outcomes = await plan.summarize(response);
  } catch (err) {
    console.error("Request summary failed", err);
  }
  await recordRequestLog(deps.repo, plan, result, source, now, outcomes);
  return makePrivate(response, quotaHeaders);
}
