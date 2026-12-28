/** Creating API keys and charging requests against them. */
import { hashToken, randomToken } from "./crypto.ts";
import type { Domain } from "./domains.ts";
import { dailyLimit, nextUtcMidnight, utcDay } from "./quota.ts";
import type { AuthRepository, User } from "./repository.ts";

export const KEY_PATTERN = /^(aarav|koryei)-[A-Za-z0-9_-]{43}$/;

/** The full key is returned once; only its fingerprint and last 4 characters are kept. */
export async function createApiKey(repo: AuthRepository, user: User, now: number): Promise<string | null> {
  const prefix: `${Domain}-` = `${user.signup_domain}-`;
  const key = prefix + randomToken(32);
  const saved = await repo.insertKey(user.id, {
    id: crypto.randomUUID(),
    hash: await hashToken(key),
    prefix,
    last4: key.slice(-4),
    created_at: now,
  });
  return saved ? key : null;
}

export function readApiKey(request: Request): string | null {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  return bearer ?? request.headers.get("X-API-Key")?.trim() ?? null;
}

export type ChargeResult =
  | { status: "ok"; limit: number; used: number; resetAt: number }
  | { status: "over_quota"; limit: number; used: number; resetAt: number }
  | { status: "invalid_key" };

export async function chargeRequest(
  repo: AuthRepository,
  key: string,
  cost: number,
  now: number
): Promise<ChargeResult> {
  // Obviously malformed keys are refused without touching the database.
  if (!KEY_PATTERN.test(key)) return { status: "invalid_key" };

  const hash = await hashToken(key);
  const day = utcDay(now);
  const resetAt = nextUtcMidnight(now);
  const charged = await repo.chargeKey(hash, cost, day, now);
  if (charged) {
    return { status: "ok", used: charged.usage_count, limit: dailyLimit(charged.bonus_until, now), resetAt };
  }

  // Refused: find out whether the key is unknown or the day's allowance is spent.
  const user = await repo.findKeyUser(hash);
  if (!user) return { status: "invalid_key" };
  const used = user.usage_day >= day ? user.usage_count : 0;
  return { status: "over_quota", used, limit: dailyLimit(user.bonus_until, now), resetAt };
}
