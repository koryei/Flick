/** The quota rules, with no database or network so they are easy to test. */

export const DAILY_LIMIT = 500;
export const BONUS_LIMIT = 1000;
export const BONUS_DAYS = 7;
export const MAX_KEYS_PER_USER = 10;
export const REQUEST_LOG_SIZE = 200;

const DAY_MS = 86_400_000;

/** "2026-12-27" in UTC. Quotas reset when this changes. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** "2026-12" in UTC. The bonus can be requested once per value. */
export function utcMonth(now: number): string {
  return new Date(now).toISOString().slice(0, 7);
}

export function nextUtcMidnight(now: number): number {
  return (Math.floor(now / DAY_MS) + 1) * DAY_MS;
}

/** A bonus covers 7 UTC days, counting the day it was requested. */
export function bonusEnd(now: number): number {
  return nextUtcMidnight(now) + (BONUS_DAYS - 1) * DAY_MS;
}

export function dailyLimit(bonusUntil: number, now: number): number {
  return bonusUntil > now ? BONUS_LIMIT : DAILY_LIMIT;
}
