import { renderSafeMarkdown } from "./markdown.js";

const PAGE_SIZE = 24;
const APPS_PAGE_SIZE = 60;
const KIND_LABELS = {
  shots: "Shots",
  motion: "Motion",
  appsites: "App Sites",
  apps: "Apps",
};

const state = {
  meta: null,
  entries: [],
  byCode: new Map(),
  apps: [],
  tags: [],
  categories: [],
  kinds: [],
  filtered: [],
  visibleCount: PAGE_SIZE,
  appsVisibleCount: APPS_PAGE_SIZE,
  route: "/",
  layout: "grid",
  q: "",
  kind: "",
  app: "",
  category: "",
  selectedTags: new Set(),
  sort: "newest",
  activeCode: null,
  guideCache: new Map(),
  currentGuideRaw: "",
  lastOpener: null,
};

const $ = (id) => document.getElementById(id);

function safeEncodePath(relativePath) {
  return String(relativePath)
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
}

function isSafePath(path) {
  if (!path || typeof path !== "string") return false;
  if (path.startsWith("/") || path.includes("..") || path.includes("\\") || /^[a-z]+:/i.test(path)) {
    return false;
  }
  return true;
}

function rawGithubUrl(path, prefixLibrary = false) {
  if (!state.meta || !isSafePath(path)) return null;
  const full = prefixLibrary && !path.startsWith("library/") ? `library/${path}` : path;
  return `https://raw.githubusercontent.com/${state.meta.source_repo}/${state.meta.source_commit}/${safeEncodePath(full)}`;
}

function githubBlobUrl(path, prefixLibrary = false) {
  if (!state.meta || !isSafePath(path)) return null;
  const full = prefixLibrary && !path.startsWith("library/") ? `library/${path}` : path;
  return `https://github.com/${state.meta.source_repo}/blob/${state.meta.source_commit}/${safeEncodePath(full)}`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function initials(name) {
  const words = String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2);
  return words.map((w) => w[0]?.toUpperCase() || "").join("") || "?";
}

function normalizeRoute(pathname) {
  if (pathname === "/apps") return "/apps";
  if (pathname === "/api") return "/api";
  if (pathname === "/mcp") return "/mcp";
  if (pathname === "/about") return "/about";
  return "/";
}

function updateUrl(replace = false) {
  const params = new URLSearchParams();
  if (state.route === "/") {
    if (state.q) params.set("q", state.q);
    if (state.kind) params.set("kind", state.kind);
    if (state.app) params.set("app", state.app);
    if (state.category) params.set("category", state.category);
    if (state.selectedTags.size > 0) params.set("tag", [...state.selectedTags].join(","));
    if (state.sort !== "newest") params.set("sort", state.sort);
    if (state.activeCode) params.set("code", state.activeCode);
  }
  const qs = params.toString();
  const next = state.route + (qs ? `?${qs}` : "");
  if (replace) {
    history.replaceState(null, "", next);
  } else {
    history.pushState(null, "", next);
  }
}

function readUrlState() {
  state.route = normalizeRoute(location.pathname);
  const params = new URLSearchParams(location.search);
  state.q = params.get("q") || "";
  state.kind = params.get("kind") || "";
  state.app = params.get("app") || "";
  state.category = params.get("category") || "";
  state.sort = params.get("sort") || "newest";
  const tagParam = params.get("tag") || "";
  state.selectedTags = new Set(
    tagParam
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
  );
  state.activeCode = params.get("code") || null;
}

function setActiveRouteView() {
  const views = {
    "/": "view-browse",
    "/apps": "view-apps",
    "/api": "view-api",
    "/mcp": "view-mcp",
    "/about": "view-about",
  };
  for (const [route, id] of Object.entries(views)) {
    $(id).hidden = state.route !== route;
  }
  document.querySelectorAll("[data-nav]").forEach((el) => {
    const target = el.getAttribute("data-nav");
    if (el.classList.contains("nav-link") || el.classList.contains("mobile-nav-link")) {
      el.classList.toggle("is-active", target === state.route);
    }
  });
  const titles = {
    "/": "Cue Index — UI interaction index and DESIGN.md reader",
    "/apps": "Apps — Cue Index",
    "/api": "REST API — Cue Index",
    "/mcp": "Remote MCP Server — Cue Index",
    "/about": "About & Attribution — Cue Index",
  };
  document.title = titles[state.route] || titles["/"];
}

