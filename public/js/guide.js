/** Loads, shows and copies DESIGN.md files. They are outside text, so they are only ever displayed. */
import { copyButton, el } from "./dom.js";
import { getSource, githubUrl, guideUrl } from "./media.js";
import { renderSafeMarkdown } from "./markdown.js";

const cache = new Map();

export function loadGuide(path) {
  if (!cache.has(path)) {
    const request = fetch(guideUrl(path)).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    });
    request.catch(() => cache.delete(path));
    cache.set(path, request);
  }
  return cache.get(path);
}

/** Links inside the file point to its neighbours on GitHub, so they break once pasted elsewhere. */
export function portableGuide(markdown, path, { repo, commit }) {
  const base = `https://github.com/${repo}/blob/${commit}/${path}`;
  const absolute = (href) => (/^(https?:|#|mailto:)/i.test(href) ? href : new URL(href, base).href);
  const body = markdown
    .replace(/(\]\()([^)\s]+)(\))/g, (_, open, href, close) => open + absolute(href) + close)
    .replace(/(\bsrc=")([^"]+)(")/g, (_, open, href, close) => open + absolute(href).replace("/blob/", "/raw/") + close);
  return `<!-- From Open UI (https://openui.lol/) by 21ar. Source: ${base} -->\n\n${body}`;
}

/** The page already shows the title, recording and behaviour, so the reading view starts after them. */
export function readableGuide(markdown) {
  const lines = markdown.split("\n").filter((line) => !/^#\s|^\[Open UI\]|^\[<img|^\[Play recording\]|^\[Measurement method\]/.test(line));
  return lines.join("\n").replace(/^## Behavior\n[\s\S]*?(?=^## |(?![\s\S]))/m, "").replace(/^## Image references\s*(?=^## |(?![\s\S]))/m, "");
}

export const copyGuideButton = (path, options) =>
  copyButton("Copy DESIGN.md", () => loadGuide(path).then((text) => portableGuide(text, path, getSource())), { ...options, done: "Copied. Paste it into your project." });

export function guidePanel({ path, title = "DESIGN.md", withCopy = true }) {
  const body = el("div.guide-body", { "aria-busy": "true" }, el("div.lines", { "aria-hidden": "true" }, el("i"), el("i"), el("i"), el("i")));
  const modes = {};
  let markdown = "";

  const show = (mode) => {
    for (const [name, button] of Object.entries(modes)) button.setAttribute("aria-pressed", String(name === mode));
    if (mode === "source") return body.replaceChildren(el("pre.guide-source", { tabIndex: 0 }, markdown));
    const article = el("div.prose");
    renderSafeMarkdown(article, readableGuide(markdown), { ...getSource(), guidePath: path });
    body.replaceChildren(article);
  };
  const load = async () => {
    try {
      markdown = await loadGuide(path);
      show("read");
    } catch {
      body.replaceChildren(el("p", {}, "GitHub didn’t send this file. Check your connection and load it again."),
        el("div.actions", {}, el("button.button", { type: "button", onclick: load }, "Load again"), el("a.button", { href: githubUrl(path) }, "Open on GitHub")));
    }
    body.removeAttribute("aria-busy");
  };
  for (const [name, label] of [["read", "Notes"], ["source", "Source"]]) {
    modes[name] = el("button", { type: "button", "aria-pressed": String(name === "read"), onclick: () => markdown && show(name) }, label);
  }
  load();
  return el("div.guide", {},
    el("div.guide-head", {}, el("h2", {}, title), el("div.segments", { role: "group", "aria-label": "View" }, Object.values(modes)), withCopy && copyGuideButton(path)),
    body);
}
