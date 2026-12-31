/** Account page: GitHub sign-in, connected apps, API keys, daily usage and request history. */
import { copyButton, el, icon, number } from "./dom.js";
import { dotMeter } from "./dots.js";
import { move } from "./motion.js";
import { pageHead } from "./parts.js";
import { sceneArt } from "./scenes.js";

export const SIGNING_IN = "signing-in";
const REQUEST_LIMIT = 200;
const MESSAGES = {
  cancelled: "Sign-in was cancelled. Nothing changed.",
  github: "Sign-in didn’t work. Try again.",
};
const day = (value) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function call(path, method = "GET") {
  const response = await fetch(path, { method, headers: { Accept: "application/json" }, credentials: "same-origin" });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new ApiError(body ? response.status : 0, body?.message ?? "No answer. Try again in a minute.");
  return body;
}

const notice = (text, kind = "error") => el(`p.notice.is-${kind}`, { role: kind === "error" ? "alert" : "status" }, text);

function signedOut(message) {
  return pageHead({ colour: "butter", scene: "account", title: "Sign in to use Flick with AI", lead: "Free. 500 requests a day. You can browse without signing in." },
    message && notice(message),
    el("div.opening-links", {}, signInButton()),
    el("p.opening-note", {}, "GitHub shares your public profile. Your private code stays private."));
}

/** GitHub takes a moment to answer, so the button says what it is waiting for. */
function signInButton() {
  const label = el("span", {}, "Sign in with GitHub");
  const button = el("a.button.is-dark", { href: "/auth/github/login", onclick: () => {
    try { sessionStorage.setItem(SIGNING_IN, "1"); } catch { /* Only used to return here after sign-in. */ }
    waiting(true);
  } }, label);
  const waiting = (on) => {
    button.classList.toggle("is-waiting", on);
    label.textContent = on ? "Opening GitHub" : "Sign in with GitHub";
  };
  // Coming back with the browser's back button shows the page as it was left, so put the label back.
  addEventListener("pageshow", (event) => { if (event.persisted) waiting(false); }, { once: true });
  return button;
}

function usagePanel(usage, act) {
  const { used, limit, bonusUntil, canRequestMore } = usage;
  const DOTS = 100;
  const share = Math.min(used / limit, 1);
  const now = new Date();
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const resetTime = reset.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  let extra;
  if (bonusUntil) extra = el("p.quiet", {}, `Your limit is ${number(limit)} a day until ${day(bonusUntil)}.`);
  else if (canRequestMore) {
    extra = el("div.request-more", {},
      el("p", {}, "Need more? Get 1,000 a day for 7 days, once a month."),
      el("button.button", { type: "button", onclick: (e) => act(e.target, () => call("/api/me/bonus", "POST")) }, "Get more"));
  } else extra = el("p.quiet", {}, `Used this month. Ask again on ${day(nextMonth)}.`);

  return el("section.panel.usage", {}, el("h2", {}, "Today’s requests"),
    el("p.usage-number", {}, el("strong", {}, number(used)), ` of ${number(limit)} used`),
    el("div", { role: "progressbar", "aria-label": "Requests used today", "aria-valuemin": 0, "aria-valuemax": limit, "aria-valuenow": Math.min(used, limit) }, dotMeter(DOTS, used > 0 ? Math.max(Math.round(share * DOTS), 1) : 0)),
    el("p.quiet", {}, used >= limit ? `None left today. Resets at ${resetTime} your time.` : `Resets at ${resetTime} your time.`),
    extra);
}

