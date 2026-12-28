/** The filterable list of recordings. Its state lives in the address, so any view can be shared. */
import { FILTER_KEYS, SORTS, featured, query, toWords } from "./catalog.js";
import { announce, el, icon, number, plural } from "./dom.js";
import { dotPicture, halftone, heroArt } from "./dots.js";
import { appIcon, chip, countLabel, downLink, emptyState, openLink, poster, recordingGrid, recordingCard, recordingsLink } from "./parts.js";
import { slugify } from "./taxonomy.js";

const PER_PAGE = 48;
const SHORT_LIST = 6;
const LABELS = { flow: "Flow", element: "Element", screen: "Screen", category: "Category", gesture: "Gesture", motion: "Motion", type: "Type", app: "App" };
const OPEN_AT_FIRST = new Set(["flow", "element", "gesture", "category"]);
const opened = new Map();
const expanded = new Set();
const wide = matchMedia("(min-width: 1000px)");

export function readFilters(params) {
  return Object.fromEntries(FILTER_KEYS.map((key) => [key, (params.get(key) ?? "").split(",").filter(Boolean)]));
}

function filterGroup({ key, filters, counts, names, apps, toggle, redraw }) {
  const chosen = new Set(filters[key]);
  const options = [...counts[key]].map(([slug, count]) => ({ slug, count }));
  for (const slug of chosen) if (!counts[key].has(slug)) options.push({ slug, count: 0 });
  options.sort((a, b) => chosen.has(b.slug) - chosen.has(a.slug) || b.count - a.count);
  if (!options.length) return null;
  const shown = expanded.has(key) ? options : options.slice(0, Math.max(SHORT_LIST, chosen.size));
  const isOpen = opened.get(key) ?? (OPEN_AT_FIRST.has(key) || chosen.size > 0);

  return el("details.filter", { open: isOpen, ontoggle: (e) => opened.set(key, e.target.open) },
    el("summary", { "data-focus": `${key}:summary` }, LABELS[key], chosen.size > 0 && el("span.filter-on", {}, String(chosen.size)), icon("right")),
    el("fieldset", {}, el("legend.visually-hidden", {}, LABELS[key]),
      shown.map(({ slug, count }) => el("label.option", {},
        el("input", { type: "checkbox", checked: chosen.has(slug), "data-focus": `${key}:${slug}`, onchange: () => toggle(key, slug) }),
        key === "app" && apps.has(slug) && appIcon(apps.get(slug), "small"),
        el("span", {}, names[key].get(slug) ?? slug), countLabel(count))),
      options.length > shown.length && el("button.text-link", { type: "button", "data-focus": `${key}:more`, onclick: () => { expanded.add(key); redraw(); } }, `Show all ${number(options.length)}`)));
}

/**
 * Removing a chip redraws the page, which destroys the chip that had keyboard focus.
 * Focus the chip that took its place (or the last one left). With no chips left, go to the
 * filter that was just switched off, then its group heading, then the phone's Filters button.
 */
function removeChip(chip, remove, key, slug) {
  const index = [...chip.parentElement.querySelectorAll(".chip")].indexOf(chip);
  remove();
  const chips = document.querySelectorAll(".chips .chip");
  const inRail = (name) => document.querySelector(`.rail [data-focus="${CSS.escape(name)}"]`);
  const targets = [
    chips[Math.min(index, chips.length - 1)],
    key ? inRail(`${key}:${slug}`) : null,
    key ? inRail(`${key}:summary`) : document.querySelector(".rail summary"),
    document.querySelector(".filter-button"),
  ];
  // Hidden controls refuse focus, so stop at the first one that accepts it.
  for (const target of targets) {
    target?.focus({ preventScroll: true });
    if (target && document.activeElement === target) return;
  }
}

const heading = (filters, names, q) => {
  if (q) return `“${q}”`;
  const active = FILTER_KEYS.flatMap((key) => filters[key].map((slug) => names[key].get(slug) ?? slug));
  return active.length === 1 ? active[0] : "Recordings";
};

