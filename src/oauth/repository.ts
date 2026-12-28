/** Every database query for browser login. No rules here. */
import type { D1Database } from "../types.ts";

export interface Grant {
  id: string;
  user_id: number;
  client_id: string;
  resource: string;
  redirect_uri: string;
  code_challenge: string;
  refresh_hash: string | null;
  expires_at: number;
}

export interface NewGrant {
  id: string;
  userId: number;
  clientId: string;
  clientName: string;
  returnHost: string;
  resource: string;
  redirectUri: string;
  codeChallenge: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
}

export interface StoredTokens {
  accessHash: string;
  accessExpiresAt: number;
  refreshHash: string;
  refreshExpiresAt: number;
}

export interface Connection {
  id: string;
  client_name: string;
  return_host: string;
  created_at: number;
}

const GRANT_COLUMNS = "id, user_id, client_id, resource, redirect_uri, code_challenge, refresh_hash, expires_at";

export class OAuthRepository {
  private readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /** Counts one login or refresh. One statement, and a refused call writes nothing. */
  async countIssuance(userId: number, day: string, limit: number): Promise<boolean> {
    const row = await this.db
      .prepare(
        `INSERT INTO oauth_usage (user_id, day, issued) VALUES (?1, ?2, 1)
         ON CONFLICT (user_id) DO UPDATE SET
           issued = CASE WHEN day = ?2 THEN issued + 1 ELSE 1 END,
           day = ?2
         WHERE day <> ?2 OR issued < ?3
         RETURNING issued`
      )
      .bind(userId, day, limit)
      .first();
    return row !== null;
  }

  async deleteExpiredGrants(userId: number, now: number): Promise<void> {
    await this.db.prepare(`DELETE FROM oauth_grants WHERE user_id = ?1 AND expires_at <= ?2`).bind(userId, now).all();
  }

  /** The count check and the insert are one statement, so parallel approvals cannot exceed the cap. */
  async insertGrant(grant: NewGrant, maxPerUser: number): Promise<boolean> {
    const row = await this.db
      .prepare(
        `INSERT INTO oauth_grants
           (id, user_id, client_id, client_name, return_host, resource, redirect_uri,
            code_challenge, code_hash, created_at, expires_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
         WHERE (SELECT COUNT(*) FROM oauth_grants WHERE user_id = ?2) < ?12
         RETURNING id`
      )
      .bind(
        grant.id,
        grant.userId,
        grant.clientId,
        grant.clientName,
        grant.returnHost,
        grant.resource,
        grant.redirectUri,
        grant.codeChallenge,
        grant.codeHash,
        grant.createdAt,
        grant.expiresAt,
        maxPerUser
      )
      .first();
    return row !== null;
  }

  /** Marks the code used and returns its grant, in one statement: only one caller can ever win. */
  async useCode(codeHash: string, now: number): Promise<Grant | null> {
    return this.db
      .prepare(
        `UPDATE oauth_grants SET code_used = 1
         WHERE code_hash = ?1 AND code_used = 0 AND expires_at > ?2
         RETURNING ${GRANT_COLUMNS}`
      )
      .bind(codeHash, now)
      .first<Grant>();
  }

  async deleteGrantByUsedCode(codeHash: string): Promise<void> {
    await this.db.prepare(`DELETE FROM oauth_grants WHERE code_hash = ?1 AND code_used = 1`).bind(codeHash).all();
  }

  async findGrant(id: string): Promise<Grant | null> {
    return this.db.prepare(`SELECT ${GRANT_COLUMNS} FROM oauth_grants WHERE id = ?1`).bind(id).first<Grant>();
  }

  /**
   * Stores new tokens only if the grant still holds the refresh token we expect
   * (null right after a code exchange), so two parallel calls cannot both succeed.
   */
  async saveTokens(grantId: string, previousRefreshHash: string | null, tokens: StoredTokens): Promise<boolean> {
    const row = await this.db
      .prepare(
        `UPDATE oauth_grants SET access_hash = ?3, access_expires_at = ?4, refresh_hash = ?5, expires_at = ?6
         WHERE id = ?1 AND refresh_hash IS ?2
         RETURNING id`
      )
      .bind(
        grantId,
        previousRefreshHash,
        tokens.accessHash,
        tokens.accessExpiresAt,
        tokens.refreshHash,
        tokens.refreshExpiresAt
      )
      .first();
    return row !== null;
  }

  async deleteGrant(id: string): Promise<void> {
    await this.db.prepare(`DELETE FROM oauth_grants WHERE id = ?1`).bind(id).all();
  }

  /** Scoped to the client that owns the token, as the revocation standard requires. */
  async deleteGrantByAccessHash(accessHash: string, clientId: string): Promise<void> {
    await this.db
      .prepare(`DELETE FROM oauth_grants WHERE access_hash = ?1 AND client_id = ?2`)
      .bind(accessHash, clientId)
      .all();
  }

  async listConnections(userId: number, now: number): Promise<Connection[]> {
    const { results } = await this.db
      .prepare(
        `SELECT id, client_name, return_host, created_at FROM oauth_grants
         WHERE user_id = ?1 AND refresh_hash IS NOT NULL AND expires_at > ?2
         ORDER BY created_at DESC, id`
      )
      .bind(userId, now)
      .all<Connection>();
    return results;
  }

  /** Scoped to the owner, so one user can never disconnect another's app. */
  async deleteConnection(userId: number, grantId: string): Promise<boolean> {
    const row = await this.db
      .prepare(`DELETE FROM oauth_grants WHERE id = ?1 AND user_id = ?2 RETURNING id`)
      .bind(grantId, userId)
      .first();
    return row !== null;
  }
}