function navigate(route, { scroll = true } = {}) {
  state.route = normalizeRoute(route);
  if (state.route !== "/") {
    state.activeCode = null;
    closeDetailDialog(false);
  }
  closeMobileNav();
  setActiveRouteView();
  updateUrl(false);
  if (state.route === "/apps") renderAppsDirectory();
  if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
}

function closeMobileNav() {
  const nav = $("mobile-nav");
  const btn = $("menu-toggle");
  nav.hidden = true;
  btn.setAttribute("aria-expanded", "false");
}

function populateSelect(selectEl, defaultLabel, items) {
  const prev = selectEl.value;
  selectEl.textContent = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = defaultLabel;
  selectEl.appendChild(first);
  for (const item of items) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    selectEl.appendChild(opt);
  }
  selectEl.value = prev;
}

function syncFilterControls() {
  $("search-input").value = state.q;
  $("search-clear").hidden = !state.q;
  $("filter-app").value = state.app;
  $("m-filter-app").value = state.app;
  $("filter-category").value = state.category;
  $("m-filter-category").value = state.category;
  $("filter-sort").value = state.sort;
  $("m-filter-sort").value = state.sort;

  const tagCount = state.selectedTags.size;
  const tagDot = $("tag-filter-count");
  tagDot.textContent = String(tagCount);
  tagDot.hidden = tagCount === 0;
  $("m-tag-count").textContent = tagCount > 0 ? `(${tagCount})` : "";

  const mobileCount =
    (state.app ? 1 : 0) + (state.category ? 1 : 0) + tagCount + (state.sort !== "newest" ? 1 : 0);
  const mobileDot = $("mobile-filter-count");
  mobileDot.textContent = String(mobileCount);
  mobileDot.hidden = mobileCount === 0;

  document.querySelectorAll(".kind-tab").forEach((btn) => {
    const isActive = (btn.getAttribute("data-kind") || "") === state.kind;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  });

  $("view-grid-btn").classList.toggle("is-active", state.layout === "grid");
  $("view-grid-btn").setAttribute("aria-pressed", String(state.layout === "grid"));
  $("view-list-btn").classList.toggle("is-active", state.layout === "list");
  $("view-list-btn").setAttribute("aria-pressed", String(state.layout === "list"));
}

function applyFilters({ resetPagination = true } = {}) {
  const terms = state.q
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wantedApp = state.app.toLowerCase();
  const wantedCat = state.category.toLowerCase();
  const wantedTags = [...state.selectedTags].map((t) => t.toLowerCase());

  const matches = state.entries.filter((e) => {
    if (state.kind && e.k !== state.kind) return false;
    if (wantedApp && e.app.toLowerCase() !== wantedApp && e.as !== wantedApp) return false;
    if (wantedCat && (!e.c || e.c.toLowerCase() !== wantedCat)) return false;
    if (wantedTags.length > 0) {
      const entryTags = new Set(e.tags.map((t) => t.toLowerCase()));
      for (const t of wantedTags) {
        if (!entryTags.has(t)) return false;
      }
    }
    if (terms.length > 0) {
      for (const term of terms) {
        if (!e._hay.includes(term)) return false;
      }
    }
    return true;
  });

  matches.sort((a, b) => {
    if (state.sort === "duration") return (b.s || 0) - (a.s || 0);
    if (state.sort === "app") return a.app.localeCompare(b.app) || a.t.localeCompare(b.t);
    if (state.sort === "title") return a.t.localeCompare(b.t);
    return (b.dt || 0) - (a.dt || 0) || a.code.localeCompare(b.code);
  });

  state.filtered = matches;
  if (resetPagination) state.visibleCount = PAGE_SIZE;

  syncFilterControls();
  renderActiveChips();
  renderResults();
  updateUrl(true);
}

function renderActiveChips() {
  const container = $("active-filters");
  container.textContent = "";
  const chips = [];

  if (state.app) {
    chips.push({ label: `App: ${state.app}`, onRemove: () => { state.app = ""; applyFilters(); } });
  }
  if (state.category) {
    chips.push({ label: `Category: ${state.category}`, onRemove: () => { state.category = ""; applyFilters(); } });
  }
  for (const tag of state.selectedTags) {
    chips.push({
      label: `Tag: ${tag}`,
      onRemove: () => {
        state.selectedTags.delete(tag);
        applyFilters();
      },
    });
  }

  if (chips.length === 0) {
    container.hidden = true;
    return;
  }

  container.hidden = false;
  for (const chip of chips) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter-chip";
    btn.textContent = `${chip.label} ×`;
    btn.setAttribute("aria-label", `Remove filter ${chip.label}`);
    btn.addEventListener("click", chip.onRemove);
    container.appendChild(btn);
  }

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "clear-all-link";
  clearBtn.textContent = "Clear filters";
  clearBtn.addEventListener("click", resetFilters);
  container.appendChild(clearBtn);
}