function keyRow(key, act) {
  const row = el("li.key");
  const created = `Created ${day(key.createdAt)}`;
  const rest = () => row.replaceChildren(
    el("span", {}, el("span.code", {}, `${key.prefix}…${key.last4}`), el("span.quiet", {}, created)),
    el("button.button", { type: "button", onclick: ask, "aria-label": `Delete key ending ${key.last4}` }, "Delete"));
  const ask = () => {
    const keep = el("button.button", { type: "button", onclick: () => { rest(); row.querySelector("button").focus(); } }, "Keep key");
    row.replaceChildren(el("span", {}, el("span.code", {}, `…${key.last4}`), el("span.quiet", {}, "Apps using this key will stop working.")),
      el("span.actions", {}, keep, el("button.button.is-danger", { type: "button", onclick: (e) => act(e.target, () => call(`/api/me/keys/${encodeURIComponent(key.id)}`, "DELETE")) }, "Delete key")));
    keep.focus();
  };
  rest();
  return row;
}

/** An AI tool that signed in through the browser. Disconnect stops it at once. */
function connectionRow(app, act) {
  const row = el("li.key");
  const rest = () => row.replaceChildren(
    el("span", {}, el("span", {}, app.name), el("span.quiet", {}, `Connected ${day(app.connectedAt)} · returns to ${app.returnHost}`)),
    el("button.button", { type: "button", onclick: ask, "aria-label": `Disconnect ${app.name}, connected ${day(app.connectedAt)}` }, "Disconnect"));
  const ask = () => {
    const keep = el("button.button", { type: "button", onclick: () => { rest(); row.querySelector("button").focus(); } }, "Keep it");
    row.replaceChildren(el("span", {}, el("span", {}, app.name), el("span.quiet", {}, "It will have to sign in again.")),
      el("span.actions", {}, keep, el("button.button.is-danger", { type: "button", onclick: (e) => act(e.target, () => call(`/api/me/connections/${encodeURIComponent(app.id)}`, "DELETE")) }, "Disconnect")));
    keep.focus();
  };
  rest();
  return row;
}

function connectionsPanel(connections, act) {
  return el("section.panel", {},
    el("h2", {}, "Connected apps"),
    connections.length ? el("ul.keys", {}, connections.map((app) => connectionRow(app, act)))
      : el("p.quiet", {}, "None yet. Add Flick to your AI tool and sign in from there. No key needed."),
    el("p.quiet", {}, el("a", { href: "/connect" }, "How to connect"), "."));
}

function newKeyPanel(key) {
  return el("div.new-key", { role: "status" },
    el("h3", {}, "Your new key"),
    el("p", {}, "Copy it now. You won’t see it again."),
    el("code.key-value", {}, key),
    el("div.actions", {}, copyButton("Copy key", () => key, { className: "button is-primary" }),
      copyButton("Copy MCP setup", () => mcpConfig(key))));
}

export const mcpUrlFor = (hostname = location.hostname) =>
  hostname.toLowerCase().endsWith("aarav.wtf") ? "https://mcp.design.aarav.wtf" : "https://mcp.design.koryei.tech";
export const mcpConfig = (key) => JSON.stringify({ mcpServers: { flick: { url: mcpUrlFor(), headers: { Authorization: `Bearer ${key}` } } } }, null, 2);

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "requests", label: "Requests" },
];

/** Account tabs: arrow keys move between them, as in any tab list. */
function accountTabs(active, onChoose) {
  const tabs = TABS.map((tab) => el("button", {
    type: "button",
    role: "tab",
    id: `account-tab-${tab.id}`,
    "aria-controls": "account-panel",
    "aria-selected": String(tab.id === active),
    tabIndex: tab.id === active ? 0 : -1,
    "data-account-tab": tab.id,
    onclick: () => onChoose(tab.id),
    onkeydown: (event) => {
      const index = TABS.findIndex((t) => t.id === tab.id);
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const at = (next + TABS.length) % TABS.length;
      onChoose(TABS[at].id);
      tabs[at].focus();
    },
  }, tab.label));
  return el("div.segments.account-tabs", { role: "tablist", "aria-label": "Account sections" }, tabs);
}

function requestTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { text: value, iso: value };
  const day = date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return { text: `${day}, ${time}`, iso: date.toISOString() };
}

