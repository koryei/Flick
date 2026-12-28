import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
// @ts-expect-error The website ships as plain JavaScript without type files.
import * as catalogModule from "../public/js/catalog.js";
// @ts-expect-error The website ships as plain JavaScript without type files.
import { groupTags } from "../public/js/taxonomy.js";

const { createCatalog, facetSections, featured, query, shortTitle } = catalogModule;
const readJson = async (path: string) => JSON.parse(await readFile(new URL(`../public/${path}`, import.meta.url), "utf8"));
const catalog = createCatalog(await readJson("data/index.json"), await readJson("data/facets.json"), await readJson("media-hints.json"));

test("every recording in the index can be browsed, and none lacks an app", () => {
  assert.equal(catalog.recordings.length, catalog.meta.counts.videos);
  assert.ok(catalog.recordings.every((r: any) => catalog.apps.get(r.appSlug)?.recordings.includes(r)));
});

test("a filter's count is the number of results you get after choosing it", () => {
  const start = { flow: ["onboarding"] };
  const { counts } = query(catalog, { filters: start });
  const [[element, count]] = counts.element;
  assert.equal(query(catalog, { filters: { ...start, element: [element] } }).items.length, count);
});

test("choices within a group widen results and across groups narrow them", () => {
  const size = (filters: object) => query(catalog, { filters }).items.length;
  assert.ok(size({ flow: ["splash", "pricing"] }) > size({ flow: ["splash"] }));
  assert.ok(size({ flow: ["splash"], gesture: ["tap"] }) < size({ flow: ["splash"] }));
});

test("search ranks an exact app name first and understands everyday words", () => {
  assert.equal(query(catalog, { q: "duolingo" }).items[0].app, "Duolingo");
  assert.ok(query(catalog, { q: "paywall" }).items.some((r: any) => r.values.flow.has("pricing")));
  assert.equal(query(catalog, { q: "qqqzzz" }).items.length, 0);
});

test("a search that matches nothing still offers every filter, counted as if the search were cleared", () => {
  const missed = query(catalog, { q: "qqqzzz" });
  assert.equal(missed.items.length, 0);
  assert.equal(missed.searchMissed, true);
  assert.deepEqual(missed.counts, query(catalog, {}).counts);
  assert.equal(query(catalog, { q: "duolingo" }).searchMissed, false);
});

test("groups supplied by the data win over the built-in tag list", () => {
  const groups = groupTags({ tags: ["Button", "Splash"], flows: ["Checkout"] });
  assert.deepEqual(groups.flow, ["Checkout"]);
  assert.deepEqual(groups.element, ["Button"]);
});

test("taxonomy.json ids become readable groups, split into gestures and motion", () => {
  const taxonomy = {
    entries: { 1: { user_flow: "pay", screen_type: null, ui_elements: ["btn"], interaction_types: ["tap", "fade"] } },
    vocabularies: {
      user_flows: [{ slug: "pay", label: "Payments & Pricing" }], ui_elements: [{ slug: "btn", label: "Button" }],
      interaction_types: [{ slug: "tap", label: "Tap & Click", group: "gesture" }, { slug: "fade", label: "Fade", group: "motion" }],
    },
  };
  const entry = { code: "1", k: "shots", app: "A", as: "a", t: "A Pay", c: null, d: "", tags: ["Splash"], v: "x.mp4", p: "x.png" };
  const { groups } = createCatalog({ meta: {}, entries: [entry] }, {}, {}, taxonomy).recordings[0];
  assert.deepEqual([groups.flow, groups.screen, groups.element, groups.gesture, groups.motion], [["Payments & Pricing"], [], ["Button"], ["Tap & Click"], ["Fade"]]);
});

test("a flow missing from the built-in order still appears", () => {
  const entry = { code: "1", k: "shots", app: "A", as: "a", t: "A Pay", c: null, d: "", tags: [], flows: ["Checkout"], v: "x.mp4", p: "x.png" };
  const sections = facetSections(createCatalog({ meta: {}, entries: [entry] }), "flow");
  assert.deepEqual(sections.map((s: any) => [s.name, s.options[0].name]), [["More", "Checkout"]]);
});

test("featured picks are real recordings from different apps that use the gesture they are shown for", () => {
  const picks = featured(catalog);
  assert.equal(picks.length, 6);
  assert.equal(new Set(picks.map((p: any) => p.recording.app)).size, 6);
  for (const { recording, gesture } of picks) assert.ok(recording.groups.gesture.includes(gesture), `${recording.title}: ${gesture}`);
});

test("featured picks stay valid and match real gesture labels when taxonomy.json is loaded", async () => {
  const withTax = createCatalog(await readJson("data/index.json"), await readJson("data/facets.json"), await readJson("media-hints.json"), await readJson("data/taxonomy.json"));
  const picks = featured(withTax);
  assert.equal(picks.length, 6);
  for (const { recording, gesture, icon, group } of picks) {
    assert.ok(gesture.length > 0, `${recording.code}: empty gesture label`);
    assert.ok(recording.groups.gesture.includes(gesture), `${recording.title}: ${gesture}`);
    assert.ok(recording.values.gesture.has(group), `${recording.title}: ${group}`);
    assert.ok(typeof icon === "string" && icon.length > 0);
  }
});

test("suggested order starts with clear gesture recordings and keeps one app from filling a row", () => {
  const top = query(catalog, {}).items.slice(0, 60);
  assert.ok(top.every((r: any) => r.posterKb >= 62 && r.values.gesture.size));
  top.forEach((r: any, i: number) => assert.ok(!top.slice(i + 1, i + 6).some((next: any) => next.app === r.app), r.app));
});

test("titles drop the app name only when something useful is left", () => {
  assert.equal(shortTitle("Cobot Toast Expand", "Cobot"), "Toast Expand");
  assert.equal(shortTitle("QSAM by M-N Associates", "QSAM"), "QSAM by M-N Associates");
});

test("every app has a picture for its icon, so none is shown as a letter", () => {
  assert.deepEqual([...catalog.apps.values()].filter((app: any) => !app.icon).map((app: any) => app.slug), []);
});
