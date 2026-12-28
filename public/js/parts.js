/** Reusable pieces of interface. They take data and return elements; they never load or store anything. */
import { el, icon, number, plural, seconds } from "./dom.js";
import { dotPicture } from "./dots.js";
import { copyGuideButton } from "./guide.js";
import { mediaUrl, previewOnHover } from "./media.js";
import { sceneArt } from "./scenes.js";

export const recordingsLink = (params) => `/?${new URLSearchParams(params)}`;

export function openLink(recording) {
  const url = new URL(location.href);
  url.searchParams.set("code", recording.code);
  return url.pathname + url.search;
}

/** The coloured section that opens a page. It fills the screen, with a dot picture of what the page holds. */
export const pageHead = ({ colour, scene, title, lead }, ...extra) =>
  el(`header.opening.is-${colour}`, {}, sceneArt(scene),
    el("div.opening-words", {}, el("h1", { tabIndex: -1 }, title), lead && el("p.lead", {}, lead), ...extra));

/** Moves down to the content below the opening section. */
export const downLink = (label, id) => el("a.button.down-link", { href: `#${id}` }, label, icon("down"));

/** The app's own icon from GitHub, or its first letter when the library has none. */
export function appIcon(app, size = "") {
  const letter = () => el("span.app-letter", {}, [...app.name][0].toUpperCase());
  const box = el(`span.app-icon${size && `.is-${size}`}`, { "aria-hidden": "true" });
  if (!app.icon) { box.append(letter()); return box; }
  box.append(el("img", { src: app.icon.startsWith("/") ? app.icon : mediaUrl(app.icon), alt: "", loading: "lazy", decoding: "async", onerror: () => box.replaceChildren(letter()) }));
  return box;
}

export function poster(recording, { eager = false } = {}) {
  const tile = el(`span.tile.is-${recording.kind}`, { "data-code": recording.code });
  // Dots breathe in the tile until its picture arrives (styles.css).
  tile.classList.add("is-loading");
  const settle = () => tile.classList.remove("is-loading");
  tile.append(el("img", {
    alt: "", width: 800, height: 800, loading: eager ? "eager" : "lazy", decoding: "async", src: mediaUrl(recording.poster),
    onload: settle, onerror: () => { settle(); tile.classList.add("is-missing"); },
  }));
  previewOnHover(tile, recording);
  return tile;
}

export function recordingCard(recording, app, options = {}) {
  const link = el("a.card-link", { href: openLink(recording), "data-open": recording.code, "aria-label": `${recording.title}, ${seconds(recording.seconds)}` },
    poster(recording, options),
    el("span.card-text", {},
      !options.hideApp && appIcon(app),
      el("span.card-words", {},
        options.label && el("span.card-label", {}, options.label),
        el("span.card-title", {}, recording.shortTitle),
        el("span.card-meta", {}, !options.hideApp && el("span.card-app", {}, app.name), !options.hideApp && "·", el("span", {}, seconds(recording.seconds))))));
  return el("article.card", {}, link, recording.guide && copyGuideButton(recording.guide, { className: "card-copy", iconOnly: true }));
}

export const recordingGrid = (recordings, apps, options) =>
  el("div.grid", {}, recordings.map((r) => recordingCard(r, apps.get(r.appSlug), options)));

/** Cover + name + count, used wherever a flow or element is shown as a picture. */
export function coverCard({ name, count, cover, href }) {
  return el("a.cover", { href }, poster(cover), el("span.cover-name", {}, name), el("span.cover-count", {}, plural(count, "reference")));
}

export function appRow(app) {
  return el("a.app-row", { href: `/apps/${app.slug}` }, appIcon(app, "large"),
    el("span.app-row-words", {},
      el("span.app-row-name", {}, app.name),
      el("span.app-row-meta", {}, plural(app.recordings.length, "reference"))));
}

export function chip(label, onRemove, picture = null) {
  return el("button.chip", { type: "button", onclick: onRemove, "aria-label": `Remove ${label}` }, picture, label, icon("close"));
}

export const emptyState = (title, body, ...actions) =>
  el("div.empty", {}, dotPicture("search"), el("h2", {}, title), el("p", {}, body), el("div.actions", {}, actions));

export const countLabel = (n) => el("span.count", {}, number(n));
