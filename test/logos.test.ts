import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("every logo we host has its owner, source and permitted use written down", async () => {
  const record = await read("docs/LOGOS.md");
  const files = await readdir(new URL("../public/logos/", import.meta.url));
  assert.ok(files.length > 0);
  for (const file of files) assert.match(record, new RegExp(`\\| \`${file.replace(".", "\\.")}\` \\|`), `${file} is missing from docs/LOGOS.md`);
});

test("logos shown on the site are files we host, so the page's security rules let them load", async () => {
  const pages = await Promise.all(["public/styles.css", "public/js/connect.js"].map(read));
  const used = [...pages.join("\n").matchAll(/["'](\/logos\/[^"']+)["']/g)].map((match) => match[1]);
  assert.ok(used.length >= 3);
  for (const path of new Set(used)) await read(`public${path}`);
});
