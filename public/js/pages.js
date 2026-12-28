/** The directories: apps, categories, flows and elements. */
import { appFlowGroups, categoryOptions, facetSections, hasClearPreview, pickCovers } from "./catalog.js";
import { el, number, plural } from "./dom.js";
import { downloadKit } from "./kit.js";
import { appIcon, appRow, countLabel, coverCard, downLink, emptyState, openLink, pageHead, poster, recordingGrid, recordingsLink } from "./parts.js";
import { guidePanel } from "./guide.js";

const APPS_PER_PAGE = 120;

const byCount = (a, b) => b.recordings.length - a.recordings.length || a.name.localeCompare(b.name);
export const appsOfType = (catalog, type) => [...catalog.apps.values()].filter((a) => a.type === type && a.recordings.length).sort(byCount);

const HEADS = {
  apps: { colour: "pink", scene: "apps", title: "Apps" },
  categories: { colour: "butter", scene: "categories", title: "Categories" },
  flows: { colour: "cue", scene: "flows", title: "Flows", lead: "What people do in an app, from first open to paying." },
  elements: { colour: "night", scene: "elements", title: "Elements", lead: "How buttons, sheets and cards move when you touch them." },
};

const waitingTiles = (count) => el("div.skeleton", { "aria-hidden": "true" }, Array.from({ length: count }, () => el("span.tile.is-loading")));

/** What a library page shows while the library downloads: its real heading, over tiles made of dots. */
export function loadingPage(name) {
  return el("div", { "aria-busy": "true" }, HEADS[name] ? pageHead(HEADS[name], el("div.opening-links")) : el("div.app-head", { "aria-hidden": "true" }, el("span.app-icon.is-giant"),
      el("div.lines", {}, el("i"), el("i"), el("i")),
      el("div.app-shots", {}, Array.from({ length: 3 }, () => el("span.pick", {}, el("span.tile.is-loading"))))),
    el("span.visually-hidden", { role: "status" }, "Loading the library"), waitingTiles(12));
}

export function categoriesPage({ catalog }) {
  const options = categoryOptions(catalog);
  return el("div", {},
    pageHead(HEADS.categories, el("div.opening-links", {}, downLink(`See all ${number(options.length)}`, "list"))),
    el("div.category-list", { id: "list" }, options.map((c) =>
      el("section.category-block", {},
        el("div", {}, el("h2", {}, c.name),
          el("a.text-link", { href: recordingsLink({ category: c.slug }) }, `See ${plural(c.items.length, "recording")}`),
          el("p.quiet", {}, plural(c.apps.length, "app"))),
        el("div.icon-shelf", {}, c.apps.slice(0, 8).map((app) =>
          el("a.icon-link", { href: `/apps/${app.slug}` }, appIcon(app, "huge"), el("span", {}, app.name))))))));
}

/** Flows read left to right: a name, then what different apps do with it. */
export function flowsPage({ catalog }) {
  const sections = facetSections(catalog, "flow");
  const usedApps = new Set();
  return el("div", {},
    pageHead(HEADS.flows, jumpLinks(sections)),
    sections.map((section) => el("section.flow-section", { id: anchor(section.name) }, el("h2", {}, section.name),
      section.options.map((flow) => el("div.flow", {},
        el("div.flow-name", {}, el("h3", {}, flow.name),
          el("a.text-link", { href: recordingsLink({ flow: flow.slug }) }, `See all ${number(flow.items.length)}`)),
        el("div.shelf.is-small", {}, pickCovers(flow.items, 6, usedApps).map((r) => miniCard(r, catalog.apps.get(r.appSlug)))))))));
}

const miniCard = (recording, app) =>
  el("a.mini", { href: openLink(recording), "data-open": recording.code, "aria-label": recording.title },
    poster(recording), el("span.mini-app", {}, appIcon(app, "small"), el("span.mini-name", {}, app.name)));

export function elementsPage({ catalog }) {
  const sections = facetSections(catalog, "element");
  const usedApps = new Set();
  return el("div", {},
    pageHead(HEADS.elements, jumpLinks(sections)),
    sections.map((section) => el("section", { id: anchor(section.name) }, el("h2", {}, section.name),
      el("div.cover-grid", {}, section.options.map((o) =>
        coverCard({ name: o.name, count: o.items.length, cover: pickCovers(o.items, 1, usedApps)[0], href: recordingsLink({ element: o.slug }) }))))));
}

const anchor = (name) => name.toLowerCase().replaceAll(" ", "-");
const jumpLinks = (sections) =>
  el("nav.opening-links.jump", { "aria-label": "On this page" }, sections.map((s) => el("a", { href: `#${anchor(s.name)}` }, s.name)));

const APP_TYPES = { shots: "Apps", appsites: "Websites", motion: "Brands" };