function resetFilters() {
  state.q = "";
  state.kind = "";
  state.app = "";
  state.category = "";
  state.selectedTags.clear();
  state.sort = "newest";
  applyFilters();
}

function buildPlaceholder(entry) {
  const wrap = document.createElement("div");
  wrap.className = "card-placeholder";
  const mono = document.createElement("span");
  mono.className = "placeholder-monogram";
  mono.textContent = initials(entry.app);
  const label = document.createElement("span");
  label.className = "placeholder-label";
  label.textContent = entry.k === "apps" ? "App DESIGN.md guide" : entry.app;
  wrap.appendChild(mono);
  wrap.appendChild(label);
  return wrap;
}

function buildPosterImage(entry, className = "") {
  const url = rawGithubUrl(entry.p, true);
  if (!url) return null;
  const img = document.createElement("img");
  img.src = url;
  img.alt = `${entry.app}: ${entry.t}`;
  img.loading = "lazy";
  img.decoding = "async";
  if (className) img.className = className;
  img.addEventListener("error", () => {
    const parent = img.parentElement;
    if (parent && parent.classList.contains("card-media")) {
      img.replaceWith(buildPlaceholder(entry));
    } else if (parent) {
      img.remove();
      parent.textContent = initials(entry.app);
    }
  });
  return img;
}

function renderResults() {
  const container = $("results-container");
  const empty = $("browse-empty");
  const pagination = $("pagination-row");
  container.textContent = "";

  const total = state.filtered.length;
  const totalAll = state.entries.length;
  const shown = Math.min(state.visibleCount, total);

  $("result-summary").textContent =
    total === totalAll
      ? `${total.toLocaleString()} entries`
      : `${total.toLocaleString()} of ${totalAll.toLocaleString()} entries`;

  if (total === 0) {
    empty.hidden = false;
    pagination.hidden = true;
    container.className = "";
    return;
  }

  empty.hidden = true;
  const slice = state.filtered.slice(0, shown);

  if (state.layout === "list") {
    container.className = "results-list";
    for (const entry of slice) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "list-row";
      row.addEventListener("click", (ev) => openEntry(entry.code, ev.currentTarget));

      const thumb = document.createElement("div");
      thumb.className = "list-thumb";
      const img = buildPosterImage(entry);
      if (img) thumb.appendChild(img);
      else thumb.textContent = initials(entry.app);

      const main = document.createElement("div");
      main.className = "list-main";
      const title = document.createElement("div");
      title.className = "list-title";
      title.textContent = entry.t;
      const sub = document.createElement("div");
      sub.className = "list-sub";
      sub.textContent = [entry.app, KIND_LABELS[entry.k] || entry.k, entry.c].filter(Boolean).join(" · ");
      main.appendChild(title);
      main.appendChild(sub);

      const tagsWrap = document.createElement("div");
      tagsWrap.className = "list-tags";
      for (const tag of entry.tags.slice(0, 2)) {
        const chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.textContent = tag;
        tagsWrap.appendChild(chip);
      }

      const meta = document.createElement("div");
      meta.className = "list-meta";
      meta.textContent = entry.s ? formatDuration(entry.s) : "Guide";

      row.appendChild(thumb);
      row.appendChild(main);
      row.appendChild(tagsWrap);
      row.appendChild(meta);
      container.appendChild(row);
    }
  } else {
    container.className = "results-grid";
    for (const entry of slice) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "entry-card";
      card.addEventListener("click", (ev) => openEntry(entry.code, ev.currentTarget));

      const media = document.createElement("div");
      media.className = "card-media";
      const img = buildPosterImage(entry);
      if (img) media.appendChild(img);
      else media.appendChild(buildPlaceholder(entry));

      if (entry.s) {
        const pill = document.createElement("span");
        pill.className = "duration-pill";
        pill.textContent = formatDuration(entry.s);
        media.appendChild(pill);
      }

      const body = document.createElement("div");
      body.className = "card-body";

      const appLine = document.createElement("div");
      appLine.className = "card-app";
      const appName = document.createElement("span");
      appName.textContent = entry.app;
      const kindSpan = document.createElement("span");
      kindSpan.className = "card-kind";
      kindSpan.textContent = KIND_LABELS[entry.k] || entry.k;
      appLine.appendChild(appName);
      appLine.appendChild(kindSpan);

      const title = document.createElement("h3");
      title.className = "card-title";
      title.textContent = entry.t;

      body.appendChild(appLine);
      body.appendChild(title);

      if (entry.tags.length > 0) {
        const tags = document.createElement("div");
        tags.className = "card-tags";
        for (const tag of entry.tags.slice(0, 2)) {
          const chip = document.createElement("span");
          chip.className = "tag-chip";
          chip.textContent = tag;
          tags.appendChild(chip);
        }
        body.appendChild(tags);
      }

      card.appendChild(media);
      card.appendChild(body);
      container.appendChild(card);
    }
  }

  const remaining = total - shown;
  if (remaining > 0) {
    pagination.hidden = false;
    const nextBatch = Math.min(PAGE_SIZE, remaining);
    $("load-more-btn").textContent = `Show ${nextBatch} more`;
    $("pagination-meta").textContent = `Showing ${shown.toLocaleString()} of ${total.toLocaleString()}`;
  } else {
    pagination.hidden = true;
  }
}

