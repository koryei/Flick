/** Small helpers for building page elements. Text is always set as text, never parsed as HTML. */
const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4.5 4.5",
  close: "M6 6l12 12M18 6 6 18",
  play: "M8 5.5v13l10.5-6.5L8 5.5Z",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  copy: "M9 9h10v11H9zM15 9V4H5v11h4",
  check: "M5 12.5l4.5 4.5L19 7.5",
  link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2",
  filter: "M4 7h16M7 12h10M10 17h4",
  left: "M14.5 5.5 8 12l6.5 6.5",
  right: "M9.5 5.5 16 12l-6.5 6.5",
  back: "M17.5 6v12L9 12l8.5-6ZM6 6v12",
  forward: "M6.5 6v12L15 12 6.5 6ZM18 6v12",
};

export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/** el("a.card", { href, onclick }, ...children) */
export function el(selector, props = {}, ...children) {
  const [tag, ...classes] = selector.split(".");
  const node = document.createElement(tag || "div");
  if (classes.length) node.className = classes.join(" ");
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && !key.startsWith("aria") && typeof value !== "object") node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}

export const number = (n) => n.toLocaleString("en-US");
export const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const seconds = (s) => (s == null ? "" : s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

/** A button that copies text and confirms on itself. `getText` may load the text first. */
export function copyButton(label, getText, { className = "button", iconName = "copy" } = {}) {
  const text = el("span", {}, label);
  const mark = el("span.button-icon", {}, icon(iconName));
  const button = el("button", { type: "button", className }, mark, text);
  let timer;
  const say = (message, name) => {
    text.textContent = message;
    mark.replaceChildren(icon(name));
    announce(message);
    clearTimeout(timer);
    timer = setTimeout(() => { text.textContent = label; mark.replaceChildren(icon(iconName)); }, 2200);
  };
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    try {
      await writeClipboard(getText);
      say("Copied", "check");
    } catch {
      say("Couldn’t copy. Try again", "close");
    }
  });
  return button;
}

/** Safari only allows copying after a download if the promise is handed over inside the click. */
async function writeClipboard(getText) {
  const value = getText();
  if (typeof value === "string" || !globalThis.ClipboardItem) return navigator.clipboard.writeText(await value);
  const blob = value.then((text) => new Blob([text], { type: "text/plain" }));
  return navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
}

export function announce(message) {
  const region = document.getElementById("announcer");
  region.textContent = "";
  requestAnimationFrame(() => { region.textContent = message; });
}
