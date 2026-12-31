/** Every database query for accounts, sessions, keys and quotas. No rules here. */
import type { D1Database } from "../types.ts";
import type { Domain } from "./domains.ts";
import { BONUS_LIMIT, DAILY_LIMIT, MAX_KEYS_PER_USER, REQUEST_LOG_SIZE } from "./quota.ts";

export interface User {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string | null;
  signup_domain: Domain;
  usage_day: string;
  usage_count: number;
  bonus_until: number;
  bonus_month: string;
}

export interface GitHubProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface KeySummary {
  id: string;
  prefix: string;
  last4: string;
  created_at: number;
}

export interface NewKey extends KeySummary {
  hash: string;
}

export interface Charge {
  user_id: number;
  usage_count: number;
  bonus_until: number;
  /** The next slot to write in the account's 200-entry request log ring. */
  request_slot: number;
}

export interface RequestLogRow {
  created_at: number;
  source: string;
  action: string;
  outcome: string;
}

const USER_COLUMNS =
  "u.id, u.login, u.name, u.avatar_url, u.signup_domain, u.usage_day, u.usage_count, u.bonus_until, u.bonus_month";

export class AuthRepository {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /** Creates the user, or refreshes their profile. The sign-up domain never changes. */
  async upsertUser(profile: GitHubProfile, domain: Domain, now: number): Promise<number> {
    const row = await this.db
      .prepare(
        `INSERT INTO users (github_id, login, name, avatar_url, signup_domain, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (github_id) DO UPDATE SET login = ?2, name = ?3, avatar_url = ?4
         RETURNING id`
      )
      .bind(profile.id, profile.login, profile.name, profile.avatarUrl, domain, now)
      .first<{ id: number }>();
    if (!row) throw new Error("User upsert returned no row.");
    return row.id;
  }

