/** Shapes and packs an app kit. Pure JS: no DOM, so tests can import it. */
import { blobUrl, mediaPath, portableGuide, rawUrl, treeUrl } from "./github.js";
import { textBytes } from "./zip.js";

export const KIT_FILE = "KIT.md";
export const CONTACT_SHEET_FILE = "contact-sheet.png";
export const APP_NOTES_FILE = "DESIGN.md";
export const posterFile = (code) => `posters/${code}.png`;
export const notesFile = (code) => `notes/${code}.md`;
export const kitFileName = (app) => `${app.slug || "app"}-kit.zip`;

const DEFAULT_WEBSITE = "https://openui.lol/";
const DEFAULT_REMOVALS = "https://github.com/koryei/Flick/blob/main/REMOVALS.txt";

export const sourceOf = (meta = {}) => ({ repo: meta.source_repo ?? "", commit: meta.source_commit ?? "" });
export const posterUrl = (meta, recording) => rawUrl(sourceOf(meta), mediaPath(recording.poster));
export const notesUrl = (meta, recording) => rawUrl(sourceOf(meta), recording.guide);
export const appNotesUrl = (meta, app) => rawUrl(sourceOf(meta), app.guide);

/** Gives each recording one number across the grouped list, starting at 1. */
export function numberKitGroups(groups) {
  let number = 0;
  return groups.map((group) => ({
    ...group,
    recordings: group.recordings.map((recording) => ({ number: ++number, recording })),
  }));
}

export function kitEntries(numberedGroups) {
  return numberedGroups.flatMap((group) => group.recordings);
}

const cleanLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

const secondsLabel = (seconds) => {
  if (seconds == null) return "";
  return seconds < 60 ? `${seconds.toFixed(1)}s` : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
};

