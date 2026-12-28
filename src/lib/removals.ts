/**
 * Parses REMOVALS.txt (one app slug or 10-digit reference code per line).
 * Blank lines and `#` comments are ignored. Pure JS so both Node scripts and
 * Cloudflare Workers share the exact same rules.
 */
export const DEFAULT_REMOVAL_URL = "https://github.com/koryei/Flick/blob/main/REMOVALS.txt";

export function parseRemovals(text: string): Set<string> {
  const out = new Set<string>();
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim().toLowerCase();
    if (!line) continue;
    out.add(line);
  }
  return out;
}

export function isRemoved(
  removals: ReadonlySet<string>,
  entry: { reference_code?: string | null; code?: string | null; app_slug?: string | null; as?: string | null }
): boolean {
  if (removals.size === 0) return false;
  const code = (entry.reference_code ?? entry.code ?? "").trim().toLowerCase();
  const slug = (entry.app_slug ?? entry.as ?? "").trim().toLowerCase();
  return (Boolean(code) && removals.has(code)) || (Boolean(slug) && removals.has(slug));
}
