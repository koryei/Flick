/** The library in memory: tidied entries, search, filters and counts. No page code here. */
import { FACETS, SYNONYMS, TYPES, groupTags, slugify, taxonomyReader } from "./taxonomy.js";

export const FILTER_KEYS = ["flow", "element", "gesture", "category", "screen", "motion", "type", "app"];
/** A poster this small (in KB) is nearly always an empty first frame. */
const BLANK_POSTER_KB = 62;
export const hasClearPreview = (recording) => !recording.posterKb || recording.posterKb >= BLANK_POSTER_KB;

export const SORTS = { suggested: "Suggested", newest: "Newest", longest: "Longest", app: "App A–Z" };
const TAG_FACETS = Object.keys(FACETS);

/** "Cobot Toast Expand Interaction" under Cobot reads better as "Toast Expand Interaction". */
export function shortTitle(title, app) {
  if (!title.toLowerCase().startsWith(`${app.toLowerCase()} `)) return title;
  const rest = title.slice(app.length + 1).trim();
  return rest.length > 3 && !/^by\b/i.test(rest) ? rest : title;
}

function toRecording(raw, sizes) {
  const app = raw.app === "[untitled]" ? "Untitled" : raw.app;
  const groups = groupTags(raw);
  const values = Object.fromEntries(TAG_FACETS.map((f) => [f, new Set(groups[f].map(slugify))]));
  values.category = new Set(raw.c ? [slugify(raw.c)] : []);
  values.type = new Set([raw.k]);
  values.app = new Set([raw.as]);
  const [posterKb = 0, videoKb = 0] = sizes ?? [];
  return {
    code: raw.code, kind: raw.k, app, appSlug: raw.as, category: raw.c, groups, values, posterKb, videoKb,
    title: raw.t, shortTitle: shortTitle(raw.t, raw.app), description: raw.d,
    poster: raw.p, video: raw.v, guide: raw.g, seconds: raw.s, date: raw.dt ?? 0,
    search: {
      app: app.toLowerCase(), title: raw.t.toLowerCase(),
      tags: [...new Set([...(raw.tags ?? []), ...TAG_FACETS.flatMap((f) => groups[f])])].join("|").toLowerCase(),
      rest: `${raw.c ?? ""} ${raw.d}`.toLowerCase(),
    },
  };
}

