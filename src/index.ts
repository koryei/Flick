import { handleAccountRequest, isAccountPath } from "./auth/account-routes.ts";
import { withApiKey } from "./auth/key-gate.ts";
import { AuthRepository } from "./auth/repository.ts";
import { API_HOSTS, MCP_HOSTS, createConfig, docsUrlFor } from "./config.ts";
import { handleApiRequest } from "./http/api-router.ts";
import { errorResponse } from "./http/cors.ts";
import { BadRequestError } from "./lib/entry-filters.ts";
import { createBindingRateLimiter, createMemoryRateLimiter } from "./lib/rate-limit.ts";
import { handleMcpRequest } from "./mcp/server.ts";
import { OAuthRepository } from "./oauth/repository.ts";
import { handleOAuthRequest, isOAuthPath } from "./oauth/routes.ts";
import { D1Repository } from "./repositories/d1-repository.ts";
import { GuideService } from "./services/guide-service.ts";
import { LibraryService } from "./services/library-service.ts";
import type { Env } from "./types.ts";

// Fallback in-memory rate limiters used only if Cloudflare binding is absent in local dev.
const fallbackApiLimiter = createMemoryRateLimiter(60, 60);
const fallbackMcpLimiter = createMemoryRateLimiter(30, 60);

function getDefaultCache() {
  const globalCaches = globalThis as unknown as { caches?: { default?: Cache } };
  return globalCaches.caches?.default;
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const config = createConfig(env, host);

  const isApiHost = API_HOSTS.has(host);
  const isMcpHost = MCP_HOSTS.has(host);
  const isApiPath =
    url.pathname.startsWith("/api/") ||
    url.pathname === "/api" ||
    url.pathname.startsWith("/v1/") ||
    url.pathname === "/openapi.json";
  const isMcpPath = url.pathname === "/mcp" || url.pathname.startsWith("/mcp/");

  const isAccount = !isApiHost && !isMcpHost && isAccountPath(url.pathname);

  // Before the key check: these are how a tool gets signed in, so they need no key.
  const isOAuth = isOAuthPath(url.pathname);

  if (isApiHost || isMcpHost || isApiPath || isMcpPath || isAccount || isOAuth) {
    if (!env.DB) {
      return errorResponse(
        503,
        "database_unavailable",
        "D1 database binding (DB) is not configured. See README for local and remote setup.",
        config
      );
    }

    const authRepo = new AuthRepository(env.DB);
    const apiLimiter = env.API_RATE_LIMITER
      ? createBindingRateLimiter(env.API_RATE_LIMITER, config.apiRateLimit.limit, config.apiRateLimit.periodSeconds)
      : fallbackApiLimiter;

    if (isOAuth) {
      return handleOAuthRequest(request, {
        repo: new OAuthRepository(env.DB),
        accounts: authRepo,
        docsUrl: docsUrlFor(host),
        rateLimiter: apiLimiter,
        fetcher: (input, init) => fetch(input, init),
        now: Date.now,
      });
    }

    if (isAccount) {
      return handleAccountRequest(request, {
        repo: authRepo,
        oauth: new OAuthRepository(env.DB),
        env,
        rateLimiter: apiLimiter,
        fetcher: (input, init) => fetch(input, init),
        now: Date.now,
      });
    }

    const repo = new D1Repository(env.DB);
    const library = new LibraryService(repo, config);
    const guides = new GuideService({
      repo,
      config,
      cache: getDefaultCache(),
    });

    const isMcp = isMcpHost || isMcpPath;
    const mcpLimiter = env.MCP_RATE_LIMITER
      ? createBindingRateLimiter(env.MCP_RATE_LIMITER, config.mcpRateLimit.limit, config.mcpRateLimit.periodSeconds)
      : fallbackMcpLimiter;
    const gate = { repo: authRepo, config, rateLimiter: isMcp ? mcpLimiter : apiLimiter, now: Date.now };

    return withApiKey(request, isMcp, gate, (req, rateLimiter) =>
      isMcp
        ? handleMcpRequest(req, { config, library, guides, rateLimiter })
        : handleApiRequest(req, { config, library, guides, rateLimiter })
    );
  }

  // The docs have their own address (wrangler.docs.jsonc). /docs is a shortcut to it.
  const docsPath = url.pathname.match(/^\/docs(\/.*)?$/);
  if (docsPath) {
    return Response.redirect(`${docsUrlFor(host)}${docsPath[1] ?? "/"}${url.search}`, 301);
  }

  // 2. Serve the website from Workers Static Assets (free & unlimited on Workers Free).
  if (env.ASSETS) {
    return env.ASSETS.fetch(request);
  }

  return errorResponse(404, "not_found", "Static assets binding is not configured.", config);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (err) {
      const config = createConfig(env, new URL(request.url).hostname.toLowerCase());
      if (err instanceof URIError) return errorResponse(400, "bad_request", "The address is not encoded correctly.", config);
      if (err instanceof BadRequestError) return errorResponse(400, "bad_request", err.message, config);
      console.error("Request failed", err);
      return errorResponse(500, "internal_error", "Something went wrong. Try again later.", config);
    }
  },
};
