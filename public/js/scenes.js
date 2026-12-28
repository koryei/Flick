/**
 * The dot pictures at the top of each page. Every one shows what the page holds,
 * drawn on the same grid as the hero, and moves once when the page opens.
 *
 * A scene answers one question for each dot on the grid: at moment t (0 to 1),
 * which colour is it? Returning nothing leaves the page colour showing.
 */
import { el } from "./dom.js";
import { box, clamp, easeOut, inside, paintScene, playOnce } from "./dots.js";

/** Every scene is drawn on an 84 by 42 sheet, then fitted to the screen. */
const SHEET = { columns: 84, rows: 42 };
const mix = (a, b, t) => a + (b - a) * t;
/** Turns the overall moment into one for item i, so items follow each other. */
const after = (t, i, step) => easeOut(clamp((t * (1 + step * i) - step * i)));
/** Faint dots that thicken to the right, so every picture sits in the same air as the hero. */
const air = (x) => ["dots", clamp((x - 8) / 84) * 0.62];

/* Apps: a tilted home screen, with one icon lifted out of it. */
const PITCH = 16;
const ICON_COLOURS = ["cue", "night", "butter", "cream"];
const LIFTED = { column: 1, row: 0 };
const GLYPHS = [
  (u, v) => Math.hypot(u, v) < 3,
  (u, v) => Math.abs(Math.abs(u) + Math.abs(v) - 3) < 1,
  (u, v) => Math.abs(u) < 3.4 && (Math.abs(v - 1.6) < 0.8 || Math.abs(v + 1.6) < 0.8),
  (u, v) => Math.abs(Math.hypot(u, v) - 3) < 0.9,
  (u, v) => v < 3 && v > -3 && Math.abs(u) < (v + 3.4) * 0.62,
];
function apps(x, y, t, speckle) {
  const [u, v] = inside(x, y, { cx: 43, cy: 21, turn: -0.16 });
  const icon = (column, row, dx = 0, dy = 0) => {
    if (Math.abs(column) > 2 || Math.abs(row) > 1) return null;
    const a = u - column * PITCH - dx, b = v - row * PITCH - dy;
    const size = 12.5 * mix(0.3, 1, after(t, Math.abs(column) + Math.abs(row), 0.18));
    if (box(a, b, { cx: 0, cy: 0, w: size, h: size, r: size * 0.28 }) >= 0) return null;
    const n = Math.abs(column * 3 + row * 5 + 20);
    const colour = ICON_COLOURS[n % 4];
    return GLYPHS[n % 5](a, b) ? [colour === "night" ? "pink" : "night"] : [colour];
  };
  const lift = easeOut(clamp(t * 1.6 - 0.6));
  const top = icon(LIFTED.column, LIFTED.row, 3 * lift, -5 * lift);
  if (top) return top;
  if (lift > 0 && icon(LIFTED.column, LIFTED.row, 3 * lift - 1.6 * lift, -3 * lift)) return ["night"];
  const column = Math.round(u / PITCH), row = Math.round(v / PITCH);
  if (column === LIFTED.column && row === LIFTED.row) {
    return box(u - column * PITCH, v - row * PITCH, { cx: 0, cy: 0, w: 12.5, h: 12.5, r: 3.5 }) < 0 && speckle(0.3) ? ["night"] : air(x);
  }
  return icon(column, row) ?? air(x);
}