  async createSession(tokenHash: string, userId: number, expiresAt: number, now: number): Promise<void> {
    await this.db.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND expires_at <= ?2`).bind(userId, now).all();
    await this.db
      .prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)`)
      .bind(tokenHash, userId, expiresAt)
      .all();
  }

  async findSessionUser(tokenHash: string, now: number): Promise<User | null> {
    return this.db
      .prepare(
        `SELECT ${USER_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?1 AND s.expires_at > ?2`
      )
      .bind(tokenHash, now)
      .first<User>();
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(tokenHash).all();
  }

  async listKeys(userId: number): Promise<KeySummary[]> {
    const { results } = await this.db
      .prepare(`SELECT id, prefix, last4, created_at FROM api_keys WHERE user_id = ?1 ORDER BY created_at DESC, id`)
      .bind(userId)
      .all<KeySummary>();
    return results;
  }

  /** The count check and the insert are one statement, so parallel calls cannot exceed the cap. */
  async insertKey(userId: number, key: NewKey): Promise<boolean> {
    const row = await this.db
      .prepare(
        `INSERT INTO api_keys (id, user_id, key_hash, prefix, last4, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT COUNT(*) FROM api_keys WHERE user_id = ?2) < ${MAX_KEYS_PER_USER}
         RETURNING id`
      )
      .bind(key.id, userId, key.hash, key.prefix, key.last4, key.created_at)
      .first<{ id: string }>();
    return row !== null;
  }

  /** Scoped to the owner, so one user can never revoke another's key. */
  async deleteKey(userId: number, keyId: string): Promise<boolean> {
    const row = await this.db
      .prepare(`DELETE FROM api_keys WHERE id = ?1 AND user_id = ?2 RETURNING id`)
      .bind(keyId, userId)
      .first<{ id: string }>();
    return row !== null;
  }

  /**
   * Checks the credential and counts the request in ONE statement. The database
   * runs writes one at a time, so parallel requests cannot slip past the limit,
   * and a refused request writes nothing. Returns null if refused for any reason.
   * `owner` is a query for the user id; its values start at ?4.
   */
  private async charge(owner: string, ownerValues: unknown[], cost: number, day: string, now: number): Promise<Charge | null> {
    // A later stored day wins, so a slightly-behind clock cannot reset the counter.
    // The request-log slot advances in the same row update, so it costs no extra write.
    return this.db
      .prepare(
        `UPDATE users SET
           usage_count = CASE WHEN usage_day >= ?1 THEN usage_count + ?2 ELSE ?2 END,
           usage_day = MAX(usage_day, ?1),
           request_slot = (request_slot + ?2) % ${REQUEST_LOG_SIZE}
         WHERE id = (${owner})
           AND (CASE WHEN usage_day >= ?1 THEN usage_count ELSE 0 END) + ?2
               <= (CASE WHEN bonus_until > ?3 THEN ${BONUS_LIMIT} ELSE ${DAILY_LIMIT} END)
         RETURNING id AS user_id, usage_count, bonus_until, request_slot`
      )
      .bind(day, cost, now, ...ownerValues)
      .first<Charge>();
  }

  chargeKey(keyHash: string, cost: number, day: string, now: number): Promise<Charge | null> {
    return this.charge("SELECT user_id FROM api_keys WHERE key_hash = ?4", [keyHash], cost, day, now);
  }

  /** A browser-login token counts only on the MCP address it was issued for, and only until it expires. */
  chargeAccessToken(tokenHash: string, resource: string, cost: number, day: string, now: number): Promise<Charge | null> {
    return this.charge(
      "SELECT user_id FROM oauth_grants WHERE access_hash = ?4 AND resource = ?5 AND access_expires_at > ?3",
      [tokenHash, resource],
      cost,
      day,
      now
    );
  }

  async findKeyUser(keyHash: string): Promise<User | null> {
    return this.db
      .prepare(`SELECT ${USER_COLUMNS} FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?1`)
      .bind(keyHash)
      .first<User>();
  }

  async findAccessTokenUser(tokenHash: string, resource: string, now: number): Promise<User | null> {
    return this.db
      .prepare(
        `SELECT ${USER_COLUMNS} FROM oauth_grants g JOIN users u ON u.id = g.user_id
         WHERE g.access_hash = ?1 AND g.resource = ?2 AND g.access_expires_at > ?3`
      )
      .bind(tokenHash, resource, now)
      .first<User>();
  }

  /** Grants the bonus only if none was granted this month. Safe against double clicks. */
  async grantBonus(userId: number, month: string, until: number): Promise<boolean> {
    const row = await this.db
      .prepare(`UPDATE users SET bonus_month = ?2, bonus_until = ?3 WHERE id = ?1 AND bonus_month < ?2 RETURNING id`)
      .bind(userId, month, until)
      .first<{ id: number }>();
    return row !== null;
  }

  async findAccessTokenClientName(tokenHash: string, resource: string, now: number): Promise<string | null> {
    const row = await this.db
      .prepare(
        `SELECT client_name FROM oauth_grants
         WHERE access_hash = ?1 AND resource = ?2 AND access_expires_at > ?3`
      )
      .bind(tokenHash, resource, now)
      .first<{ client_name: string }>();
    return row?.client_name ?? null;
  }

  /** One upsert into the account's ring buffer, overwriting that slot's previous request. */
  async logRequest(
    userId: number,
    slot: number,
    createdAt: number,
    source: string,
    action: string,
    outcome: string
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO request_log (user_id, slot, created_at, source, action, outcome)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (user_id, slot) DO UPDATE SET
           created_at = excluded.created_at,
           source = excluded.source,
           action = excluded.action,
           outcome = excluded.outcome`
      )
      .bind(userId, slot, createdAt, source, action, outcome)
      .all();
  }

  /** Newest first, always limited to the owner's own rows. */
  async listRequests(userId: number): Promise<RequestLogRow[]> {
    const { results } = await this.db
      .prepare(
        `SELECT created_at, source, action, outcome FROM request_log
         WHERE user_id = ?1
         ORDER BY created_at DESC, slot DESC
         LIMIT ${REQUEST_LOG_SIZE}`
      )
      .bind(userId)
      .all<RequestLogRow>();
    return results;
  }

  /** Scoped to the owner, so one user can never clear another's history. */
  async clearRequests(userId: number): Promise<void> {
    await this.db.prepare(`DELETE FROM request_log WHERE user_id = ?1`).bind(userId).all();
  }
}
