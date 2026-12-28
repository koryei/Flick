import { buildCredit } from "../config.ts";
import type { AppConfig } from "../types.ts";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, X-API-Key, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, X-RateLimit-Window, X-Quota-Limit, X-Quota-Remaining, X-Quota-Reset, Retry-After, WWW-Authenticate",
  "Access-Control-Max-Age": "86400",
};

export function securityHeaders(): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

export function preflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...CORS_HEADERS, ...securityHeaders() },
  });
}

export function jsonResponse(
  data: Record<string, unknown>,
  config: AppConfig,
  init: { status?: number; cacheControl?: string; extraHeaders?: Record<string, string> } = {}
): Response {
  const payload = {
    ...data,
    credit: buildCredit(config),
  };
  return new Response(JSON.stringify(payload, null, 2), {
    status: init.status ?? 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": init.cacheControl ?? "public, max-age=300, s-maxage=3600",
      ...CORS_HEADERS,
      ...securityHeaders(),
      ...(init.extraHeaders ?? {}),
    },
  });
}

export function errorResponse(
  status: number,
  error: string,
  message: string,
  config: AppConfig,
  extraHeaders: Record<string, string> = {}
): Response {
  return jsonResponse(
    { error, message },
    config,
    { status, cacheControl: "no-store", extraHeaders }
  );
}
