/** Which of the owner's two domains a request arrived on. Keys are named after it. */
export type Domain = "aarav" | "koryei";

export interface Site {
  domain: Domain;
  /** Exact origin used for the OAuth callback and the CSRF check. */
  origin: string;
}

// Only the website hosts can sign people in; API and MCP hosts never set cookies.
const SITE_HOSTS: Record<string, Domain> = {
  "design.aarav.wtf": "aarav",
  "design.koryei.tech": "koryei",
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** The website to send someone to, on the same domain as the address they called. */
export function siteUrlFor(url: URL, fallback: string): string {
  return url.hostname.toLowerCase().endsWith(".koryei.tech") ? "https://design.koryei.tech" : fallback;
}

export function resolveSite(url: URL): Site | null {
  const host = url.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host)) return { domain: "aarav", origin: url.origin };
  const domain = SITE_HOSTS[host];
  // Always https for real hosts, so a plain-http request can never weaken the flow.
  return domain ? { domain, origin: `https://${host}` } : null;
}
