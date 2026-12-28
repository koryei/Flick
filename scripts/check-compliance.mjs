#!/usr/bin/env node
/**
 * Compliance gate for Open UI attribution & hosting rules:
 * 1. Fails if banned comparative phrasing appears in copy, meta tags, README, or MCP descriptions.
 * 2. Fails if any video/image files are committed/present inside repo source folders.
 * 3. Fails if required Open UI credit links or removal contact are missing.
 * 4. Fails if unsafe innerHTML / outerHTML / document.write usage appears in frontend JS.
 */
import { readdir, readFile } from "node:fs/promises";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const IGNORED_DIRS = new Set([".git", "node_modules", ".wrangler", ".mf", "screenshots", "dist"]);
const MEDIA_EXTS = new Set([".mp4", ".mov", ".webm", ".m4v", ".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const TEXT_EXTS = new Set([".html", ".js", ".mjs", ".ts", ".css", ".md", ".mdx", ".json", ".jsonc", ".sql"]);

const BANNED_PHRASES = [
  // Never pitched against Open UI. Comparing with Mobbin is the owner's own wording.
  { pattern: /(?<!mobbin )\balternative\b/i, label: "alternative" },
  { pattern: /\breplacement\b/i, label: "replacement" },
  { pattern: /\bfree version\b/i, label: "free version" },
  { pattern: /\binstead of open\s*ui\b/i, label: "instead of Open UI" },
  { pattern: /\bclone of open\s*ui\b/i, label: "clone of Open UI" },
  { pattern: /\breplaces open\s*ui\b/i, label: "replaces Open UI" },
  { pattern: /\bbetter than open\s*ui\b/i, label: "better than Open UI" },
  { pattern: /\bopenui\s*free\b/i, label: "openui free" },
  { pattern: /\b(?:hi|removal)@aarav\.wtf\b/i, label: "removed contact email" },
];

const UNSAFE_DOM_PATTERNS = [
  { pattern: /\.innerHTML\s*=/, label: "innerHTML assignment" },
  { pattern: /\.outerHTML\s*=/, label: "outerHTML assignment" },
  { pattern: /\bdocument\.write\s*\(/, label: "document.write" },
  { pattern: /\binsertAdjacentHTML\s*\(/, label: "insertAdjacentHTML" },
];

async function walk(dir) {
  const results = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walk(full)));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  const errors = [];
  const files = await walk(ROOT);

  for (const file of files) {
    const rel = relative(ROOT, file);
    const ext = extname(file).toLowerCase();

    if (MEDIA_EXTS.has(ext)) {
      // Allow only Flick's own art (README screenshots and the link preview card),
      // plus the app logos in public/logos/apps/. Those are the owners' own icons,
      // listed one by one in public/logos/apps/manifest.json. See docs/LOGOS.md.
      const isAppLogo = dirname(rel) === "public/logos/apps" && ext === ".png";
      if (!rel.startsWith("docs/screenshots/") && rel !== "public/og.png" && !isAppLogo) {
        errors.push(`Forbidden media file present in repo: ${rel}`);
      }
      continue;
    }

    // Skip generated index/seed data and the compliance checker itself (which lists banned words).
    if (
      rel === "scripts/check-compliance.mjs" ||
      rel === "test/compliance.test.ts" ||
      rel.startsWith("public/data/") ||
      rel === "db/seed.sql" ||
      rel.endsWith("OFL.txt")
    ) {
      continue;
    }

    if (!TEXT_EXTS.has(ext)) continue;
    const content = await readFile(file, "utf8");

    for (const rule of BANNED_PHRASES) {
      if (rule.pattern.test(content)) {
        errors.push(`Banned phrase "${rule.label}" found in ${rel}`);
      }
    }

    if (rel.startsWith("public/") && (ext === ".js" || ext === ".mjs")) {
      for (const domRule of UNSAFE_DOM_PATTERNS) {
        if (domRule.pattern.test(content)) {
          errors.push(`Unsafe DOM sink (${domRule.label}) found in ${rel}`);
        }
      }
    }
  }

  const requiredFiles = [
    { path: "public/index.html", checks: ["openui.lol", "github.com/21ar/open-ui", "github.com/koryei/Flick", "REMOVALS.txt"] },
    { path: "src/config.ts", checks: ["openui.lol", "DEFAULT_REMOVAL_URL", "SYNCED_SOURCE.repo"] },
    { path: "src/generated/source-meta.ts", checks: ["21ar/open-ui"] },
    { path: "src/mcp/server.ts", checks: ["openui.lol", "21ar/open-ui", "untrusted reference data"] },
  ];

  for (const req of requiredFiles) {
    const text = await readFile(join(ROOT, req.path), "utf8");
    for (const needle of req.checks) {
      if (!text.toLowerCase().includes(needle.toLowerCase())) {
        errors.push(`Missing required text "${needle}" in ${req.path}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error("Compliance check FAILED:");
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(`Compliance check PASSED (${files.length} files scanned).`);
}

main().catch((err) => {
  console.error("Compliance check error:", err);
  process.exit(1);
});
