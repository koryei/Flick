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
  const absolute = (href) => (/^(https?:|#|mailto:)/i.test(href) ? href : new URL(href, base).href);
  const body = markdown
    .replace(/(\]\()([^)\s]+)(\))/g, (_, open, href, close) => open + absolute(href) + close)
    .replace(/(\bsrc=")([^"]+)(")/g, (_, open, href, close) => open + absolute(href).replace("/blob/", "/raw/") + close);
  return `<!-- From Open UI (https://openui.lol/) by 21ar. Source: ${base} -->\n\n${body}`;
}
