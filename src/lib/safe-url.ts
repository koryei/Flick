/**
 * Validates relative paths from the indexed repository and builds safe GitHub URLs.
 * Never accepts absolute URLs, traversal segments, backslashes, or non-https schemes.
 */
export function isSafeRelativePath(path: string | null | undefined): path is string {
  if (!path || typeof path !== "string") return false;
  const trimmed = path.trim();
  if (!trimmed || trimmed.startsWith("/") || trimmed.includes("\\")) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
  if (trimmed.includes("\0") || trimmed.includes("?") || trimmed.includes("#")) return false;
  const parts = trimmed.split("/");
  return parts.every((seg) => seg.length > 0 && seg !== "." && seg !== "..");
}

function encodePathSegments(relativePath: string): string {
  return relativePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function buildRawGithubUrl(
  repo: string,
  ref: string,
  relativePath: string | null | undefined
): string | null {
  if (!isSafeRelativePath(relativePath)) return null;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(ref)) return null;
  return `https://raw.githubusercontent.com/${repo}/${ref}/${encodePathSegments(relativePath)}`;
}

export function buildGithubBlobUrl(
  repo: string,
  ref: string,
  relativePath: string | null | undefined
): string | null {
  if (!isSafeRelativePath(relativePath)) return null;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(ref)) return null;
  return `https://github.com/${repo}/blob/${ref}/${encodePathSegments(relativePath)}`;
}

export function buildLibraryMediaPath(relativeToLibrary: string | null | undefined): string | null {
  if (!isSafeRelativePath(relativeToLibrary)) return null;
  return relativeToLibrary.startsWith("library/") ? relativeToLibrary : `library/${relativeToLibrary}`;
}
