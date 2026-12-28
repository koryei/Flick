/** Small wrappers over Web Crypto, shared by sessions, OAuth and API keys. */

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(byteLength = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/**
 * One-way fingerprint stored instead of a key or session token. A plain hash is
 * enough because the inputs are long random strings that cannot be guessed.
 */
export async function hashToken(value: string): Promise<string> {
  return base64Url(await sha256(value));
}

/** The PKCE "code challenge" GitHub compares against the verifier we keep. */
export const pkceChallenge = hashToken;