function renderTagPicker() {
  const q = $("tag-search-input").value.toLowerCase().trim();
  const container = $("tag-options");
  container.textContent = "";

  const matches = q
    ? state.tags.filter((t) => t.name.toLowerCase().includes(q))
    : state.tags.slice(0, 120);

  for (const tag of matches) {
    const btn = document.createElement("button");
    btn.type = "button";
    const selected = state.selectedTags.has(tag.name);
    btn.className = `tag-option${selected ? " is-selected" : ""}`;
    btn.setAttribute("aria-pressed", String(selected));
    btn.appendChild(document.createTextNode(tag.name));
    const count = document.createElement("span");
    count.textContent = String(tag.count);
    btn.appendChild(count);
    btn.addEventListener("click", () => {
      if (state.selectedTags.has(tag.name)) state.selectedTags.delete(tag.name);
      else state.selectedTags.add(tag.name);
      renderTagPicker();
      applyFilters();
    });
    container.appendChild(btn);
  }
}

function renderAppsDirectory() {
  const q = $("apps-search").value.toLowerCase().trim();
  const cat = $("apps-category").value.toLowerCase().trim();
  const grid = $("apps-grid");
  grid.textContent = "";

  const filtered = state.apps.filter((a) => {
    if (q && !a.name.toLowerCase().includes(q)) return false;
    if (cat && !a.categories.some((c) => c.toLowerCase() === cat)) return false;
    return true;
  });

  $("apps-count").textContent = `${filtered.length.toLocaleString()} apps`;

  const shown = Math.min(state.appsVisibleCount, filtered.length);
  for (const app of filtered.slice(0, shown)) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "app-card";
    const name = document.createElement("div");
    name.className = "app-card-name";
    name.textContent = app.name;
    const meta = document.createElement("div");
    meta.className = "app-card-meta";
    meta.textContent = `${app.entry_count} ${app.entry_count === 1 ? "entry" : "entries"} · ${app.video_count} ${app.video_count === 1 ? "video" : "videos"}`;
    card.appendChild(name);
    card.appendChild(meta);
    if (app.categories.length > 0) {
      const catLine = document.createElement("div");
      catLine.className = "app-card-cat";
      catLine.textContent = app.categories.slice(0, 2).join(", ");
      card.appendChild(catLine);
    }
    card.addEventListener("click", () => {
      state.app = app.name;
      state.q = "";
      state.kind = "";
      state.category = "";
      state.selectedTags.clear();
      navigate("/");
      applyFilters();
    });
    grid.appendChild(card);
  }

  const pag = $("apps-pagination");
  const rem = filtered.length - shown;
  if (rem > 0) {
    pag.hidden = false;
    $("apps-more-btn").textContent = `Show ${Math.min(APPS_PAGE_SIZE, rem)} more apps`;
  } else {
    pag.hidden = true;
  }
}