/** Icons we host for apps the source has none for. Each app-logo file is listed in public/logos/apps/manifest.json; see docs/LOGOS.md. */
const OWN_ICONS = {
  apple: "/logos/apple.svg",
  "855-how-to-quit": "/logos/apps/855-how-to-quit.png",
  "agentic-ui": "/logos/apps/agentic-ui.png",
  "agentmail": "/logos/apps/agentmail.png",
  "air": "/logos/apps/air.png",
  "air-up": "/logos/apps/air-up.png",
  "alipay": "/logos/apps/alipay.png",
  "alpha-bank": "/logos/apps/alpha-bank.png",
  "alter": "/logos/apps/alter.png",
  "amazon": "/logos/apps/amazon.png",
  "ample": "/logos/apps/ample.png",
  "anthropic": "/logos/apps/anthropic.png",
  "antimetal": "/logos/apps/antimetal.png",
  "apex": "/logos/apps/apex.png",
  "aptos": "/logos/apps/aptos.png",
  "arrive": "/logos/apps/arrive.png",
  "atlas-card": "/logos/apps/atlas-card.png",
  "autopilot": "/logos/apps/autopilot.png",
  "avara": "/logos/apps/avara.png",
  "avenga": "/logos/apps/avenga.png",
  "avril-supermarche": "/logos/apps/avril-supermarche.png",
  "banam": "/logos/apps/banam.png",
  "barq": "/logos/apps/barq.png",
  "bellevue-noel": "/logos/apps/bellevue-noel.png",
  "benifex": "/logos/apps/benifex.png",
  "bite-back": "/logos/apps/bite-back.png",
  "bixi": "/logos/apps/bixi.png",
  "blank-street": "/logos/apps/blank-street.png",
  "bluejay": "/logos/apps/bluejay.png",
  "bmg": "/logos/apps/bmg.png",
  "bolulu-hasan-usta": "/logos/apps/bolulu-hasan-usta.png",
  "brandmelder": "/logos/apps/brandmelder.png",
  "bread": "/logos/apps/bread.png",
  "brex": "/logos/apps/brex.png",
  "brightfield": "/logos/apps/brightfield.png",
  "browserbase": "/logos/apps/browserbase.png",
  "byron": "/logos/apps/byron.png",
  "cadmus": "/logos/apps/cadmus.png",
  "caixa": "/logos/apps/caixa.png",
  "calendly": "/logos/apps/calendly.png",
  "cardnexus": "/logos/apps/cardnexus.png",
  "carnilove": "/logos/apps/carnilove.png",
  "charmin-kumar-vemula": "/logos/apps/charmin-kumar-vemula.png",
  "chimira": "/logos/apps/chimira.png",
  "circuit": "/logos/apps/circuit.png",
  "cob": "/logos/apps/cob.png",
  "coda": "/logos/apps/coda.png",
  "cofounder": "/logos/apps/cofounder.png",
  "coinbase": "/logos/apps/coinbase.png",
  "collins": "/logos/apps/collins.png",
  "composio": "/logos/apps/composio.png",
  "conduit": "/logos/apps/conduit.png",
  "copilot": "/logos/apps/copilot.png",
  "cora-computer": "/logos/apps/cora-computer.png",
  "cursor": "/logos/apps/cursor.png",
  "de-koffiejongens": "/logos/apps/de-koffiejongens.png",
  "desktop-fm": "/logos/apps/desktop-fm.png",
  "dessn": "/logos/apps/dessn.png",
  "dia": "/logos/apps/dia.png",
  "diem": "/logos/apps/diem.png",
  "digs": "/logos/apps/digs.png",
  "dough-eyes": "/logos/apps/dough-eyes.png",
  "dropbox-brand-guidelines": "/logos/apps/dropbox-brand-guidelines.png",
  "dropbox-dash": "/logos/apps/dropbox-dash.png",
  "dub": "/logos/apps/dub.png",
  "duffle": "/logos/apps/duffle.png",
  "eclipse-space": "/logos/apps/eclipse-space.png",
  "eden": "/logos/apps/eden.png",
  "elm": "/logos/apps/elm.png",
  "enroute": "/logos/apps/enroute.png",
  "etsy": "/logos/apps/etsy.png",
  "eventbrite": "/logos/apps/eventbrite.png",
  "evervault": "/logos/apps/evervault.png",
  "expensify": "/logos/apps/expensify.png",
  "fatty15": "/logos/apps/fatty15.png",
  "fauna-robotics": "/logos/apps/fauna-robotics.png",
  "fermat": "/logos/apps/fermat.png",
  "ferrari-luce": "/logos/apps/ferrari-luce.png",
  "findest": "/logos/apps/findest.png",
  "flip-lingoes": "/logos/apps/flip-lingoes.png",
  "framer": "/logos/apps/framer.png",
  "freegame": "/logos/apps/freegame.png",
  "fulham-fc": "/logos/apps/fulham-fc.png",
  "fundable": "/logos/apps/fundable.png",
  "gaidelis": "/logos/apps/gaidelis.png",
  "gemini-3": "/logos/apps/gemini-3.png",
  "globe-trotter": "/logos/apps/globe-trotter.png",
  "gob": "/logos/apps/gob.png",
  "google-i-o": "/logos/apps/google-i-o.png",
  "grafana": "/logos/apps/grafana.png",
  "graphical": "/logos/apps/graphical.png",
  "gridscout": "/logos/apps/gridscout.png",
  "growhappy": "/logos/apps/growhappy.png",
  "gusto": "/logos/apps/gusto.png",
  "hatching-dragons": "/logos/apps/hatching-dragons.png",
  "hermeus": "/logos/apps/hermeus.png",
  "hily": "/logos/apps/hily.png",
  "ignitr": "/logos/apps/ignitr.png",
  "immersy": "/logos/apps/immersy.png",
  "inbox-monster": "/logos/apps/inbox-monster.png",
  "indicium-ai": "/logos/apps/indicium-ai.png",
  "inkwell": "/logos/apps/inkwell.png",
  "interface-craft": "/logos/apps/interface-craft.png",
  "ivo": "/logos/apps/ivo.png",
  "jace": "/logos/apps/jace.png",
  "jesko-jets": "/logos/apps/jesko-jets.png",
  "joby-aviation": "/logos/apps/joby-aviation.png",
  "kester-black": "/logos/apps/kester-black.png",
  "kinetik": "/logos/apps/kinetik.png",
  "konum": "/logos/apps/konum.png",
  "l-artista": "/logos/apps/l-artista.png",
  "la-balise": "/logos/apps/la-balise.png",
  "lando-norris": "/logos/apps/lando-norris.png",
  "lebara": "/logos/apps/lebara.png",
  "lg-electronics": "/logos/apps/lg-electronics.png",
  "lightspark": "/logos/apps/lightspark.png",
  "likewei": "/logos/apps/likewei.png",
  "livekit": "/logos/apps/livekit.png",
  "lovable": "/logos/apps/lovable.png",
  "lyft": "/logos/apps/lyft.png",
  "machinex": "/logos/apps/machinex.png",
  "magnific": "/logos/apps/magnific.png",
  "maiella": "/logos/apps/maiella.png",
  "mailchimp": "/logos/apps/mailchimp.png",
  "maison-hertig": "/logos/apps/maison-hertig.png",
  "masani-pizza": "/logos/apps/masani-pizza.png",
  "meadowell": "/logos/apps/meadowell.png",
  "melius": "/logos/apps/melius.png",
  "mews": "/logos/apps/mews.png",
  "mike-barton": "/logos/apps/mike-barton.png",
  "mintlify": "/logos/apps/mintlify.png",
  "mlb": "/logos/apps/mlb.png",
  "modern-chemistry": "/logos/apps/modern-chemistry.png",
  "moonfire": "/logos/apps/moonfire.png",
  "munchie-stash": "/logos/apps/munchie-stash.png",
  "net": "/logos/apps/net.png",
  "neveo": "/logos/apps/neveo.png",
  "northern-pasta-co": "/logos/apps/northern-pasta-co.png",
  "nothing-to-watch": "/logos/apps/nothing-to-watch.png",
  "nubank": "/logos/apps/nubank.png",
  "nurture": "/logos/apps/nurture.png",
  "ojala": "/logos/apps/ojala.png",
  "olla": "/logos/apps/olla.png",
  "omega-yeast": "/logos/apps/omega-yeast.png",
  "omnui": "/logos/apps/omnui.png",
  "one-daydream": "/logos/apps/one-daydream.png",
  "onest": "/logos/apps/onest.png",
  "openai": "/logos/apps/openai.png",
  "owner": "/logos/apps/owner.png",
  "p-a-c": "/logos/apps/p-a-c.png",
  "paper": "/logos/apps/paper.png",
  "paul-smith": "/logos/apps/paul-smith.png",
  "paypal": "/logos/apps/paypal.png",
  "peaches": "/logos/apps/peaches.png",
  "poncho": "/logos/apps/poncho.png",
  "powershop": "/logos/apps/powershop.png",
  "premier-league": "/logos/apps/premier-league.png",
  "purple-garden": "/logos/apps/purple-garden.png",
  "qsam": "/logos/apps/qsam.png",
  "qt-hotels": "/logos/apps/qt-hotels.png",
  "raycash": "/logos/apps/raycash.png",
  "reactor": "/logos/apps/reactor.png",
  "real-food": "/logos/apps/real-food.png",
  "reci": "/logos/apps/reci.png",
  "replit": "/logos/apps/replit.png",
  "reset": "/logos/apps/reset.png",
  "ribbit": "/logos/apps/ribbit.png",
  "rivian": "/logos/apps/rivian.png",
  "riya": "/logos/apps/riya.png",
  "rovex": "/logos/apps/rovex.png",
  "rube": "/logos/apps/rube.png",
  "runnit": "/logos/apps/runnit.png",
  "ryuki-place": "/logos/apps/ryuki-place.png",
  "sage-space": "/logos/apps/sage-space.png",
  "salesforce": "/logos/apps/salesforce.png",
  "sanamekan": "/logos/apps/sanamekan.png",
  "sanity": "/logos/apps/sanity.png",
  "sequence": "/logos/apps/sequence.png",
  "shader": "/logos/apps/shader.png",
  "shareman": "/logos/apps/shareman.png",
  "shopify-winter-26": "/logos/apps/shopify-winter-26.png",
  "shuffle": "/logos/apps/shuffle.png",
  "signor-fox": "/logos/apps/signor-fox.png",
  "silo": "/logos/apps/silo.png",
  "skiper-ui": "/logos/apps/skiper-ui.png",
  "sky-money": "/logos/apps/sky-money.png",
  "skyline": "/logos/apps/skyline.png",
  "smithy": "/logos/apps/smithy.png",
  "som": "/logos/apps/som.png",
  "sprint-valley": "/logos/apps/sprint-valley.png",
  "stack-overflow": "/logos/apps/stack-overflow.png",
  "stripe": "/logos/apps/stripe.png",
  "stripe-press": "/logos/apps/stripe-press.png",
  "stripe-sessions": "/logos/apps/stripe-sessions.png",
  "subframe": "/logos/apps/subframe.png",
  "summ": "/logos/apps/summ.png",
  "sunday": "/logos/apps/sunday.png",
  "sunflower": "/logos/apps/sunflower.png",
  "super-random-studio": "/logos/apps/super-random-studio.png",
  "superhuman": "/logos/apps/superhuman.png",
  "superlocal": "/logos/apps/superlocal.png",
  "system": "/logos/apps/system.png",
  "tabbbb": "/logos/apps/tabbbb.png",
  "talq": "/logos/apps/talq.png",
  "taste-labs": "/logos/apps/taste-labs.png",
  "teamtailor": "/logos/apps/teamtailor.png",
  "tendril": "/logos/apps/tendril.png",
  "terreno-barrio-hotel": "/logos/apps/terreno-barrio-hotel.png",
  "the-o2-arena": "/logos/apps/the-o2-arena.png",
  "the-rampant-club": "/logos/apps/the-rampant-club.png",
  "the-steve-jobs-archive": "/logos/apps/the-steve-jobs-archive.png",
  "the-whisky-exchange": "/logos/apps/the-whisky-exchange.png",
  "thecookies": "/logos/apps/thecookies.png",
  "thesis": "/logos/apps/thesis.png",
  "todd-hamilton": "/logos/apps/todd-hamilton.png",
  "tony-robbins": "/logos/apps/tony-robbins.png",
  "tula-louise": "/logos/apps/tula-louise.png",
  "twelvelabs": "/logos/apps/twelvelabs.png",
  "twinnin": "/logos/apps/twinnin.png",
  "twitch": "/logos/apps/twitch.png",
  "two-blocks": "/logos/apps/two-blocks.png",
  "ubisoft-anno": "/logos/apps/ubisoft-anno.png",
  "ui-sh": "/logos/apps/ui-sh.png",
  "uncommon": "/logos/apps/uncommon.png",
  "univers": "/logos/apps/univers.png",
  "universal-music-publishing-group": "/logos/apps/universal-music-publishing-group.png",
  "unravel": "/logos/apps/unravel.png",
  "uturn": "/logos/apps/uturn.png",
  "veda": "/logos/apps/veda.png",
  "vercel": "/logos/apps/vercel.png",
  "verston": "/logos/apps/verston.png",
  "visit-highlands": "/logos/apps/visit-highlands.png",
  "visitors": "/logos/apps/visitors.png",
  "wana": "/logos/apps/wana.png",
  "webhaptics": "/logos/apps/webhaptics.png",
  "weekend": "/logos/apps/weekend.png",
  "west": "/logos/apps/west.png",
  "wildy-riftian": "/logos/apps/wildy-riftian.png",
  "wiwa": "/logos/apps/wiwa.png",
  "work-with-island": "/logos/apps/work-with-island.png",
  "wyllow": "/logos/apps/wyllow.png",
  "x-money": "/logos/apps/x-money.png",
  "yes": "/logos/apps/yes.png",
  "youtube-drive-thru": "/logos/apps/youtube-drive-thru.png",
  "zap-energy": "/logos/apps/zap-energy.png",
  "zellerfeld": "/logos/apps/zellerfeld.png",
};

