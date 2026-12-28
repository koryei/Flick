/** GitHub file links and portable DESIGN.md text for indexed paths. No DOM here, so tests can import it. */
const encode = (path) => path.split("/").map(encodeURIComponent).join("/");

export const isSafePath = (path) =>
  typeof path === "string" && !!path && !/^\/|\\|^[a-z]+:|(^|\/)\.\.(\/|$)/i.test(path);

export const mediaPath = (path) =>
  isSafePath(path) ? (path.startsWith("library/") ? path : `library/${path}`) : null;

const hasSource = (source) => Boolean(source?.repo && source?.commit);

export const rawUrl = (source, path) =>
  isSafePath(path) && hasSource(source)
    ? `https://raw.githubusercontent.com/${source.repo}/${source.commit}/${encode(path)}`
    : null;

export const blobUrl = (source, path) =>
  isSafePath(path) && hasSource(source)
    ? `https://github.com/${source.repo}/blob/${source.commit}/${encode(path)}`
    : null;

export const treeUrl = (source) =>
  hasSource(source) ? `https://github.com/${source.repo}/tree/${source.commit}` : null;

/** Links inside the file point to its neighbours on GitHub, so they break once pasted elsewhere. */
export function portableGuide(markdown, path, { repo, commit }) {
  const base = `https://github.com/${repo}/blob/${commit}/${path}`;
  const absolute = (href) => {
    const raw = href.trim();
    if (!raw) return null;
    if (/^(https?:|#|mailto:)/i.test(raw)) return raw;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
    try {
      const url = new URL(raw, base);
      return /^(https?:|mailto:)$/.test(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  };
  const body = markdown
    .replace(/(!?)\[([^\]\n]*)\]\(((?:[^()\s]|\([^()]*\))*)\)/g, (_, bang, label, href) => {
      const resolved = absolute(href);
      return resolved ? `${bang}[${label}](${resolved})` : label;
    })
    .replace(/(\bsrc=")([^"]+)(")/g, (_, open, href, close) => {
      const resolved = absolute(href);
      return resolved ? open + resolved.replace("/blob/", "/raw/") + close : "";
    });
  return `<!-- From Open UI (https://openui.lol/) by 21ar. Source: ${base} -->\n\n${body}`;
}