export function buildKitMarkdown({ app, groups, meta = {}, appGuideIncluded = false, contactSheetIncluded = false, failures = [] }) {
  const source = sourceOf(meta);
  const website = meta.source_website || DEFAULT_WEBSITE;
  const removals = meta.removal_contact || DEFAULT_REMOVALS;
  const entries = kitEntries(groups).map((entry) => entry.recording);
  const count = entries.length;
  const failed = new Set(failures.map((failure) => failure.file));
  const lines = [];

  lines.push(`# ${cleanLine(app.name)} kit`, "");
  if (app.about) lines.push(cleanLine(app.about), "");
  lines.push(
    count
      ? `${count === 1 ? "1 recording" : `${count} recordings`} grouped by flow. Videos play from GitHub and aren’t included.`
      : "No recordings are listed for this app yet.",
    ""
  );
  const commit = source.repo && source.commit
    ? `commit [${source.commit.slice(0, 7)}](${treeUrl(source)})`
    : "Open UI’s GitHub";
  lines.push(
    `Recordings and DESIGN.md notes come from [Open UI](${website}) by [21ar](https://github.com/21ar/open-ui), used with permission. App interfaces belong to their owners. Files come from ${commit}. To ask for a removal, [open a pull request](${removals}).`,
    ""
  );

  lines.push("## What’s inside", "");
  lines.push(`- \`${KIT_FILE}\` — this list`);
  if (contactSheetIncluded) lines.push(`- \`${CONTACT_SHEET_FILE}\` — all posters in the order numbered below`);
  if (appGuideIncluded) lines.push(`- \`${APP_NOTES_FILE}\` — the app’s design notes`);
  if (entries.some((recording) => recording.guide && !failed.has(notesFile(recording.code)))) {
    lines.push("- `notes/` — DESIGN.md notes for each recording that has them");
  }
  if (entries.some((recording) => recording.poster && !failed.has(posterFile(recording.code)))) {
    lines.push("- `posters/` — poster PNG for each recording");
  }
  lines.push("");

  if (!count) lines.push("## Recordings", "", "No recordings for this app yet.", "");
  for (const group of groups) {
    lines.push(`## ${cleanLine(group.label)}`, "");
    for (const { number, recording } of group.recordings) {
      lines.push(`### ${number}. ${cleanLine(recording.title)}`, "");
      const facts = [];
      const duration = secondsLabel(recording.seconds);
      if (duration) facts.push(duration);
      facts.push(`reference \`${recording.code}\``);
      lines.push(facts.join(" · "), "");
      if (recording.description) lines.push(cleanLine(recording.description), "");

      const links = [];
      const video = blobUrl(source, mediaPath(recording.video));
      if (video) links.push(`[Video on GitHub](${video})`);
      const guide = blobUrl(source, recording.guide);
      if (guide) links.push(`[DESIGN.md on GitHub](${guide})`);
      if (recording.guide && !failed.has(notesFile(recording.code))) links.push(`Notes: \`${notesFile(recording.code)}\``);
      if (recording.poster && !failed.has(posterFile(recording.code))) links.push(`Poster: \`${posterFile(recording.code)}\``);
      if (links.length) lines.push(links.join(" · "), "");
    }
  }

  if (failures.length) {
    lines.push("## Files that didn’t load", "");
    lines.push("GitHub didn’t send these files while the kit was built. Links to try again:", "");
    for (const failure of failures) lines.push(`- ${cleanLine(failure.label)}: ${failure.url ?? ""}`);
    lines.push("");
  }
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

export function assembleKitFiles({ app, groups, meta = {}, appNotes = null, notes = new Map(), posters = new Map(), contactSheet = null }) {
  const source = sourceOf(meta);
  const entries = kitEntries(groups);
  const failures = [];
  const appGuideIncluded = Boolean(app.guide && typeof appNotes === "string");
  if (app.guide && !appGuideIncluded) {
    failures.push({ file: APP_NOTES_FILE, label: `${app.name} DESIGN.md`, url: appNotesUrl(meta, app) });
  }
  for (const { number, recording } of entries) {
    if (recording.guide && !notes.has(recording.code)) {
      failures.push({
        file: notesFile(recording.code),
        label: `Notes for ${number}. ${cleanLine(recording.title)}`,
        url: notesUrl(meta, recording),
      });
    }
    if (recording.poster && !posters.has(recording.code)) {
      failures.push({
        file: posterFile(recording.code),
        label: `Poster for ${number}. ${cleanLine(recording.title)}`,
        url: posterUrl(meta, recording),
      });
    }
  }

  const contactSheetIncluded = Boolean(contactSheet && entries.length);
  const kitText = buildKitMarkdown({ app, groups, meta, appGuideIncluded, contactSheetIncluded, failures });
  const files = [{ name: KIT_FILE, data: textBytes(kitText) }];
  if (contactSheetIncluded) files.push({ name: CONTACT_SHEET_FILE, data: contactSheet });
  if (appGuideIncluded) files.push({ name: APP_NOTES_FILE, data: textBytes(portableGuide(appNotes, app.guide, source)) });
  for (const { recording } of entries) {
    if (recording.guide && notes.has(recording.code)) {
      files.push({ name: notesFile(recording.code), data: textBytes(portableGuide(notes.get(recording.code), recording.guide, source)) });
    }
  }
  for (const { recording } of entries) {
    if (recording.poster && posters.has(recording.code)) files.push({ name: posterFile(recording.code), data: posters.get(recording.code) });
  }
  return { files, failures, kitText };
}

export const CONTACT_SHEET = {
  columns: 6,
  minColumns: 2,
  padding: 24,
  gap: 16,
  cellSize: 200,
  headerHeight: 64,
  background: "#ffffff",
  ink: "#1b181c",
  soft: "#6a5d60",
  cell: "#f6ebe3",
  edge: "rgba(27, 24, 28, 0.12)",
  badge: "#1b181c",
  badgeInk: "#fff5ee",
  font: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};

export function contactSheetLayout(count, options = {}) {
  const settings = { ...CONTACT_SHEET, ...options };
  const columns = Math.max(1, Math.min(settings.columns, Math.max(settings.minColumns, count)));
  const rows = Math.ceil(count / columns);
  const width = settings.padding * 2 + columns * settings.cellSize + (columns - 1) * settings.gap;
  const height =
    settings.padding * 2 + settings.headerHeight + (rows ? rows * settings.cellSize + (rows - 1) * settings.gap : 0);
  const cells = Array.from({ length: count }, (_, index) => ({
    index,
    number: index + 1,
    x: settings.padding + (index % columns) * (settings.cellSize + settings.gap),
    y: settings.padding + settings.headerHeight + Math.floor(index / columns) * (settings.cellSize + settings.gap),
    size: settings.cellSize,
  }));
  return { width, height, columns, rows, cells, settings };
}