function buildApps(rawEntries, recordings, facetApps, icons) {
  const apps = new Map();
  const get = (raw) => {
    if (!apps.has(raw.as)) {
      const name = raw.app === "[untitled]" ? "Untitled" : raw.app;
      apps.set(raw.as, { slug: raw.as, name, category: null, about: "", guide: null, recordings: [], icon: icons[raw.as] ?? OWN_ICONS[raw.as] ?? null, type: "motion" });
    }
    return apps.get(raw.as);
  };
  for (const raw of rawEntries) {
    const app = get(raw);
    app.category ??= raw.c;
    if (raw.k === "apps") Object.assign(app, { about: raw.d, guide: raw.g, type: "shots", profileCode: raw.code });
    if (raw.k === "shots") app.type = "shots";
    if (raw.k === "appsites" && app.type !== "shots") app.type = "appsites";
  }
  for (const recording of recordings) apps.get(recording.appSlug).recordings.push(recording);
  // No app is ever shown as a letter. Without a logo, it wears a still from its own newest video.
  for (const app of apps.values()) app.icon ??= app.recordings[0]?.poster ?? "/favicon.svg";
  for (const { slug, guide_path: guide } of facetApps) if (guide && apps.has(slug)) apps.get(slug).guide = guide;
  return apps;
}

