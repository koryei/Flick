/** The About page. Its words live in index.html, next to the credit in the footer. */
import { featured } from "./catalog.js";
import { el } from "./dom.js";
import { openLink, pageHead, poster } from "./parts.js";

export function aboutPage({ whenCatalog }) {
  const page = document.getElementById("about-page").content.cloneNode(true);
  const picks = page.querySelector("[data-featured]");
  picks.append(...Array.from({ length: 6 }, () => el("span.tile.is-loading")));
  whenCatalog.then((catalog) => picks.replaceChildren(...featured(catalog).map(({ recording }) =>
    el("a.pick", { href: openLink(recording), "data-open": recording.code, "aria-label": recording.title }, poster(recording)))));
  const lead = page.querySelector(".lead");
  lead.remove();
  return el("div", {}, pageHead({ colour: "pink", scene: "about", title: "About and credits" }, lead), page);
}
