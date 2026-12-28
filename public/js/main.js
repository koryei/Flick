/** Starts the site: loads the library, matches the address to a page, and handles moving around. */
import { accountPage, SIGNING_IN } from "./account.js";
import { createCatalog } from "./catalog.js";
import { hideDetail, showDetail, wireDetail } from "./detail.js";
import { aboutPage } from "./about.js";
import { connectPage } from "./connect.js";
import { el } from "./dom.js";
import { dotName } from "./dots.js";
import { forgetTiles, setSource } from "./media.js";
import { isCalm, move, slidePill } from "./motion.js";
import { appPage, appsPage, categoriesPage, elementsPage, flowsPage, loadingPage, notFound } from "./pages.js";
import { pageHead } from "./parts.js";
import { loadingHome, recordingsPage } from "./recordings.js";

const SITE = "Flick";
const main = document.getElementById("main");
const searchBox = document.getElementById("search");

const PAGES = {
  "/": { title: "World-class design for your next app", view: recordingsPage, needsCatalog: true },
  "/apps": { title: "Apps", view: appsPage, needsCatalog: true },
  "/categories": { title: "Categories", view: categoriesPage, needsCatalog: true },
  "/flows": { title: "Flows", view: flowsPage, needsCatalog: true },
  "/elements": { title: "Elements", view: elementsPage, needsCatalog: true },
  "/connect": { title: "Connect", view: connectPage },
  "/about": { title: "About", view: aboutPage },
  "/account": { title: "Account", view: accountPage },
};

let catalog = null;
let catalogArrived;
/** Pages that open before the library has loaded use this to add their pictures when it does. */
const whenCatalog = new Promise((resolve) => { catalogArrived = resolve; });
let sequence = null;
let shownPage = null;

function matchPage(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const slug = path.match(/^\/apps\/([^/]+)$/)?.[1];
  if (slug) return { title: catalog?.apps.get(slug)?.name ?? "App", view: appPage, needsCatalog: true, slug, path };
  return { ...(PAGES[path] ?? { title: "Page not found", view: () => notFound() }), path };
}

const pageKey = (url) => {
  const params = new URLSearchParams(url.search);
  params.delete("code");
  return `${url.pathname}?${params}`;
};

const saveState = (patch) => history.replaceState({ ...history.state, ...patch }, "");

function setParams(patch, { replace = false } = {}) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(patch)) value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
  // Commas separate several choices in one group; keep them readable in shared links.
  navigate(url.pathname + url.search.replaceAll("%2C", ","), { replace, stay: true });
}

/**
 * Goes to an address. `from` is the clicked point, which the new page spreads out from.
 * Without one (keyboard, search) it fades. `step` says which way someone is moving through recordings.
 */
export function navigate(href, { replace = false, stay = false, from = null, step } = {}) {
  const url = new URL(href, location.href);
  const samePage = pageKey(url) === shownPage;
  if (!replace) saveState({ y: scrollY });
  history[replace ? "replaceState" : "pushState"](samePage ? { ...history.state, internal: !replace || history.state?.internal } : { internal: true }, "", url);
  const show = () => {
    render({ stay, step });
    if (!samePage && !url.hash) scrollTo(0, 0);
    if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: samePage && !isCalm() ? "smooth" : "auto" });
  };
  // Filters update in place, and recordings have their own movement (detail.js).
  if (samePage || stay) show();
  else move(from ? "page" : "fade", show, { from });
}

function drawPage(page, { stay }) {
  const focusKey = document.activeElement?.dataset?.focus;
  const scrollers = [".rail .filters", "#filter-sheet-body"].map((s) => [s, document.querySelector(s)?.scrollTop ?? 0]);
  const context = { catalog, whenCatalog, slug: page.slug, params: new URLSearchParams(location.search), setParams, setSequence: (codes) => { sequence = codes; }, history: { visible: history.state?.visible, save: saveState } };
  sequence = null;
  forgetTiles();
  main.replaceChildren(page.view(context));
  main.classList.toggle("is-updated", stay && document.activeElement !== searchBox);
  if (stay) {
    for (const [selector, top] of scrollers) { const node = document.querySelector(selector); if (node) node.scrollTop = top; }
    if (focusKey) document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  } else {
    document.getElementById("filter-sheet").close();
    if (shownPage !== null && document.activeElement !== searchBox) main.querySelector("h1")?.focus({ preventScroll: true });
  }
}

function render({ stay = false, step } = {}) {
  const page = matchPage(location.pathname);
  const params = new URLSearchParams(location.search);
  if (page.needsCatalog && !catalog) return;
  const key = pageKey(location);
  if (key !== shownPage) {
    drawPage(page, { stay });
    shownPage = key;
    if (document.activeElement !== searchBox) searchBox.value = page.path === "/" ? params.get("q") ?? "" : "";
    markCurrent(page);
  }
  const recording = catalog?.byCode.get(params.get("code"));
  if (recording) showDetail(recording, { catalog, sequence: sequence ?? codesOnPage(), step, go: (code, way) => { const url = new URL(location.href); url.searchParams.set("code", code); navigate(url.href, { replace: true, step: way }); }, close: closeDetail });
  else hideDetail();
  document.title = `${recording?.title ?? page.title} · ${SITE}`;
}