function requestRow(entry) {
  const when = requestTime(entry.at);
  const isKey = /^(aarav|koryei)-…/.test(entry.source);
  const outcome = el("span.request-outcome", {}, entry.outcome);
  if (entry.outcome.startsWith("Error")) outcome.classList.add("is-error");
  return el("li.request-row", {},
    el("time.request-when", { dateTime: when.iso, title: when.iso }, when.text),
    el(isKey ? "span.code.request-source" : "span.request-source", {}, entry.source),
    el("span.request-action", {}, entry.action),
    outcome);
}

function requestsPanel({ state, onClear, onRetry }) {
  const items = Array.isArray(state.items) ? state.items : [];
  const ready = state.status === "ready";
  const clear = el("button.button", { type: "button", onclick: (e) => onClear(e.currentTarget), disabled: !ready || items.length === 0 }, "Clear");
  let content;
  let error = state.status === "ready" && state.error ? notice(`Requests weren’t cleared. ${state.error}`) : null;
  if (state.status === "idle" || state.status === "loading") {
    content = el("p.quiet.requests-state", { role: "status" }, "Loading requests…");
  } else if (state.status === "error") {
    content = el("div.requests-state", {},
      notice(`Requests didn’t load. ${state.error ?? ""}`.trim()),
      el("button.button", { type: "button", onclick: onRetry }, "Try again"));
  } else if (!items.length) {
    content = el("div.requests-empty", {},
      el("span.requests-mark", {}, icon("terminal")),
      el("h3", {}, "No requests yet"),
      el("p.quiet", {}, "Requests from the API and your connected apps will show up here, newest first."));
  } else {
    const summary = items.length >= REQUEST_LIMIT ? "Your last 200 requests, newest first." : `${number(items.length)} request${items.length === 1 ? "" : "s"}, newest first.`;
    content = [
      el("p.quiet.request-summary", {}, summary),
      el("div.requests-table", {},
        el("div.request-head", { "aria-hidden": "true" },
          el("span", {}, "Time"), el("span", {}, "From"), el("span", {}, "What it did"), el("span", {}, "Result")),
        el("ul.requests", { "aria-label": "Request history" }, items.map(requestRow))),
    ];
  }
  return el("section.panel.requests", { id: "account-panel", role: "tabpanel", "aria-labelledby": "account-tab-requests" },
    el("div.section-head", {}, el("h2", {}, "Requests"), clear),
    el("p.quiet.request-note", {}, "Flick keeps your last 200 requests: the time, which app or key made them, what was asked (including search words), and the result or error. Keys, tokens and IP addresses are never kept."),
    error,
    content);
}

function signedIn({ user, keys, connections, usage }, state) {
  const { act, newKey, message, tab, requests } = state;
  const name = user.name || user.login;
  const panel = tab === "requests"
    ? requestsPanel({ state: requests, onClear: state.onClear, onRetry: state.onRetry })
    : el("div.account-columns", { id: "account-panel", role: "tabpanel", "aria-labelledby": "account-tab-overview" },
        usagePanel(usage, act),
        el("div.account-stack", {},
          connectionsPanel(connections, act),
          el("section.panel", {},
            el("div.section-head", {}, el("h2", {}, "API keys"),
              el("button.button", { type: "button", onclick: (e) => act(e.target, () => call("/api/me/keys", "POST")) }, "Create key")),
            newKey && newKeyPanel(newKey),
            keys.length ? el("ul.keys", {}, keys.map((key) => keyRow(key, act)))
              : el("p.quiet", {}, "No keys yet. Keys are for scripts, and tools that can’t open a browser."),
            el("p.quiet", {}, "Not sure where the key goes? ", el("a", { href: "/connect#scripts" }, "See how to use a key"), "."))));
  return el("div.account", {},
    el("header.account-head.is-butter", {}, sceneArt("account"),
      user.avatarUrl && el("img.avatar", { src: user.avatarUrl, alt: "", width: 56, height: 56, referrerPolicy: "no-referrer" }),
      el("div", {}, el("h1", { tabIndex: -1 }, name), el("p.quiet", {}, `Signed in with GitHub as ${user.login}`)),
      el("button.button", { type: "button", onclick: (e) => act(e.target, () => call("/auth/logout", "POST")) }, "Sign out")),
    message && notice(message),
    accountTabs(tab, state.onTab),
    panel);
}

