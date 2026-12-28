/**
 * Light or dark. Follows the device until someone uses the button, then
 * remembers their choice. Loaded before the page draws, so it never flashes.
 */
(() => {
  const root = document.documentElement;
  const device = matchMedia("(prefers-color-scheme: dark)");
  let choice = null;
  try { choice = localStorage.getItem("theme"); } catch { /* Private browsing: follow the device. */ }
  const apply = () => {
    const theme = choice ?? (device.matches ? "dark" : "light");
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#141115" : "#fff5ee");
    document.getElementById("theme-button")?.setAttribute("aria-label", `Use ${theme === "dark" ? "light" : "dark"} theme`);
  };
  apply();
  device.addEventListener("change", apply);
  document.addEventListener("DOMContentLoaded", () => {
    apply();
    // The sign-in approval page loads this file too, and has no button.
    document.getElementById("theme-button")?.addEventListener("click", (event) => {
      choice = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("theme", choice); } catch { /* Private browsing: the choice lasts until reload. */ }
      const { x, y, width, height } = event.currentTarget.getBoundingClientRect();
      const from = { x: x + width / 2, y: y + height / 2 };
      import("/js/motion.js").then(({ move }) => move("theme", apply, { from }), apply);
    });
  });
})();
