/** The Connect page: pick a tool, copy its setup, and see what the answers look like. */
import { mcpConfig, mcpUrlFor } from "./account.js";
import { pickCovers, query } from "./catalog.js";
import { copyButton, el, icon } from "./dom.js";
import { dotMeter } from "./dots.js";
import { downLink, pageHead, recordingCard } from "./parts.js";

const KEY = "YOUR_KEY";
const json = (value) => JSON.stringify(value, null, 2);

/**
 * How each tool wants to be told about a remote MCP server, checked against its own
 * documentation in December 2026. `setup` signs in through the browser and `withKey`
 * is the fallback for scripts. Who owns each `logo` is listed in docs/LOGOS.md.
 */
const CLIENTS = [
  { name: "Claude Code", logo: "/logos/claude-code.svg", where: "Run these in your terminal.",
    setup: (url) => `claude mcp add --transport http flick ${url}\nclaude mcp login flick`,
    then: "Your browser opens. Sign in with GitHub and press Allow.",
    withKey: (url) => `claude mcp add --transport http flick ${url} --header "Authorization: Bearer ${KEY}"` },
  { name: "VS Code", logo: "/logos/vscode.svg", where: ["Add this to ", "~/.copilot/mcp-config.json", "."],
    setup: (url) => json({ mcpServers: { flick: { type: "http", url, tools: ["*"] } } }),
    then: "VS Code asks you to sign in when it connects. Sign in with GitHub and press Allow.",
    withKey: (url) => json({ mcpServers: { flick: { type: "http", url, headers: { Authorization: `Bearer ${KEY}` }, tools: ["*"] } } }) },
  { name: "Codex", logo: "/logos/codex.svg", where: "Run this in your terminal.",
    setup: (url) => `codex mcp add flick --url ${url}`,
    then: "Your browser opens. Sign in with GitHub and press Allow.",
    withKey: (url) => `# Add to ~/.codex/config.toml\n[mcp_servers.flick]\nurl = "${url}"\nhttp_headers = { "Authorization" = "Bearer ${KEY}" }` },
  { name: "Antigravity", logo: "/logos/antigravity.svg", where: ["Add this to ", "~/.gemini/config/mcp_config.json", "."],
    setup: (url) => json({ mcpServers: { flick: { serverUrl: url } } }),
    then: "Press Authenticate next to flick (in the terminal, type /mcp). Sign in, press Allow, then paste the code you get back into Antigravity.",
    withKey: (url) => json({ mcpServers: { flick: { serverUrl: url, headers: { Authorization: `Bearer ${KEY}` } } } }) },
  { name: "Mistral Vibe", icon: "window", where: "Run this in your terminal.",
    setup: (url) => `vibe mcp add flick --url ${url}`,
    then: "Your browser opens. Sign in with GitHub and press Allow.",
    withKey: (url) => `vibe mcp add flick --url ${url} --api-key-env FLICK_KEY` },
  { name: "Grok Build", logo: "/logos/grok.svg", mono: true, where: ["This was Cursor. Add this to ", "~/.cursor/mcp.json", "."],
    setup: (url) => json({ mcpServers: { flick: { url } } }),
    then: "Open Settings, find MCP and sign in next to flick. Your browser opens. Sign in with GitHub and press Allow.",
    withKey: () => mcpConfig(KEY) },
  { name: "Other", icon: "window", where: "Add this to your tool’s MCP settings. Won’t connect? Your tool may use other field names, so check its docs.",
    setup: (url) => json({ mcpServers: { flick: { url } } }),
    then: "If your tool supports browser login, it opens your browser. If it doesn’t, use a key.",
    withKey: () => mcpConfig(KEY) },
];

