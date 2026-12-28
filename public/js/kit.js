/** Builds an app kit zip in the browser from the static catalogue and GitHub files. */
import { el, icon, toast } from "./dom.js";
import { loadGuide } from "./guide.js";
import { mediaUrl } from "./media.js";
import {
  assembleKitFiles,
  contactSheetLayout,
  kitEntries,
  kitFileName,
  numberKitGroups,
} from "./kit-format.js";
import { zipStore } from "./zip.js";

const FETCH_LIMIT = 6;

async function pool(items, limit, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawBadge(ctx, cell, number, style) {
  const text = String(number);
  ctx.font = `600 13px ${style.font}`;
  const width = Math.max(26, ctx.measureText(text).width + 14);
  const x = cell.x + 8;
  const y = cell.y + 8;
  roundedRect(ctx, x, y, width, 24, 8);
  ctx.fillStyle = style.badge;
  ctx.fill();
  ctx.fillStyle = style.badgeInk;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + width / 2, y + 12.5);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function drawPlaceholder(ctx, cell, number, style, message = "") {
  roundedRect(ctx, cell.x, cell.y, cell.size, cell.size, 10);
  ctx.fillStyle = style.cell;
  ctx.fill();
  ctx.strokeStyle = style.edge;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (message) {
    ctx.fillStyle = style.soft;
    ctx.font = `500 13px ${style.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(message, cell.x + cell.size / 2, cell.y + cell.size / 2);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }
  drawBadge(ctx, cell, number, style);
}

function drawPoster(ctx, cell, number, bitmap, style) {
  ctx.fillStyle = style.background;
  ctx.fillRect(cell.x, cell.y, cell.size, cell.size);
  ctx.save();
  roundedRect(ctx, cell.x, cell.y, cell.size, cell.size, 10);
  ctx.clip();
  const scale = Math.max(cell.size / bitmap.width, cell.size / bitmap.height);
  const width = cell.size / scale;
  const height = cell.size / scale;
  ctx.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, cell.x, cell.y, cell.size, cell.size);
  ctx.restore();
  roundedRect(ctx, cell.x + 0.5, cell.y + 0.5, cell.size - 1, cell.size - 1, 9.5);
  ctx.strokeStyle = style.edge;
  ctx.lineWidth = 1;
  ctx.stroke();
  drawBadge(ctx, cell, number, style);
}

function drawSheetHeader(ctx, app, count, meta, layout) {
  const style = layout.settings;
  ctx.fillStyle = style.ink;
  ctx.font = `600 22px ${style.font}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(`${app.name} posters`, style.padding, style.padding + 22);
  ctx.fillStyle = style.soft;
  ctx.font = `400 13px ${style.font}`;
  const website = meta.source_website || "https://openui.lol/";
  const recordings = count === 1 ? "1 recording" : `${count} recordings`;
  ctx.fillText(`${recordings} · Recordings from Open UI (${website})`, style.padding, style.padding + 44);
}

async function buildKit({ app, groups, meta, onStart, onProgress, onPacking, cancelled }) {
  const numbered = numberKitGroups(groups);
  const entries = kitEntries(numbered);
  const numbers = new Map(entries.map(({ number, recording }) => [recording.code, number]));
  const tasks = [];
  if (app.guide) tasks.push({ kind: "appGuide" });
  for (const { recording } of entries) {
    if (recording.guide) tasks.push({ kind: "notes", recording });
    if (recording.poster) tasks.push({ kind: "poster", recording });
  }
  onStart(tasks.length);

  const notes = new Map();
  const posters = new Map();
  let appNotes = null;

  const layout = entries.length ? contactSheetLayout(entries.length) : null;
  const canvas = layout ? document.createElement("canvas") : null;
  let ctx = null;
  if (canvas && layout) {
    canvas.width = layout.width;
    canvas.height = layout.height;
    ctx = canvas.getContext("2d");
    ctx.fillStyle = layout.settings.background;
    ctx.fillRect(0, 0, layout.width, layout.height);
    drawSheetHeader(ctx, app, entries.length, meta, layout);
    for (const { number } of entries) drawPlaceholder(ctx, layout.cells[number - 1], number, layout.settings);
  }

  let done = 0;
  await pool(tasks, FETCH_LIMIT, async (task) => {
    if (cancelled()) return;
    if (task.kind === "appGuide") {
      try {
        appNotes = await loadGuide(app.guide);
      } catch {
        // Missing files are listed in KIT.md instead of failing the kit.
      }
    } else if (task.kind === "notes") {
      const { recording } = task;
      try {
        notes.set(recording.code, await loadGuide(recording.guide));
      } catch {
        // Missing files are listed in KIT.md instead of failing the kit.
      }
    } else {
      const { recording } = task;
      const number = numbers.get(recording.code);
      let bitmap = null;
      try {
        const url = mediaUrl(recording.poster);
        if (!url) throw new Error("No poster path");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        bitmap = await createImageBitmap(new Blob([bytes], { type: blob.type || "image/png" }));
        if (ctx && layout) drawPoster(ctx, layout.cells[number - 1], number, bitmap, layout.settings);
        posters.set(recording.code, bytes);
      } catch {
        if (ctx && layout) drawPlaceholder(ctx, layout.cells[number - 1], number, layout.settings, "Poster didn’t load");
      } finally {
        bitmap?.close?.();
      }
    }
    done += 1;
    onProgress(done, tasks.length);
  });
  if (cancelled()) return null;

  onPacking();
  let contactSheet = null;
  if (canvas && layout) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Couldn’t draw the contact sheet.");
    contactSheet = new Uint8Array(await blob.arrayBuffer());
  }
  const { files, failures } = assembleKitFiles({ app, groups: numbered, meta, appNotes, notes, posters, contactSheet });
  return { files, failures };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: filename });
  link.addEventListener("click", (event) => event.stopPropagation());
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari needs the address to stay alive until the download has taken its copy.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The button and its status line for an app page header. */
export function downloadKit({ app, groups, meta }) {
  const label = el("span", {}, "Download kit");
  const button = el(
    "button.button.is-primary.kit-download",
    { type: "button", title: "Zip of notes, posters and KIT.md" },
    el("span.button-icon", {}, icon("download")),
    label
  );
  const status = el("p.kit-status", { role: "status", "aria-live": "polite", hidden: true });

  const say = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle("is-error", isError);
    status.hidden = !text;
  };
  const setBusy = (busy, text = "Download kit") => {
    button.disabled = busy;
    if (busy) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
    label.textContent = text;
  };

  button.addEventListener("click", async () => {
    if (button.disabled) return;
    say("");
    setBusy(true, "Building kit…");
    try {
      const result = await buildKit({
        app,
        groups,
        meta,
        onStart: (total) => {
          label.textContent = total ? `Building kit… 0/${total}` : "Building kit…";
        },
        onProgress: (done, total) => {
          label.textContent = `Building kit… ${done}/${total}`;
        },
        onPacking: () => {
          label.textContent = "Packing kit…";
        },
        cancelled: () => !button.isConnected,
      });
      if (!result) return;
      const zip = zipStore(result.files);
      downloadBlob(new Blob([zip], { type: "application/zip" }), kitFileName(app));
      if (result.failures.length) {
        const count = result.failures.length;
        const message = `Kit saved. ${count === 1 ? "1 file" : `${count} files`} didn’t load; listed in KIT.md.`;
        say(message);
        toast(message);
      } else {
        toast(`${app.name} kit saved.`);
      }
    } catch (error) {
      console.error(error);
      const message = "Couldn’t build the kit. Check your connection and try again.";
      say(message, true);
      toast(message);
    } finally {
      if (button.isConnected) setBusy(false, "Download kit");
    }
  });

  return { button, status };
}
