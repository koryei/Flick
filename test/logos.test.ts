import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const readBytes = (path: string) => readFile(new URL(`../${path}`, import.meta.url));

const APP_LOGO_DIR = "public/logos/apps";
const LOGO_SIZE = 128;

/** How a logo was found: the company's website, its App Store icon, or a mark cropped from one of the library's recording frames. */
const LOGO_KINDS = ["website", "app-store", "recording-frame"];

type ManifestEntry = { slug: string; name: string; kind: "website" | "app-store" | "recording-frame"; source: string; page: string };

const readManifest = async (): Promise<ManifestEntry[]> => JSON.parse(await read(`${APP_LOGO_DIR}/manifest.json`));

const listAppLogoFiles = async (): Promise<string[]> =>
  (await readdir(new URL(`../${APP_LOGO_DIR}/`, import.meta.url))).filter((file) => file.endsWith(".png")).sort();

/** Width and height from a PNG header, or null when the bytes are not a PNG. */
function pngSize(bytes: Buffer): { width: number; height: number } | null {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(pngSignature)) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test("every logo we host has its owner, source and permitted use written down", async () => {
  const record = await read("docs/LOGOS.md");
  const entries = await readdir(new URL("../public/logos/", import.meta.url), { withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  assert.ok(files.length > 0);
  for (const file of files) assert.match(record, new RegExp(`\\| \`${file.replace(".", "\\.")}\` \\|`), `${file} is missing from docs/LOGOS.md`);
  assert.match(record, /public\/logos\/apps\/manifest\.json/, "docs/LOGOS.md must describe the app logos and their manifest");
});

test("logos shown on the site are files we host, so the page's security rules let them load", async () => {
  const pages = await Promise.all(["public/styles.css", "public/js/connect.js"].map(read));
  const used = [...pages.join("\n").matchAll(/["'](\/logos\/[^"']+)["']/g)].map((match) => match[1]);
  assert.ok(used.length >= 3);
  for (const path of new Set(used)) await read(`public${path}`);
});

test("every app logo manifest entry has its name, kind and https source and page", async () => {
  const entries = await readManifest();
  assert.ok(entries.length > 0);
  const slugs = entries.map((entry) => entry.slug);
  assert.equal(new Set(slugs).size, slugs.length, "manifest slugs must be unique");
  for (const entry of entries) {
    assert.ok(entry.name, `${entry.slug} needs a name`);
    assert.ok(LOGO_KINDS.includes(entry.kind), `${entry.slug} kind must be one of ${LOGO_KINDS.join(", ")}`);
    assert.match(entry.source, /^https:\/\//, `${entry.slug} source must be an https URL`);
    assert.match(entry.page, /^https:\/\//, `${entry.slug} page must be an https URL`);
  }
});

test("every manifest entry has a 128 by 128 PNG file", async () => {
  for (const entry of await readManifest()) {
    const size = pngSize(await readBytes(`${APP_LOGO_DIR}/${entry.slug}.png`));
    assert.deepEqual(size, { width: LOGO_SIZE, height: LOGO_SIZE }, `${entry.slug}.png must be a ${LOGO_SIZE} by ${LOGO_SIZE} PNG`);
  }
});

test("every file in public/logos/apps is in the manifest, and every manifest entry has a file", async () => {
  const listed = new Set((await readManifest()).map((entry) => `${entry.slug}.png`));
  const files = await listAppLogoFiles();
  for (const file of files) assert.ok(listed.has(file), `${file} is not in manifest.json`);
  for (const file of listed) assert.ok(files.includes(file), `${file} is in manifest.json but has no file`);
});

test("every app logo in the manifest is wired into the catalog, and every wired path is a manifest entry", async () => {
  const catalog = await read("public/js/catalog.js");
  const wired = new Set([...catalog.matchAll(/"(\/logos\/apps\/[^"]+)"/g)].map((match) => match[1]));
  const listed = new Set((await readManifest()).map((entry) => `/logos/apps/${entry.slug}.png`));
  assert.equal(wired.size, listed.size, "OWN_ICONS and manifest.json must list the same logos");
  for (const path of listed) assert.ok(wired.has(path), `${path} is in manifest.json but not in OWN_ICONS`);
});