export function appsPage({ catalog, params, setParams, history }) {
  const type = APP_TYPES[params.get("type")] ? params.get("type") : "shots";
  const category = params.get("category") ?? "";
  const list = el("div");
  let find = params.get("find") ?? "";
  let visible = history.visible ?? APPS_PER_PAGE;

  // A typed name lives only in the box, so empty it here as well as in the address.
  const clearFind = () => {
    find = "";
    list.closest("main").querySelector(".toolbar .field").value = "";
    if (params.has("find") || category) setParams({ find: null, category: null });
    else draw();
  };
  const draw = () => {
    const term = find.trim().toLowerCase();
    const matches = appsOfType(catalog, type).filter((a) =>
      (!term || a.name.toLowerCase().includes(term)) && (!category || a.category === catalog.names.category.get(category)));
    list.replaceChildren(matches.length
      ? el("div.app-grid", {}, matches.slice(0, visible).map(appRow))
      : emptyState("No apps match", find ? `No name here contains “${find}”.` : "Nothing in this category yet.",
        el("button.button", { type: "button", onclick: clearFind }, "Clear filters")));
    if (matches.length > visible) {
      list.append(el("div.more", {}, el("button.button", { type: "button", onclick: () => { visible += APPS_PER_PAGE; history.save({ visible }); draw(); } }, "Show more apps")));
    }
  };
  draw();

  const categories = categoryOptions(catalog).filter((c) => c.apps.length);
  return el("div", {},
    pageHead(HEADS.apps, el("div.opening-links", {}, downLink(`See all ${number(appsOfType(catalog, "shots").length)}`, "list"), el("a.text-link", { href: "/categories" }, "Browse by category"))),
    el("div.toolbar", { id: "list" },
      el("div.segments", { role: "group", "aria-label": "Type" }, Object.entries(APP_TYPES).map(([key, label]) =>
        el("button", { type: "button", "aria-pressed": String(key === type), onclick: () => setParams({ type: key === "shots" ? null : key, category: null }) },
          label, countLabel(appsOfType(catalog, key).length)))),
      type === "shots" && el("label.select", {}, el("span.visually-hidden", {}, "Category"),
        el("select", { onchange: (e) => setParams({ category: e.target.value }) }, el("option", { value: "" }, "All categories"),
          categories.map((c) => el("option", { value: c.slug, selected: c.slug === category }, c.name)))),
      el("input.field", { type: "search", placeholder: "Find by name", "aria-label": "Find an app by name", value: find,
        oninput: (e) => { find = e.target.value; visible = APPS_PER_PAGE; draw(); } })),
    list);
}

export function appPage({ catalog, slug }) {
  const app = catalog.apps.get(slug);
  if (!app) return notFound("App not found", "This app isn’t in the library. It may have been renamed or removed.");

  const groups = appFlowGroups(catalog, app);
  const recordings = [...app.recordings].sort((a, b) => hasClearPreview(b) - hasClearPreview(a));
  const worthGrouping = app.recordings.length >= 12;
  const kit = downloadKit({ app, groups, meta: catalog.meta });

  return el("div", {},
    el("header.app-head", {}, appIcon(app, "giant"),
      el("div", {}, el("h1", { tabIndex: -1 }, app.name),
        el("p.app-facts", {}, app.category && el("a", { href: recordingsLink({ category: catalogSlug(catalog, app.category) }) }, app.category), el("span", {}, plural(app.recordings.length, "recording"))),
        app.about && el("p.lead", {}, app.about),
        el("div.actions", {}, kit.button, app.recordings.length > 1 && el("a.button", { href: recordingsLink({ app: app.slug }) }, "Filter recordings")),
        kit.status),
      el("div.app-shots", {}, pickCovers(recordings, 3).map((r) => el("a.pick", { href: openLink(r), "data-open": r.code, "aria-label": r.title }, poster(r, { eager: true }))))),
    worthGrouping
      ? groups.map((group) => el("section", {}, el("h2", {}, group.label, " ", countLabel(group.recordings.length)),
          recordingGrid(group.recordings, catalog.apps, { hideApp: true })))
      : el("section", {}, recordingGrid(recordings, catalog.apps, { hideApp: true })),
    app.guide && el("section.app-guide", {}, guidePanel({ path: app.guide, title: "DESIGN.md" })));
}

const catalogSlug = (catalog, name) => [...catalog.names.category].find(([, n]) => n === name)?.[0] ?? "";

export const notFound = (title = "Page not found", body = "The address may be mistyped, or the page has moved.") =>
  el("div", {}, pageHead({ colour: "butter", scene: "lost", title, lead: body }, el("div.opening-links", {}, el("a.button", { href: "/" }, "Browse recordings"))));
