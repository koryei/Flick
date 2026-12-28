/** One recording, opened over the page it came from: player, tags, and its DESIGN.md. */
import { mainGesture, similarTo } from "./catalog.js";
import { copyButton, el, icon, seconds } from "./dom.js";
import { copyGuideButton, guidePanel } from "./guide.js";
import { githubUrl, mediaUrl, playFrom, stopPreviews } from "./media.js";
import { move } from "./motion.js";
import { appIcon, recordingCard, recordingsLink } from "./parts.js";

const FRAME = 1 / 30;
const SPEEDS = [1, 0.5, 0.25];
const TAG_ROWS = [["flow", "Flow"], ["screen", "Screen"], ["element", "Elements"], ["gesture", "Gestures"], ["motion", "Motion"]];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const dialog = document.getElementById("detail");
let release = () => {};
let shown = null;
let player = null;

function buildPlayer(recording) {
  const video = el("video", { muted: true, loop: true, playsInline: true, preload: "auto", poster: mediaUrl(recording.poster), "aria-label": `Recording: ${recording.title}` });
  const stage = el(`div.stage.is-${recording.kind}`, {}, video);
  const button = (label, name, onclick) => el("button.icon-button", { type: "button", "aria-label": label, title: label, onclick }, icon(name));
  const time = el("span.time", {}, `0:00 / ${seconds(recording.seconds)}`);
  const scrub = el("input.scrub", { type: "range", min: 0, max: recording.seconds ?? 1, step: 0.01, value: 0, "aria-label": "Position in recording" });
  const length = () => video.duration || recording.seconds || 1;

  const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause());
  const step = (direction) => {
    video.pause();
    video.currentTime = Math.min(Math.max(video.currentTime + direction * FRAME, 0), length());
  };
  const play = button("Play", "play", toggle);
  play.classList.add("is-play");
  const speed = el("button.speed", { type: "button", "aria-label": "Speed: 1×", onclick: () => {
    video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
    speed.textContent = `${video.playbackRate}×`;
    speed.setAttribute("aria-label", `Speed: ${video.playbackRate}×`);
  } }, "1×");
  const showState = () => {
    const label = video.paused ? "Play" : "Pause";
    play.replaceChildren(icon(video.paused ? "play" : "pause"));
    play.setAttribute("aria-label", label);
    play.title = label;
  };
  const showTime = () => {
    scrub.value = video.currentTime;
    scrub.parentElement?.style.setProperty("--progress", video.currentTime / length());
    scrub.setAttribute("aria-valuetext", `${video.currentTime.toFixed(1)} seconds`);
    time.textContent = `${seconds(video.currentTime)} / ${seconds(length())}`;
  };
  // Follow the video every frame while it plays, so the marker glides instead of jumping.
  const follow = () => { if (!video.isConnected) return; showTime(); if (!video.paused) requestAnimationFrame(follow); };

  video.addEventListener("play", () => { showState(); follow(); });
  video.addEventListener("pause", showState);
  video.addEventListener("seeked", showTime);
  video.addEventListener("loadedmetadata", () => { scrub.max = length(); showTime(); });
  video.addEventListener("waiting", () => stage.classList.add("is-loading"));
  for (const ready of ["playing", "canplay"]) video.addEventListener(ready, () => stage.classList.remove("is-loading"));
  video.addEventListener("click", toggle);
  scrub.addEventListener("input", () => { video.pause(); video.currentTime = Number(scrub.value); });

  const start = () => {
    stage.classList.add("is-loading");
    release = playFrom(video, mediaUrl(recording.video), { onFail: () => {
      stage.classList.remove("is-loading");
      stage.append(el("p.stage-error", {}, "GitHub didn’t send this recording. ", el("a", { href: githubUrl(recording.video, true) }, "Watch it on GitHub")));
    } });
    if (!calm.matches) video.play().catch(() => {});
  };
  return { stage, toggle, step, start,
    controls: el("div.controls", {}, play, button("Back one frame", "left", () => step(-1)), button("Forward one frame", "right", () => step(1)), el("div.scrub-line", {}, scrub), time, speed) };
}

function tagRows(recording, catalog) {
  const rows = TAG_ROWS.filter(([key]) => recording.groups[key].length).map(([key, label]) =>
    el("div.tag-row", {}, el("dt", {}, label), el("dd", {}, [...recording.values[key]].map((slug) =>
      el("a.tag", { href: recordingsLink({ [key]: slug }) }, catalog.names[key].get(slug))))));
  if (recording.groups.other.length) {
    rows.push(el("div.tag-row", {}, el("dt", {}, "Also tagged"), el("dd", {}, recording.groups.other.map((tag) =>
      el("a.tag", { href: recordingsLink({ q: tag }) }, tag)))));
  }
  return el("dl.tags", {}, rows);
}

