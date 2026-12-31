/** Summarising API and MCP requests for the account's 200-entry request log. */

export const ACTION_MAX = 160;
export const OUTCOME_MAX = 120;

export interface LogEntry {
  action: string;
}

export interface RequestPlan {
  /** How many messages count against the daily limit (and get logged). */
  cost: number;
  entries: LogEntry[];
  /** Outcome text per entry, aligned with entries. Never throws. */
  summarize(response: Response): Promise<string[]>;
}

type JsonObject = Record<string, unknown>;

const asObject = (value: unknown): JsonObject | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Makes untrusted text safe for one stored line: no control characters, bounded length. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value;
}

export function keySource(key: string): string {
  const dash = key.indexOf("-");
  const prefix = dash >= 0 ? key.slice(0, dash + 1) : "";
  return cleanText(`${prefix}…${key.slice(-4)}`, 80) || "API key";
}

export function appSource(clientName: unknown): string {
  return cleanText(clientName, 80) || "Connected app";
}

export function normalizeSource(source: string): string {
  return cleanText(source, 80) || "Unknown";
}

function pluralResults(count: number): string {
  return `${count} result${count === 1 ? "" : "s"}`;
}

function errorOutcome(message: string): string {
  const detail = cleanText(message, OUTCOME_MAX - 7) || "request failed";
  return truncate(`Error: ${detail}`, OUTCOME_MAX);
}

function countFromPayload(payload: unknown): number | null {
  if (Array.isArray(payload)) return payload.length;
  const obj = asObject(payload);
  if (!obj) return null;
  if (typeof obj.recording_count === "number") return obj.recording_count;
  if (Array.isArray(obj.items)) return obj.items.length;
  const entries = asObject(obj.entries);
  if (entries && Array.isArray(entries.items)) return entries.items.length;
  if (entries && typeof entries.total === "number") return entries.total;
  if (Array.isArray(obj.resources)) return obj.resources.length;
  if (Array.isArray(obj.contents)) return obj.contents.length;
  if (Array.isArray(obj.categories)) {
    return obj.categories.length + (Array.isArray(obj.kinds) ? obj.kinds.length : 0);
  }
  const filters = asObject(obj.filters);
  if (filters) {
    let count = 0;
    let any = false;
    for (const value of Object.values(filters)) {
      if (Array.isArray(value)) {
        count += value.length;
        any = true;
      }
    }
    if (any) return count;
  }
  if (Array.isArray(obj.tools)) return obj.tools.length;
  if (obj.entry || obj.reference_code || obj.markdown || obj.categories || obj.app) return 1;
  return null;
}

function outcomeForPayload(payload: unknown): string {
  const count = countFromPayload(payload);
  return count === null ? "OK" : pluralResults(count);
}

function normalizedPath(pathname: string): string {
  let path = pathname || "/";
  if (path === "/api") path = "/";
  else if (path.startsWith("/api/")) path = path.slice(4);
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the encoded path if it cannot be decoded.
  }
  return cleanText(path.replace(/\/+$/, "") || "/", 120);
}