export function accountPage({ params }) {
  const page = el("div", { "aria-busy": "true" }, el("h1.visually-hidden", { tabIndex: -1 }, "Account"), el("div.opening.is-butter", { "aria-hidden": "true" }, sceneArt("account")));
  let account = null;
  let tab = params.get("tab") === "requests" ? "requests" : "overview";
  let requests = { status: "idle", items: [], error: null };

  const draw = (view) => {
    const change = () => { page.removeAttribute("aria-busy"); page.replaceChildren(view); };
    page.isConnected && page.hasAttribute("aria-busy") ? move("fade", change) : change();
  };

  const setTabInUrl = (name) => {
    try {
      const url = new URL(location.href);
      if (name === "requests") url.searchParams.set("tab", "requests");
      else url.searchParams.delete("tab");
      history.replaceState(history.state, "", url);
    } catch { /* The tab still works if the address cannot be updated. */ }
  };

  const loadRequests = async ({ restoreFocus = false } = {}) => {
    requests = { ...requests, status: "loading", error: null };
    if (account) paint({}, restoreFocus);
    try {
      const body = await call("/api/me/requests");
      requests = { status: "ready", items: Array.isArray(body?.requests) ? body.requests : [], error: null };
    } catch (error) {
      if (error.status === 401) return refresh();
      requests = { status: "error", items: requests.items, error: error.message };
    }
    if (account) paint({}, restoreFocus);
  };

  const chooseTab = (next) => {
    if (next === tab) return;
    tab = next;
    setTabInUrl(tab);
    paint({}, true);
    if (tab === "requests" && (requests.status === "idle" || requests.status === "error")) loadRequests({ restoreFocus: true });
  };

  const clearRequests = async (button) => {
    button.disabled = true;
    try {
      await call("/api/me/requests", "DELETE");
      requests = { status: "ready", items: [], error: null };
      paint({}, true);
    } catch (error) {
      if (error.status === 401) return refresh();
      requests = { ...requests, error: error.message };
      paint({}, true);
    }
  };

  const paint = (extras = {}, restoreFocus = false) => {
    if (!account) return;
    draw(signedIn(account, {
      act,
      newKey: extras.newKey,
      message: extras.message,
      tab,
      requests,
      onTab: chooseTab,
      onClear: clearRequests,
      onRetry: () => loadRequests({ restoreFocus: true }),
    }));
    if (restoreFocus) page.querySelector(`[data-account-tab="${tab}"]`)?.focus();
  };

  const refresh = async (extras = {}) => {
    try {
      account = await call("/api/me");
      // An empty answer means nobody is signed in.
      if (!account) return draw(signedOut(MESSAGES[params.get("auth_error")]));
      paint(extras);
      if (tab === "requests" && requests.status === "idle") loadRequests();
    } catch (error) {
      if (error.status === 401) return draw(signedOut(MESSAGES[params.get("auth_error")]));
      draw(pageHead({ colour: "butter", scene: "lost", title: "Your account didn’t load", lead: `${error.message} You can still browse everything.` },
        el("div.opening-links", {}, el("button.button.is-dark", { type: "button", onclick: () => refresh() }, "Try again"), el("a.button", { href: "/" }, "See references"))));
    }
  };

  /** Runs one change, then reloads the account so the page shows what the server now has. */
  const act = async (button, change) => {
    button.disabled = true;
    try {
      const result = await change();
      await refresh({ newKey: result?.key });
      (page.querySelector(".new-key button") ?? page.querySelector("h1")).focus();
    } catch (error) {
      if (error.status === 401) return refresh();
      paint({ message: error.message }, true);
    }
  };

  refresh();
  return page;
}