function setDetailTab(tabName) {
  document.querySelectorAll("[data-detail-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-detail-tab") === tabName;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  $("tab-guide").hidden = tabName !== "guide";
  $("tab-details").hidden = tabName !== "details";
  $("tab-api").hidden = tabName !== "api";
}

function openEntry(code, opener = null) {
  const entry = state.byCode.get(code);
  if (!entry) return;
  if (opener) state.lastOpener = opener;
  state.activeCode = code;
  state.currentGuideRaw = "";

  $("detail-app-label").textContent = entry.app;
  $("detail-title").textContent = entry.t;
  $("detail-description").textContent = entry.d || "No description provided.";

  // Tags
  const tagsEl = $("detail-tags");
  tagsEl.textContent = "";
  for (const tag of entry.tags) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-chip";
    chip.style.border = "none";
    chip.style.cursor = "pointer";
    chip.textContent = tag;
    chip.addEventListener("click", () => {
      state.selectedTags.add(tag);
      closeDetailDialog(true);
      applyFilters();
    });
    tagsEl.appendChild(chip);
  }

  // Video stage
  const video = $("detail-video");
  const fallback = $("media-fallback");
  const controlsRow = $("media-controls-row");
  const videoUrl = rawGithubUrl(entry.v, true);
  const posterUrl = rawGithubUrl(entry.p, true);
  const ghVideoUrl = githubBlobUrl(entry.v, true) || githubBlobUrl(entry.g, false) || `https://github.com/${state.meta.source_repo}`;

  video.pause();
  video.textContent = "";
  video.removeAttribute("src");
  video.poster = posterUrl || "";

  if (videoUrl) {
    fallback.hidden = true;
    controlsRow.hidden = false;
    video.hidden = false;
    const source = document.createElement("source");
    source.src = videoUrl;
    source.type = "video/mp4";
    video.appendChild(source);
    video.playbackRate = 1;
    video.loop = $("detail-loop-toggle").checked;
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-speed") === "1");
    });
    video.onerror = () => {
      fallback.hidden = false;
      video.hidden = true;
      $("media-fallback-text").textContent =
        "The video could not be streamed from GitHub right now. Open it directly on GitHub.";
      $("media-fallback-link").href = ghVideoUrl;
    };
    source.onerror = video.onerror;
    video.load();
    $("detail-github-video").href = ghVideoUrl;
    $("detail-media-meta").textContent = [
      entry.w && entry.h ? `${entry.w} × ${entry.h}` : null,
      entry.s ? formatDuration(entry.s) : null,
      "Served directly from GitHub",
    ]
      .filter(Boolean)
      .join(" · ");
  } else {
    video.hidden = true;
    controlsRow.hidden = true;
    fallback.hidden = false;
    $("media-fallback-text").textContent =
      "This is an app-level DESIGN.md guide with no attached video recording.";
    $("media-fallback-link").href = ghVideoUrl;
    $("detail-media-meta").textContent = "Text guide · Linked from GitHub";
  }

  // Guide links & fetch
  const ghGuide = githubBlobUrl(entry.g, false) || `https://github.com/${state.meta.source_repo}`;
  $("open-guide-github").href = ghGuide;
  $("guide-status").textContent = "";
  setDetailTab("guide");
  loadGuideForEntry(entry);

  // Details tab
  const dl = $("detail-dl");
  dl.textContent = "";
  const rows = [
    ["Reference code", entry.code],
    ["App", entry.app],
    ["Kind", KIND_LABELS[entry.k] || entry.k],
    ["Category", entry.c || "Uncategorized"],
    ["Resolution", entry.w && entry.h ? `${entry.w} × ${entry.h}` : "—"],
    ["Duration", entry.s ? formatDuration(entry.s) : "—"],
    ["Source commit", state.meta.source_commit.slice(0, 10)],
  ];
  for (const [label, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  // Related entries (same app first)
  const related = state.entries
    .filter((e) => e.code !== entry.code && (e.as === entry.as || e.tags.some((t) => entry.tags.includes(t))))
    .sort((a, b) => (b.as === entry.as ? 1 : 0) - (a.as === entry.as ? 1 : 0))
    .slice(0, 3);
  const relSection = $("related-section");
  const relGrid = $("related-grid");
  relGrid.textContent = "";
  if (related.length > 0) {
    relSection.hidden = false;
    for (const r of related) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "related-card";
      const img = buildPosterImage(r);
      if (img) btn.appendChild(img);
      const sp = document.createElement("span");
      sp.textContent = r.t;
      btn.appendChild(sp);
      btn.addEventListener("click", () => openEntry(r.code));
      relGrid.appendChild(btn);
    }
  } else {
    relSection.hidden = true;
  }

  // API / MCP snippets
  $("entry-api-snippet").textContent =
    `curl "https://api.design.aarav.wtf/v1/entries/${entry.code}"\n` +
    `curl "https://api.design.aarav.wtf/v1/entries/${entry.code}/guide?format=markdown"`;
  $("entry-mcp-snippet").textContent = JSON.stringify(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "get_design_guide",
        arguments: { reference_code: entry.code },
      },
    },
    null,
    2
  );

  // Prev / Next state
  const idx = state.filtered.findIndex((e) => e.code === entry.code);
  $("detail-prev-btn").disabled = idx <= 0;
  $("detail-next-btn").disabled = idx === -1 || idx >= state.filtered.length - 1;

  const dialog = $("detail-dialog");
  if (!dialog.open) dialog.showModal();
  updateUrl(true);
}

