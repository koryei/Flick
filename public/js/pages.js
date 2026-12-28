/** The overview and the four directories: apps, categories, flows and elements. */
import { categoryOptions, facetSections, hasClearPreview, pickCovers } from "./catalog.js";
import { el, number, plural } from "./dom.js";
import { appIcon, appRow, countLabel, coverCard, emptyState, poster, openLink, recordingGrid, recordingsLink, sectionHead } from "./parts.js";
import { guidePanel } from "./guide.js";

const HERO_CODES = ["1819855401", "1084764030", "1509071654"];
const HOME_FLOWS = ["onboarding", "loading", "success-state", "pricing", "reward", "setup", "search", "empty-state", "streak", "permissions"];
const APPS_PER_PAGE = 120;

const byCount = (a, b) => b.recordings.length - a.recordings.length || a.name.localeCompare(b.name);
export const appsOfType = (catalog, type) => [...catalog.apps.values()].filter((a) => a.type === type && a.recordings.length).sort(byCount);

const pageHead = (title, lead, ...extra) =>
  el("header.page-head", {}, el("h1", { tabIndex: -1 }, title), lead && el("p.lead", {}, lead), ...extra);

export function homePage({ catalog }) {
  const { recordings, apps, byCode } = catalog;
  const appList = appsOfType(catalog, "shots");
  const hero = HERO_CODES.map((code) => byCode.get(code)).find(Boolean) ?? pickCovers(recordings, 1)[0];
  const heroApp = apps.get(hero.appSlug);
  const flows = facetSections(catalog, "flow").flatMap((s) => s.options);
  const favourites = HOME_FLOWS.map((slug) => flows.find((f) => f.slug === slug)).filter(Boolean);
  const homeFlows = favourites.length > 5 ? favourites : [...flows].sort((a, b) => b.items.length - a.items.length).slice(0, 10);
  const usedApps = new Set([hero.appSlug]);

  return el("div.home", {},
    el("section.opening", {},
      el("div.opening-words", {},
        el("h1", { tabIndex: -1 }, "See how real apps move"),
        el("p.lead", {}, `${number(recordings.length)} screen recordings from ${number(appList.length)} apps, plus websites and brands. Each one comes with a DESIGN.md file you can copy into your project.`),
        el("div.actions", {},
          el("a.button.is-primary", { href: "/recordings" }, "Browse recordings"),
          el("a.button", { href: "/connect" }, "Connect your agent")),
        el("p.credit-line", {}, "Recordings and notes are from ", el("a", { href: "https://openui.lol/" }, "Open UI"), " by ", el("a", { href: "https://github.com/21ar/open-ui" }, "21ar"), ", used with permission.")),
      el("a.opening-shot", { href: openLink(hero), "data-open": hero.code, "data-hero": true, "aria-label": `Open ${hero.title}` },
        poster(hero, { eager: true }),
        el("span.opening-caption", {}, appIcon(heroApp), el("span", {}, hero.title)))),

    el("section", {}, sectionHead("Apps", `All ${number(appList.length)} apps`, "/apps"),
      el("div.icon-shelf", {}, appList.slice(0, 20).map((app) =>
        el("a.icon-link", { href: `/apps/${app.slug}` }, appIcon(app, "huge"), el("span", {}, app.name))))),

    el("section", {}, sectionHead("Flows", `All ${flows.length} flows`, "/flows"),
      el("div.shelf", {}, homeFlows.map((flow) =>
        coverCard({ name: flow.name, count: flow.items.length, cover: pickCovers(flow.items, 1, usedApps)[0], href: recordingsLink({ flow: flow.slug }) })))),

    el("section", {}, sectionHead("Elements", "See them all", "/elements"),
      el("div.index-columns", {}, facetSections(catalog, "element").map((section) =>
        el("div", {}, el("h3", {}, section.name),
          el("ul.index-list", {}, section.options.map((o) =>
            el("li", {}, el("a", { href: recordingsLink({ element: o.slug }) }, el("span", {}, o.name), countLabel(o.items.length))))))))),

    el("section", {}, sectionHead("Categories", "Compare categories", "/categories"),
      el("div.category-grid", {}, categoryOptions(catalog).slice(0, 12).map(categoryRow))),

    el("section", {}, sectionHead("Recently added", `All ${number(recordings.length)}`, "/recordings"),
      recordingGrid(recordings.filter(hasClearPreview).slice(0, 12), apps)));
}

function categoryRow(category) {
  return el("a.category", { href: recordingsLink({ category: category.slug }) },
    el("span.category-words", {}, el("span.category-name", {}, category.name),
      el("span.category-meta", {}, plural(category.items.length, "recording"))),
    el("span.icon-stack", {}, category.apps.filter((a) => a.icon).slice(0, 4).map((a) => appIcon(a))));
}

