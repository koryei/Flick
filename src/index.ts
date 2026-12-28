import { API_HOSTS, MCP_HOSTS, REDIRECT_HOSTS, createConfig } from "./config.ts";
import { handleApiRequest } from "./http/api-router.ts";
import { errorResponse } from "./http/cors.ts";
import { createBindingRateLimiter, createMemoryRateLimiter } from "./lib/rate-limit.ts";
import { handleMcpRequest } from "./mcp/server.ts";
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    const config = createConfig(env);

    // 1. Permanent redirects from koryei.tech subdomains to aarav.wtf.
    const redirectTarget = REDIRECT_HOSTS[host];
    if (redirectTarget) {
      const destination = new URL(url.pathname + url.search, redirectTarget);
      return Response.redirect(destination.toString(), 301);
    }

    const isApiHost = API_HOSTS.has(host);
    const isMcpHost = MCP_HOSTS.has(host);
    const isApiPath =
      url.pathname.startsWith("/api/") ||
      url.pathname === "/api" ||
      url.pathname.startsWith("/v1/") ||
      url.pathname === "/openapi.json";
    const isMcpPath = url.pathname === "/mcp" || url.pathname.startsWith("/mcp/");

    if (isApiHost || isMcpHost || isApiPath || isMcpPath) {
      if (!env.DB) {
        return errorResponse(
          503,
          "database_unavailable",
          "D1 database binding (DB) is not configured. See README for local and remote setup.",
          config
        );
      }

      const repo = new D1Repository(env.DB);
      const library = new LibraryService(repo, config);
      const guides = new GuideService({
        repo,
        config,
        cache: getDefaultCache(),
      });

      if (isMcpHost || isMcpPath) {
        const rateLimiter = env.MCP_RATE_LIMITER
          ? createBindingRateLimiter(env.MCP_RATE_LIMITER, config.mcpRateLimit.limit, config.mcpRateLimit.periodSeconds)
          : fallbackMcpLimiter;
        return handleMcpRequest(request, { config, library, guides, rateLimiter });
      }

      const rateLimiter = env.API_RATE_LIMITER
        ? createBindingRateLimiter(env.API_RATE_LIMITER, config.apiRateLimit.limit, config.apiRateLimit.periodSeconds)
        : fallbackApiLimiter;
      return handleApiRequest(request, { config, library, guides, rateLimiter });
    }

    // 2. Serve the website from Workers Static Assets (free & unlimited on Workers Free).
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return errorResponse(404, "not_found", "Static assets binding is not configured.", config);
  },
};
