/**
 * Cookies use the "__Host-" prefix: the browser then insists they are Secure,
 * apply to the whole site, and are never shared with any other host.
 */
export const SESSION_COOKIE = "__Host-session";
export const OAUTH_COOKIE = "__Host-oauth";

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

/** Lax (not Strict) so the cookie still arrives when GitHub redirects back to us. */
export function setCookie(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(name: string): string {
  return setCookie(name, "", 0);
}