function build(recording, { catalog, sequence, go, close }) {
  const app = catalog.apps.get(recording.appSlug);
  const at = sequence.indexOf(recording.code);
  const neighbour = (offset) => (at < 0 ? undefined : sequence[at + offset]);
  const arrow = (label, name, code, step) => el("button.icon-button", { type: "button", "aria-label": label, title: label, disabled: !code, onclick: (event) => go(code, event.detail ? step : 0) }, icon(name));
  const fromApp = app.recordings.filter((r) => r !== recording).slice(0, 5);
  const gesture = mainGesture(catalog, recording);
  const sameGesture = similarTo(catalog, recording, 5, gesture);
  const related = (title, items, options) => items.length > 0 && el("section", {}, el("h2", {}, title), el("div.grid.is-related", {}, items.map((r) => recordingCard(r, catalog.apps.get(r.appSlug), options))));
  player = buildPlayer(recording);
  player.previous = () => neighbour(-1) && go(neighbour(-1), 0);
  player.next = () => neighbour(1) && go(neighbour(1), 0);

  return el("div.detail", {},
    el("div.detail-bar", {},
      el("a.detail-app", { href: `/apps/${app.slug}` }, appIcon(app), el("span", {}, app.name)),
      arrow("Previous recording", "left", neighbour(-1), -1), arrow("Next recording", "right", neighbour(1), 1),
      el("button.icon-button", { type: "button", "aria-label": "Close", title: "Close", onclick: close }, icon("close"))),
    el("div.detail-body", {},
      el("div.detail-stage", {}, player.stage, player.controls),
      el("div.detail-info", {},
        el("h1", { id: "detail-title", tabIndex: -1 }, recording.title),
        el("p.detail-about", {}, recording.description),
        el("div.actions", {},
          recording.guide && copyGuideButton(recording.guide, { className: "button is-primary" }),
          copyButton("Copy link", () => `${location.origin}/?code=${recording.code}`, { iconName: "link" })),
        tagRows(recording, catalog),
        el("p.source", {}, "Full credit to ", el("a", { href: "https://openui.lol/" }, "Open UI"), " for this recording and its notes. Played from ", el("a", { href: githubUrl(recording.video, true) }, "their GitHub"), ". Reference ", el("span.code", {}, recording.code), ". The interface belongs to its owner."),
        recording.guide && guidePanel({ path: recording.guide, withCopy: false }))),
    el("div.detail-more", {},
      related(gesture ? "Same gesture, other apps" : "Similar in other apps", sameGesture),
      related(`More from ${app.name}`, fromApp, { hideApp: true })));
}

/** Lends the travelling name to the tile, then to the player, so the browser moves one into the other. */
const pictureTravels = (from, to) => ({
  before() { if (from) from.style.viewTransitionName = "recording"; },
  after() { if (from) from.style.viewTransitionName = ""; const target = to(); if (target) target.style.viewTransitionName = "recording"; },
  done() { for (const node of [from, to()]) if (node) node.style.viewTransitionName = ""; },
});

const visibleTile = (code, place = "#main") => [...document.querySelectorAll(`${place} .tile[data-code="${code}"]`)].find((tile) => {
  const box = tile.getBoundingClientRect();
  return box.bottom > 0 && box.top < innerHeight;
});
const stageNow = () => dialog.querySelector(".stage");

export function showDetail(recording, context) {
  if (shown === recording.code) return;
  const wasOpen = dialog.open;
  stopPreviews();
  release();
  shown = recording.code;
  const content = build(recording, context);
  const change = () => {
    dialog.replaceChildren(content);
    dialog.scrollTop = 0;
    if (!wasOpen) dialog.showModal();
    dialog.querySelector("h1").focus({ preventScroll: true });
  };
  // Opened from a tile, the tile grows into the player. The arrow buttons slide sideways; arrow keys only fade.
  if (!wasOpen) move("open", change, { parts: pictureTravels(visibleTile(recording.code), stageNow) });
  else if (context.step === undefined) move("open", change, { parts: pictureTravels(visibleTile(recording.code, "#detail"), stageNow) });
  else if (context.step === 0) move("fade", change);
  else move(context.step > 0 ? "next" : "previous", change, { parts: pictureTravels(stageNow(), stageNow) });
  player.start();
}

export function hideDetail() {
  if (!shown) return;
  const tile = visibleTile(shown);
  shown = null;
  release();
  release = () => {};
  move("close", () => { dialog.close(); dialog.replaceChildren(); }, { parts: pictureTravels(tile && stageNow(), () => tile) });
}

export function wireDetail(close) {
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener("keydown", (event) => {
    if (event.target.matches("input") || event.metaKey || event.ctrlKey || event.altKey) return;
    const onButton = event.target.closest("button, a");
    const actions = { ArrowLeft: player.previous, ArrowRight: player.next, ",": () => player.step(-1), ".": () => player.step(1), ...(onButton ? {} : { " ": player.toggle }) };
    if (!actions[event.key]) return;
    event.preventDefault();
    actions[event.key]();
  });
}
