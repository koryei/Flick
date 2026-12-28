/** Middleware in front of the REST API and MCP server: no valid key, no data. */
import { errorResponse } from "../http/cors.ts";
import { getClientKey, type RateLimiter } from "../lib/rate-limit.ts";
import { MAX_BODY_BYTES } from "../mcp/server.ts";
import type { AppConfig } from "../types.ts";
import { siteUrlFor } from "./domains.ts";
import { chargeRequest, KEY_PATTERN, readApiKey } from "./keys.ts";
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

/** A JSON-RPC batch carries many calls in one request, so each one is counted. */
async function requestCost(request: Request, isMcp: boolean): Promise<number> {
  if (!isMcp || request.method !== "POST") return 1;
  try {
    const text = await request.clone().text();
    // The MCP server rejects an oversized body without running anything.
    if (text.length > MAX_BODY_BYTES) return 1;
    const body: unknown = JSON.parse(text);
    // The MCP server rejects batches over 20, so there is no need to charge more.
    return Array.isArray(body) ? Math.min(Math.max(body.length, 1), 20) : 1;
  } catch {
    return 1;
  }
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

  const siteUrl = siteUrlFor(new URL(request.url), deps.config.siteUrl);
  const key = readApiKey(request);
  if (!key) {
    return refuse(isMcp, deps, 401, "missing_api_key", `An API key is required. Get one at ${siteUrl} and send it as "Authorization: Bearer <key>".`, {
      "WWW-Authenticate": "Bearer",
    });
  }

  const now = deps.now();
  if (!KEY_PATTERN.test(key)) {
    return refuse(isMcp, deps, 401, "invalid_api_key", "This API key is not valid or was revoked.", {
      "WWW-Authenticate": 'Bearer error="invalid_token"',
    });
  }

  let result;
  try {
    result = await chargeRequest(deps.repo, key, await requestCost(request, isMcp), now);
  } catch (err) {
    // If usage cannot be counted (for example the free database allowance ran
    // out), refuse rather than serve uncounted traffic.
    console.error("Quota check failed", err);
    return refuse(isMcp, deps, 503, "quota_unavailable", "Usage could not be checked. Try again later.");
  }

  if (result.status === "invalid_key") {
    return refuse(isMcp, deps, 401, "invalid_api_key", "This API key is not valid or was revoked.", {
      "WWW-Authenticate": 'Bearer error="invalid_token"',
    });
  }

  const resetsAt = new Date(result.resetAt).toISOString();
  const quotaHeaders = {
    "X-Quota-Limit": String(result.limit),
    "X-Quota-Remaining": String(Math.max(result.limit - result.used, 0)),
    "X-Quota-Reset": resetsAt,
  };
  if (result.status === "over_quota") {
    return refuse(
      isMcp,
      deps,
      429,
      "daily_quota_exceeded",
      `Daily limit of ${result.limit} requests reached (${result.used} used). It resets at ${resetsAt}. You can request more at ${siteUrl}.`,
      { ...quotaHeaders, "Retry-After": String(Math.ceil((result.resetAt - now) / 1000)) }
    );
  }

  return makePrivate(await handler(request, checked), quotaHeaders);
}