function markCurrent(page) {
  const links = [...document.querySelectorAll(".site-nav a, .site-links a")];
  const last = links.find((link) => link.hasAttribute("aria-current"));
  for (const link of links) {
    const target = link.getAttribute("href");
    const current = page.path === target || (target === "/apps" && page.slug);
    current ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
    if (current) slidePill(last, link);
  }
}

const codesOnPage = () => [...new Set([...main.querySelectorAll("[data-open]")].map((node) => node.dataset.open))];

function closeDetail() {
  if (history.state?.internal && history.state?.openedHere) return history.back();
  const url = new URL(location.href);
  url.searchParams.delete("code");
  navigate(url.href, { replace: true });
}

/** Links shared by the API and by older addresses still open the right thing. */
function resolveOldLinks() {
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const profile = catalog?.profileByCode.get(code);
  const appName = url.pathname === "/" && url.searchParams.get("app");
  const app = profile ?? (appName && [...(catalog?.apps.values() ?? [])].find((a) => a.name === appName && a.slug !== appName));
  if (app) history.replaceState(history.state, "", `/apps/${app.slug}`);

  let returning = false;
  try { returning = sessionStorage.getItem(SIGNING_IN) === "1"; sessionStorage.removeItem(SIGNING_IN); } catch { /* Private browsing: stay on the home page. */ }
  if (url.pathname === "/" && (returning || url.searchParams.has("auth_error"))) history.replaceState(null, "", `/account${url.search}`);
}

function wirePage() {
  history.scrollRestoration = "manual";
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname.startsWith("/auth/") || url.pathname.endsWith(".json")) return;
    event.preventDefault();
    // The skip link moves the keyboard past the header. It is not a new page, so the address stays as it is:
    // a leftover "#main" would make every later filter change jump back to the top of the content.
    if (link.classList.contains("skip-link")) {
      main.focus({ preventScroll: true });
      return main.scrollIntoView();
    }
    const code = link.dataset.open;
    if (code && document.getElementById("detail").open) return navigate(url.href, { replace: true });
    // A keyboard "click" has no position, and people who use one move often, so it gets the short fade.
    navigate(url.href, { from: event.detail ? { x: event.clientX, y: event.clientY } : null });
    if (code) saveState({ openedHere: true });
  });
  addEventListener("popstate", (event) => {
    if (pageKey(location) === shownPage) return render();
    const show = () => { render(); scrollTo(0, history.state?.y ?? 0); };
    // Some phones already animate the back swipe themselves.
    event.hasUAVisualTransition ? show() : move("fade", show);
  });
  // iPhones only show the pressed state of a control when the page listens for touches.
  document.addEventListener("touchstart", () => {}, { passive: true });
  let idle;
  addEventListener("scroll", () => { clearTimeout(idle); idle = setTimeout(() => saveState({ y: scrollY }), 200); }, { passive: true });

  let typing;
  const search = () => {
    const q = searchBox.value.trim();
    if (location.pathname === "/") setParams({ q }, { replace: true });
    else if (q) navigate(`/?${new URLSearchParams({ q })}`);
  };
  searchBox.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(search, 120); });
  searchBox.form.addEventListener("submit", (event) => { event.preventDefault(); clearTimeout(typing); search(); searchBox.blur(); });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.target.matches("input, select, textarea") || document.querySelector("dialog[open]")) return;
    event.preventDefault();
    searchBox.focus();
    searchBox.select();
  });

  const sheet = document.getElementById("filter-sheet");
  sheet.addEventListener("click", (event) => { if (event.target === sheet) sheet.close(); });
  document.getElementById("filter-sheet-done").addEventListener("click", () => { sheet.close(); scrollTo(0, 0); });
  wireDetail(closeDetail);
}

async function fetchJson(path, optional = false) {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}`);
    return await response.json();
  } catch (error) {
    if (optional) return {};
    throw error;
  }
}

async function start() {
  try {
    const [index, facets, hints, taxonomy] = await Promise.all([fetchJson("/data/index.json"), fetchJson("/data/facets.json", true), fetchJson("/media-hints.json", true), fetchJson("/data/taxonomy.json", true)]);
    setSource(index.meta);
    catalog = createCatalog(index, facets, hints, taxonomy);
    resolveOldLinks();
    catalogArrived(catalog);
    const show = () => {
      render();
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
      else scrollTo(0, history.state?.y ?? 0);
    };
    // A page that needed the library fades in over its loading view. Others are already up.
    pageKey(location) === shownPage ? render() : move("fade", show);
  } catch (error) {
    console.error(error);
    main.replaceChildren(pageHead({ colour: "butter", scene: "lost", title: "The library didn’t load", lead: "Check your connection, then try again." },
      el("div.opening-links", {}, el("button.button.is-dark", { type: "button", onclick: () => location.reload() }, "Load again"))));
  }
}

wirePage();
// The catalogue used to live at /recordings.
if (location.pathname === "/recordings") history.replaceState(history.state, "", `/${location.search}`);
document.getElementById("dot-name").append(dotName());
const first = matchPage(location.pathname);
if (!first.needsCatalog) render();
else {
  const isHome = !new URLSearchParams(location.search).size || new URLSearchParams(location.search).has("code");
  markCurrent(first);
  main.replaceChildren(first.path === "/" ? loadingHome(isHome) : loadingPage(first.path.slice(1)));
}
start();