const HEADLINE = "World-\u2060class design for your next app"; // \u2060 keeps "World-class" on one line
const hero = (count) => el("header.opening.is-cue.is-home", {}, heroArt(),
  el("div.opening-words", {}, el("h1", { tabIndex: -1 }, HEADLINE),
    el("div.opening-links", {}, count && downLink(`See ${plural(count, "recording")}`, "recordings"))));

/** The home page while the library downloads: the hero is ready at once, over a window of dotted tiles. */
export const loadingHome = (isHome) => el("div", { "aria-busy": "true" }, isHome && hero(),
  el("span.visually-hidden", { role: "status" }, "Loading the library"),
  el("div.shelf-block", {}, el("div.halftone-side", {}, halftone()),
    el("div.window", {}, el("aside.rail"), el("div.results-main", {}, el("div.skeleton", { "aria-hidden": "true" }, Array.from({ length: 12 }, () => el("span.tile.is-loading"))))),
    el("div.halftone-side", {}, halftone())));
const CARDS_BEFORE_GESTURES = 8;

/** Hand-picked recordings, one per gesture, on coloured cards that also open that gesture's list. */
function gestureCards(catalog) {
  return el("section.gestures", { "aria-label": "Browse by gesture" }, featured(catalog).map(({ recording, gesture, icon: picture, group }) => {
    const slug = picture ?? slugify(gesture);
    const filterGroup = group ?? ([...recording.values.gesture].find((value) => value.includes(slug)) ?? slug);
    const count = catalog.recordings.filter((r) => r.values.gesture.has(filterGroup)).length;
    return el("article.gesture", {},
      el("a.gesture-link", { href: recordingsLink({ gesture: filterGroup }) }, dotPicture(slug),
        el("span.gesture-name", {}, gesture), el("span.gesture-count", {}, plural(count, "recording"))),
      el("a.gesture-shot", { href: openLink(recording), "data-open": recording.code, "aria-label": recording.title }, poster(recording)));
  }));
}