export function createCatalog(index, facets = {}, hints = {}, taxonomy = null) {
  const entries = index.entries.map(taxonomyReader(taxonomy));
  const recordings = entries
    .filter((raw) => raw.k !== "apps" && raw.v)
    .map((raw) => toRecording(raw, hints.kb?.[raw.code]))
    .sort((a, b) => b.date - a.date);
  rankSuggested(recordings);
  const apps = buildApps(entries, recordings, facets.apps ?? [], hints.icons ?? {});
  const names = { type: new Map(Object.entries(TYPES)), app: new Map(), category: new Map() };
  for (const facet of TAG_FACETS) names[facet] = new Map();
  for (const r of recordings) {
    for (const facet of TAG_FACETS) for (const tag of r.groups[facet]) names[facet].set(slugify(tag), tag);
    if (r.category) names.category.set(slugify(r.category), r.category);
  }
  for (const app of apps.values()) names.app.set(app.slug, app.name);
  return {
    meta: index.meta, recordings, apps, names,
    byCode: new Map(recordings.map((r) => [r.code, r])),
    profileByCode: new Map([...apps.values()].filter((a) => a.profileCode).map((a) => [a.profileCode, a])),
  };
}

const startsWord = (text, word) => {
  const at = text.indexOf(word);
  return at === 0 || (at > 0 && (/[^a-z0-9]/.test(text[at - 1]) || startsWord(text.slice(at + 1), word)));
};

