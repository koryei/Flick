#!/usr/bin/env node
/**
 * Writes public/media-hints.json: where each app's icon lives on GitHub, and
 * how large each poster and video is. It reads GitHub's file listing only.
 * No image or video is downloaded, copied or hosted.
 *
 * The website uses the sizes to pick covers (a tiny poster is usually a blank
 * first frame) and to avoid auto-playing very large videos on phones.
 *
 * Run it after `npm run sync`: node scripts/build-media-hints.mjs
 */
import { readFile, writeFile } from "node:fs/promises";

const INDEX = new URL("../public/data/index.json", import.meta.url);
const OUTPUT = new URL("../public/media-hints.json", import.meta.url);
const ICON_PATH = /^library\/(by-app\/([^/]+)\/apps\/([^/]+)\/image-0\.(?:png|jpe?g|webp))$/;

const slugify = (text) =>
  text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const toKb = (bytes) => Math.max(1, Math.round(bytes / 1024));

const { meta, entries } = JSON.parse(await readFile(INDEX, "utf8"));
const response = await fetch(
  `https://api.github.com/repos/${meta.source_repo}/git/trees/${meta.source_commit}?recursive=1`,
  { headers: { "User-Agent": "cue-index-sync" } }
);
if (!response.ok) throw new Error(`GitHub file listing failed with HTTP ${response.status}`);
const listing = await response.json();
if (listing.truncated) throw new Error("GitHub returned a partial file listing; hints would be incomplete.");

const sizes = new Map(listing.tree.filter((f) => f.type === "blob").map((f) => [f.path, f.size]));
const slugByApp = new Map(entries.map((e) => [e.app, e.as]));
const knownSlugs = new Set(slugByApp.values());

const icons = {};
for (const path of sizes.keys()) {
  const match = path.match(ICON_PATH);
  if (!match) continue;
  const [, relativePath, folder, idAndName] = match;
  // Folder names normally equal the app name; the few that differ carry the name after the id.
  const nameSlug = slugify(idAndName.slice(10));
  const slug = slugByApp.get(folder) ?? (knownSlugs.has(nameSlug) ? nameSlug : slugify(folder));
  if (knownSlugs.has(slug)) icons[slug] = relativePath;
}

const kb = {};
for (const entry of entries) {
  const poster = sizes.get(`library/${entry.p}`);
  const video = sizes.get(`library/${entry.v}`);
  if (poster && video) kb[entry.code] = [toKb(poster), toKb(video)];
}

await writeFile(OUTPUT, JSON.stringify({ source_commit: meta.source_commit, icons, kb }));
console.log(`Icons: ${Object.keys(icons).length}. Sized recordings: ${Object.keys(kb).length}.`);