export function recordingsPage({ catalog, params, setParams, history, setSequence }) {
  const q = params.get("q") ?? "";
  const sort = SORTS[params.get("sort")] ? params.get("sort") : "";
  const filters = readFilters(params);
  const { items, counts, searchMissed } = query(catalog, { q, sort, filters });
  let visible = history.visible ?? PER_PAGE;
  setSequence(items.map((r) => r.code));

  const isHome = !q && !FILTER_KEYS.some((key) => filters[key].length);
  const activeCount = FILTER_KEYS.reduce((n, key) => n + filters[key].length, 0);
  const toggle = (key, slug) => {
    const adding = !filters[key].includes(slug);
    const next = adding ? [...filters[key], slug] : filters[key].filter((s) => s !== slug);
    setParams({ [key]: next.join(","), ...(adding && searchMissed && { q: null }) });
  };
  const clear = () => setParams(Object.fromEntries([...FILTER_KEYS, "q"].map((key) => [key, null])));

  const panel = el("div.filters");
  const drawPanel = () => {
    const focused = document.activeElement?.dataset?.focus;
    const note = searchMissed ? [el("p.quiet.filters-note", {}, "Your search found nothing. Choosing a filter clears it.")] : [];
    panel.replaceChildren(...note, ...FILTER_KEYS.map((key) => filterGroup({ key, filters, counts, names: catalog.names, apps: catalog.apps, toggle, redraw: drawPanel })).filter(Boolean));
    if (focused) (panel.querySelector(`[data-focus="${CSS.escape(focused)}"]`) ?? panel.querySelector("button, input"))?.focus();
  };
  drawPanel();

  // Phones and small windows get the same filters in a sheet, which stays open while choosing.
  const sheet = document.getElementById("filter-sheet");
  const openSheet = () => { if (!sheet.open) sheet.showModal(); };
  document.getElementById("filter-sheet-done").textContent = `Show ${plural(items.length, "recording")}`;
  document.getElementById("filter-sheet-clear").onclick = clear;
  document.getElementById("filter-sheet-clear").hidden = !activeCount;
  const rail = el("aside.rail", { "aria-label": "Filters" });
  const place = () => {
    if (wide.matches) { if (sheet.open) sheet.close(); rail.append(panel); }
    else document.getElementById("filter-sheet-body").replaceChildren(panel);
  };
  place();
  wide.onchange = place;

  const grid = recordingGrid(items.slice(0, visible), catalog.apps);
  if (isHome) grid.children[CARDS_BEFORE_GESTURES]?.before(gestureCards(catalog));
  const more = el("div.more");
  const drawMore = () => {
    more.replaceChildren();
    if (items.length <= visible) return;
    more.append(el("p.quiet", {}, `Showing ${number(visible)} of ${number(items.length)}`),
      el("button.button", { type: "button", onclick: () => {
        const next = items.slice(visible, visible + PER_PAGE).map((r) => recordingCard(r, catalog.apps.get(r.appSlug)));
        visible += PER_PAGE;
        history.save({ visible });
        grid.append(...next);
        next[0].querySelector("a").focus({ preventScroll: true });
        drawMore();
      } }, "Show more"));
  };
  drawMore();

  const words = toWords(q);
  const term = words.join(" ");
  const matchingApps = term ? [...catalog.apps.values()].filter((a) => a.name.toLowerCase().startsWith(term) && a.recordings.length)
    .sort((a, b) => b.recordings.length - a.recordings.length).slice(0, 4) : [];
  if (q || activeCount) announce(`${plural(items.length, "recording")} found`);

  // Phones get the common flows as one-tap chips next to the Filters button.
  const topFlows = searchMissed ? [] : [...counts.flow].sort((a, b) => b[1] - a[1]).filter(([slug]) => !filters.flow.includes(slug)).slice(0, 8);
  const quickBar = el("div.quick-bar", {},
    el("button.button.filter-button", { type: "button", onclick: openSheet }, icon("filter"), activeCount ? `Filters (${activeCount})` : "Filters"),
    topFlows.map(([slug, count]) => el("button.quick", { type: "button", onclick: () => toggle("flow", slug) }, catalog.names.flow.get(slug), countLabel(count))));

  const results = el("div.window", {}, rail,
    el("div.results-main", {}, quickBar,
      el("header.results-head", {},
        el("div", {}, isHome ? el("h2", {}, "All recordings") : el("h1", { tabIndex: -1 }, heading(filters, catalog.names, q)), el("span.quiet", {}, plural(items.length, "recording"))),
        el("div.results-tools", {},
          el("label.select", {}, el("span.visually-hidden", {}, "Sort by"),
            el("select", { onchange: (e) => setParams({ sort: e.target.value }) },
              Object.entries({ ...SORTS, suggested: q ? "Best match" : SORTS.suggested }).map(([key, label]) =>
                el("option", { value: key === "suggested" ? "" : key, selected: sort === key }, label)))))),
      (activeCount > 0 || q) && el("div.chips", {},
        q && chip(`“${q}”`, (e) => removeChip(e.currentTarget, () => setParams({ q: null }))),
        FILTER_KEYS.flatMap((key) => filters[key].map((slug) => chip(catalog.names[key].get(slug) ?? slug, (e) => removeChip(e.currentTarget, () => toggle(key, slug), key, slug), key === "app" && catalog.apps.has(slug) && appIcon(catalog.apps.get(slug), "small")))),
        activeCount + (q ? 1 : 0) > 1 && el("button.text-link", { type: "button", onclick: clear }, "Clear all")),
      matchingApps.length > 0 && el("div.app-matches", {}, matchingApps.map((app) =>
        el("a.app-match", { href: `/apps/${app.slug}` }, appIcon(app), el("span", {}, app.name), countLabel(app.recordings.length)))),
      items.length ? [grid, more] : emptyState(q ? `Nothing matches “${q}”` : "Nothing matches those filters",
        activeCount ? "Drop a filter and try again." : "Try an app name, or a word like carousel, toast or swipe.",
        el("button.button.is-primary", { type: "button", onclick: clear }, q && activeCount ? "Clear search and filters" : q ? "Clear search" : "Clear filters"))));
  return el("div", {},
    isHome && hero(catalog.recordings.length),
    el("div.shelf-block", { id: "recordings" }, el("div.halftone-side", {}, halftone()), results, el("div.halftone-side", {}, halftone())));
}
