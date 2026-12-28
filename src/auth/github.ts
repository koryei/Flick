/** The only file that talks to GitHub. */
import type { Domain } from "./domains.ts";
import type { GitHubProfile } from "./repository.ts";

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface OAuthEnv {
  GITHUB_CLIENT_ID_AARAV?: string;
  GITHUB_CLIENT_SECRET_AARAV?: string;
  GITHUB_CLIENT_ID_KORYEI?: string;
  GITHUB_CLIENT_SECRET_KORYEI?: string;
}

/** Each domain has its own OAuth app, so one domain's secret can be changed without touching the other. */
export function credentialsFor(env: OAuthEnv, domain: Domain): OAuthCredentials | null {
  const [clientId, clientSecret] =
    domain === "aarav"
      ? [env.GITHUB_CLIENT_ID_AARAV, env.GITHUB_CLIENT_SECRET_AARAV]
      : [env.GITHUB_CLIENT_ID_KORYEI, env.GITHUB_CLIENT_SECRET_KORYEI];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** No "scope" is requested, which grants read access to public profile data only. */
export function authorizeUrl(clientId: string, redirectUri: string, state: string, challenge: string): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/**
 * Swaps the one-time code for a token, reads the profile, and discards the
 * token: we never need to act on the user's behalf afterwards.
 */
export async function fetchGitHubProfile(
  fetcher: typeof fetch,
  credentials: OAuthCredentials,
  code: string,
  redirectUri: string,
  verifier: string
): Promise<GitHubProfile> {
  const tokenResponse = await fetcher("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  });
  const token = (await tokenResponse.json()) as { access_token?: unknown };
  if (!tokenResponse.ok || typeof token.access_token !== "string") {
    throw new Error("GitHub rejected the sign-in code.");
  }

  const userResponse = await fetcher("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token.access_token}`,
      "User-Agent": "cue-index",
    },
  });
  const user = (await userResponse.json()) as Record<string, unknown>;
  if (!userResponse.ok || typeof user.id !== "number" || typeof user.login !== "string") {
    throw new Error("GitHub did not return a user profile.");
  }
  return {
    id: user.id,
    login: user.login,
    name: typeof user.name === "string" ? user.name : null,
    avatarUrl: typeof user.avatar_url === "string" ? user.avatar_url : null,
  };
}
