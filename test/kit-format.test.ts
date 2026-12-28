import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

// @ts-expect-error The website ships as plain JavaScript without type files.
import { appFlowGroups, createCatalog } from "../public/js/catalog.js";
// @ts-expect-error The website ships as plain JavaScript without type files.
import { blobUrl, mediaPath, portableGuide, rawUrl } from "../public/js/github.js";
// @ts-expect-error The website ships as plain JavaScript without type files.
import {
  APP_NOTES_FILE,
  CONTACT_SHEET_FILE,
  assembleKitFiles,
  buildKitMarkdown,
  contactSheetLayout,
  kitEntries,
  kitFileName,
  notesFile,
  numberKitGroups,
  posterFile,
} from "../public/js/kit-format.js";
// @ts-expect-error The website ships as plain JavaScript without type files.
import { crc32, textBytes, zipStore } from "../public/js/zip.js";

const readJson = async (path: string) => JSON.parse(await readFile(new URL(`../public/${path}`, import.meta.url), "utf8"));
const catalog = createCatalog(
  await readJson("data/index.json"),
  await readJson("data/facets.json"),
  await readJson("media-hints.json"),
  await readJson("data/taxonomy.json")
);

function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eocd = zip.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50);
  assert.equal(view.getUint16(eocd + 20, true), 0);
  const count = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const entries: Array<{ name: string; method: number; flags: number; crc: number; data: Uint8Array }> = [];
  let offset = centralOffset;
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(offset, true), 0x02014b50);
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength));
    assert.equal(view.getUint32(localOffset, true), 0x04034b50);
    assert.equal(view.getUint16(localOffset + 6, true), flags);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const dataStart = localOffset + 30 + localNameLength;
    entries.push({ name, method, flags, crc, data: zip.subarray(dataStart, dataStart + size) });
    offset += 46 + nameLength;
  }
  assert.equal(offset, eocd);
  return entries;
}

const bevelKit = () => {
  const app = catalog.apps.get("bevel");
  const groups = appFlowGroups(catalog, app);
  return { app, groups, numbered: numberKitGroups(groups), entries: kitEntries(numberKitGroups(groups)) };
};

