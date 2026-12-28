/** Links to files on GitHub, and playing recordings from there. Nothing is copied to this site. */
import { blobUrl, mediaPath, rawUrl } from "./github.js";

let source = { repo: "", commit: "" };
export const setSource = (meta) => { source = { repo: meta.source_repo, commit: meta.source_commit }; };
export const getSource = () => source;

export const mediaUrl = (path) => rawUrl(source, mediaPath(path));
export const guideUrl = (path) => rawUrl(source, path);
export const githubUrl = (path, isMedia = false) =>
  blobUrl(source, isMedia ? mediaPath(path) : path) ?? `https://github.com/${source.repo}`;

/**
 * GitHub labels videos as generic files. Chrome plays them anyway, but some
 * browsers refuse, so on failure we load the file and label it as a video ourselves.
 */
export function playFrom(video, url, { onFail } = {}) {
  let retried = false;
  let objectUrl;
  video.addEventListener("error", async () => {
    if (retried || !video.isConnected) return onFail?.();
    retried = true;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      objectUrl = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: "video/mp4" }));
      if (!video.isConnected) return URL.revokeObjectURL(objectUrl);
      video.src = objectUrl;
      await video.play();
    } catch {
      onFail?.();
    }
  });
  video.src = url;
  return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
}

/* Previews inside tiles: one at a time, on hover, or centred on screen for touch. */
const LARGE_VIDEO_KB = 8000;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(hover: none)");
let active = null;

function stop() {
  if (!active) return;
  active.release();
  active.video.removeAttribute("src");
  active.video.remove();
  active.tile.classList.remove("is-playing");
  active = null;
}

function start(tile, recording) {
  if (active?.tile === tile) return;
  stop();
  const video = document.createElement("video");
  Object.assign(video, { muted: true, loop: true, playsInline: true, autoplay: true, preload: "auto", tabIndex: -1 });
  video.setAttribute("aria-hidden", "true");
  video.addEventListener("playing", () => tile.classList.add("is-playing"));
  video.addEventListener("timeupdate", () => tile.style.setProperty("--progress", video.currentTime / (video.duration || 1)));
  tile.append(video);
  active = { tile, video, release: playFrom(video, mediaUrl(recording.video), { onFail: () => active?.tile === tile && stop() }) };
}

const onScreen = new Map();
const watcher = new IntersectionObserver((changes) => {
  for (const { target, isIntersecting } of changes) {
    if (isIntersecting) onScreen.set(target, tiles.get(target));
    else { onScreen.delete(target); if (active?.tile === target) stop(); }
  }
}, { threshold: 0.75 });
const tiles = new WeakMap();

export function previewOnHover(tile, recording) {
  tiles.set(tile, recording);
  watcher.observe(tile);
  let wait;
  tile.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch" || calm.matches) return;
    wait = setTimeout(() => start(tile, recording), 110);
  });
  tile.addEventListener("pointerleave", (event) => {
    clearTimeout(wait);
    if (event.pointerType !== "touch" && active?.tile === tile) stop();
  });
}

function playCentredTile() {
  if (!touch.matches || calm.matches || navigator.connection?.saveData || document.querySelector("dialog[open]")) return;
  const distance = (tile) => {
    const box = tile.getBoundingClientRect();
    return Math.hypot(box.x + box.width / 2 - innerWidth / 2, box.y + box.height / 2 - innerHeight * 0.45);
  };
  const [nearest] = [...onScreen].filter(([tile, r]) => tile.isConnected && r.videoKb < LARGE_VIDEO_KB).sort((a, b) => distance(a[0]) - distance(b[0]));
  if (nearest) start(...nearest);
}

let idle;
addEventListener("scroll", () => { clearTimeout(idle); idle = setTimeout(playCentredTile, 350); }, { passive: true });
export const stopPreviews = stop;
export const forgetTiles = () => { stop(); onScreen.clear(); };