function closeDetailDialog(updateLocation = true) {
  const dialog = $("detail-dialog");
  const video = $("detail-video");
  video.pause();
  video.textContent = "";
  video.removeAttribute("src");
  if (dialog.open) dialog.close();
  state.activeCode = null;
  if (updateLocation) updateUrl(true);
  if (state.lastOpener && typeof state.lastOpener.focus === "function") {
    state.lastOpener.focus();
    state.lastOpener = null;
  }
}

async function loadGuideForEntry(entry) {
  const target = $("guide-rendered");
  const status = $("guide-status");
  if (state.guideCache.has(entry.code)) {
    const md = state.guideCache.get(entry.code);
    state.currentGuideRaw = md;
    renderSafeMarkdown(target, md, {
      repo: state.meta.source_repo,
      commit: state.meta.source_commit,
      guidePath: entry.g,
    });
    return;
  }

  target.textContent = "";
  const loadingP = document.createElement("p");
  loadingP.textContent = "Loading DESIGN.md from GitHub...";
  target.appendChild(loadingP);

  let markdown = null;

  // Prefer same-origin cached Worker proxy when available.
  try {
    const apiRes = await fetch(`/api/v1/entries/${encodeURIComponent(entry.code)}/guide`);
    if (apiRes.ok) {
      const json = await apiRes.json();
      if (typeof json.markdown === "string") markdown = json.markdown;
    }
  } catch {
    // Fall back to direct GitHub raw URL below.
  }

  if (markdown === null) {
    const rawUrl = rawGithubUrl(entry.g, false);
    if (rawUrl) {
      try {
        const ghRes = await fetch(rawUrl);
        if (ghRes.ok) markdown = await ghRes.text();
      } catch {
        markdown = null;
      }
    }
  }

  if (state.activeCode !== entry.code) return;

  if (markdown === null) {
    target.textContent = "";
    const errP = document.createElement("p");
    errP.textContent = "Could not load DESIGN.md right now. Use 'View on GitHub' to read it directly.";
    target.appendChild(errP);
    status.textContent = "Guide unavailable";
    return;
  }

  state.guideCache.set(entry.code, markdown);
  state.currentGuideRaw = markdown;
  renderSafeMarkdown(target, markdown, {
    repo: state.meta.source_repo,
    commit: state.meta.source_commit,
    guidePath: entry.g,
  });
}

async function copyText(text, statusEl, defaultLabel = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    if (statusEl) {
      const prev = statusEl.textContent;
      statusEl.textContent = defaultLabel;
      setTimeout(() => {
        if (statusEl.textContent === defaultLabel) statusEl.textContent = prev;
      }, 1800);
    }
  } catch {
    if (statusEl) statusEl.textContent = "Copy blocked — select text manually";
  }
}