describe("App kit files", () => {
  it("writes a valid stored zip with matching names, CRCs and data", () => {
    assert.equal(crc32(textBytes("123456789")), 0xcbf43926);
    const files = [
      { name: "KIT.md", data: "# Bevel kit\n" },
      { name: "posters/123.png", data: new Uint8Array([137, 80, 78, 71]) },
    ];
    const zip = zipStore(files, { date: new Date(2026, 0, 2, 3, 4, 6) });
    const entries = readZip(zip);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].name, "KIT.md");
    assert.equal(entries[0].method, 0);
    assert.equal(entries[0].flags, 0x0800);
    assert.equal(entries[0].crc, crc32(textBytes("# Bevel kit\n")));
    assert.equal(new TextDecoder().decode(entries[0].data), "# Bevel kit\n");
    assert.equal(entries[1].name, "posters/123.png");
    assert.deepEqual([...entries[1].data], [137, 80, 78, 71]);

    const empty = zipStore([]);
    assert.equal(empty.length, 22);
    assert.equal(readZip(empty).length, 0);
  });

  it("builds links for indexed paths and makes DESIGN.md notes portable", () => {
    const source = { repo: "21ar/open-ui", commit: "abc123" };
    assert.equal(
      rawUrl(source, mediaPath("by-app/LG Electronics/motion/199/video.mp4")),
      "https://raw.githubusercontent.com/21ar/open-ui/abc123/library/by-app/LG%20Electronics/motion/199/video.mp4"
    );
    assert.equal(mediaPath("library/x.png"), "library/x.png");
    assert.equal(rawUrl(source, mediaPath("../secret.txt")), null);
    assert.equal(blobUrl(source, "guides/references/1/DESIGN.md"), "https://github.com/21ar/open-ui/blob/abc123/guides/references/1/DESIGN.md");

    const note = portableGuide("# Note\n\n[Next](other.md)\n\n<img src=\"shot.png\">", "guides/references/1/DESIGN.md", source);
    assert.match(note, /^<!-- From Open UI \(https:\/\/openui\.lol\/\) by 21ar\. Source: https:\/\/github\.com\/21ar\/open-ui\/blob\/abc123\/guides\/references\/1\/DESIGN\.md -->/);
    assert.ok(note.includes("https://github.com/21ar/open-ui/blob/abc123/guides/references/1/other.md"));
    assert.ok(note.includes("https://github.com/21ar/open-ui/raw/abc123/guides/references/1/shot.png"));
  });

  it("drops malformed and javascript links from portable notes", () => {
    const source = { repo: "21ar/open-ui", commit: "abc123" };
    const note = portableGuide(
      "# Note\n\n[broken](//[bad) [script](javascript:alert(1)) ![image](javascript:alert(2)) " +
        "<img src=\"javascript:alert(3)\"> <img src=\"//[bad\">\n\n[ok](next.md)",
      "guides/references/1/DESIGN.md",
      source
    );
    assert.ok(note.includes("broken"));
    assert.ok(note.includes("script"));
    assert.ok(!note.includes("javascript:"));
    assert.ok(!note.includes("//[bad"));
    assert.ok(!note.includes("![image]"));
    assert.ok(note.includes("[ok](https://github.com/21ar/open-ui/blob/abc123/guides/references/1/next.md)"));
  });

  it("groups Bevel recordings and numbers them to match the contact sheet", () => {
    const { app, groups, numbered, entries } = bevelKit();
    assert.equal(entries.length, app.recordings.length);
    assert.equal(new Set(entries.map(({ recording }: any) => recording.code)).size, entries.length);
    assert.deepEqual(
      entries.map(({ number }: any) => number),
      Array.from({ length: entries.length }, (_, index) => index + 1)
    );
    assert.ok(groups.length > 1);
    assert.equal(groups.reduce((sum: number, group: any) => sum + group.recordings.length, 0), entries.length);
    assert.equal(numbered[0].recordings[0].number, 1);
    assert.ok(numbered.every((group: any) => group.recordings.every((entry: any) => entry.recording.appSlug === "bevel")));

    const layout = contactSheetLayout(entries.length);
    assert.equal(layout.cells.length, entries.length);
    assert.deepEqual(
      layout.cells.map((cell: any) => cell.number),
      entries.map(({ number }: any) => number)
    );
    assert.equal(layout.columns, 6);
    assert.ok(layout.width > 0 && layout.height > 0);
    assert.equal(contactSheetLayout(0).cells.length, 0);
  });

  it("writes KIT.md with flow groups, numbered details, GitHub links and credit", () => {
    const { app, numbered, entries } = bevelKit();
    const markdown = buildKitMarkdown({
      app,
      groups: numbered,
      meta: catalog.meta,
      appGuideIncluded: true,
      contactSheetIncluded: true,
    });

    assert.ok(markdown.startsWith("# Bevel kit\n"));
    assert.ok(markdown.includes("https://openui.lol/"));
    assert.ok(markdown.includes("https://github.com/21ar/open-ui"));
    assert.ok(markdown.includes("used with permission"));
    assert.ok(markdown.includes(`commit [${catalog.meta.source_commit.slice(0, 7)}]`));
    assert.ok(markdown.includes("[open a pull request](https://github.com/koryei/Flick/blob/main/REMOVALS.txt)"));
    assert.ok(markdown.includes("Videos play from GitHub and aren’t included."));
    assert.ok(markdown.includes("- `DESIGN.md`"));
    assert.ok(markdown.includes(`- \`${CONTACT_SHEET_FILE}\``));
    assert.ok(!markdown.includes("videos/"));

    for (const group of numbered) {
      assert.ok(markdown.includes(`## ${group.label}`), group.label);
    }
    let last = -1;
    for (const { number, recording } of entries) {
      const heading = `### ${number}. ${recording.title}`;
      const at = markdown.indexOf(heading);
      assert.ok(at > last, heading);
      last = at;
      assert.ok(markdown.includes(`reference \`${recording.code}\``));
      assert.ok(markdown.includes(`Notes: \`${notesFile(recording.code)}\``));
      assert.ok(markdown.includes(`Poster: \`${posterFile(recording.code)}\``));
      const video = `https://github.com/21ar/open-ui/blob/${catalog.meta.source_commit}/library/${recording.video.split("/").map(encodeURIComponent).join("/")}`;
      assert.ok(markdown.includes(`[Video on GitHub](${video})`));
      assert.ok(markdown.includes(`https://github.com/21ar/open-ui/blob/${catalog.meta.source_commit}/${recording.guide}`));
    }

    const bare = buildKitMarkdown({ app, groups: numbered, meta: catalog.meta });
    assert.ok(!bare.includes("`contact-sheet.png`"));
    assert.ok(!bare.includes("`DESIGN.md`"));

    const empty = buildKitMarkdown({ app: { name: "Empty App", about: "" }, groups: [], meta: catalog.meta });
    assert.ok(empty.includes("No recordings are listed for this app yet."));
    assert.ok(empty.includes("https://openui.lol/"));
    assert.equal(kitFileName(app), "bevel-kit.zip");
  });

  it("packs notes, posters and KIT.md, keeping going and listing files that failed", () => {
    const { app, numbered, entries } = bevelKit();
    const [, second] = entries;
    const notes = new Map(
      entries
        .filter(({ recording }: any) => recording.code !== second.recording.code)
        .map(({ recording }: any) => [recording.code, "# Note\n\n[Next](other.md)"])
    );
    const posters = new Map(
      entries
        .filter(({ recording }: any) => recording.code !== second.recording.code)
        .map(({ recording }: any) => [recording.code, new Uint8Array([137, 80])])
    );

    const { files, failures, kitText } = assembleKitFiles({
      app,
      groups: numbered,
      meta: catalog.meta,
      appNotes: null,
      notes,
      posters,
      contactSheet: new Uint8Array([1, 2, 3]),
    });

    assert.deepEqual(
      failures.map((failure: any) => failure.file).sort(),
      [APP_NOTES_FILE, notesFile(second.recording.code), posterFile(second.recording.code)].sort()
    );
    assert.ok(failures.find((failure: any) => failure.file === APP_NOTES_FILE).url.endsWith(app.guide));
    assert.ok(failures.find((failure: any) => failure.file === posterFile(second.recording.code)).url.includes("/library/"));
    assert.ok(failures.find((failure: any) => failure.file === notesFile(second.recording.code)).url.endsWith(second.recording.guide));
    assert.ok(kitText.includes("## Files that didn’t load"));
    assert.ok(kitText.includes(`Notes for ${second.number}. ${second.recording.title}`));
    assert.ok(kitText.includes(`Poster for ${second.number}. ${second.recording.title}`));
    assert.ok(!kitText.includes(`Notes: \`${notesFile(second.recording.code)}\``));
    assert.ok(!kitText.includes(`Poster: \`${posterFile(second.recording.code)}\``));
    assert.ok(!kitText.includes("- `DESIGN.md`"));

    const names = files.map((file: any) => file.name);
    assert.equal(names[0], "KIT.md");
    assert.ok(names.includes(CONTACT_SHEET_FILE));
    assert.ok(!names.includes(APP_NOTES_FILE));
    assert.ok(!names.includes(notesFile(second.recording.code)));
    assert.ok(!names.includes(posterFile(second.recording.code)));
    assert.equal(names.filter((name: string) => name.startsWith("notes/")).length, entries.length - 1);
    assert.equal(names.filter((name: string) => name.startsWith("posters/")).length, entries.length - 1);

    const firstNote = new TextDecoder().decode(files.find((file: any) => file.name === notesFile(entries[0].recording.code)).data);
    assert.match(firstNote, /^<!-- From Open UI \(https:\/\/openui\.lol\/\) by 21ar\./);
    assert.ok(firstNote.includes(`${entries[0].recording.guide.split("/").slice(0, -1).join("/")}/other.md`));

    const complete = assembleKitFiles({
      app,
      groups: numbered,
      meta: catalog.meta,
      appNotes: "# App notes",
      notes: new Map(entries.map(({ recording }: any) => [recording.code, "# Note"])),
      posters: new Map(entries.map(({ recording }: any) => [recording.code, new Uint8Array([137, 80])])),
      contactSheet: new Uint8Array([1]),
    });
    assert.equal(complete.failures.length, 0);
    const appNotesFile = complete.files.find((file: any) => file.name === APP_NOTES_FILE);
    assert.ok(appNotesFile);
    assert.match(new TextDecoder().decode(appNotesFile.data), /^<!-- From Open UI \(https:\/\/openui\.lol\/\) by 21ar\./);
    const zip = zipStore(complete.files);
    assert.equal(readZip(zip).length, complete.files.length);
  });
});
