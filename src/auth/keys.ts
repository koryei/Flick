/** Creating API keys and charging requests against them. */
import { hashToken, randomToken } from "./crypto.ts";
import type { Domain } from "./domains.ts";
import { dailyLimit, nextUtcMidnight, utcDay } from "./quota.ts";
import { appSource, keySource } from "./request-log.ts";
import type { AuthRepository, Charge, User } from "./repository.ts";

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

export function readBearer(request: Request): string | null {
  return request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)\s*$/i)?.[1] ?? null;
}

export function readApiKey(request: Request): string | null {
  return readBearer(request) ?? request.headers.get("X-API-Key")?.trim() ?? null;
}

export type ChargeResult =
  | { status: "ok"; limit: number; used: number; resetAt: number; userId: number; slotCursor: number }
  | { status: "over_quota"; limit: number; used: number; resetAt: number }
  | { status: "invalid_key" };

/** Something a request can be counted against: an API key or a browser-login token. */
export interface Credential {
  charge(cost: number, day: string, now: number): Promise<Charge | null>;
  owner(now: number): Promise<User | null>;
  /** How the request log should name this caller: connected app name, or key prefix + last 4. */
  describe(now: number): Promise<string>;
}

export async function keyCredential(repo: AuthRepository, key: string): Promise<Credential> {
  const hash = await hashToken(key);
  const source = keySource(key);
  return {
    charge: (cost, day, now) => repo.chargeKey(hash, cost, day, now),
    owner: () => repo.findKeyUser(hash),
    describe: async () => source,
  };
}

export async function accessTokenCredential(repo: AuthRepository, token: string, resource: string): Promise<Credential> {
  const hash = await hashToken(token);
  return {
    charge: (cost, day, now) => repo.chargeAccessToken(hash, resource, cost, day, now),
    owner: (now) => repo.findAccessTokenUser(hash, resource, now),
    describe: async (now) => appSource(await repo.findAccessTokenClientName(hash, resource, now)),
  };
}

export async function chargeRequest(credential: Credential, cost: number, now: number): Promise<ChargeResult> {
  const day = utcDay(now);
  const resetAt = nextUtcMidnight(now);

  // MCP set-up messages are free, but still need a valid sign-in and a quota reading.
  if (cost <= 0) {
    const user = await credential.owner(now);
    if (!user) return { status: "invalid_key" };
    const used = user.usage_day >= day ? user.usage_count : 0;
    return { status: "ok", used, limit: dailyLimit(user.bonus_until, now), resetAt, userId: user.id, slotCursor: 0 };
  }

  const charged = await credential.charge(cost, day, now);
  if (charged) {
    return {
      status: "ok",
      used: charged.usage_count,
      limit: dailyLimit(charged.bonus_until, now),
      resetAt,
      userId: charged.user_id,
      slotCursor: charged.request_slot,
    };
  }

  // Refused: find out whether the credential is unknown or the day's allowance is spent.
  const user = await credential.owner(now);
  if (!user) return { status: "invalid_key" };
  const used = user.usage_day >= day ? user.usage_count : 0;
  return { status: "over_quota", used, limit: dailyLimit(user.bonus_until, now), resetAt };
}