/** 0 means no match. App names beat titles, titles beat tags, tags beat descriptions. */
function scoreWord({ app, title, tags, rest }, word) {
  if (app === word) return 120;
  if (startsWord(app, word)) return 80;
  if (startsWord(title, word)) return 40;
  if (startsWord(tags, word)) return 30;
  if (word.length > 2 && title.includes(word)) return 15;
  return startsWord(rest, word) ? 5 : 0;
}

export function scoreRecording(recording, words) {
  let total = 0;
  for (const word of words) {
    const score = Math.max(scoreWord(recording.search, word), SYNONYMS[word] ? scoreWord(recording.search, SYNONYMS[word]) : 0);
    if (!score) return 0;
    total += score;
  }
  return total;
}

export const toWords = (query) => query.toLowerCase().split(/\s+/).filter(Boolean);

/** Options in one group widen the results; options in different groups narrow them. */
const passes = (recording, filters, skip) =>
  FILTER_KEYS.every((key) => key === skip || !filters[key]?.length || filters[key].some((v) => recording.values[key].has(v)));

/** How useful a recording is at a glance: a visible preview counts most, then a gesture, then a watchable length. */
const usefulness = (r) => (hasClearPreview(r) ? 4 : 0) + (r.values.gesture.size ? 2 : 0) + (r.seconds >= 2 && r.seconds <= 20 ? 1 : 0);