async function loadIndexData() {
  $("browse-error").hidden = true;
  try {
    const [indexRes, facetsRes] = await Promise.all([
      fetch("/data/index.json"),
      fetch("/data/facets.json"),
    ]);
    if (!indexRes.ok || !facetsRes.ok) {
      throw new Error(`HTTP ${indexRes.status}/${facetsRes.status}`);
    }
    const indexJson = await indexRes.json();
    const facetsJson = await facetsRes.json();

    state.meta = indexJson.meta;
    state.apps = facetsJson.apps || [];
    state.tags = facetsJson.tags || [];
    state.categories = facetsJson.categories || [];
    state.kinds = facetsJson.kinds || [];

    state.entries = (indexJson.entries || []).map((e) => ({
      ...e,
      _hay: [e.code, e.t, e.app, e.c || "", (e.tags || []).join(" "), e.d || ""].join(" ").toLowerCase(),
    }));
    state.byCode = new Map(state.entries.map((e) => [e.code, e]));

    const counts = state.meta.counts;
    $("intro-counts").textContent =
      `${counts.entries.toLocaleString()} entries · ${counts.apps.toLocaleString()} apps · ${counts.videos.toLocaleString()} videos`;

    $("sync-meta-line").textContent =
      `Synced from ${state.meta.source_repo} commit ${state.meta.source_commit.slice(0, 10)} on ${state.meta.synced_at.slice(0, 10)}.`;

    const appItems = state.apps.map((a) => ({ value: a.name, label: `${a.name} (${a.entry_count})` }));
    const catItems = state.categories.map((c) => ({ value: c.name, label: `${c.name} (${c.count})` }));
    populateSelect($("filter-app"), "All apps", appItems);
    populateSelect($("m-filter-app"), "All apps", appItems);
    populateSelect($("filter-category"), "All categories", catItems);
    populateSelect($("m-filter-category"), "All categories", catItems);
    populateSelect($("apps-category"), "All categories", catItems);

    const kindMap = new Map(state.kinds.map((k) => [k.name, k.count]));
    document.querySelectorAll(".kind-tab").forEach((btn) => {
      const k = btn.getAttribute("data-kind") || "";
      const label = k ? KIND_LABELS[k] || k : "All";
      const count = k ? kindMap.get(k) || 0 : counts.entries;
      btn.textContent = `${label} (${count.toLocaleString()})`;
    });

    applyFilters();
    renderTagPicker();
    if (state.route === "/apps") renderAppsDirectory();
    if (state.activeCode && state.byCode.has(state.activeCode)) {
      openEntry(state.activeCode);
    }
  } catch (err) {
    $("browse-error").hidden = false;
    $("browse-error-msg").textContent =
      err instanceof Error ? `Error: ${err.message}. Retry loading the index.` : "Retry loading the index.";
    $("intro-counts").textContent = "Index unavailable";
  }
}

