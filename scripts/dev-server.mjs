#!/usr/bin/env node
/**
 * Local Node development server for Cue Index.
 * Serves public/ static assets, REST API (/api/v1/*, /v1/*, /openapi.json),
 * and stateless Streamable HTTP MCP (/mcp) using the real metadata index.
 * Supports hostname routing locally (api.localhost, mcp.localhost) and path routing.
 */
import { createReadStream, existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { API_HOSTS, MCP_HOSTS, REDIRECT_HOSTS, createConfig } from "../src/config.ts";
import { handleApiRequest } from "../src/http/api-router.ts";
import { createMemoryRateLimiter } from "../src/lib/rate-limit.ts";
import { handleMcpRequest } from "../src/mcp/server.ts";
import { MemoryRepository } from "../src/repositories/memory-repository.ts";
import { GuideService } from "../src/services/guide-service.ts";
import { LibraryService } from "../src/services/library-service.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PUBLIC_DIR = join(ROOT, "public");
const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || "127.0.0.1";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
};

const indexPayload = JSON.parse(await readFile(join(PUBLIC_DIR, "data", "index.json"), "utf8"));
const taxonomy = JSON.parse(await readFile(join(ROOT, "public", "data", "taxonomy.json"), "utf8"));
const repo = new MemoryRepository(indexPayload.entries, taxonomy.entries);
const config = createConfig({
  SITE_URL: `http://${HOST}:${PORT}`,
  API_URL: `http://${HOST}:${PORT}/api`,
  MCP_URL: `http://${HOST}:${PORT}/mcp`,
});

const guideCacheMap = new Map();
const memoryCache = {
  async match(req) {
    const cached = guideCacheMap.get(req.url);
    return cached ? cached.clone() : undefined;
  },
  async put(req, res) {
    guideCacheMap.set(req.url, res.clone());
  },
};

const library = new LibraryService(repo, config);
const guides = new GuideService({ repo, config, cache: memoryCache });
const apiLimiter = createMemoryRateLimiter(config.apiRateLimit.limit, config.apiRateLimit.periodSeconds);
const mcpLimiter = createMemoryRateLimiter(config.mcpRateLimit.limit, config.mcpRateLimit.periodSeconds);

function nodeToWebRequest(req) {
  const hostHeader = req.headers.host || `${HOST}:${PORT}`;
  const fullUrl = `http://${hostHeader}${req.url || "/"}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((item) => headers.append(k, item));
    else if (v !== undefined) headers.set(k, v);
  }
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  if (!hasBody) return new Request(fullUrl, { method: req.method, headers });

  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      resolve(
        new Request(fullUrl, {
          method: req.method,
          headers,
          body: Buffer.concat(chunks),
        })
      );
    });
    req.on("error", reject);
  });
}

async function sendWebResponse(res, webRes, method) {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  if (method === "HEAD" || !webRes.body) {
    res.end();
    return;
  }
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}

async function serveStatic(pathname, res, method) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const resolved = normalize(join(PUBLIC_DIR, cleanPath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }

  let target = resolved;
  if (!existsSync(target) || (await stat(target)).isDirectory()) {
    // SPA fallback for extension-less routes (/apps, /api, /mcp, /about)
    if (!extname(cleanPath)) {
      target = join(PUBLIC_DIR, "index.html");
    } else {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
  }

  const ext = extname(target).toLowerCase();
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(target).pipe(res);
}

const server = createServer(async (req, res) => {
  try {
    const webReq = await nodeToWebRequest(req);
    const url = new URL(webReq.url);
    const host = url.hostname.toLowerCase();

    const redirectTarget = REDIRECT_HOSTS[host];
    if (redirectTarget) {
      res.statusCode = 301;
      res.setHeader("Location", new URL(url.pathname + url.search, redirectTarget).toString());
      res.end();
      return;
    }

    const isApiHost = API_HOSTS.has(host);
    const isMcpHost = MCP_HOSTS.has(host);
    const isApiPath =
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/v1/") ||
      url.pathname === "/openapi.json";
    const isMcpPath = url.pathname === "/mcp" || url.pathname.startsWith("/mcp/");

    if (isMcpHost || (isMcpPath && (req.method === "POST" || req.method === "OPTIONS" || req.headers.accept?.includes("application/json")))) {
      const webRes = await handleMcpRequest(webReq, { config, library, guides, rateLimiter: mcpLimiter });
      await sendWebResponse(res, webRes, req.method);
      return;
    }

    if (isApiHost || isApiPath) {
      const webRes = await handleApiRequest(webReq, { config, library, guides, rateLimiter: apiLimiter });
      await sendWebResponse(res, webRes, req.method);
      return;
    }

    await serveStatic(url.pathname, res, req.method);
  } catch (err) {
    console.error("Local server error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "internal_error", message: String(err) }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Cue Index local server running at http://${HOST}:${PORT}`);
  console.log(`  Website:  http://${HOST}:${PORT}/`);
  console.log(`  REST API: http://${HOST}:${PORT}/api/v1/entries`);
  console.log(`  OpenAPI:  http://${HOST}:${PORT}/openapi.json`);
  console.log(`  MCP:      http://${HOST}:${PORT}/mcp`);
  console.log(`  Indexed:  ${indexPayload.meta.counts.entries} entries from ${indexPayload.meta.source_repo}`);
});