export function categoriesPage({ catalog }) {
  const options = categoryOptions(catalog);
  return el("div", {},
    pageHead("Categories", "App Store categories, with the apps that have the most recordings in each."),
    el("div.category-list", {}, options.map((c) =>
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
    pageHead("Flows", "Moments people pass through in an app, grouped by when they happen.", jumpLinks(sections)),
    sections.map((section) => el("section.flow-section", { id: anchor(section.name) }, el("h2", {}, section.name),
      section.options.map((flow) => el("div.flow", {},
        el("div.flow-name", {}, el("h3", {}, flow.name),
          el("a.text-link", { href: recordingsLink({ flow: flow.slug }) }, `See all ${number(flow.items.length)}`)),
        el("div.shelf.is-small", {}, pickCovers(flow.items, 6, usedApps).map((r) => miniCard(r, catalog.apps.get(r.appSlug)))))))));
}

const miniCard = (recording, app) =>
  el("a.mini", { href: openLink(recording), "data-open": recording.code, "aria-label": recording.title },
    poster(recording), el("span.mini-name", {}, app.name));

export function elementsPage({ catalog }) {
  const sections = facetSections(catalog, "element");
  const usedApps = new Set();
  return el("div", {},
    pageHead("Elements", "Interface parts, and how they behave when someone touches them.", jumpLinks(sections)),
    sections.map((section) => el("section", { id: anchor(section.name) }, el("h2", {}, section.name),
      el("div.cover-grid", {}, section.options.map((o) =>
        coverCard({ name: o.name, count: o.items.length, cover: pickCovers(o.items, 1, usedApps)[0], href: recordingsLink({ element: o.slug }) }))))));
}

const anchor = (name) => name.toLowerCase().replaceAll(" ", "-");
const jumpLinks = (sections) =>
  el("nav.jump", { "aria-label": "On this page" }, sections.map((s) => el("a", { href: `#${anchor(s.name)}` }, s.name)));

const APP_TYPES = { shots: "Apps", appsites: "Websites", motion: "Brands" };

export function appsPage({ catalog, params, setParams, history }) {
  const type = APP_TYPES[params.get("type")] ? params.get("type") : "shots";
  const category = params.get("category") ?? "";
  const list = el("div");
  let find = params.get("find") ?? "";
  let visible = history.visible ?? APPS_PER_PAGE;

  const draw = () => {
    const term = find.trim().toLowerCase();
    const matches = appsOfType(catalog, type).filter((a) =>
      (!term || a.name.toLowerCase().includes(term)) && (!category || a.category === catalog.names.category.get(category)));
    list.replaceChildren(matches.length
      ? el("div.app-grid", {}, matches.slice(0, visible).map(appRow))
      : emptyState("No apps match", `Nothing here is called “${find}”.`, el("button.button", { type: "button", onclick: () => setParams({ find: null, category: null }) }, "Clear filters")));
    if (matches.length > visible) {
      list.append(el("div.more", {}, el("button.button", { type: "button", onclick: () => { visible += APPS_PER_PAGE; history.save({ visible }); draw(); } }, "Show more apps")));
    }
  };
  draw();

  const categories = categoryOptions(catalog).filter((c) => c.apps.length);
  return el("div", {},
    pageHead("Apps", "Sorted by how many recordings each one has.", el("nav.jump", { "aria-label": "Other views" }, el("a", { href: "/categories" }, "Browse by category"))),
    el("div.toolbar", {},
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

  // Inside one app, group by the flow each recording belongs to most specifically.
  const sizes = new Map(facetSections(catalog, "flow").flatMap((s) => s.options).map((o) => [o.slug, o.items.length]));
  const groups = new Map();
  const recordings = [...app.recordings].sort((a, b) => hasClearPreview(b) - hasClearPreview(a));
  for (const r of recordings) {
    const flow = [...r.values.flow].sort((a, b) => sizes.get(a) - sizes.get(b))[0] ?? "";
    groups.set(flow, [...(groups.get(flow) ?? []), r]);
  }
  const worthGrouping = app.recordings.length >= 12;
  const ordered = [...groups].sort((a, b) => (a[0] === "") - (b[0] === "") || b[1].length - a[1].length);

  return el("div", {},
    el("header.app-head", {}, appIcon(app, "giant"),
      el("div", {}, el("h1", { tabIndex: -1 }, app.name),
        el("p.app-facts", {}, app.category && el("a", { href: recordingsLink({ category: catalogSlug(catalog, app.category) }) }, app.category), el("span", {}, plural(app.recordings.length, "recording"))),
        app.about && el("p.lead", {}, app.about),
        el("div.actions", {}, app.recordings.length > 1 && el("a.button", { href: recordingsLink({ app: app.slug }) }, "Filter recordings")))),
    worthGrouping
      ? ordered.map(([flow, items]) => el("section", {}, el("h2", {}, flow ? catalog.names.flow.get(flow) : "Everything else", " ", countLabel(items.length)),
          recordingGrid(items, catalog.apps, { hideApp: true })))
      : el("section", {}, recordingGrid(recordings, catalog.apps, { hideApp: true })),
    app.guide && el("section.app-guide", {}, guidePanel({ path: app.guide, title: `${app.name} DESIGN.md` })));
}

const catalogSlug = (catalog, name) => [...catalog.names.category].find(([, n]) => n === name)?.[0] ?? "";

export const notFound = (title = "Page not found", body = "The address may be mistyped, or the page has moved.") =>
  el("div", {}, el("h1.visually-hidden", { tabIndex: -1 }, title), emptyState(title, body, el("a.button.is-primary", { href: "/" }, "Go to the library")));
