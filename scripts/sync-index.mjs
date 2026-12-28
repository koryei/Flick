#!/usr/bin/env node
/**
 * Syncs ONLY text metadata and GitHub relative paths from 21ar/open-ui.
 * Does NOT download, copy, or re-host any videos or images.
 * Does NOT scrape openui.lol or touch anything behind sign-in.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "21ar/open-ui";
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const REMOVAL_CONTACT = process.env.REMOVAL_CONTACT || "removal@aarav.wtf";

function slugify(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

function cleanText(value) {
  if (value == null) return "";
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function safeRelativePath(value) {
  if (!value || typeof value !== "string") return null;
  const cleaned = value.trim().replace(/^\/+/, "");
  if (!cleaned) return null;
  if (cleaned.includes("..") || cleaned.includes("\\") || /^[a-z]+:/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function sqlString(value) {
  if (value == null) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return "NULL";
  return String(Number(value));
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "cue-index-sync/1.0 (+https://design.aarav.wtf)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "cue-index-sync/1.0 (+https://design.aarav.wtf)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

function parseCatalogJs(source) {
  const featuredMatch = source.match(/const\s+featured\s*=\s*(\[[\s\S]*?\]);/);
  const catalogMatch = source.match(/const\s+catalog\s*=\s*(\[[\s\S]*\]);/);
  if (!catalogMatch) {
    throw new Error("Could not parse catalog array from design/catalog.js");
  }
  const featured = featuredMatch ? JSON.parse(featuredMatch[1]) : [];
  const catalog = JSON.parse(catalogMatch[1]);
  if (!Array.isArray(catalog) || catalog.length === 0) {
    throw new Error("Parsed catalog array is empty");
  }
  return { featured, catalog };
}

async function main() {
  console.log(`Fetching latest commit metadata from ${REPO}...`);
  const commitInfo = await fetchJson(`https://api.github.com/repos/${REPO}/commits/main`);
  const commitSha = commitInfo.sha;
  const commitDate = commitInfo.commit?.committer?.date || new Date().toISOString();
  console.log(`Pinned source commit: ${commitSha} (${commitDate})`);

  const rawBase = `https://raw.githubusercontent.com/${REPO}/${commitSha}`;
  console.log("Fetching design/catalog.js and guides/index.json (text metadata only)...");
  const [catalogJs, guidesIndex] = await Promise.all([
    fetchText(`${rawBase}/design/catalog.js`),
    fetchJson(`${rawBase}/guides/index.json`),
  ]);

  const { featured, catalog } = parseCatalogJs(catalogJs);
  const featuredSet = new Set(featured.map((n) => cleanText(n).toLowerCase()));
  const seenCodes = new Set();
  const entries = [];
  const appMap = new Map();
  const tagMap = new Map();
  const categoryMap = new Map();
  const kindMap = new Map();

  for (const raw of catalog) {
    const code = cleanText(raw.reference_code);
    if (!code || !/^\d+$/.test(code) || seenCodes.has(code)) continue;
    seenCodes.add(code);

    const kind = cleanText(raw.k) || "shots";
    const app = cleanText(raw.n) || "Unknown";
    const appSlug = slugify(app);
    const title = cleanText(raw.t) || `${app} interaction`;
    const category = cleanText(raw.c) || null;
    const description = cleanText(raw.d) || "";
    const tags = Array.isArray(raw.tags)
      ? [...new Set(raw.tags.map((t) => cleanText(t)).filter(Boolean))]
      : [];

    const posterPath = safeRelativePath(raw.p);
    const videoPath = safeRelativePath(raw.v);
    const guideFromIndex =
      safeRelativePath(guidesIndex?.entries?.[code]) ||
      safeRelativePath(guidesIndex?.apps?.[app]) ||
      null;
    const appGuidePath = safeRelativePath(guidesIndex?.apps?.[app]) || null;

    const width = Number.isFinite(Number(raw.w)) ? Math.round(Number(raw.w)) : null;
    const height = Number.isFinite(Number(raw.h)) ? Math.round(Number(raw.h)) : null;
    const durationSeconds =
      Number.isFinite(Number(raw.s)) && Number(raw.s) > 0
        ? Math.round(Number(raw.s) * 100) / 100
        : null;
    const dateMs = Number.isFinite(Number(raw.date)) ? Math.round(Number(raw.date)) : null;
    const hasVideo = Boolean(videoPath);

    const entry = {
      code,
      kind,
      app,
      app_slug: appSlug,
      id: cleanText(raw.id),
      title,
      category,
      description,
      tags,
      poster_path: posterPath,
      video_path: videoPath,
      guide_path: guideFromIndex,
      width,
      height,
      duration_seconds: durationSeconds,
      date_ms: dateMs,
      has_video: hasVideo,
    };
    entries.push(entry);

    kindMap.set(kind, (kindMap.get(kind) || 0) + 1);
    if (category) {
      categoryMap.set(category, (categoryMap.get(category) || 0) + 1);
    }

    if (!appMap.has(appSlug)) {
      appMap.set(appSlug, {
        slug: appSlug,
        name: app,
        entry_count: 0,
        video_count: 0,
        categories: new Set(),
        guide_path: appGuidePath,
        featured: featuredSet.has(app.toLowerCase()),
      });
    }
    const appRec = appMap.get(appSlug);
    appRec.entry_count += 1;
    if (hasVideo) appRec.video_count += 1;
    if (category) appRec.categories.add(category);
    if (!appRec.guide_path && appGuidePath) appRec.guide_path = appGuidePath;

    for (const tag of tags) {
      tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    }
  }

  // Sort newest first, keeping deterministic ordering.
  entries.sort((a, b) => (b.date_ms || 0) - (a.date_ms || 0) || a.code.localeCompare(b.code));

  const apps = [...appMap.values()]
    .map((a) => ({
      slug: a.slug,
      name: a.name,
      entry_count: a.entry_count,
      video_count: a.video_count,
      categories: [...a.categories].sort(),
      guide_path: a.guide_path,
      featured: a.featured,
    }))
    .sort((a, b) => b.entry_count - a.entry_count || a.name.localeCompare(b.name));

  const tags = [...tagMap.entries()]
    .map(([name, count]) => ({ name, slug: slugify(name), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const categories = [...categoryMap.entries()]
    .map(([name, count]) => ({ name, slug: slugify(name), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const kinds = [...kindMap.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const meta = {
    source_repo: REPO,
    source_website: "https://openui.lol/",
    source_commit: commitSha,
    source_commit_date: commitDate,
    synced_at: new Date().toISOString(),
    removal_contact: REMOVAL_CONTACT,
    counts: {
      entries: entries.length,
      videos: entries.filter((e) => e.has_video).length,
      apps: apps.length,
      tags: tags.length,
      categories: categories.length,
    },
    media_policy: "No videos or images are copied or re-hosted. Media URLs point directly to GitHub.",
  };

  await mkdir(join(ROOT, "public", "data"), { recursive: true });
  await mkdir(join(ROOT, "db"), { recursive: true });

  // Compact client index uses short tuple/object keys only where helpful, or clean readable keys.
  // Readable keys keep tooling simple and gzip extraordinarily well.
  const indexPayload = {
    meta,
    entries: entries.map((e) => ({
      code: e.code,
      k: e.kind,
      app: e.app,
      as: e.app_slug,
      t: e.title,
      c: e.category,
      d: e.description,
      tags: e.tags,
      p: e.poster_path,
      v: e.video_path,
      g: e.guide_path,
      w: e.width,
      h: e.height,
      s: e.duration_seconds,
      dt: e.date_ms,
    })),
  };

  await writeFile(join(ROOT, "public", "data", "index.json"), JSON.stringify(indexPayload));
  await writeFile(
    join(ROOT, "public", "data", "facets.json"),
    JSON.stringify({ meta, kinds, categories, tags, apps })
  );

  // Also emit a small generated config module with the pinned commit SHA for Workers.
  const sourceMetaTs = `// Auto-generated by scripts/sync-index.mjs — do not edit by hand.
export const SYNCED_SOURCE = {
  repo: ${JSON.stringify(REPO)},
  commit: ${JSON.stringify(commitSha)},
  commitDate: ${JSON.stringify(commitDate)},
  syncedAt: ${JSON.stringify(meta.synced_at)},
  entryCount: ${meta.counts.entries},
  videoCount: ${meta.counts.videos},
  appCount: ${meta.counts.apps},
  tagCount: ${meta.counts.tags},
  categoryCount: ${meta.counts.categories},
} as const;
`;
  await mkdir(join(ROOT, "src", "generated"), { recursive: true });
  await writeFile(join(ROOT, "src", "generated", "source-meta.ts"), sourceMetaTs);

  // Generate D1 seed.sql (single-row statements stay well under D1's statement size cap).
  const lines = [];
  lines.push("-- Generated by scripts/sync-index.mjs. Text metadata and GitHub paths only.");
  lines.push("DELETE FROM entry_tags;");
  lines.push("DELETE FROM entries_fts;");
  lines.push("DELETE FROM entries;");
  lines.push("DELETE FROM apps;");
  lines.push("DELETE FROM tags;");
  lines.push("DELETE FROM meta;");

  for (const [k, v] of Object.entries({
    source_repo: meta.source_repo,
    source_website: meta.source_website,
    source_commit: meta.source_commit,
    source_commit_date: meta.source_commit_date,
    synced_at: meta.synced_at,
    entry_count: String(meta.counts.entries),
    video_count: String(meta.counts.videos),
    app_count: String(meta.counts.apps),
  })) {
    lines.push(`INSERT INTO meta (key, value) VALUES (${sqlString(k)}, ${sqlString(v)});`);
  }

  for (const a of apps) {
    lines.push(
      `INSERT INTO apps (slug, name, entry_count, video_count, categories_json, guide_path, featured) VALUES (` +
        `${sqlString(a.slug)}, ${sqlString(a.name)}, ${a.entry_count}, ${a.video_count}, ` +
        `${sqlString(JSON.stringify(a.categories))}, ${sqlString(a.guide_path)}, ${a.featured ? 1 : 0});`
    );
  }

  for (const t of tags) {
    lines.push(
      `INSERT INTO tags (name, slug, entry_count) VALUES (${sqlString(t.name)}, ${sqlString(t.slug)}, ${t.count});`
    );
  }

  for (const e of entries) {
    const searchText = [e.code, e.title, e.app, e.category || "", e.tags.join(" "), e.description]
      .join(" ")
      .toLowerCase();
    lines.push(
      `INSERT INTO entries (reference_code, kind, app, app_slug, source_id, title, category, description, tags_json, poster_path, video_path, guide_path, width, height, duration_seconds, date_ms, has_video, search_text) VALUES (` +
        `${sqlString(e.code)}, ${sqlString(e.kind)}, ${sqlString(e.app)}, ${sqlString(e.app_slug)}, ` +
        `${sqlString(e.id)}, ${sqlString(e.title)}, ${sqlString(e.category)}, ${sqlString(e.description)}, ` +
        `${sqlString(JSON.stringify(e.tags))}, ${sqlString(e.poster_path)}, ${sqlString(e.video_path)}, ` +
        `${sqlString(e.guide_path)}, ${sqlNumber(e.width)}, ${sqlNumber(e.height)}, ` +
        `${sqlNumber(e.duration_seconds)}, ${sqlNumber(e.date_ms)}, ${e.has_video ? 1 : 0}, ${sqlString(searchText)});`
    );
    lines.push(
      `INSERT INTO entries_fts (reference_code, title, app, category, tags_text, description) VALUES (` +
        `${sqlString(e.code)}, ${sqlString(e.title)}, ${sqlString(e.app)}, ` +
        `${sqlString(e.category || "")}, ${sqlString(e.tags.join(" "))}, ${sqlString(e.description)});`
    );
    for (const tag of e.tags) {
      lines.push(
        `INSERT INTO entry_tags (reference_code, tag) VALUES (${sqlString(e.code)}, ${sqlString(tag)});`
      );
    }
  }

  await writeFile(join(ROOT, "db", "seed.sql"), lines.join("\n") + "\n");

  console.log("Sync complete:");
  console.log(JSON.stringify(meta.counts, null, 2));
}

main().catch((err) => {
  console.error("Sync failed:", err);
  process.exit(1);
});
