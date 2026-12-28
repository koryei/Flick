/**
 * Flick's dot artwork, drawn here from simple shapes on a grid: the hero
 * picture, the halftone edges, the footer name, gesture icons and meters.
 * The pictures at the top of each page are in scenes.js.
 * Colours come from tokens.css, so the art follows the theme.
 */
import { el } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const clamp = (n, low = 0, high = 1) => Math.min(Math.max(n, low), high);
export const easeOut = (t) => 1 - (1 - t) ** 3;

/** An even scatter of thresholds: a shade of 0.5 fills half the dots, without visible rows. */
const SCATTER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);
const fills = (shade, x, y) => shade > SCATTER[(y & 3) * 4 + (x & 3)];

/** Distance from a point to a rounded, turned rectangle. Negative means inside. */
export function box(x, y, { cx, cy, w, h, r = 0, turn = 0 }) {
  const dx = x - cx, dy = y - cy, c = Math.cos(turn), s = Math.sin(turn);
  const qx = Math.abs(dx * c + dy * s) - w / 2 + r, qy = Math.abs(dy * c - dx * s) - h / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
export const inside = (x, y, { cx, cy, turn = 0 }) => {
  const dx = x - cx, dy = y - cy, c = Math.cos(turn), s = Math.sin(turn);
  return [dx * c + dy * s, dy * c - dx * s];
};

/** Paints a canvas dot by dot. `pick(column, row)` returns [colour token, size 0–1] or nothing. */
export function paint(canvas, columns, rows, pick, height = (canvas.clientWidth / columns) * rows) {
  const width = canvas.clientWidth;
  if (!width || !height) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  const cell = width / columns;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const pen = canvas.getContext("2d");
  pen.scale(scale, scale);
  // One shape per colour, filled once: thousands of separate fills would be too slow to animate.
  const shapes = new Map();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const [token, size = 1] = pick(x, y) ?? [];
      if (!token || size < 0.04) continue;
      if (!shapes.has(token)) shapes.set(token, new Path2D());
      const radius = cell * 0.43 * size, cx = (x + 0.5) * cell, cy = (y + 0.5) * cell;
      const shape = shapes.get(token);
      shape.moveTo(cx + radius, cy);
      shape.arc(cx, cy, radius, 0, Math.PI * 2);
    }
  }
  const style = getComputedStyle(canvas);
  for (const [token, shape] of shapes) {
    pen.fillStyle = style.getPropertyValue(`--${token}`).trim();
    pen.fill(shape);
  }
}

/**
 * Fills a whole section with dots and places a picture in it: right of the words on
 * a wide screen, below them on a phone. `scene.dot(x, y, t, speckle)` works in the picture's own
 * units, so the same drawing fits any screen. `speckle(shade)` scatters dots evenly for half-tones.
 */
export function paintScene(canvas, scene, t) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const beside = width >= 700;
  const columns = Math.round(width / (beside ? clamp(width / 160, 8, 13) : 6));
  const rows = height / (width / columns);
  const area = beside ? { x: columns * 0.42, y: 0, w: columns * 0.58, h: rows } : { x: 0, y: rows * 0.44, w: columns, h: rows * 0.56 };
  const unit = Math.min(area.w / scene.columns, area.h / scene.rows);
  const left = area.x + (area.w - scene.columns * unit) / 2;
  const top = area.y + (area.h - scene.rows * unit) * (scene.grounded ? 1 : 0.5);
  paint(canvas, columns, Math.ceil(rows), (x, y) => scene.dot((x - left) / unit, (y - top) / unit, t, (shade) => fills(shade, x, y)), height);
}

/** Redraws when the canvas changes size or the theme changes, and stops once it leaves the page. */
function keepDrawn(canvas, draw) {
  const redraw = () => { if (canvas.isConnected) draw(); };
  new ResizeObserver(redraw).observe(canvas);
  new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return canvas;
}

