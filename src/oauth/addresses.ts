/**
 * Which sign-in server covers which MCP addresses. Each domain has its own, so a
 * token issued on one domain never works on the other.
 */
import { resolveSite } from "../auth/domains.ts";

const DOMAINS = ["koryei.tech", "aarav.wtf"];

export interface Issuer {
  /** The website that signs people in and hands out tokens. */
  origin: string;
  /** Every MCP address it can hand out tokens for. */
  resources: string[];
}

export function issuerFor(url: URL): Issuer | null {
  const host = url.hostname.toLowerCase();
  const domain = DOMAINS.find((d) => [`design.${d}`, `mcp.design.${d}`, `api.design.${d}`].includes(host));
  if (domain) {
    return {
      origin: `https://design.${domain}`,
      resources: [
        `https://mcp.design.${domain}`,
        `https://mcp.design.${domain}/mcp`,
        `https://design.${domain}/mcp`,
        `https://api.design.${domain}/mcp`,
      ],
    };
  }
  // Local development runs the website and MCP server on one address.
  const local = resolveSite(url);
  return local ? { origin: local.origin, resources: [`${local.origin}/mcp`] } : null;
}

/** One spelling per address: no trailing slash. Returns null for anything that cannot be a resource. */
export function canonicalResource(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash || value.includes("#")) return null;
  return url.origin + url.pathname.replace(/\/+$/, "");
}

/** The MCP address a request was sent to. Real hosts are always https, however the request arrived. */
export function requestResource(url: URL): string {
  const issuer = issuerFor(url);
  const isReal = issuer?.origin.startsWith("https://design.");
  const origin = isReal ? `https://${url.hostname.toLowerCase()}` : url.origin;
  return origin + url.pathname.replace(/\/+$/, "");
}

/** Where a tool finds out how to sign in for an MCP address (RFC 9728). */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname.replace(/\/+$/, "")}`;
}
