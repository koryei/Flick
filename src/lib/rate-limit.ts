import type { RateLimitBinding } from "../types.ts";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  windowSeconds: number;
  mode: "cloudflare-binding" | "in-memory-fallback";
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
}

/**
 * Uses Cloudflare's native Workers Rate Limiting binding when available
 * (free tier, approximate per-edge-location enforcement).
 */
export function createBindingRateLimiter(
  binding: RateLimitBinding,
  limit: number,
  windowSeconds: number
): RateLimiter {
  return {
    async check(key: string): Promise<RateLimitResult> {
      const normalizedKey = (key || "unknown").slice(0, 128);
      const outcome = await binding.limit({ key: normalizedKey });
      return {
        allowed: outcome.success,
        limit,
        windowSeconds,
        mode: "cloudflare-binding",
      };
    },
  };
}

/**
 * In-memory fixed-window fallback for local dev servers and automated tests.
 * Bounds map growth to prevent memory exhaustion.
 */
export function createMemoryRateLimiter(
  limit: number,
  windowSeconds: number,
  nowFn: () => number = () => Date.now()
): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const windowMs = windowSeconds * 1000;
  const maxKeys = 5000;

  return {
    async check(key: string): Promise<RateLimitResult> {
      const now = nowFn();
      const normalizedKey = (key || "unknown").slice(0, 128);
      const existing = buckets.get(normalizedKey);

      if (!existing || now >= existing.resetAt) {
        if (buckets.size >= maxKeys) {
          for (const [k, v] of buckets) {
            if (now >= v.resetAt) buckets.delete(k);
          }
          if (buckets.size >= maxKeys) {
            const firstKey = buckets.keys().next().value;
            if (firstKey !== undefined) buckets.delete(firstKey);
          }
        }
        buckets.set(normalizedKey, { count: 1, resetAt: now + windowMs });
        return { allowed: true, limit, windowSeconds, mode: "in-memory-fallback" };
      }

      if (existing.count >= limit) {
        return { allowed: false, limit, windowSeconds, mode: "in-memory-fallback" };
      }

      existing.count += 1;
      return { allowed: true, limit, windowSeconds, mode: "in-memory-fallback" };
    },
  };
}

/** A home connection gets a whole IPv6 /64, so limit by that, not the single address. */
function networkOf(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : Array(Math.max(8 - start.length - end.length, 0)).fill("0");
  return [...start, ...gap, ...end].slice(0, 4).join(":");
}

export function getClientKey(request: Request): string {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp) return networkOf(cfIp.trim());
  const forwarded = request.headers.get("X-Forwarded-For");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "local";
}
