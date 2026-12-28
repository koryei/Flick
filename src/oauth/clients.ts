/**
 * Who is asking to connect. MCP tools identify themselves in one of two ways:
 *
 * 1. A web address of a small JSON file describing the tool (Client ID Metadata
 *    Document). The current MCP standard prefers this.
 * 2. "Dynamic registration": the tool sends its details first. Flick stores
 *    nothing for this. The details are packed into the client ID itself, so a
 *    stranger calling it millions of times costs no database space or writes.
 */

export interface Client {
  id: string;
  name: string;
  redirectUris: string[];
  /** The website that published the tool's details, or null if the tool just told us. */
  publisher: string | null;
}

const REGISTERED_PREFIX = "flkc_";
const MAX_REDIRECT_URIS = 5;
const MAX_REDIRECT_LENGTH = 255;
const MAX_NAME_LENGTH = 80;
const MAX_CLIENT_ID_LENGTH = 1500;
const MAX_DOCUMENT_BYTES = 5 * 1024;
const FETCH_TIMEOUT_MS = 5000;

// Only an app on the person's own computer may be sent back over plain http.
const LOOPBACK = /^(http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]))(?::[0-9]{1,5})?((?:[/?].*)?)$/;
// Spaces, control characters and backslashes make two programs read one address differently.
const UNSAFE_CHARACTERS = /[\u0000- \\#\u007f]/;

// Grok Build (formerly Cursor) asks to be sent back to its own app. Only this exact address:
// no other app-specific scheme, host or path. PKCE means a code caught by another app is useless.
export const CURSOR_APP_URI = "cursor://anysphere.cursor-mcp/oauth/callback";

export function isLoopbackUri(uri: string): boolean {
  return LOOPBACK.test(uri);
}

export function isAllowedRedirectUri(uri: string): boolean {
  if (uri === CURSOR_APP_URI) return true;
  if (uri.length > MAX_REDIRECT_LENGTH || UNSAFE_CHARACTERS.test(uri)) return false;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  return isLoopbackUri(uri) || (url.protocol === "https:" && uri.startsWith("https://"));
}

/**
 * Exact match, with the one exception the standard requires (RFC 8252): an app on
 * the person's computer gets a different port each time, so the port may differ.
 */
export function redirectUriMatches(requested: string, registered: string[]): boolean {
  if (!isAllowedRedirectUri(requested)) return false;
  const withoutPort = (uri: string) => {
    const match = uri.match(LOOPBACK);
    return match ? match[1] + match[2] : uri;
  };
  return registered.some((uri) => withoutPort(uri) === withoutPort(requested));
}

/** The name is chosen by the tool and shown to the person, so strip invisible and reordering characters. */
function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim() : "";
  return [...name].slice(0, MAX_NAME_LENGTH).join("") || "Unnamed app";
}

function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(value: string): unknown {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
}

export type Registration =
  | { ok: true; client: Client }
  | { ok: false; error: "invalid_redirect_uri" | "invalid_client_metadata"; description: string };

export function registerClient(metadata: unknown): Registration {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { ok: false, error: "invalid_client_metadata", description: "Send a JSON object." };
  }
  const { redirect_uris: uris, client_name: rawName } = metadata as Record<string, unknown>;
  const valid =
    Array.isArray(uris) &&
    uris.length > 0 &&
    uris.length <= MAX_REDIRECT_URIS &&
    uris.every((uri): uri is string => typeof uri === "string" && isAllowedRedirectUri(uri));
  if (!valid) {
    return {
      ok: false,
      error: "invalid_redirect_uri",
      description: `Send 1 to ${MAX_REDIRECT_URIS} redirect_uris, each https or http on this computer (localhost).`,
    };
  }
  const name = cleanName(rawName);
  const id = REGISTERED_PREFIX + encode([name, uris]);
  if (id.length > MAX_CLIENT_ID_LENGTH) {
    return { ok: false, error: "invalid_client_metadata", description: "The name and redirect_uris are too long." };
  }
  return { ok: true, client: { id, name, redirectUris: uris as string[], publisher: null } };
}

/** The client ID is not secret or signed: anyone may register anything, so it is simply checked again. */
function readRegisteredClient(clientId: string): Client | null {
  if (clientId.length > MAX_CLIENT_ID_LENGTH) return null;
  try {
    const [client_name, redirect_uris] = decode(clientId.slice(REGISTERED_PREFIX.length)) as unknown[];
    const result = registerClient({ client_name, redirect_uris });
    return result.ok ? { ...result.client, id: clientId } : null;
  } catch {
    return null;
  }
}

/** A public https address with a path. Refuses IP addresses and internal names (server-side request forgery). */
export function metadataDocumentUrl(clientId: string): URL | null {
  if (clientId.length > 512 || !clientId.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return null;
  }
  const host = url.hostname;
  const isPublicName =
    host.includes(".") && !/^[0-9.]+$/.test(host) && !host.endsWith(".") && !/\.(local|localhost|internal)$/.test(host);
  // href differs from the input if the path had "." or ".." parts, among other tricks.
  const isExact = url.href === clientId && url.pathname !== "/" && !url.username && !url.password && !url.hash;
  return isPublicName && isExact ? url : null;
}

async function readLimited(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_DOCUMENT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[]).text();
}

async function fetchClient(url: URL, fetcher: typeof fetch): Promise<Client | null> {
  try {
    const response = await fetcher(url.href, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: "application/json", "User-Agent": "flick" },
    });
    if (response.status !== 200) return null;
    const text = await readLimited(response);
    if (text === null) return null;
    const document = JSON.parse(text) as Record<string, unknown>;

    // The file must say it belongs to this exact address.
    if (document.client_id !== url.href || typeof document.client_name !== "string") return null;
    const method = document.token_endpoint_auth_method;
    if (method !== undefined && method !== "none") return null;
    const uris = Array.isArray(document.redirect_uris) ? document.redirect_uris : [];
    const redirectUris = uris.filter((uri): uri is string => typeof uri === "string" && isAllowedRedirectUri(uri));
    if (redirectUris.length === 0) return null;

    return { id: url.href, name: cleanName(document.client_name), redirectUris, publisher: url.host };
  } catch (err) {
    console.warn("Could not read client metadata", url.host, err);
    return null;
  }
}

export async function findClient(clientId: string, fetcher: typeof fetch): Promise<Client | null> {
  if (clientId.startsWith(REGISTERED_PREFIX)) return readRegisteredClient(clientId);
  const url = metadataDocumentUrl(clientId);
  return url ? fetchClient(url, fetcher) : null;
}