/**
 * A dot picture that plays once from t = 0 to 1, and again when pointed at.
 * The loading page and the finished page both draw it, so a picture that has just
 * started carries on from where it was instead of starting over.
 */
const started = new Map();
export function playOnce(canvas, name, draw, { duration = 900, delay = 250 } = {}) {
  let t = calm.matches ? 1 : 0;
  let frame;
  const play = (began) => {
    cancelAnimationFrame(frame);
    const tick = () => {
      if (!canvas.isConnected) return;
      const progress = clamp((performance.now() - began) / duration);
      t = easeOut(progress);
      draw(t);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  if (!calm.matches) {
    const now = performance.now();
    const last = started.get(name) ?? -Infinity;
    const began = now - last < 3000 ? last : now + delay;
    started.set(name, began);
    play(began);
    // The picture fills the section, so the pointer crosses it often. Leave a pause between replays.
    canvas.addEventListener("pointerenter", () => {
      const again = performance.now();
      if (again - started.get(name) < 5000) return;
      started.set(name, again);
      play(again);
    });
  }
  return keepDrawn(canvas, () => draw(t));
}

/* ---- The hero picture: a card flicked out of a phone ---- */

const PHONE = { cx: 30, cy: 34, w: 28, h: 56, r: 6, turn: -0.12 };
const cardAt = (t) => ({ cx: 30 + 37 * t, cy: 32 - 15 * Math.sin(t * Math.PI * 0.62), w: 21, h: 14, r: 2.6, turn: -0.12 + 0.4 * t });

function heroDot(x, y, t, speckle) {
  const now = cardAt(t);
  // The card in flight, lit from the top left.
  if (box(x, y, now) < 0) {
    const [u, v] = inside(x, y, now);
    if (u < -3.5 && v < 1.5 && Math.hypot(u + 5.6, v + 1.4) < 2.4) return ["cue"];
    if ((Math.abs(v + 2) < 0.8 && u > -1.5 && u < 6.5) || (Math.abs(v - 0.9) < 0.8 && u > -1.5 && u < 3.5)) return ["night"];
    return ["butter"];
  }
  if (box(x - 1.6, y - 1.8, now) < 0) return ["night"];
  // Where it has been: older positions hold fewer dots.
  for (let i = 1; i <= 6; i += 1) {
    const past = t - i * 0.12;
    if (past < 0.05) break;
    if (box(x, y, cardAt(past)) < 0) return speckle(0.86 - i * 0.13) ? ["pink"] : (box(x, y, PHONE) < -2 ? ["night"] : null);
  }
  const edge = box(x, y, PHONE);
  if (edge < 0) {
    const [u, v] = inside(x, y, PHONE);
    if (edge > -2) return u + v * 0.4 < 7 || speckle(0.3) ? ["pink"] : ["night"];
    if (Math.abs(v + 20) < 1 && Math.abs(u) < 3.5) return ["pink"];
    // Rows in the list. The gap is where the card was.
    const row = Math.floor((v + 14) / 9), within = (v + 14) - row * 9;
    if (v > -14 && row !== 1 && within < 5) {
      if (u > -9 && u < -4) return ["cue"];
      if (u > -2 && u < (row % 2 ? 6 : 9) && (within < 1.6 || (within > 3 && u < 4))) return ["pink"];
    }
    return ["night"];
  }
  if (box(x - 2.2, y - 1.4, PHONE) < 0) return ["night"];
  // Background dots thicken towards the right.
  return ["cue-shade", clamp((x - 16) / 90) * 0.62];
}

/** Grounded, because the phone rises out of the bottom edge. */
const HERO = { columns: 84, rows: 52, grounded: true, dot: heroDot };

export function heroArt() {
  const canvas = el("canvas.scene-art", { role: "img", "aria-label": "A card being flicked out of a phone, drawn in dots" });
  return playOnce(canvas, "hero", (t) => paintScene(canvas, HERO, t));
}

/* ---- Halftone edge: dots that grow towards the bottom ---- */

const HALFTONE_CELL = 11;
const HALFTONE_ROWS = 48;
export function halftone() {
  const canvas = el("canvas.halftone", { "aria-hidden": "true" });
  return keepDrawn(canvas, () => {
    const columns = Math.max(Math.round(canvas.clientWidth / HALFTONE_CELL), 1);
    paint(canvas, columns, HALFTONE_ROWS, (x, y) => ["halftone", clamp((y / HALFTONE_ROWS) ** 1.3)]);
    // Rests on the bottom edge of the window while the catalogue scrolls past.
    canvas.style.top = `calc(100vh - ${(canvas.clientWidth / columns) * HALFTONE_ROWS}px)`;
  });
}

/* ---- The footer name ---- */

/** The i has no dot here, because the dot is drawn separately and flies off. */
const NAME = "fl\u0131ck";

export function dotName() {
  const canvas = el("canvas.dot-name", { role: "img", "aria-label": "Flick" });
  let shape = null;
  let t = calm.matches ? 1 : 0;
  const draw = () => {
    const columns = canvas.clientWidth < 700 ? 84 : 150;
    if (shape?.columns !== columns) shape = traceName(columns);
    paint(canvas, columns, shape.rows, (x, y) => (shape.drop(x, y, t) ? ["pink"] : shape.letter(x, y) ? ["cue"] : null));
  };
  // The dot of the i is flicked away as the name scrolls into view, and again when pointed at.
  let frame;
  const flick = () => {
    if (calm.matches) return;
    cancelAnimationFrame(frame);
    const began = performance.now();
    const tick = () => {
      const progress = clamp((performance.now() - began - 200) / 700);
      t = easeOut(progress);
      draw();
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    tick();
  };
  let wasSeen = false;
  new IntersectionObserver(([{ isIntersecting }]) => {
    if (isIntersecting && !wasSeen) flick();
    wasSeen = isIntersecting;
  }, { threshold: 0.45 }).observe(canvas);
  canvas.addEventListener("pointerenter", flick);
  document.fonts.load('300 100px "Newsreader"').then(draw, draw);
  return keepDrawn(canvas, draw);
}

/**
 * Lays out the letters one by one. Written as a single word, the font joins "fl"
 * into one shape with the f's hook touching the l, so the l is moved
 * until it sits as far from the f as the i sits from the l.
 */
function placeLetters(pen) {
  const letters = [...NAME];
  const size = letters.map((letter) => pen.measureText(letter));
  const gap = (i, x) => x[i + 1] - size[i + 1].actualBoundingBoxLeft - (x[i] + size[i].actualBoundingBoxRight);
  const x = [0];
  for (let i = 1; i < letters.length; i += 1) x.push(x[i - 1] + size[i - 1].width);
  const push = gap(1, x) - gap(0, x);
  for (let i = 1; i < letters.length; i += 1) x[i] += push;
  const left = -size[0].actualBoundingBoxLeft;
  const last = letters.length - 1;
  return {
    letters: letters.map((letter, i) => ({ letter, x: x[i] - left, width: size[i].width })),
    width: x[last] + size[last].actualBoundingBoxRight - left,
    ascent: Math.max(...size.map((s) => s.actualBoundingBoxAscent)),
    descent: Math.max(...size.map((s) => s.actualBoundingBoxDescent)),
  };
}
/** Writes the word at grid size, then reads back which dots the letters cover. */
function traceName(columns) {
  const fine = 4;
  const sheet = new OffscreenCanvas(columns * fine, columns * fine);
  const pen = sheet.getContext("2d", { willReadFrequently: true });
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-display");
  const setSize = (size) => { pen.font = `400 ${size}px ${family}`; };
  setSize(100);
  setSize((100 * columns * fine * 0.985) / placeLetters(pen).width);
  const word = placeLetters(pen);
  const top = Math.ceil(word.ascent) + fine * 2;
  const rows = Math.ceil((top + word.descent) / fine) + 1;
  for (const { letter, x } of word.letters) pen.fillText(letter, x, top);
  const { data, width } = pen.getImageData(0, 0, sheet.width, rows * fine);
  const letter = (x, y) => {
    let covered = 0;
    for (let v = 0; v < fine; v += 1) for (let u = 0; u < fine; u += 1) covered += data[((y * fine + v) * width + x * fine + u) * 4 + 3] > 120;
    return covered >= (fine * fine) * 0.42;
  };
  // The dot of the i starts as a round dot above its stem and ends as a drop flying up and to the right.
  const i = word.letters[2];
  const before = i.x / fine, stem = i.width / fine;
  const height = top / fine, r = columns * 0.024;
  const rest = [before + stem * 0.5, height * 0.25];
  const tail = [before + stem * 0.52, height * 0.29], end = [before + stem * 1.25, height * 0.13];
  const drop = (x, y, t) => {
    const head = [rest[0] + (end[0] - rest[0]) * t, rest[1] + (end[1] - rest[1]) * t];
    const foot = [rest[0] + (tail[0] - rest[0]) * t, rest[1] + (tail[1] - rest[1]) * t];
    const dx = head[0] - foot[0], dy = head[1] - foot[1];
    const along = clamp(((x - foot[0]) * dx + (y - foot[1]) * dy) / (dx * dx + dy * dy || 1));
    return Math.hypot(x - foot[0] - dx * along, y - foot[1] - dy * along) < r * (1 - 0.65 * t * (1 - along));
  };
  return { columns, rows, letter, drop };
}

/* ---- Small dot pictures and meters ---- */

const PICTURES = {
  "long-press": ["...o.o...", "..o...o..", "....#....", "....#....", "..#.###..", "..######.", "...#####.", "...####..", "...####.."],
  swipe: ["......#..", ".......#.", "#########", ".......#.", "......#..", ".........", "o.o.ooo..", ".........", "........."],
  drag: ["....#....", "...###...", "....#....", ".#..o..#.", "###ooo###", ".#..o..#.", "....#....", "...###...", "....#...."],
  scroll: ["....#....", "...###...", "..#.#.#..", "....o....", "....o....", "....o....", "..#.#.#..", "...###...", "....#...."],
  scrub: [".........", "....o....", "...ooo...", "....o....", "#########", "....o....", "...ooo...", "....o....", "........."],
  pinch: ["###......", "##.......", "#.#......", "...o.....", "....o....", ".....o...", "......#.#", ".......##", "......###"],
  pull: ["#########", ".........", "....o....", "....o....", "....#....", "..#.#.#..", "...###...", "....#....", "........."],
  gyroscope: ["...###...", "..#...#..", ".#..o..#.", "#...o...#", "#.ooooo.#", "#...o...#", ".#..o..#.", "..#...#..", "...###..."],
  search: ["..ooo....", ".o...o...", "o.....o..", "o.....o..", "o.....o..", ".o...o...", "..ooo.#..", ".......#.", "........#"],
  hold: ["..#####..", ".#.....#.", "#..ooo..#", "#.ooooo.#", "#.ooooo.#", "#.ooooo.#", "#..ooo..#", ".#.....#.", "..#####.."],
};

export function dotPicture(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 90 90");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("dot-picture");
  const rows = PICTURES[name];
  if (!rows) return svg;
  rows.forEach((line, y) => [...line].forEach((mark, x) => {
    if (mark === ".") return;
    const dot = document.createElementNS(SVG, "circle");
    dot.setAttribute("cx", x * 10 + 5);
    dot.setAttribute("cy", y * 10 + 5);
    dot.setAttribute("r", 4.4);
    if (mark === "o") dot.classList.add("is-bright");
    svg.append(dot);
  }));
  return svg;
}

/** A grid of dots with some filled in, for limits and usage. The number is always written beside it. */
export function dotMeter(total, filled) {
  return el("span.dot-meter", { "aria-hidden": "true" }, Array.from({ length: total }, (_, i) => el(i < filled ? "i.is-on" : "i")));
}