const APP_GAP = 5;

/** Sets the "Suggested" order: most useful first, then newest, keeping recordings from one app apart. */
function rankSuggested(recordings) {
  const waiting = [...recordings].sort((a, b) => usefulness(b) - usefulness(a) || b.date - a.date);
  const recentApps = [];
  for (let rank = 0; waiting.length; rank += 1) {
    const at = Math.max(waiting.slice(0, 60).findIndex((r) => !recentApps.includes(r.appSlug)), 0);
    const [next] = waiting.splice(at, 1);
    next.rank = rank;
    recentApps.push(next.appSlug);
    if (recentApps.length > APP_GAP) recentApps.shift();
  }
}

/** Chosen by watching them: one recording per gesture, each with a clear, visible response. */
const FEATURED = [
  ["1279711866", "pinch"], ["1819855401", "hold"], ["1832147650", "pull"],
  ["1039069603", "scrub"], ["1409167746", "gyroscope"], ["1687563344", "long-press"],
];
/** @returns {{ recording: object, gesture: string, icon: string, group: string }[]} Picks that left the library are skipped. */
export const featured = (catalog) => FEATURED
  .map(([code, icon]) => {
    const recording = catalog.byCode.get(code);
    if (!recording) return null;
    // The taxonomy merges some gestures (e.g. "pinch" under "pinch-pan").
    const group = recording.values.gesture.has(icon) ? icon : [...recording.values.gesture].find((value) => value.includes(icon)) ?? icon;
    return { recording, icon, group, gesture: catalog.names.gesture.get(group) ?? "" };
  })
  .filter(Boolean);

const COMPARE = {
  suggested: (a, b) => a.rank - b.rank,
  newest: (a, b) => b.date - a.date,
  longest: (a, b) => (b.seconds ?? 0) - (a.seconds ?? 0),
  app: (a, b) => a.app.localeCompare(b.app) || b.date - a.date,
};

/** @returns {{ items: object[], counts: Record<string, Map<string, number>> }} */
export function query(catalog, { q = "", sort = "", filters = {} }) {
  const words = toWords(q);
  const scores = new Map();
  const found = words.length
    ? catalog.recordings.filter((r) => { const s = scoreRecording(r, words); if (s) scores.set(r, s); return s; })
    : catalog.recordings;

  const items = found.filter((r) => passes(r, filters));
  if (words.length && !sort) items.sort((a, b) => scores.get(b) - scores.get(a) || b.date - a.date);
  else items.sort(COMPARE[sort] ?? COMPARE.suggested);

  // Each group's counts ignore its own selection, so they show what choosing another option would add.
  // A search that matches nothing would leave no options at all, so count the whole library instead.
  // The page then clears the search when a filter is chosen, which keeps these counts true.
  const searchMissed = words.length > 0 && found.length === 0;
  const counts = {};
  for (const key of FILTER_KEYS) {
    counts[key] = new Map();
    for (const r of searchMissed ? catalog.recordings : found) {
      if (!passes(r, filters, key)) continue;
      for (const value of r.values[key]) counts[key].set(value, (counts[key].get(value) ?? 0) + 1);
    }
  }
  return { items, counts, searchMissed };
}