/** Turns an app name or slug into a readable label without changing deliberate capitals. */
function displayName(value: unknown, max = 60): string {
  const text = cleanText(value, max);
  if (!text) return "";
  return text
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => (/[A-Z]/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

function searchAction(query: unknown, app: unknown): string {
  const term = cleanText(query, 60);
  const appName = displayName(app, 40);
  if (term && appName) return `Searched “${term}” in ${appName}`;
  if (term) return `Searched “${term}”`;
  if (appName) return `Searched in ${appName}`;
  return "Listed references";
}

function apiActionFor(path: string, params: URLSearchParams): string {
  if (path === "/" || path === "/v1") return "Checked the API";
  if (path === "/openapi.json") return "Read the API schema";
  if (path === "/v1/health" || path === "/health") return "Checked API health";
  if (path === "/v1/entries") return searchAction(params.get("q"), params.get("app"));

  const guide = path.match(/^\/v1\/entries\/([^/]+)\/guide$/);
  if (guide) {
    const code = cleanText(guide[1], 40);
    return code ? `Read the design guide for reference ${code}` : "Read a design guide";
  }
  const entry = path.match(/^\/v1\/entries\/([^/]+)$/);
  if (entry) {
    const code = cleanText(entry[1], 40);
    return code ? `Opened reference ${code}` : "Opened a reference";
  }
  if (path === "/v1/apps") {
    const term = cleanText(params.get("q"), 60);
    return term ? `Searched apps for “${term}”` : "Listed apps";
  }
  const kit = path.match(/^\/v1\/apps\/([^/]+)\/kit$/);
  if (kit) {
    const appName = displayName(kit[1], 60);
    return appName ? `Opened the ${appName} app kit` : "Opened an app kit";
  }
  const app = path.match(/^\/v1\/apps\/([^/]+)$/);
  if (app) {
    const appName = displayName(app[1], 60);
    return appName ? `Opened the ${appName} app` : "Opened an app";
  }
  if (path === "/v1/tags") {
    const term = cleanText(params.get("q"), 60);
    return term ? `Searched tags for “${term}”` : "Listed tags";
  }
  if (path === "/v1/taxonomy") return "Listed filters";
  if (path === "/v1/categories") return "Listed categories";
  return "Made an API request";
}

export function apiAction(url: URL): string {
  return truncate(apiActionFor(normalizedPath(url.pathname), url.searchParams), ACTION_MAX);
}

const MCP_SETUP_METHODS = new Set(["initialize", "tools/list", "ping"]);

/** initialize, tools/list, ping and any notification are free and not logged. */
export function isMcpSetupMessage(message: unknown): boolean {
  const msg = asObject(message);
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return false;
  return MCP_SETUP_METHODS.has(msg.method) || msg.method.startsWith("notifications/");
}

function toolAction(name: string, args: JsonObject): string {
  switch (name) {
    case "search_interactions":
      return searchAction(args.query, args.app);
    case "get_interaction": {
      const code = cleanText(args.reference_code, 40);
      return code ? `Opened reference ${code}` : "Opened a reference";
    }
    case "get_design_guide": {
      const code = cleanText(args.reference_code, 40);
      if (code) return `Read the design guide for reference ${code}`;
      const appName = displayName(args.app, 40);
      return appName ? `Read the design guide for ${appName}` : "Read a design guide";
    }
    case "get_app_kit": {
      const appName = displayName(args.app, 60);
      return appName ? `Opened the ${appName} app kit` : "Opened an app kit";
    }
    case "list_apps": {
      const query = cleanText(args.query, 60);
      return query ? `Searched apps for “${query}”` : "Listed apps";
    }
    case "list_tags": {
      const query = cleanText(args.query, 60);
      return query ? `Searched tags for “${query}”` : "Listed tags";
    }
    case "list_taxonomy":
      return "Listed filters";
    case "list_categories":
      return "Listed categories";
    default:
      return "Used an unknown tool";
  }
}

function mcpAction(message: unknown): string {
  const msg = asObject(message);
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return "Sent an invalid MCP request";
  }
  const method = cleanText(msg.method, 60);
  if (!method) return "Sent an invalid MCP request";
  if (method === "tools/call") {
    const params = asObject(msg.params) ?? {};
    const name = typeof params.name === "string" ? cleanText(params.name, 60) : "";
    const args = asObject(params.arguments) ?? {};
    return truncate(toolAction(name, args), ACTION_MAX);
  }
  if (method === "resources/list") return "Listed resources";
  if (method === "resources/read") {
    const uri = cleanText(asObject(msg.params)?.uri, 80);
    return uri === "flick://about" ? "Read the attribution policy" : "Read a resource";
  }
  return "Made an MCP request";
}

async function readJson(response: Response): Promise<unknown> {
  try {
    const text = await response.clone().text();
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function rpcErrorOutcome(errorValue: unknown): string {
  const err = asObject(errorValue);
  if (!err) return errorOutcome("request failed");
  if (typeof err.message === "string" && err.message.trim()) return errorOutcome(err.message);
  if (typeof err.code === "number") return errorOutcome(`code ${err.code}`);
  return errorOutcome("request failed");
}

function responseErrorOutcome(status: number, body: unknown): string {
  const obj = asObject(body);
  if (obj) {
    const error = asObject(obj.error);
    if (error) return rpcErrorOutcome(error);
    if (typeof obj.error === "string" && obj.error.trim()) return errorOutcome(`${status} ${obj.error}`);
  }
  return errorOutcome(`HTTP ${status}`);
}

function outcomeFromRpcResponse(value: unknown): string {
  const response = asObject(value);
  if (!response) return "OK";
  if (response.error !== undefined) return rpcErrorOutcome(response.error);
  const result = asObject(response.result);
  if (!result) return "OK";
  if (result.isError === true) {
    let detail = "tool error";
    const first = asObject(asArray(result.content)[0]);
    if (first && typeof first.text === "string") {
      try {
        const payload = asObject(JSON.parse(first.text));
        if (payload && typeof payload.error === "string") detail = payload.error;
      } catch {
        // Keep the generic tool error.
      }
    }
    return errorOutcome(detail);
  }
  if (result.structuredContent !== undefined) return outcomeForPayload(result.structuredContent);
  const first = asObject(asArray(result.content)[0]);
  if (first && typeof first.text === "string") {
    try {
      return outcomeForPayload(JSON.parse(first.text));
    } catch {
      return "OK";
    }
  }
  return outcomeForPayload(result);
}

/** Mirrors the MCP handler: notifications that return no body do not consume a response slot. */
function yieldsRpcResponse(message: unknown): boolean {
  const msg = asObject(message);
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return true;
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "notifications/initialized":
    case "notifications/cancelled":
      return false;
    case "ping":
      return !isNotification;
    case "initialize":
    case "tools/list":
    case "tools/call":
    case "resources/list":
    case "resources/read":
      return true;
    default:
      return !isNotification;
  }
}

function singleResponsePlan(entry: LogEntry, asJsonRpc: boolean): RequestPlan {
  return {
    cost: 1,
    entries: [entry],
    summarize: async (response) => {
      try {
        const body = await readJson(response);
        if (response.status >= 400) return [responseErrorOutcome(response.status, body)];
        return [asJsonRpc ? outcomeFromRpcResponse(body) : outcomeForPayload(body)];
      } catch {
        return ["OK"];
      }
    },
  };
}

export function planApiRequest(url: URL): RequestPlan {
  const entry = { action: apiAction(url) };
  return {
    cost: 1,
    entries: [entry],
    summarize: async (response) => {
      try {
        if (response.status >= 400) {
          const body = await readJson(response);
          return [responseErrorOutcome(response.status, body)];
        }
        const contentType = response.headers.get("Content-Type") ?? "";
        if (!contentType.includes("json")) return [pluralResults(1)];
        const body = await readJson(response);
        return [body === undefined ? "OK" : outcomeForPayload(body)];
      } catch {
        return ["OK"];
      }
    },
  };
}

export async function planMcpRequest(request: Request, maxBodyBytes: number): Promise<RequestPlan> {
  const fallbackAction = request.method === "GET" ? "Opened the MCP server info" : "Made an MCP request";
  if (request.method !== "POST") {
    return singleResponsePlan({ action: fallbackAction }, false);
  }

  let text = "";
  try {
    text = await request.clone().text();
  } catch {
    return singleResponsePlan({ action: fallbackAction }, true);
  }
  if (text.length > maxBodyBytes) {
    return singleResponsePlan({ action: fallbackAction }, true);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return singleResponsePlan({ action: fallbackAction }, true);
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0 || parsed.length > 20) {
      return singleResponsePlan({ action: fallbackAction }, true);
    }
    const entries: LogEntry[] = [];
    for (const message of parsed) {
      if (!isMcpSetupMessage(message)) entries.push({ action: mcpAction(message) });
    }
    if (entries.length === 0) {
      return { cost: 0, entries: [], summarize: async () => [] };
    }
    return {
      cost: entries.length,
      entries,
      summarize: async (response) => {
        const fallback = entries.map(() => "OK");
        try {
          const body = await readJson(response);
          if (response.status >= 400) {
            const outcome = responseErrorOutcome(response.status, body);
            return entries.map(() => outcome);
          }
          if (!Array.isArray(body)) {
            const outcome = responseErrorOutcome(response.status, body);
            return entries.map(() => outcome);
          }
          let responseIndex = 0;
          let entryIndex = 0;
          for (const message of parsed) {
            const yielded = yieldsRpcResponse(message);
            const rpc = yielded ? body[responseIndex++] : null;
            if (isMcpSetupMessage(message)) continue;
            fallback[entryIndex++] = yielded ? outcomeFromRpcResponse(rpc) : "OK";
          }
          return fallback;
        } catch {
          return fallback;
        }
      },
    };
  }

  if (isMcpSetupMessage(parsed)) {
    return { cost: 0, entries: [], summarize: async () => [] };
  }
  return singleResponsePlan({ action: mcpAction(parsed) }, true);
}