/* Flows: one card carried through three screens. */
const SCREENS = [18, 44, 70].map((cx, i) => ({ cx, cy: 27 - i * 2.5, w: 19, h: 38, r: 4, turn: 0 }));
const cardOnFlow = (t) => ({ cx: mix(18, 70, t), cy: mix(25, 20, t) - Math.abs(Math.sin(t * Math.PI * 2)) * 7, w: 13, h: 9, r: 2, turn: Math.sin(t * Math.PI * 2) * 0.22 });
function flows(x, y, t, speckle) {
  const now = cardOnFlow(t);
  if (box(x, y, now) < 0) {
    const [u, v] = inside(x, y, now);
    return (Math.abs(v + 1.2) < 0.7 && Math.abs(u) < 4) || (Math.abs(v - 1.4) < 0.7 && u > -4.5 && u < 1) ? ["night"] : ["butter"];
  }
  if (box(x - 1.3, y - 1.5, now) < 0) return ["night"];
  for (let i = 1; i <= 5; i += 1) {
    const past = t - i * 0.05;
    if (past > 0 && t < 1 && box(x, y, cardOnFlow(past)) < 0) return speckle(0.8 - i * 0.13) ? ["pink"] : null;
  }
  for (const [i, screen] of SCREENS.entries()) {
    const edge = box(x, y, screen);
    if (edge < 0) {
      if (edge > -1.6) return ["pink"];
      const v = y - screen.cy, u = x - screen.cx;
      if (Math.abs(v + 15) < 0.8 && Math.abs(u) < 2.5) return ["pink"];
      // Each screen the card has visited lights up its own button.
      const done = t > i * 0.48 - 0.02;
      if (box(u, v, { cx: 0, cy: 13, w: 12, h: 4.4, r: 2 }) < 0) return [done ? "cue" : "night-line"];
      if (Math.abs(v - 7) < 0.7 && Math.abs(u) < 5 - i) return ["night-line"];
      return ["night"];
    }
    if (box(x - 1.6, y - 1.2, screen) < 0) return ["night"];
  }
  return ["cue-shade", clamp((x - 8) / 84) * 0.62];
}

/* Elements: a switch turning on, and a slider following it. */
function elements(x, y, t) {
  const track = { cx: 50, cy: 15, w: 46, h: 21, r: 10.5, turn: -0.08 };
  const [u, v] = inside(x, y, track);
  const knob = mix(-12.5, 12.5, t);
  if (Math.hypot(u - knob, v) < 8) return ["cream"];
  if (box(x, y, track) < 0) {
    if (Math.hypot(u - knob - 1.4, v - 1.6) < 8) return ["night"];
    return u < knob ? ["cue"] : ["night-line"];
  }
  const slide = { cx: 50, cy: 35, w: 60, h: 3.4, r: 1.7, turn: -0.08 };
  const [a, b] = inside(x, y, slide);
  const at = mix(-26, 14, after(t, 1, 0.35));
  if (Math.hypot(a - at, b) < 4) return ["butter"];
  if (box(x, y, slide) < 0) return a < at ? ["pink"] : ["night-line"];
  return air(x);
}

/* Categories: a hand of cards fanning out. */
const FAN = ["cream", "cue", "pink", "night"];
function categories(x, y, t) {
  const pivot = { x: 50, y: 58 };
  for (let i = FAN.length - 1; i >= 0; i -= 1) {
    const turn = mix(-0.05, (i - 1.5) * 0.34, t);
    const reach = 34;
    const card = { cx: pivot.x + Math.sin(turn) * reach, cy: pivot.y - Math.cos(turn) * reach, w: 21, h: 29, r: 3, turn };
    if (box(x, y, card) < 0) {
      const [u, v] = inside(x, y, card);
      const ink = FAN[i] === "night" ? "butter" : "night";
      if (Math.hypot(u + 5.2, v + 9) < 2.6) return [ink];
      if (Math.abs(v + 9) < 0.7 && u > -0.5 && u < 7) return [ink];
      return [FAN[i]];
    }
    if (box(x - 1.3, y - 0.6, card) < 0) return ["night"];
  }
  return air(x);
}

/* Connect: a plug going into its socket. */
function connect(x, y, t) {
  const turn = -0.14;
  const [u, v] = inside(x, y, { cx: 46, cy: 21, turn });
  const gap = mix(20, 1.5, t);
  if (box(u, v, { cx: -15, cy: 0, w: 27, h: 27, r: 6 }) < 0) {
    if (u > -9 && (Math.abs(v - 6) < 2.2 || Math.abs(v + 6) < 2.2)) return u < gap - 1 ? ["cream"] : ["pink"];
    return Math.hypot(u + 21, v) < 1.8 ? [t > 0.92 ? "pink" : "cue"] : ["night"];
  }
  if (u > gap - 10 && u < gap && (Math.abs(v - 6) < 1.7 || Math.abs(v + 6) < 1.7)) return ["night"];
  if (box(u, v, { cx: gap + 10, cy: 0, w: 20, h: 23, r: 5 }) < 0) return Math.abs(v) < 6 && (Math.abs(u - gap - 7) < 0.8 || Math.abs(u - gap - 11) < 0.8) ? ["night"] : ["cue"];
  if (u > gap + 19 && Math.abs(v - Math.sin((u - gap) / 7) * 2.4) < 2.2) return ["night"];
  // A burst where they meet.
  const spark = clamp((t - 0.72) / 0.28);
  const far = Math.hypot(u - 0.5, v), angle = Math.atan2(v, u - 0.5);
  if (spark > 0 && Math.abs(far - mix(12, 19, spark)) < 2.2 && Math.cos(angle * 10) > 0.35 && Math.abs(Math.sin(angle)) > 0.75) return ["cue"];
  return air(x);
}