/** Tabs: arrow keys move between tools, as in any tab list. */
function clientPicker() {
  const panel = el("div.client-panel", { id: "client-panel", role: "tabpanel", tabIndex: 0 });
  const tabs = CLIENTS.map((client, i) => el("button.client", {
    type: "button", role: "tab", id: `client-${i}`, "aria-controls": "client-panel",
    onclick: () => choose(i),
    onkeydown: (event) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: CLIENTS.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const at = (next + CLIENTS.length) % CLIENTS.length;
      choose(at);
      tabs[at].focus();
    },
  }, client.logo ? el(client.mono ? "img.client-mark.is-mono" : "img.client-mark", { src: client.logo, alt: "", width: 22, height: 22 }) : icon(client.icon), el("span", {}, client.name)));

  const choose = (at) => {
    const client = CLIENTS[at];
    tabs.forEach((tab, i) => { tab.setAttribute("aria-selected", String(i === at)); tab.tabIndex = i === at ? 0 : -1; });
    panel.setAttribute("aria-labelledby", `client-${at}`);
    const [before, file, end] = [client.where].flat();
    panel.replaceChildren(el("p", {}, before, file && el("code", {}, file), end), snippet(client.setup(mcpUrlFor()), "Copy setup"),
      // replaceChildren would print "false" for a missing part, so leave it out of the list instead.
      ...(client.then ? [el("p", {}, client.then)] : []),
      ...(client.withKey ? [el("details.with-key", {}, el("summary", {}, "Use a key instead"),
        el("p", {}, "For scripts, or if no browser can open. ", el("a", { href: "/account" }, "Get a key"), "."),
        snippet(client.withKey(mcpUrlFor()), "Copy setup with key"))] : []));
  };
  choose(0);
  return el("div.clients", {}, el("div.client-tabs", { role: "tablist", "aria-label": "Your tool" }, tabs), panel);
}

const snippet = (text, label) => el("div.snippet", {}, el("pre", {}, el("code", {}, text)), copyButton(label, () => text));

/** A real question, with recordings that answer it. They play on hover like anywhere else. */
function example(whenCatalog) {
  const answers = el("div.grid.answer-grid", {}, Array.from({ length: 3 }, () => el("span.tile.is-loading")));
  whenCatalog.then((catalog) => {
    const { items } = query(catalog, { filters: { gesture: ["pull"] } });
    answers.replaceChildren(...pickCovers(items, 3).map((r) => recordingCard(r, catalog.apps.get(r.appSlug))));
  });
  return el("section.example", {}, el("h2", {}, "Then ask"),
    el("p.question", {}, "Show me three pull gestures and their notes."), answers);
}

const ENDPOINTS = [
  ["/v1/entries", "Search references"],
  ["/v1/entries/{code}", "One reference and its files"],
  ["/v1/entries/{code}/guide", "Its notes. Add ?format=markdown for plain text"],
  ["/v1/apps", "All apps, with counts"],
  ["/v1/apps/{slug}/kit", "One app’s videos, by flow"],
  ["/v1/tags", "All tags, with counts"],
];

// These numbers are set in the auth code (src/auth/quota.ts and src/config.ts). Change both together.
const limits = () => el("aside.document-side", { "aria-labelledby": "limits" }, el("h2", { id: "limits" }, "Limits"),
  el("div.limit-cards", {},
    el("section.limit-card.is-cream", {}, el("h3", {}, "Each day"), dotMeter(100, 50), el("p.limit-number", {}, "500"), el("p", {}, "requests, shared by the API and MCP server. Resets at midnight UTC.")),
    el("section.limit-card.is-night", {}, el("h3", {}, "Need more?"), dotMeter(100, 100), el("p.limit-number", {}, "1,000"), el("p", {}, "a day for 7 days. Ask on your account page, once a month."))),
  el("p", {}, "Each dot is 10 requests. Connecting and listing tools is free. Speed limit: about 60 API or 30 MCP requests a minute."));

export function connectPage({ whenCatalog }) {
  const api = mcpUrlFor().replace("//mcp.", "//api.");
  return el("div", {},
    pageHead({ colour: "butter", scene: "connect", title: "Let your AI search Flick" },
      el("p.lead", {}, "For tools that support ", el("a.mcp-link", { href: "https://modelcontextprotocol.io" }, el("img", { src: "/logos/mcp.svg", alt: "", width: 20, height: 20 }), "Model Context Protocol"), "."),
      el("div.opening-links", {}, downLink("Pick your tool", "tools"), el("a.text-link", { href: "/account" }, "Your account"))),
    el("div.document-columns", {},
      el("div.document", {},
        el("h2", { id: "tools" }, "Pick your tool"),
        el("p", {}, "Add Flick, then sign in in your browser. No key to copy."),
        clientPicker(),
        example(whenCatalog),
        el("h2", { id: "scripts" }, "Scripts and the REST API"),
        el("p", {}, "The same data, as JSON. Scripts use a key from your account page."),
        snippet(`curl -H "Authorization: Bearer ${KEY}" "${api}/v1/entries?q=carousel&limit=5"`, "Copy request"),
        el("dl.endpoints", {}, ENDPOINTS.map(([path, what]) => el("div", {}, el("dt", {}, path), el("dd", {}, what)))),
        el("p", {}, el("a", { href: "/openapi.json" }, "All API details (OpenAPI)"))),
      limits()));
}
