/** The rules for handing out codes and tokens. */
import { hashToken, pkceChallenge, randomToken } from "../auth/crypto.ts";
import { utcDay } from "../auth/quota.ts";
import { canonicalResource, type Issuer } from "./addresses.ts";
import type { Client } from "./clients.ts";
import type { Grant, OAuthRepository } from "./repository.ts";

export const CODE_SECONDS = 300;
export const ACCESS_SECONDS = 3600;
export const REFRESH_SECONDS = 30 * 86_400;
export const MAX_CONNECTIONS = 20;
export const DAILY_ISSUANCES = 200;

export const ACCESS_PREFIX = "flka_";
export const ACCESS_PATTERN = /^flka_[A-Za-z0-9_-]{43}$/;
const REFRESH_PATTERN = /^flkr_([0-9a-f-]{36})\.[A-Za-z0-9_-]{43}$/;
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

export interface Approval {
  userId: number;
  client: Client;
  redirectUri: string;
  resource: string;
  codeChallenge: string;
}

export type ApprovalResult = { code: string } | { refused: "too_many_connections" | "too_many_today" };

/** The person pressed Allow: make the one-time code their tool swaps for tokens. */
export async function approve(repo: OAuthRepository, approval: Approval, now: number): Promise<ApprovalResult> {
  if (!(await repo.countIssuance(approval.userId, utcDay(now), DAILY_ISSUANCES))) return { refused: "too_many_today" };

  await repo.deleteExpiredGrants(approval.userId, now);
  const code = randomToken();
  const saved = await repo.insertGrant(
    {
      id: crypto.randomUUID(),
      userId: approval.userId,
      clientId: approval.client.id,
      clientName: approval.client.name,
      returnHost: new URL(approval.redirectUri).host,
      resource: approval.resource,
      redirectUri: approval.redirectUri,
      codeChallenge: approval.codeChallenge,
      codeHash: await hashToken(code),
      createdAt: now,
      expiresAt: now + CODE_SECONDS * 1000,
    },
    MAX_CONNECTIONS
  );
  return saved ? { code } : { refused: "too_many_connections" };
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
}

export type TokenResult =
  | { ok: true; tokens: TokenResponse }
  | { ok: false; status: number; error: string; description: string };

const refused = (error: string, description: string, status = 400): TokenResult => ({
  ok: false,
  status,
  error,
  description,
});

const invalidGrant = () => refused("invalid_grant", "This code or token is not valid. Sign in again.");

/** A request may leave the resource out, but it can never name a different one from the sign-in. */
function resourceAllowed(requested: string | null, grant: Grant, issuer: Issuer): boolean {
  if (!issuer.resources.includes(grant.resource)) return false;
  return requested === null || canonicalResource(requested) === grant.resource;
}

async function issueTokens(repo: OAuthRepository, grant: Grant, now: number): Promise<TokenResponse | null> {
  const access = ACCESS_PREFIX + randomToken();
  const refresh = `flkr_${grant.id}.${randomToken()}`;
  const saved = await repo.saveTokens(grant.id, grant.refresh_hash, {
    accessHash: await hashToken(access),
    accessExpiresAt: now + ACCESS_SECONDS * 1000,
    refreshHash: await hashToken(refresh),
    refreshExpiresAt: now + REFRESH_SECONDS * 1000,
  });
  return saved ? { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh } : null;
}

export interface CodeExchange {
  code: string;
  clientId: string;
  redirectUri: string | null;
  codeVerifier: string;
  resource: string | null;
}

export async function exchangeCode(
  repo: OAuthRepository,
  request: CodeExchange,
  issuer: Issuer,
  now: number
): Promise<TokenResult> {
  if (!CODE_PATTERN.test(request.code)) return invalidGrant();
  const codeHash = await hashToken(request.code);
  const grant = await repo.useCode(codeHash, now);
  if (!grant) {
    // A second use means the code was copied somewhere: withdraw what it produced.
    await repo.deleteGrantByUsedCode(codeHash);
    return invalidGrant();
  }

  const proofMatches =
    VERIFIER_PATTERN.test(request.codeVerifier) && (await pkceChallenge(request.codeVerifier)) === grant.code_challenge;
  const sameRequest =
    request.clientId === grant.client_id &&
    (request.redirectUri === null || request.redirectUri === grant.redirect_uri);
  if (!proofMatches || !sameRequest) {
    await repo.deleteGrant(grant.id);
    return invalidGrant();
  }
  if (!resourceAllowed(request.resource, grant, issuer)) {
    await repo.deleteGrant(grant.id);
    return refused("invalid_target", "This code is for a different MCP address.");
  }

  const tokens = await issueTokens(repo, grant, now);
  return tokens ? { ok: true, tokens } : invalidGrant();
}

export interface Refresh {
  refreshToken: string;
  clientId: string;
  resource: string | null;
}

/** Each refresh token works once. Seeing an old one again disconnects the app. */
export async function refreshTokens(
  repo: OAuthRepository,
  request: Refresh,
  issuer: Issuer,
  now: number
): Promise<TokenResult> {
  const grantId = request.refreshToken.match(REFRESH_PATTERN)?.[1];
  const grant = grantId ? await repo.findGrant(grantId) : null;
  if (!grant?.refresh_hash) return invalidGrant();

  if ((await hashToken(request.refreshToken)) !== grant.refresh_hash) {
    await repo.deleteGrant(grant.id);
    return invalidGrant();
  }
  if (grant.expires_at <= now || grant.client_id !== request.clientId) return invalidGrant();
  if (!resourceAllowed(request.resource, grant, issuer)) {
    return refused("invalid_target", "This token is for a different MCP address.");
  }
  if (!(await repo.countIssuance(grant.user_id, utcDay(now), DAILY_ISSUANCES))) {
    // Not "invalid_grant": the tool should keep its token and try again tomorrow.
    return refused("temporarily_unavailable", "Too many token refreshes today. Try again tomorrow.", 429);
  }

  const tokens = await issueTokens(repo, grant, now);
  if (!tokens) {
    // Someone else used this same token a moment ago, which counts as reuse.
    await repo.deleteGrant(grant.id);
    return invalidGrant();
  }
  return { ok: true, tokens };
}

/** A tool signing out. Either kind of token ends the whole connection. */
export async function revoke(repo: OAuthRepository, token: string, clientId: string): Promise<void> {
  if (ACCESS_PATTERN.test(token)) return repo.deleteGrantByAccessHash(await hashToken(token), clientId);
  const grantId = token.match(REFRESH_PATTERN)?.[1];
  const grant = grantId ? await repo.findGrant(grantId) : null;
  if (grant && grant.client_id === clientId && grant.refresh_hash === (await hashToken(token))) {
    await repo.deleteGrant(grant.id);
  }
}