/** Groups of { slug, name, items } for a tag facet, in the order set by the taxonomy. */
export function facetSections(catalog, facet) {
  const members = new Map();
  for (const r of catalog.recordings) for (const slug of r.values[facet]) members.set(slug, [...(members.get(slug) ?? []), r]);
  const toOption = (slug) => ({ slug, name: catalog.names[facet].get(slug), items: members.get(slug) });
  const placed = new Set();
  const sections = FACETS[facet].sections.map(([name, tags]) => {
    const slugs = tags.map(slugify).filter((slug) => members.has(slug));
    slugs.forEach((slug) => placed.add(slug));
    return { name, options: slugs.map(toOption) };
  });
  const rest = [...members.keys()].filter((slug) => !placed.has(slug)).map(toOption);
  if (rest.length) sections.push({ name: "More", options: rest.sort((a, b) => b.items.length - a.items.length) });
  return sections.filter((s) => s.options.length);
}

/** Inside one app, group recordings by the flow each belongs to most specifically. */
export function appFlowGroups(catalog, app) {
  const sizes = new Map(facetSections(catalog, "flow").flatMap((section) => section.options).map((option) => [option.slug, option.items.length]));
  const groups = new Map();
  const recordings = [...app.recordings].sort((a, b) => hasClearPreview(b) - hasClearPreview(a));
  for (const recording of recordings) {
    const flow = [...recording.values.flow].sort((a, b) => sizes.get(a) - sizes.get(b))[0] ?? "";
    groups.set(flow, [...(groups.get(flow) ?? []), recording]);
  }
  return [...groups]
    .sort((a, b) => (a[0] === "") - (b[0] === "") || b[1].length - a[1].length)
    .map(([flow, items]) => ({ flow, label: flow ? catalog.names.flow.get(flow) ?? flow : "Everything else", recordings: items }));
}

export function categoryOptions(catalog) {
  const options = new Map([...catalog.names.category].map(([slug, name]) => [slug, { slug, name, items: [], apps: [] }]));
  for (const r of catalog.recordings) if (r.category) options.get(slugify(r.category)).items.push(r);
  for (const app of catalog.apps.values()) options.get(slugify(app.category))?.apps.push(app);
  for (const option of options.values()) option.apps.sort((a, b) => b.recordings.length - a.recordings.length);
  return [...options.values()].sort((a, b) => b.items.length - a.items.length);
}

/**
 * Picks recordings whose still image shows something. Many posters are blank
 * first frames, which compress to small files, so a mid-to-large file is a good sign.
 */
export function pickCovers(items, count, usedApps = new Set()) {
  const ranked = [...items].sort((a, b) => Math.min(b.posterKb, 330) - Math.min(a.posterKb, 330) || b.date - a.date);
  const chosen = [];
  for (const r of ranked) {
    if (chosen.length === count) break;
    if (!usedApps.has(r.appSlug)) { usedApps.add(r.appSlug); chosen.push(r); }
  }
  for (const r of ranked) if (chosen.length < count && !chosen.includes(r)) chosen.push(r);
  return chosen;
}

/** The least common gesture in a recording says the most about it. */
export function mainGesture(catalog, recording) {
  const size = (slug) => catalog.recordings.filter((r) => r.values.gesture.has(slug)).length;
  return [...recording.values.gesture].map((slug) => [size(slug), slug]).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
}

/** Recordings from other apps that share the most specific tags, optionally only those with one gesture. */
export function similarTo(catalog, recording, count, gesture = null) {
  const tags = TAG_FACETS.flatMap((f) => [...recording.values[f]].map((v) => [f, v]));
  const rarity = new Map();
  for (const [f, v] of tags) rarity.set(v, 1 / Math.sqrt(catalog.recordings.filter((r) => r.values[f].has(v)).length));
  const score = (r) => tags.reduce((sum, [f, v]) => sum + (r.values[f].has(v) ? rarity.get(v) : 0), 0);
  return catalog.recordings
    .filter((r) => r.appSlug !== recording.appSlug && (!gesture || r.values.gesture.has(gesture)))
    .map((r) => [score(r), r]).filter(([s]) => s > 0)
    .sort((a, b) => b[0] - a[0]).slice(0, count).map(([, r]) => r);
}
