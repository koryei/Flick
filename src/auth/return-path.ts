/**
 * Lets GitHub sign-in bring someone back to the "Allow this app?" page. Only that
 * page is accepted: anything else would let a link send people to other places.
 */
const ALLOWED_PREFIX = "/oauth/authorize?";
// The path travels in a cookie, and browsers drop cookies over about 4 KB.
const MAX_LENGTH = 2800;

export function isReturnPath(path: string): boolean {
  return path.startsWith(ALLOWED_PREFIX) && path.length <= MAX_LENGTH && /^[\x21-\x7e]+$/.test(path);
}

/** The sign-in address that will come back to this path, or null if the path is not allowed. */
export function loginPathFor(returnTo: string): string | null {
  return isReturnPath(returnTo) ? `/auth/github/login?return_to=${encodeURIComponent(returnTo)}` : null;
}