function wireEvents() {
  // SPA navigation
  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("a[data-nav]");
    if (!link) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    const target = link.getAttribute("data-nav");
    navigate(target);
  });

  window.addEventListener("popstate", () => {
    readUrlState();
    setActiveRouteView();
    if (state.route === "/") {
      applyFilters();
      if (state.activeCode) openEntry(state.activeCode);
      else closeDetailDialog(false);
    } else if (state.route === "/apps") {
      renderAppsDirectory();
    }
  });

  // Mobile nav
  $("menu-toggle").addEventListener("click", () => {
    const nav = $("mobile-nav");
    const willOpen = nav.hidden;
    nav.hidden = !willOpen;
    $("menu-toggle").setAttribute("aria-expanded", String(willOpen));
  });

  // Search with light debounce
  let searchTimer = null;
  $("search-input").addEventListener("input", (ev) => {
    state.q = ev.target.value;
    $("search-clear").hidden = !state.q;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applyFilters(), 80);
  });
  $("search-clear").addEventListener("click", () => {
    state.q = "";
    $("search-input").value = "";
    $("search-input").focus();
    applyFilters();
  });

  // Desktop & mobile filter selects
  const bindFilter = (id, key) => {
    $(id).addEventListener("change", (ev) => {
      state[key] = ev.target.value;
      applyFilters();
    });
  };
  bindFilter("filter-app", "app");
  bindFilter("m-filter-app", "app");
  bindFilter("filter-category", "category");
  bindFilter("m-filter-category", "category");
  bindFilter("filter-sort", "sort");
  bindFilter("m-filter-sort", "sort");

  // Kind tabs
  $("kind-tabs").addEventListener("click", (ev) => {
    const btn = ev.target.closest(".kind-tab");
    if (!btn) return;
    state.kind = btn.getAttribute("data-kind") || "";
    applyFilters();
  });

  // View toggle
  $("view-grid-btn").addEventListener("click", () => {
    state.layout = "grid";
    syncFilterControls();
    renderResults();
  });
  $("view-list-btn").addEventListener("click", () => {
    state.layout = "list";
    syncFilterControls();
    renderResults();
  });

  // Dialog openers/closers
  $("open-tags-btn").addEventListener("click", () => {
    renderTagPicker();
    $("tags-dialog").showModal();
  });
  $("m-open-tags-btn").addEventListener("click", () => {
    $("mobile-filter-dialog").close();
    renderTagPicker();
    $("tags-dialog").showModal();
  });
  $("mobile-filter-btn").addEventListener("click", () => {
    syncFilterControls();
    $("mobile-filter-dialog").showModal();
  });
  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $(btn.getAttribute("data-close-dialog")).close();
    });
  });

  $("tag-search-input").addEventListener("input", renderTagPicker);
  $("clear-tags-btn").addEventListener("click", () => {
    state.selectedTags.clear();
    renderTagPicker();
    applyFilters();
  });
  $("m-clear-all-btn").addEventListener("click", resetFilters);
  $("empty-reset-btn").addEventListener("click", resetFilters);
  $("retry-load-btn").addEventListener("click", loadIndexData);

  // Pagination
  $("load-more-btn").addEventListener("click", () => {
    state.visibleCount += PAGE_SIZE;
    renderResults();
  });

  // Apps view
  $("apps-search").addEventListener("input", () => {
    state.appsVisibleCount = APPS_PAGE_SIZE;
    renderAppsDirectory();
  });
  $("apps-category").addEventListener("change", () => {
    state.appsVisibleCount = APPS_PAGE_SIZE;
    renderAppsDirectory();
  });
  $("apps-more-btn").addEventListener("click", () => {
    state.appsVisibleCount += APPS_PAGE_SIZE;
    renderAppsDirectory();
  });

  // Detail modal
  $("detail-close-btn").addEventListener("click", () => closeDetailDialog(true));
  $("detail-dialog").addEventListener("cancel", (ev) => {
    ev.preventDefault();
    closeDetailDialog(true);
  });
  $("detail-dialog").addEventListener("click", (ev) => {
    if (ev.target === $("detail-dialog")) closeDetailDialog(true);
  });

  const stepEntry = (delta) => {
    const idx = state.filtered.findIndex((e) => e.code === state.activeCode);
    const next = state.filtered[idx + delta];
    if (next) openEntry(next.code);
  };
  $("detail-prev-btn").addEventListener("click", () => stepEntry(-1));
  $("detail-next-btn").addEventListener("click", () => stepEntry(1));

  document.querySelectorAll("[data-detail-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setDetailTab(btn.getAttribute("data-detail-tab")));
  });

  document.querySelectorAll(".speed-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rate = Number(btn.getAttribute("data-speed")) || 1;
      $("detail-video").playbackRate = rate;
      document.querySelectorAll(".speed-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  $("detail-loop-toggle").addEventListener("change", (ev) => {
    $("detail-video").loop = Boolean(ev.target.checked);
  });

  $("copy-guide-btn").addEventListener("click", () => {
    if (!state.currentGuideRaw || !state.activeCode) return;
    const entry = state.byCode.get(state.activeCode);
    const creditHeader =
      `<!-- Source: Open UI (https://openui.lol/) · Repo: https://github.com/${state.meta.source_repo} · Code: ${entry.code} -->\n\n`;
    copyText(creditHeader + state.currentGuideRaw, $("guide-status"), "DESIGN.md copied");
  });

  $("copy-entry-api-btn").addEventListener("click", (ev) => {
    copyText($("entry-api-snippet").textContent, ev.currentTarget, "Copied");
  });
  $("copy-entry-mcp-btn").addEventListener("click", (ev) => {
    copyText($("entry-mcp-snippet").textContent, ev.currentTarget, "Copied");
  });

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = $(btn.getAttribute("data-copy-target"));
      if (target) copyText(target.textContent, btn, "Copied");
    });
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (ev) => {
    const tag = document.activeElement?.tagName;
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (ev.key === "/" && !inInput && !$("detail-dialog").open && state.route === "/") {
      ev.preventDefault();
      $("search-input").focus();
    } else if ($("detail-dialog").open && !inInput) {
      if (ev.key === "ArrowLeft") stepEntry(-1);
      if (ev.key === "ArrowRight") stepEntry(1);
    }
  });
}

readUrlState();
setActiveRouteView();
wireEvents();
loadIndexData();
