/**
 * How Flick moves from one view to the next, using the browser's View Transitions.
 * The browser takes a picture of the old view, we change the page, and motion.css
 * animates between the two. Each kind of change has its own movement there:
 *
 *   page       the new page spreads out in dots from wherever you clicked
 *   theme      the same dots, from the theme button
 *   open/close a recording grows out of its tile, and goes back into it
 *   next/previous  recordings slide past each other
 *   fade       a short fade, for the keyboard, the back button and reduced motion
 *
 * Browsers without View Transitions change straight away, and nothing else is lost.
 */
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const isCalm = () => calm.matches;

let latest = 0;
let changing = false;
let running = null;

/** Runs `change` and animates the difference. `from` is the clicked point, `parts` are the elements that travel. */
export function move(kind, change, { from, parts } = {}) {
  // A change inside another change is part of the same movement.
  if (changing || !document.startViewTransition || document.hidden) return change();
  const name = calm.matches ? "fade" : kind;
  const travels = name === kind ? parts : null;
  const id = latest += 1;

  root.dataset.move = name;
  if (from) spreadFrom(from);
  travels?.before();
  const transition = running = document.startViewTransition(() => {
    changing = true;
    try {
      change();
      travels?.after();
    } finally {
      changing = false;
    }
  });
  // A newer movement cuts this one short, which is fine: the page itself has already changed.
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    travels?.done();
    if (id !== latest) return;
    delete root.dataset.move;
    running = null;
  });
}

/**
 * While something travels, the browser ignores clicks on it, and that includes the header.
 * So a press during a movement ends the movement, and the click goes to what is really there.
 */
let missed = false;
addEventListener("pointerdown", (event) => {
  missed = Boolean(running) && event.target === root;
  if (missed) running.skipTransition();
}, true);
addEventListener("click", (event) => {
  if (!missed || event.target !== root) return;
  missed = false;
  const { clientX, clientY, detail, metaKey, ctrlKey, shiftKey, altKey } = event;
  const control = document.elementFromPoint(clientX, clientY)?.closest("a, button, input, select, label");
  if (!control) return;
  control.focus({ preventScroll: true });
  control.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, clientX, clientY, detail, metaKey, ctrlKey, shiftKey, altKey }));
});

/** The dots have to reach the corner farthest from the click. */
function spreadFrom({ x, y }) {
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty("--from-x", `${x}px`);
  root.style.setProperty("--from-y", `${y}px`);
  root.style.setProperty("--reach", `${Math.ceil(reach)}px`);
}

/** The dark pill behind the current page's name slides over from the last one. */
export function slidePill(before, after) {
  if (!before || !after || before === after || calm.matches || before.parentElement !== after.parentElement) return;
  const a = before.getBoundingClientRect(), b = after.getBoundingClientRect();
  after.animate(
    [{ transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transform: "none" }],
    { pseudoElement: "::before", duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" },
  );
}