/* About: a recording being made. The frame closes in and the light comes on. */
function about(x, y, t) {
  const u = x - 43, v = y - 21;
  const w = mix(40, 31, t), h = mix(24, 18, t);
  if (Math.hypot(u + w - 5, v + h - 5) < 2.4 && t > 0.8) return ["cue"];
  const corner = Math.max(Math.abs(u) - w, Math.abs(v) - h);
  if (corner < 0 && corner > -1.8 && Math.abs(u) > w - 9 && Math.abs(v) > h - 8) return ["night"];
  const phone = { cx: 0, cy: 0, w: 18, h: 34, r: 4 };
  const edge = box(u, v, phone);
  if (edge < 0) {
    if (edge > -1.6) return ["cue"];
    if (u > -3 && u < 4.4 && Math.abs(v + 2) < (4.6 - u) * 0.62) return ["butter"];
    if (Math.abs(v - 11) < 0.8 && Math.abs(u) < 5.5) return [u < mix(-5.5, 5.5, t) ? "cue" : "night-line"];
    return ["night"];
  }
  if (box(u - 1.6, v - 1.4, phone) < 0) return ["night"];
  return air(x);
}

/* Account: a key turning. */
function account(x, y, t) {
  const turn = mix(-0.9, -0.12, t);
  const [u, v] = inside(x, y, { cx: 32, cy: 21, turn });
  const key = (a, b) => {
    const ring = Math.hypot(a, b);
    return (ring < 12 && ring > 4.6) || (a > 10 && a < 42 && Math.abs(b) < 2.7) || (b > 0 && b < 9 && ((a > 28 && a < 32.5) || (a > 36.5 && a < 41.5)));
  };
  if (key(u, v)) return ["cue"];
  if (key(u - 1.4, v - 1.5)) return ["night"];
  return air(x);
}

/* Nothing found: a magnifying glass passing over empty tiles. */
function lost(x, y, t) {
  const lens = { x: mix(30, 52, t), y: 20 - Math.sin(t * Math.PI) * 6 };
  const far = Math.hypot(x - lens.x, y - lens.y);
  const [u, v] = inside(x - lens.x, y - lens.y, { cx: 0, cy: 0, turn: 0.78 });
  if (far > 11.5 && far < 15 || (u > 13 && u < 28 && Math.abs(v) < 2.6)) return ["night"];
  const column = Math.round((x - 14) / 20), row = Math.round((y - 21) / 24);
  const tile = { cx: 14 + column * 20, cy: 21 + row * 24, w: 16, h: 20, r: 3 };
  const edge = box(x, y, tile);
  if (column >= 1 && column < 4 && Math.abs(row) < 2 && edge < 0) {
    if (far < 11.5) return edge > -1.6 ? ["cue"] : ["cream"];
    return edge > -1.4 && (Math.round(x) + Math.round(y)) % 3 ? ["night", 0.7] : air(x);
  }
  return far < 11.5 ? ["cream"] : air(x);
}

const SCENES = { apps, flows, elements, categories, connect, about, account, lost };

/** Decoration only: the heading beside it already says what the page is. */
export function sceneArt(name) {
  const canvas = el("canvas.scene-art", { "aria-hidden": "true" });
  return playOnce(canvas, name, (t) => paintScene(canvas, { ...SHEET, dot: SCENES[name] }, t), { duration: 1000, delay: 320 });
}
