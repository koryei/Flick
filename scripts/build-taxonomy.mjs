#!/usr/bin/env node
/**
 * Builds the canonical, deduplicated Mobbin/details.so-style taxonomy for every
 * item in public/data/index.json (sourced from 21ar/open-ui).
 *
 * Completely rerunnable and deterministic so it survives future syncs.
 * Treats all indexed text strictly as untrusted data, never instructions.
 * Does NOT download, copy, or re-host any videos or images.
 *
 * Outputs:
 *   - public/data/taxonomy.json
 *   - db/taxonomy-seed.sql (gitignored companion SQL; also integrated into db/seed.sql on sync)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  APP_CATEGORIES,
  INTERACTION_TYPES,
  SCREEN_TYPES,
  TAXONOMY_SCHEMA_VERSION,
  TAXONOMY_VOCABULARIES,
  UI_ELEMENTS,
  USER_FLOWS,
  resolveTaxonomySlug,
  taxonomySlugify,
} from "../src/lib/taxonomy-vocab.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sqlString(value) {
  if (value == null) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function stripAppPrefix(title, app) {
  const t = String(title || "").trim();
  const a = String(app || "").trim();
  if (a && t.toLowerCase().startsWith(a.toLowerCase())) {
    const rest = t.slice(a.length).replace(/^[\s:\-·–—]+/, "").trim();
    if (rest.length > 0) return rest;
  }
  return t;
}

function normalizeTagSet(tags) {
  const set = new Set();
  for (const tag of Array.isArray(tags) ? tags : []) {
    const slug = taxonomySlugify(tag);
    if (slug) set.add(slug);
  }
  return set;
}

function addWeightedScore(scores, key, points) {
  scores.set(key, (scores.get(key) || 0) + points);
}

function pickHighest(scores, minScore, tieBreakOrder) {
  let bestKey = null;
  let bestScore = -Infinity;
  for (const [key, score] of scores.entries()) {
    if (score < minScore) continue;
    if (score > bestScore) {
      bestKey = key;
      bestScore = score;
    } else if (score === bestScore && bestKey) {
      const aIdx = tieBreakOrder.indexOf(key);
      const bIdx = tieBreakOrder.indexOf(bestKey);
      if (aIdx !== -1 && (bIdx === -1 || aIdx < bIdx)) {
        bestKey = key;
      }
    }
  }
  return bestKey;
}

// ---------------------------------------------------------------------------
// 1. Canonical App Category Classification
// ---------------------------------------------------------------------------

// Industry tags found in motion brand reels -> canonical app_category.
// Excludes deliverable tags (Website, App, Social Media, Packaging, Apparel, Print, Poster, Billboard, Sign).
const MOTION_INDUSTRY_TAG_MAP = new Map([
  ["finance", "finance"],
  ["food", "food-drink"],
  ["health", "health-fitness"],
  ["productivity", "productivity"],
  ["utilities", "utilities"],
  ["travel", "travel"],
  ["hotel", "travel"],
  ["transport", "travel"],
  ["sport", "sports"],
  ["art-design", "graphics-design"],
  ["exhibition", "graphics-design"],
  ["motion-graphics-film", "entertainment"],
  ["fashion", "shopping"],
  ["retail", "shopping"],
  ["consumer-brands", "shopping"],
  ["interior-design", "lifestyle"],
  ["pet", "lifestyle"],
  ["property", "lifestyle"],
  ["children", "education"],
  ["science", "education"],
  ["manufacturing-industrials", "business"],
  ["manufacturing", "business"],
  ["law", "business"],
  ["climate-sustainability", "business"],
  ["climate-change", "business"],
  ["cleaning", "lifestyle"],
  ["charity", "lifestyle"],
  ["community", "social-networking"],
]);

// Supplemental brand-level hints for well-known companies whose Open UI
// appsite/motion records omit raw `c`. Rules & raw `c` always run first.
const KNOWN_BRAND_CATEGORIES = new Map([
  ["apple", "utilities"],
  ["vercel", "developer-tools"],
  ["cursor", "developer-tools"],
  ["mintlify", "developer-tools"],
  ["skiper-ui", "developer-tools"],
  ["ui-sh", "developer-tools"],
  ["webhaptics", "developer-tools"],
  ["agentic-ui", "developer-tools"],
  ["sanity", "developer-tools"],
  ["replit", "developer-tools"],
  ["grafana", "developer-tools"],
  ["lovable", "developer-tools"],
  ["antimetal", "developer-tools"],
  ["evervault", "developer-tools"],
  ["google-i-o", "developer-tools"],
  ["framer", "graphics-design"],
  ["subframe", "graphics-design"],
  ["dropbox-brand-guidelines", "graphics-design"],
  ["interface-craft", "graphics-design"],
  ["super-random-studio", "graphics-design"],
  ["collins", "graphics-design"],
  ["graphical", "graphics-design"],
  ["paper", "graphics-design"],
  ["stripe", "finance"],
  ["stripe-sessions", "finance"],
  ["stripe-press", "books-reference"],
  ["the-steve-jobs-archive", "books-reference"],
  ["atlas-card", "finance"],
  ["x-money", "finance"],
  ["lightspark", "finance"],
  ["fundable", "finance"],
  ["moonfire", "finance"],
  ["bread", "finance"],
  ["avara", "finance"],
  ["coinbase", "finance"],
  ["brex", "finance"],
  ["paypal", "finance"],
  ["alipay", "finance"],
  ["expensify", "finance"],
  ["gusto", "finance"],
  ["wise", "finance"],
  ["shopify-winter-26", "shopping"],
  ["shoe-finder", "shopping"],
  ["amazon", "shopping"],
  ["paul-smith", "shopping"],
  ["dropbox-dash", "productivity"],
  ["openai", "productivity"],
  ["anthropic", "productivity"],
  ["gemini-3", "productivity"],
  ["coda", "productivity"],
  ["superhuman", "productivity"],
  ["calendly", "productivity"],
  ["cora-computer", "productivity"],
  ["diem", "productivity"],
  ["dub", "business"],
  ["mailchimp", "business"],
  ["salesforce", "business"],
  ["mews", "business"],
  ["avenga", "business"],
  ["benifex", "business"],
  ["indicium-ai", "business"],
  ["conduit", "business"],
  ["twinnin", "utilities"],
  ["dia", "utilities"],
  ["rivian", "travel"],
  ["jesko-jets", "travel"],
  ["ferrari-luce", "lifestyle"],
  ["lyft", "travel"],
  ["bixi", "travel"],
  ["globe-trotter", "travel"],
  ["desktop-fm", "music"],
  ["ryuki-place", "music"],
  ["universal-music-publishing-group", "music"],
  ["twitch", "entertainment"],
  ["nothing-to-watch", "entertainment"],
  ["eventbrite", "entertainment"],
  ["the-o2-arena", "entertainment"],
  ["lando-norris", "sports"],
  ["premier-league", "sports"],
  ["fulham-fc", "sports"],
  ["real-food", "food-drink"],
  ["owner", "food-drink"],
  ["modern-chemistry", "lifestyle"],
  ["tony-robbins", "lifestyle"],
  ["neveo", "photo-video"],
  ["twelvelabs", "developer-tools"],
  ["fauna-robotics", "business"],
  ["hermeus", "travel"],
  ["lg-electronics", "utilities"],
  ["visitors", "business"],
  ["rube", "productivity"],
  ["net", "productivity"],
  ["air", "productivity"],
  ["shader", "graphics-design"],
]);

const CATEGORY_TEXT_RULES = [
  {
    slug: "developer-tools",
    re: /\b(developer|open source software|framework logos|observability|server-rack|telemetry|code editor|coding metrics|component library|ui component|haptic style|sdk|api platform|headless cms|cloud infrastructure|cloud hosting|github|bezier handles)\b/i,
  },
  {
    slug: "graphics-design",
    re: /\b(portfolio website|portfolio site|portfolio layout|portfolio case study|design studio|creative studio|creative platform|font specimen|type specimen|art museum|museum|brand guidelines|creative process|motion design studio|design system showcase)\b/i,
  },
  {
    slug: "finance",
    re: /\b(fintech|banking|credit card|debit card|payment|wallet|crypto|bitcoin|investing|wealth|stock|loan|mortgage|expense|payroll|venture capital|cash flow|trading|financial)\b/i,
  },
  {
    slug: "food-drink",
    re: /\b(restaurant|bakery|padaria|coffee|roaster|brewing|brewery|beer|wine|food pyramid|culinary|chocolate|candy|gummy|snack|grocery|meal|recipe|cafe|barista|kitchen|pastry|tea brand|yeast)\b/i,
  },
  {
    slug: "health-fitness",
    re: /\b(workout|fitness|meditation|mindfulness|sleep tracker|biometric|heart rate|health|wellness|clinic|medical|supplement|nutrition|therapy|running club|gym|yoga)\b/i,
  },
  {
    slug: "travel",
    re: /\b(airline|flight|airplane|boarding pass|hotel|hospitality|resort|rideshare|bike-?share|luggage|suitcase|travel|aviation|jet|supersonic|drive mode|electric vehicle|automotive)\b/i,
  },
  {
    slug: "shopping",
    re: /\b(e-?commerce|sneaker|shoe|marketplace|retail|shopping|storefront|checkout|fashion|apparel|clothing|boutique|loyalty club|merchandise|skincare|cosmetic)\b/i,
  },
  {
    slug: "music",
    re: /\b(music|audio track|cassette|compact disc|album|vinyl|record label|music publishing|podcast|radio|playlist|soundtrack)\b/i,
  },
  {
    slug: "entertainment",
    re: /\b(movie|movies|cinema|film|tv show|streaming|arena|concert|ticketing|live event|festival|esports|gaming stream)\b/i,
  },
  {
    slug: "sports",
    re: /\b(football club|soccer|premier league|formula 1|f1|motorsport|racing|helmet|athlete|stadium|championship|athletic)\b/i,
  },
  {
    slug: "books-reference",
    re: /\b(digital book|booklet|publisher|publishing|chapter index|archive|encyclopedia|dictionary|editorial article|bookshelf)\b/i,
  },
  {
    slug: "utilities",
    re: /\b(browser|operating system|ios |watchos|biometric defense|digital identity|password|security|calculator|clock|homeview|apple watch|iphone|ipad|imac|mac mini)\b/i,
  },
  {
    slug: "productivity",
    re: /\b(email|inbox|calendar|scheduling|task manager|note-taking|workspace|ai search|ai assistant|collaboration|document|spreadsheet|habit tracker)\b/i,
  },
  {
    slug: "photo-video",
    re: /\b(photo collage|photo library|polaroid|camera|photography|video editor|filmmaking)\b/i,
  },
  {
    slug: "education",
    re: /\b(language learning|university|school|academy|classroom|flashcard|tutoring|educational|science|research lab|biology)\b/i,
  },
  {
    slug: "business",
    re: /\b(b2b|enterprise|crm|hr platform|employee benefits|analytics platform|visitor analytics|industrial|robotics|manufacturing|consulting|technology firm|saas|venture|sustainability platform|energy grid)\b/i,
  },
  {
    slug: "lifestyle",
    re: /\b(skincare|self-improvement|dating|pet food|dog|cat|real estate|interior|furniture|luxury car|instrument cluster|holiday market|neighborhood partnership|village)\b/i,
  },
];

function classifyAppCategory(entry, appCategoryFromKnownEntries) {
  // 1. Explicit App Store category from 21ar/open-ui (2,671 / 2,978 entries)
  if (entry.c) {
    const resolved = resolveTaxonomySlug("app_categories", entry.c);
    if (resolved) return resolved;
  }

  const appSlug = entry.as || taxonomySlugify(entry.app);

  // 2. Consistent category from another entry of the same app (e.g., an app's shots/apps profile)
  if (appCategoryFromKnownEntries.has(appSlug)) {
    return appCategoryFromKnownEntries.get(appSlug);
  }

  // 3. Explicit motion industry tags (excluding deliverable tags)
  const tagSlugs = normalizeTagSet(entry.tags);
  // Check specific industry tags before broader ones like consumer-brands/technology
  const industryPriority = [
    "finance", "food", "health", "productivity", "utilities", "travel", "hotel", "transport",
    "sport", "art-design", "exhibition", "motion-graphics-film", "children", "science",
    "interior-design", "pet", "property", "fashion", "retail", "manufacturing-industrials",
    "manufacturing", "law", "community", "cleaning", "charity", "climate-sustainability",
    "climate-change", "consumer-brands",
  ];
  for (const indTag of industryPriority) {
    if (tagSlugs.has(indTag) && MOTION_INDUSTRY_TAG_MAP.has(indTag)) {
      return MOTION_INDUSTRY_TAG_MAP.get(indTag);
    }
  }

  // 4. Known brand mapping (for well-known brands whose description omits category words)
  if (KNOWN_BRAND_CATEGORIES.has(appSlug)) {
    return KNOWN_BRAND_CATEGORIES.get(appSlug);
  }

  // 5. Semantic description + title cues
  const text = `${entry.app} ${entry.t} ${entry.d}`;
  for (const rule of CATEGORY_TEXT_RULES) {
    if (rule.re.test(text)) {
      return rule.slug;
    }
  }

  // 6. Motion entries tagged "Technology" with software/AI cues default to business/productivity
  if (tagSlugs.has("technology")) {
    if (/\b(ai |agent|platform|software|cloud|data|infra|system|tech)\b/i.test(text)) {
      return "business";
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 2. User Flow Classification (Single primary canonical flow per recording)
// ---------------------------------------------------------------------------

const FLOW_TIEBREAK = [
  "onboarding",
  "authentication",
  "permissions",
  "payments-pricing",
  "search-filtering",
  "recap-milestones",
  "chat-ai",
  "media-playback",
  "tracking-analytics",
  "scheduling-location",
  "personalization-settings",
  "item-management",
  "creation-editing",
  "sharing-social",
  "navigation",
  "system-feedback",
  "product-showcase",
  "brand-identity",
];

function classifyUserFlow(entry, appCategory) {
  // App-level profile overviews summarize the whole app rather than a single flow.
  if (entry.k === "apps") return null;

  // Brand identity motion reels are a dedicated creative track.
  if (entry.k === "motion") return "brand-identity";

  const tags = normalizeTagSet(entry.tags);
  const shortTitle = stripAppPrefix(entry.t, entry.app);
  const title = shortTitle.toLowerCase();
  const desc = String(entry.d || "").toLowerCase();

  // Website / landing page recordings (appsites)
  if (entry.k === "appsites") {
    if (/\b(year in review|wrapped|recap)\b/i.test(title + " " + desc)) {
      return "recap-milestones";
    }
    if (/\b(menu|navigation|tab icon|tabs|accordion|chapter scroll)\b/i.test(title) &&
        !/\b(hero|landing page|footer)\b/i.test(title)) {
      return "navigation";
    }
    if (/\b(toggle|read receipts)\b/i.test(title)) {
      return "personalization-settings";
    }
    return "product-showcase";
  }

  // Interactive app recordings (shots)
  const scores = new Map();

  // --- Onboarding ---
  if (/\b(splash|onboarding|get started|welcome|walkthrough|value prop|intro\b|setup|tour)\b/.test(title)) {
    addWeightedScore(scores, "onboarding", 9);
  }
  if (tags.has("onboarding")) addWeightedScore(scores, "onboarding", 6);
  if (tags.has("splash")) addWeightedScore(scores, "onboarding", 7);
  if (tags.has("get-started")) addWeightedScore(scores, "onboarding", 5);
  if (tags.has("intro")) addWeightedScore(scores, "onboarding", 5);
  if (tags.has("setup")) addWeightedScore(scores, "onboarding", 4);
  if (/\b(onboarding flow|onboarding step|onboarding screen|splash screen|on app launch|app launch|welcome screen|get started|value proposition|first-time setup|introduces the app)\b/.test(desc)) {
    addWeightedScore(scores, "onboarding", 5);
  }

  // --- Authentication & Account ---
  if (/\b(sign[\s-]?in|log[\s-]?in|sign[\s-]?up|register|passcode|pin code|otp|verification code|face id|touch id|biometric|password|username|login|signup|2fa|auth)\b/.test(title)) {
    addWeightedScore(scores, "authentication", 11);
  }
  if (/\b(sign[\s-]?in|log[\s-]?in|sign[\s-]?up|passcode|pin entry|verification code|one-time code|otp|face id|biometric|confirming a new username|create an account|entering a password|login screen)\b/.test(desc)) {
    addWeightedScore(scores, "authentication", 7);
  }

  // --- Permissions & Consent ---
  if (/\b(permission|allow notification|enable notification|camera access|location access|tracking consent|app clips? scan)\b/.test(title)) {
    addWeightedScore(scores, "permissions", 11);
  }
  if (tags.has("permissions")) addWeightedScore(scores, "permissions", 8);
  if (/\b(permission prompt|request(s|ing)? permission|allow notifications|enable notifications|grant access|location access|camera access|microphone access|tracking permission)\b/.test(desc)) {
    addWeightedScore(scores, "permissions", 6);
  }

  // --- Payments & Pricing ---
  if (/\b(pricing|paywall|pro plan|plus plan|subscription|upgrade|checkout|payment|purchase|buy|cart|send money|transfer|loan|credit card|debit card|wallet|apple pay|tip|donate|bill split|invest|trade|order)\b/.test(title)) {
    addWeightedScore(scores, "payments-pricing", 10);
  }
  if (tags.has("pricing")) addWeightedScore(scores, "payments-pricing", 9);
  if (/\b(paywall|pricing tier|pricing plan|subscription plan|free trial|upgrade to pro|checkout|complete purchase|send money|money transfer|payment confirmation|loan amount|credit card|apple pay|shopping cart|add to cart|monthly and annual|billing cycle)\b/.test(desc)) {
    addWeightedScore(scores, "payments-pricing", 6);
  }

  // --- Search & Filtering ---
  if (/\b(search|spotlight|filter|sort by|autocomplete|lookup|find)\b/.test(title)) {
    addWeightedScore(scores, "search-filtering", 10);
  }
  if (tags.has("search")) addWeightedScore(scores, "search-filtering", 7);
  if (/\b(search bar|search input|search field|search results|spotlight search|pull down for spotlight|filter(ing)? (by|options|chips|results)|sort options|autocomplete)\b/.test(desc)) {
    addWeightedScore(scores, "search-filtering", 5);
  }

  // --- Recaps & Milestones ---
  if (/\b(wrapped|replay|year in review|recap|milestone|achievement|level up|badge unlock|streak|celebrat|confetti|reward|voucher|claimed|all done|high five|trophy|quest|quiz|wrong answer|correct answer|daily goal|goal complete|completed)\b/.test(title)) {
    addWeightedScore(scores, "recap-milestones", 9);
  }
  if (tags.has("recap")) addWeightedScore(scores, "recap-milestones", 8);
  if (tags.has("streak")) addWeightedScore(scores, "recap-milestones", 6);
  if (tags.has("reward")) addWeightedScore(scores, "recap-milestones", 5);
  if (tags.has("gamification")) addWeightedScore(scores, "recap-milestones", 3);
  if (tags.has("confetti")) addWeightedScore(scores, "recap-milestones", 4);
  if (/\b(year[- ]in[- ]review|wrapped|replay \d{4}|annual recap|weekly recap|monthly recap|celebratory|confetti bursts?|unlocks? a (badge|reward|achievement)|streak (counter|milestone|complete)|completing (all daily tasks|a lesson|a quest)|claiming a (reward|voucher)|level up|points? and gems)\b/.test(desc)) {
    addWeightedScore(scores, "recap-milestones", 6);
  }

  // --- Chat & AI ---
  if (/\b(chat|message|messaging|imessage|dm\b|reply|ai |ask ai|assistant|voice mode|voice note|audio message|dictation|transcrib|mic |microphone|thinking|prompt|playground generation|emoji battle|reaction)\b/.test(title)) {
    addWeightedScore(scores, "chat-ai", 9);
  }
  if (tags.has("chat")) addWeightedScore(scores, "chat-ai", 7);
  if (tags.has("assistant")) addWeightedScore(scores, "chat-ai", 7);
  if (tags.has("voice")) addWeightedScore(scores, "chat-ai", 5);
  if (tags.has("ai")) addWeightedScore(scores, "chat-ai", 4);
  if (/\b(chat interface|chat thread|chat bubble|messaging app|send a message|sending a message|voice message|audio message|voice assistant|ai assistant|ai chat|conversational ai|live translation|typing indicator|message reaction|reacting to a message|long-pressing a message)\b/.test(desc)) {
    addWeightedScore(scores, "chat-ai", 6);
  }

  // --- Media & Playback ---
  if (/\b(player|now playing|album|vinyl|cd |disc|playlist|track|song|podcast|audio|music|shutter|camera|photo|gallery|video preview|watch trailer|volume|noise control|equalizer|waveform|record player|cassette|film roll)\b/.test(title)) {
    addWeightedScore(scores, "media-playback", 9);
  }
  if (tags.has("player")) addWeightedScore(scores, "media-playback", 8);
  if (tags.has("gallery")) addWeightedScore(scores, "media-playback", 4);
  if (/\b(music player|audio player|media player|podcast player|video player|now playing|album art|album cover|play\/pause|playback controls?|scrubbing the timeline|camera viewfinder|shutter button|photo gallery|carousel of (cds|albums|vinyls)|noise cancellation|noise control)\b/.test(desc)) {
    addWeightedScore(scores, "media-playback", 6);
  }

  // --- Tracking & Analytics ---
  if (/\b(graph|chart|stats|metric|analytics|cash flow|portfolio|balance|workout|run\b|running|sleep|heart rate|blood oxygen|ecg|vitals|recovery|calories?|macro|hydration|water|step|breathing|meditat|pomodoro|timer|stopwatch|countdown|habit|focus|commit|score|ruler|measure|ring|progress)\b/.test(title)) {
    addWeightedScore(scores, "tracking-analytics", 8);
  }
  if (tags.has("graph")) addWeightedScore(scores, "tracking-analytics", 7);
  if (tags.has("workout")) addWeightedScore(scores, "tracking-analytics", 7);
  if (tags.has("timer")) addWeightedScore(scores, "tracking-analytics", 7);
  if (tags.has("stats")) addWeightedScore(scores, "tracking-analytics", 5);
  if (tags.has("goal")) addWeightedScore(scores, "tracking-analytics", 4);
  if (/\b(cash flow graph|financial chart|interactive chart|line chart|bar chart|data visualization|biometric|heart rate|sleep (tracking|data|respiratory)|workout (session|tracking|controls)|pomodoro timer|countdown timer|breathing (exercise|session)|focus session|habit tracker|metric ring|dashboard metrics)\b/.test(desc)) {
    addWeightedScore(scores, "tracking-analytics", 6);
  }

  // --- Scheduling & Location ---
  if (/\b(calendar|date picker|schedule|event|booking|flight|hotel|trip|map|route|location|compass|weather|forecast|sun|moon|tide|wind|temperature|rain|boarding|ride|parking)\b/.test(title)) {
    addWeightedScore(scores, "scheduling-location", 8);
  }
  if (tags.has("calendar")) addWeightedScore(scores, "scheduling-location", 7);
  if (tags.has("map")) addWeightedScore(scores, "scheduling-location", 7);
  if (tags.has("weather")) addWeightedScore(scores, "scheduling-location", 7);
  if (/\b(calendar view|date picker|time picker|scheduling an event|interactive map|3d globe|route preview|flight (status|tracker|booking)|weather forecast|lunar cycle|tide chart|solar dial|sun position)\b/.test(desc)) {
    addWeightedScore(scores, "scheduling-location", 6);
  }

  // --- Personalization & Settings ---
  if (/\b(settings|preferences|theme|dark mode|light mode|wallpaper|app icon|watch face|action button|control center|widget|customize|customise|personalize|personality picker|avatar|profile style|appearance|sound setting|toggle|switch)\b/.test(title)) {
    addWeightedScore(scores, "personalization-settings", 9);
  }
  if (tags.has("theme")) addWeightedScore(scores, "personalization-settings", 6);
  if (tags.has("widget")) addWeightedScore(scores, "personalization-settings", 7);
  if (/\b(dark mode|light mode|theme switcher|color theme|wallpaper (picker|customization|gallery)|watch face|app icon picker|customize control center|action button|widget resizing|settings screen|preferences menu|persona options|personality picker)\b/.test(desc)) {
    addWeightedScore(scores, "personalization-settings", 6);
  }

  // --- Item Management ---
  if (/\b(delete|remove|archive|dismiss|clear|trash|hide items|close apps|check off|swipe right to check|swipe to delete|complete task|reorder|drag to sort|undo|uncheck|pin|bookmark)\b/.test(title)) {
    addWeightedScore(scores, "item-management", 10);
  }
  if (tags.has("delete")) addWeightedScore(scores, "item-management", 8);
  if (/\b(swipe(s|d|ing)? (left|right|up) to (delete|remove|archive|check|complete|dismiss)|delete (an item|a task|wallpaper|confirmation)|hide distracting items|close (open )?apps|check(s|ing)? off|marks? the (item|task) as (complete|done)|drag to reorder|trash icon)\b/.test(desc)) {
    addWeightedScore(scores, "item-management", 6);
  }

  // --- Creation & Editing ---
  if (/\b(add |create |new |composer|editor|edit |draw|paint|sketch|crop|trim|log |journal|entry|note|upload|post |rating|review|feedback|mood|emotion picker|form|input|scan)\b/.test(title)) {
    addWeightedScore(scores, "creation-editing", 7);
  }
  if (tags.has("input") && !tags.has("search") && !tags.has("chat")) {
    addWeightedScore(scores, "creation-editing", 4);
  }
  if (/\b(add(s|ing)? a new|creat(e|ing) a new|log(s|ging)? (a |an |their )?(mood|emotion|meal|habit|entry|expense|workout|coffee)|journal entry|rating (stars|slider)|submit(s|ting)? a review|drawing canvas|paint mixing|photo edit(or|ing)|video trim|form input|text composer)\b/.test(desc)) {
    addWeightedScore(scores, "creation-editing", 6);
  }

  // --- Sharing & Social ---
  if (/\b(invite|referral|share |share card|profile card|story|stories|follow|friend|social|comment|upvote|like |heart |bookmark|react)\b/.test(title)) {
    addWeightedScore(scores, "sharing-social", 8);
  }
  if (tags.has("invite")) addWeightedScore(scores, "sharing-social", 8);
  if (tags.has("story") && !tags.has("recap") && !tags.has("onboarding")) {
    addWeightedScore(scores, "sharing-social", 5);
  }
  if (tags.has("reaction") && !tags.has("chat")) {
    addWeightedScore(scores, "sharing-social", 5);
  }
  if (/\b(invite friends|referral code|share sheet|shareable card|share profile|social story|story viewer|pull down story|following a user|like button|heart reaction|upvote|social feed)\b/.test(desc)) {
    addWeightedScore(scores, "sharing-social", 6);
  }

  // --- Navigation & Browsing ---
  if (/\b(tab|tabs|tab bar|bottom bar|navigation|nav bar|menu|drawer|sidebar|sheet|modal|folder|app switcher|apps switch|switch|expand|collapse|detail|card stack|carousel|browse|explore|discover|header|scroll|swipe|segmented|dropdown|quick action|tooltip|popover|preview)\b/.test(title)) {
    addWeightedScore(scores, "navigation", 5);
  }
  if (tags.has("tabs")) addWeightedScore(scores, "navigation", 6);
  if (tags.has("navigation-bar")) addWeightedScore(scores, "navigation", 6);
  if (tags.has("menu")) addWeightedScore(scores, "navigation", 5);
  if (tags.has("quick-actions")) addWeightedScore(scores, "navigation", 4);
  if (tags.has("segmented-control")) addWeightedScore(scores, "navigation", 4);
  if (tags.has("shared-element")) addWeightedScore(scores, "navigation", 4);
  if (tags.has("card-stack") || tags.has("carousel")) addWeightedScore(scores, "navigation", 3);
  if (/\b(tab bar|bottom navigation|navigation bar|navigation menu|tab switcher|switch(es|ing) between (tabs|views|pages|modes)|folder expands?|app switcher|detail view|detail sheet|expanding a card|card expands? into|browsing (cards|items|movies|products)|opens? a (menu|drawer|bottom sheet)|quick actions menu|floating action button)\b/.test(desc)) {
    addWeightedScore(scores, "navigation", 5);
  }

  // --- System & Feedback States ---
  if (/\b(loading|loader|spinner|skeleton|empty state|error|offline|notification|toast|banner|pill|magsafe|charging|battery|torch|flashlight|easter egg|pull to refresh|refresh|subscriber badge|storage icon|wiggle|touch and hold gesture|how to|tip animation|all caught up|success|checkmark|status)\b/.test(title)) {
    addWeightedScore(scores, "system-feedback", 8);
  }
  if (tags.has("empty-state")) addWeightedScore(scores, "system-feedback", 8);
  if (tags.has("error-state")) addWeightedScore(scores, "system-feedback", 8);
  if (tags.has("loading")) addWeightedScore(scores, "system-feedback", 5);
  if (tags.has("toast")) addWeightedScore(scores, "system-feedback", 6);
  if (tags.has("notification")) addWeightedScore(scores, "system-feedback", 6);
  if (tags.has("easter-egg")) addWeightedScore(scores, "system-feedback", 5);
  if (/\b(empty state|error state|loading (animation|indicator|spinner|screen|state)|skeleton loader|pull-to-refresh|toast notification|status banner|magsafe charging|flashlight|torch|easter egg|apps? wiggle|no items yet|all caught up)\b/.test(desc)) {
    addWeightedScore(scores, "system-feedback", 6);
  }

  // --- Product Showcase (for promotional / App Store / showcase shots) ---
  if (tags.has("showcase") && !tags.has("onboarding") && !tags.has("recap")) {
    addWeightedScore(scores, "product-showcase", 3);
  }
  if (/\b(store page|promo|campaign|deal rush|black friday|feature preview|feature showcase|featured banner)\b/.test(title + " " + desc)) {
    addWeightedScore(scores, "product-showcase", 7);
  }

  // Subtle disambiguation: if explicitly tagged Onboarding + Splash/Get Started/Intro,
  // avoid letting secondary tags (like Button/Card/Tabs) override onboarding unless
  // a more specific onboarding sub-step (permissions / authentication / paywall) clearly dominates.
  if (tags.has("onboarding") && (tags.has("splash") || tags.has("get-started") || tags.has("intro"))) {
    addWeightedScore(scores, "onboarding", 3);
  }

  // If app_category is weather and no stronger specific flow won, it's weather forecast (scheduling-location)
  if (appCategory === "weather" && (scores.get("scheduling-location") || 0) >= 3) {
    addWeightedScore(scores, "scheduling-location", 2);
  }

  // Require at least score 3 to avoid wild guesses; fall back to navigation only when clear UI interaction exists.
  const winner = pickHighest(scores, 4, FLOW_TIEBREAK);
  if (winner) return winner;

  // Conservative fallback for shots with explicit component interaction
  if (tags.has("bottom-sheet") || tags.has("modal") || tags.has("card") || tags.has("slider") || tags.has("picker")) {
    return "navigation";
  }
  if (tags.has("idle-animation") || tags.has("success-state")) {
    return "system-feedback";
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Screen Type Classification (Single primary screen type per recording)
// ---------------------------------------------------------------------------

const SCREEN_TIEBREAK = [
  "splash",
  "onboarding",
  "authentication",
  "permissions",
  "paywall-checkout",
  "search",
  "chat-assistant",
  "weather",
  "map-location",
  "calendar-schedule",
  "analytics-stats",
  "timer-tracker",
  "media-player",
  "story-recap",
  "system-os",
  "profile-settings",
  "composer-editor",
  "detail-view",
  "feed-list",
  "home-dashboard",
  "modal-sheet",
  "feedback-state",
  "landing-page",
  "brand-reel",
];

function classifyScreenType(entry, userFlow, appCategory) {
  if (entry.k === "apps") return null;
  if (entry.k === "motion") return "brand-reel";
  if (entry.k === "appsites") return "landing-page";

  const tags = normalizeTagSet(entry.tags);
  const shortTitle = stripAppPrefix(entry.t, entry.app);
  const title = shortTitle.toLowerCase();
  const desc = String(entry.d || "").toLowerCase();
  const scores = new Map();

  // --- Splash & Launch ---
  if (/\bsplash\b/.test(title) || (tags.has("splash") && !/\b(get started|onboarding|welcome|tour|setup)\b/.test(title))) {
    addWeightedScore(scores, "splash", 11);
  } else if (tags.has("splash")) {
    addWeightedScore(scores, "splash", 7);
  }
  if (/\b(splash screen|on app launch|launch screen|app launch|boot sequence)\b/.test(desc)) {
    addWeightedScore(scores, "splash", 6);
  }

  // --- Onboarding & Welcome ---
  if (/\b(onboarding|get started|welcome|intro\b|walkthrough|value prop|setup)\b/.test(title)) {
    addWeightedScore(scores, "onboarding", 10);
  }
  if (tags.has("onboarding")) addWeightedScore(scores, "onboarding", 6);
  if (tags.has("get-started")) addWeightedScore(scores, "onboarding", 6);
  if (tags.has("intro")) addWeightedScore(scores, "onboarding", 5);
  if (tags.has("setup")) addWeightedScore(scores, "onboarding", 4);
  if (/\b(onboarding (screen|flow|step|tour|carousel)|welcome screen|get started screen|value proposition|intro screen)\b/.test(desc)) {
    addWeightedScore(scores, "onboarding", 5);
  }

  // --- Authentication ---
  if (/\b(sign[\s-]?in|log[\s-]?in|sign[\s-]?up|passcode|pin code|otp|verification|password|login|signup|username)\b/.test(title)) {
    addWeightedScore(scores, "authentication", 12);
  }
  if (/\b(login screen|sign[- ]?in screen|sign[- ]?up screen|passcode screen|verification code|enter(ing)? (a )?(pin|passcode|otp|password)|confirming a new username)\b/.test(desc)) {
    addWeightedScore(scores, "authentication", 7);
  }

  // --- Permissions ---
  if (/\b(permission|allow notification|enable notification|camera access|location access)\b/.test(title)) {
    addWeightedScore(scores, "permissions", 12);
  }
  if (tags.has("permissions")) addWeightedScore(scores, "permissions", 9);
  if (/\b(permission (screen|prompt|sheet|dialog)|allow notifications|enable location|camera access)\b/.test(desc)) {
    addWeightedScore(scores, "permissions", 6);
  }

  // --- Paywall & Checkout ---
  if (/\b(pricing|paywall|pro plan|plus plan|subscription|upgrade|checkout|payment|cart|loan|transfer|send money|wallet|card)\b/.test(title)) {
    addWeightedScore(scores, "paywall-checkout", /\b(pricing|paywall|checkout|subscription|upgrade|loan|payment|cart|transfer|send money|wallet)\b/.test(title) ? 11 : 2);
  }
  if (tags.has("pricing")) addWeightedScore(scores, "paywall-checkout", 10);
  if (/\b(paywall|pricing (screen|table|card|plan|sheet)|subscription (screen|plan|upgrade)|checkout (screen|flow)|payment (screen|confirmation)|shopping cart|loan amount|send money)\b/.test(desc)) {
    addWeightedScore(scores, "paywall-checkout", 7);
  }

  // --- Search & Explore ---
  if (/\b(search|spotlight|explore|discover|filter)\b/.test(title)) {
    addWeightedScore(scores, "search", 10);
  }
  if (tags.has("search")) addWeightedScore(scores, "search", 8);
  if (/\b(search (screen|bar|overlay|results|view)|spotlight|explore (screen|tab|grid))\b/.test(desc)) {
    addWeightedScore(scores, "search", 6);
  }

  // --- Chat & AI Assistant ---
  if (/\b(chat|message|assistant|ask ai|ai chat|voice mode|audio message|conversation|prompt|dm\b|playground|mic options)\b/.test(title)) {
    addWeightedScore(scores, "chat-assistant", 10);
  }
  if (tags.has("chat")) addWeightedScore(scores, "chat-assistant", 9);
  if (tags.has("assistant")) addWeightedScore(scores, "chat-assistant", 9);
  if (tags.has("voice") && (tags.has("ai") || tags.has("input"))) {
    addWeightedScore(scores, "chat-assistant", 5);
  }
  if (/\b(chat (screen|thread|view|interface|window)|messaging (screen|thread|interface)|ai assistant|conversational|voice assistant|prompt input)\b/.test(desc)) {
    addWeightedScore(scores, "chat-assistant", 6);
  }

  // --- Weather ---
  if (/\b(weather|forecast|sunlit|moon|tide|temperature|rain|wind|solar)\b/.test(title) || appCategory === "weather") {
    if (tags.has("weather") || /\b(weather|forecast|tide|lunar|sun position|rain|temperature)\b/.test(title + " " + desc)) {
      addWeightedScore(scores, "weather", 10);
    }
  }
  if (tags.has("weather") && appCategory === "weather") addWeightedScore(scores, "weather", 5);

  // --- Map & Location ---
  if (/\b(map|globe|route|location|compass|navigation|directions|radar|flight)\b/.test(title)) {
    addWeightedScore(scores, "map-location", /\b(map|globe|route|compass|directions)\b/.test(title) ? 10 : 4);
  }
  if (tags.has("map")) addWeightedScore(scores, "map-location", 9);
  if (/\b(interactive map|map view|3d globe|map screen|route on (a |the )?map|compass dial)\b/.test(desc)) {
    addWeightedScore(scores, "map-location", 6);
  }

  // --- Calendar & Schedule ---
  if (/\b(calendar|date picker|schedule|agenda|event|day view|month view|week view)\b/.test(title)) {
    addWeightedScore(scores, "calendar-schedule", 10);
  }
  if (tags.has("calendar")) addWeightedScore(scores, "calendar-schedule", 8);
  if (/\b(calendar (screen|view|grid|strip)|date picker|schedule view|agenda view)\b/.test(desc)) {
    addWeightedScore(scores, "calendar-schedule", 6);
  }

  // --- Analytics & Charts ---
  if (/\b(graph|chart|stats|analytics|cash flow|portfolio|metrics|report|insights|sleep|respiratory|heart rate|vitals|score|summary)\b/.test(title)) {
    addWeightedScore(scores, "analytics-stats", 9);
  }
  if (tags.has("graph")) addWeightedScore(scores, "analytics-stats", 9);
  if (tags.has("stats")) addWeightedScore(scores, "analytics-stats", 6);
  if (/\b(cash flow graph|interactive (graph|chart)|line (graph|chart)|bar chart|ring chart|analytics (screen|view)|metrics dashboard|biometric (data|chart)|stats (screen|view))\b/.test(desc)) {
    addWeightedScore(scores, "analytics-stats", 6);
  }

  // --- Timer & Activity Tracker ---
  if (/\b(timer|pomodoro|stopwatch|countdown|workout|breathing|meditation|blood oxygen|ecg|run\b|running|focus|hold to commit|habit|check-in|tracker)\b/.test(title)) {
    addWeightedScore(scores, "timer-tracker", 9);
  }
  if (tags.has("timer")) addWeightedScore(scores, "timer-tracker", 9);
  if (tags.has("workout")) addWeightedScore(scores, "timer-tracker", 8);
  if (/\b(pomodoro timer|countdown timer|stopwatch|workout (screen|session|tracker)|breathing (guide|exercise|session)|meditation (screen|timer)|focus timer|blood oxygen|ecg reading)\b/.test(desc)) {
    addWeightedScore(scores, "timer-tracker", 6);
  }

  // --- Media Player & Gallery ---
  if (/\b(player|now playing|album|vinyl|cd |disc|playlist|podcast|music|camera|shutter|photo|gallery|video preview|watch|film)\b/.test(title)) {
    addWeightedScore(scores, "media-player", /\b(player|now playing|album|vinyl|cd |playlist|camera|shutter|gallery|video preview)\b/.test(title) ? 10 : 4);
  }
  if (tags.has("player")) addWeightedScore(scores, "media-player", 9);
  if (tags.has("gallery")) addWeightedScore(scores, "media-player", 6);
  if (/\b(music player|audio player|media player|podcast player|now playing|camera viewfinder|photo gallery|album carousel|video player)\b/.test(desc)) {
    addWeightedScore(scores, "media-player", 6);
  }

  // --- Story & Recap ---
  if (/\b(wrapped|replay|year in review|recap|story|stories)\b/.test(title)) {
    addWeightedScore(scores, "story-recap", 11);
  }
  if (tags.has("recap")) addWeightedScore(scores, "story-recap", 9);
  if (tags.has("story") && !tags.has("onboarding")) addWeightedScore(scores, "story-recap", 7);
  if (/\b(year[- ]in[- ]review|wrapped|replay \d{4}|story (viewer|card|slide|format)|full-screen stor(y|ies))\b/.test(desc)) {
    addWeightedScore(scores, "story-recap", 6);
  }

  // --- System & OS ---
  if (entry.app === "Apple" && entry.k === "shots") {
    addWeightedScore(scores, "system-os", 7);
  }
  if (/\b(home screen|lock screen|wallpaper|watch face|control center|dynamic island|action button|app switcher|apps switch|close apps|apps wiggle|folder expand|magsafe|torch|widget resizing|widget sheet|spotlight|airpods)\b/.test(title)) {
    addWeightedScore(scores, "system-os", 10);
  }
  if (tags.has("widget")) addWeightedScore(scores, "system-os", 6);
  if (/\b(ios (home screen|lock screen|action button|control center)|watchos|watch face|wallpaper customization|home screen (folder|widgets|icons)|app switcher|dynamic island|magsafe)\b/.test(desc)) {
    addWeightedScore(scores, "system-os", 6);
  }

  // --- Profile & Settings ---
  if (/\b(settings|preferences|profile|account|theme|dark mode|light mode|app icon|customize|personality picker|avatar)\b/.test(title)) {
    addWeightedScore(scores, "profile-settings", 9);
  }
  if (tags.has("theme") && entry.app !== "Apple") addWeightedScore(scores, "profile-settings", 6);
  if (/\b(settings (screen|page|menu|panel)|preferences (screen|menu)|profile (screen|page|card)|account (screen|page)|theme (picker|switcher|selector)|dark mode toggle|app icon (picker|selector))\b/.test(desc)) {
    addWeightedScore(scores, "profile-settings", 6);
  }

  // --- Composer & Editor ---
  if (/\b(composer|editor|create|add |new task|new note|draw|paint|sketch|quiz|lesson|ruler|emotion picker|mood|rating|review|form|input|log |journal)\b/.test(title)) {
    addWeightedScore(scores, "composer-editor", 7);
  }
  if (tags.has("input") && !tags.has("search") && !tags.has("chat")) {
    addWeightedScore(scores, "composer-editor", 5);
  }
  if (/\b(composer|editor|drawing (canvas|tool)|mixing tray|quiz|lesson screen|measurement learning|emotion picker|mood (picker|logger)|rating (screen|prompt)|form (screen|input)|creating a new|adding a new)\b/.test(desc)) {
    addWeightedScore(scores, "composer-editor", 6);
  }

  // --- Detail & Preview ---
  if (/\b(detail|store page|product page|preview|article|book|recipe|event detail|episode)\b/.test(title)) {
    addWeightedScore(scores, "detail-view", 7);
  }
  if (/\b(detail (screen|view|page|sheet)|product (page|detail)|store page|article (view|page)|expanded (detail|preview|card view))\b/.test(desc)) {
    addWeightedScore(scores, "detail-view", 5);
  }

  // --- Feed & List ---
  if (/\b(list|feed|inbox|queue|tasks?|rows?|items?|swipe right to check|swipe to delete|reorder|accordion)\b/.test(title)) {
    addWeightedScore(scores, "feed-list", 7);
  }
  if (/\b(list (item|view|screen|row)|task list|inbox|scrollable (list|feed)|social feed|swipe(s|d|ing)? a list item|catalog grid)\b/.test(desc)) {
    addWeightedScore(scores, "feed-list", 5);
  }

  // --- Home & Dashboard ---
  if (/\b(home|dashboard|tab|tabs|tab bar|bottom bar|navigation bar|header|menu)\b/.test(title)) {
    addWeightedScore(scores, "home-dashboard", 6);
  }
  if (tags.has("tabs") || tags.has("navigation-bar")) {
    addWeightedScore(scores, "home-dashboard", 5);
  }
  if (/\b(home (screen|view|tab)|main (screen|dashboard)|dashboard|bottom (tab|navigation) (bar|menu)|top navigation bar)\b/.test(desc)) {
    addWeightedScore(scores, "home-dashboard", 5);
  }

  // --- Modal & Sheet ---
  if (/\b(sheet|modal|popup|popover|dialog|action sheet|menu overlay|drawer)\b/.test(title)) {
    addWeightedScore(scores, "modal-sheet", 7);
  }
  if (tags.has("bottom-sheet")) addWeightedScore(scores, "modal-sheet", 4);
  if (tags.has("modal")) addWeightedScore(scores, "modal-sheet", 5);
  if (/\b(bottom sheet slides? up|modal (appears|opens|overlay)|action sheet|popup (modal|card))\b/.test(desc)) {
    addWeightedScore(scores, "modal-sheet", 4);
  }

  // --- Loading, Empty & Feedback ---
  if (/\b(empty state|error|loading|loader|spinner|skeleton|success|complete|all done|high five|claimed|reward|achievement|badge|confetti|notification|toast|easter egg)\b/.test(title)) {
    addWeightedScore(scores, "feedback-state", 8);
  }
  if (tags.has("empty-state")) addWeightedScore(scores, "feedback-state", 10);
  if (tags.has("error-state")) addWeightedScore(scores, "feedback-state", 10);
  if (tags.has("loading") && !tags.has("splash")) addWeightedScore(scores, "feedback-state", 5);
  if (tags.has("success-state") && !tags.has("onboarding")) addWeightedScore(scores, "feedback-state", 5);
  if (/\b(empty state|error state|loading (screen|state|animation|indicator)|celebratory (modal|screen|state)|success state|completion screen|all caught up)\b/.test(desc)) {
    addWeightedScore(scores, "feedback-state", 6);
  }

  const winner = pickHighest(scores, 4, SCREEN_TIEBREAK);
  if (winner) return winner;

  // Deterministic flow-to-screen fallback when flow is clear and screen cues were subtle
  const FLOW_DEFAULT_SCREEN = {
    onboarding: "onboarding",
    authentication: "authentication",
    permissions: "permissions",
    "payments-pricing": "paywall-checkout",
    "search-filtering": "search",
    "chat-ai": "chat-assistant",
    "media-playback": "media-player",
    "tracking-analytics": "analytics-stats",
    "recap-milestones": "feedback-state",
    "personalization-settings": "profile-settings",
    "item-management": "feed-list",
    "creation-editing": "composer-editor",
    "system-feedback": "feedback-state",
    navigation: "home-dashboard",
    "sharing-social": "modal-sheet",
    "scheduling-location": "calendar-schedule",
    "product-showcase": "detail-view",
  };
  return userFlow ? FLOW_DEFAULT_SCREEN[userFlow] || null : null;
}

// ---------------------------------------------------------------------------
// 4. UI Elements Classification (Deduplicated multi-value canonical array)
// ---------------------------------------------------------------------------

// Direct high-precision mapping from raw Open UI tags -> canonical ui_elements
const TAG_TO_UI_ELEMENT = new Map([
  ["button", "button"],
  ["card", "card"],
  ["card-stack", "card-stack"],
  ["carousel", "carousel"],
  ["bottom-sheet", "bottom-sheet"],
  ["modal", "modal-dialog"],
  ["tabs", "tab-bar"],
  ["navigation-bar", "navigation-bar"],
  ["segmented-control", "segmented-control"],
  ["menu", "menu"],
  ["quick-actions", "menu"],
  ["input", "text-input"],
  ["slider", "slider"],
  ["picker", "picker"],
  ["checkmark", "toggle-switch"],
  ["progress", "progress-indicator"],
  ["counter", "counter-ticker"],
  ["ticker", "counter-ticker"],
  ["graph", "chart-graph"],
  ["badge", "badge-pill"],
  ["tooltip", "tooltip-popover"],
  ["toast", "toast-banner"],
  ["notification", "toast-banner"],
  ["avatar", "avatar"],
  ["icon", "icon"],
  ["icons", "icon"],
  ["illustration", "illustration"],
  ["mascot", "mascot"],
  ["logo", "logo"],
  ["wordmark", "logo"],
  ["text", "typography"],
  ["tagline", "typography"],
  ["custom-typeface", "typography"],
  ["player", "media-player"],
  ["video", "media-player"],
  ["calendar", "calendar"],
  ["map", "map"],
  ["timer", "timer"],
  ["widget", "widget"],
]);

// High-precision phrase patterns for entries without full UI tags (appsites, motion, apps)
// and for components Open UI doesn't tag (toggle-switch, list-row, search bar, etc.).
const UI_ELEMENT_TEXT_RULES = [
  { slug: "button", re: /\b(button|buttons|cta|pill button|icon button|floating action button|fab\b|close icon button)\b/i },
  { slug: "card", re: /\b(card|cards|credit card|debit card|boarding pass|polaroid|tile|tiles)\b/i },
  { slug: "card-stack", re: /\b(card stack|stacked (cards?|deck)|deck of (overlapping |colored )?cards|book stack)\b/i },
  { slug: "carousel", re: /\b(carousel|horizontal(ly)? (scrolling |swipeable )?(strip|cards|carousel)|dial-like horizontal|mode carousel)\b/i },
  { slug: "bottom-sheet", re: /\b(bottom sheet|sheet slides? (up|down)|drawer slides? (up|down))\b/i },
  { slug: "modal-dialog", re: /\b(modal|dialog box|alert dialog|popup card|confirmation modal)\b/i },
  { slug: "tab-bar", re: /\b(tab bar|bottom tabs?|tab switcher|tabbed|tab icon|floating navigation bar at the bottom)\b/i },
  { slug: "navigation-bar", re: /\b(navigation bar|nav bar|sticky header|header bar|top bar|multi-tile navigation grid|chapter index)\b/i },
  { slug: "segmented-control", re: /\b(segmented control|segmented tabs?|pill switcher)\b/i },
  { slug: "menu", re: /\b(dropdown menu|context menu|action menu|menu overlay|quick actions?|radial menu|nested menu|navigation menu)\b/i },
  { slug: "list-row", re: /\b(accordion|list item|list items|list row|row collapses?|table row|vertical (list|stream of)|checklist)\b/i },
  { slug: "text-input", re: /\b(text input|text field|search input|search bar|search field|input field|chat composer|typewriter search|prompt input)\b/i },
  { slug: "slider", re: /\b(slider|range slider|slider handle|circular slider|ruler|scrubber|scrub bar)\b/i },
  { slug: "picker", re: /\b(picker|wheel picker|selector wheels?|color picker|date picker|option selector)\b/i },
  { slug: "toggle-switch", re: /\b(toggle|toggles|switch|switches|checkbox|checkboxes|checkmark|checkmarks|read receipts|radio button)\b/i },
  { slug: "progress-indicator", re: /\b(progress bar|progress ring|progress arc|progress indicator|progress spinner|loading spinner|loader dots?|step indicator|skeleton loader)\b/i },
  { slug: "counter-ticker", re: /\b(counter|counters|ticker|odometer|streak count|score readout|number rolls?)\b/i },
  { slug: "chart-graph", re: /\b(graph|graphs|chart|charts|radar chart|line chart|bar chart|sparkline|metric ring|telemetry|multigraph)\b/i },
  { slug: "badge-pill", re: /\b(badge|badges|pill-shaped|status pill|notification pill|tag chip|chips|sticker icons?|pills?)\b/i },
  { slug: "tooltip-popover", re: /\b(tooltip|tooltips|popover|callout|coach mark)\b/i },
  { slug: "toast-banner", re: /\b(toast|snackbar|notification card|notification banner|push notification|email notification cards?)\b/i },
  { slug: "avatar", re: /\b(avatar|avatars|headshot|profile photo|portrait)\b/i },
  { slug: "icon", re: /\b(icon|icons|glyph|glyphs|emoji|emojis|symbol|symbols)\b/i },
  { slug: "illustration", re: /\b(illustration|illustrations|illustrated|3d model|3d rendered|3d book|3d coin|3d flower|artwork|oil painting|food pyramid)\b/i },
  { slug: "mascot", re: /\b(mascot|character avatar|character illustration|playful character)\b/i },
  { slug: "logo", re: /\b(logo|logos|wordmark|logotype|monogram|brandmark|brand mark|emblem|crest)\b/i },
  { slug: "typography", re: /\b(typography|typographic|headline|letterform|letterforms|typeface|font specimen|hero text|text animation)\b/i },
  { slug: "media-player", re: /\b(music player|audio player|video player|cassette|compact disc|cd |vinyl|playback|video preview|audio track|waveform)\b/i },
  { slug: "calendar", re: /\b(calendar|calendars|date grid|schedule grid)\b/i },
  { slug: "map", re: /\b(interactive map|3d globe|webgl globe|globe|map view|mini-map|location pin)\b/i },
  { slug: "timer", re: /\b(timer|stopwatch|countdown|watch face|clock dial|pomodoro)\b/i },
  { slug: "widget", re: /\b(widget|widgets|live activity)\b/i },
];

const UI_ELEMENT_ORDER = new Map(UI_ELEMENTS.map((t, i) => [t.slug, i]));

function classifyUiElements(entry) {
  const found = new Set();
  const tagSlugs = normalizeTagSet(entry.tags);

  // 1. Direct tag mapping (highest precision)
  for (const rawTag of tagSlugs) {
    const mapped = TAG_TO_UI_ELEMENT.get(rawTag);
    if (mapped) found.add(mapped);
  }

  // 2. Text extraction:
  //    - For appsites, motion, and apps (which lack UI component tags), run all text rules.
  //    - For shots (which already have rich tags), run text rules for components missing from
  //      Open UI's raw tag set (toggle-switch, list-row, navigation-bar, segmented-control,
  //      text-input, card-stack, modal-dialog) plus title-level explicit component names.
  const titleText = stripAppPrefix(entry.t, entry.app);
  const fullText = `${titleText} ${entry.d || ""}`;

  if (entry.k !== "shots") {
    for (const rule of UI_ELEMENT_TEXT_RULES) {
      if (rule.re.test(fullText)) {
        found.add(rule.slug);
      }
    }
  } else {
    const supplementalForShots = new Set([
      "toggle-switch",
      "list-row",
      "text-input",
      "navigation-bar",
      "segmented-control",
      "tab-bar",
    ]);
    for (const rule of UI_ELEMENT_TEXT_RULES) {
      if (supplementalForShots.has(rule.slug) ? rule.re.test(fullText) : rule.re.test(titleText)) {
        found.add(rule.slug);
      }
    }
  }

  // Avoid spurious "toggle-switch" when "switch" is used as a verb ("switch views", "switch tabs", "switch between")
  if (found.has("toggle-switch") && !tagSlugs.has("checkmark")) {
    const hasRealToggle = /\b(toggle|toggles|toggle switch|switch control|on\/off switch|checkbox|checkboxes|checkmark|checkmarks|radio button|read receipts|void switch|dark mode switch)\b/i.test(fullText);
    if (!hasRealToggle) {
      found.delete("toggle-switch");
    }
  }

  return [...found].sort((a, b) => (UI_ELEMENT_ORDER.get(a) ?? 999) - (UI_ELEMENT_ORDER.get(b) ?? 999));
}

// ---------------------------------------------------------------------------
// 5. Interaction & Motion Types Classification (Deduplicated multi-value array)
// ---------------------------------------------------------------------------

const TAG_TO_INTERACTION = new Map([
  ["tap", "tap"],
  ["swipe", "swipe"],
  ["flick", "swipe"],
  ["drag", "drag"],
  ["scroll", "scroll"],
  ["scrub", "scrub"],
  ["long-press", "long-press"],
  ["hold", "long-press"],
  ["pull", "pull"],
  ["pinch", "pinch-pan"],
  ["pan", "pinch-pan"],
  ["gyroscope", "gyroscope-tilt"],
  ["typing", "typing-voice"],
  ["voice", "typing-voice"],
  ["idle-animation", "ambient-idle"],
  ["morph", "morph"],
  ["shared-element", "shared-element"],
  ["spring-physics", "spring-physics"],
  ["slide", "slide"],
  ["fade", "fade"],
  ["grow", "scale"],
  ["shrink", "scale"],
  ["zoom", "scale"],
  ["spin", "rotate-flip"],
  ["flip", "rotate-flip"],
  ["orbit", "rotate-flip"],
  ["reveal", "reveal-mask"],
  ["show-hide", "reveal-mask"],
  ["stagger", "stagger-sequence"],
  ["sequence", "stagger-sequence"],
  ["bounce", "bounce-wiggle"],
  ["wiggle", "bounce-wiggle"],
  ["pulse", "pulse-glow"],
  ["glow", "pulse-glow"],
  ["shimmer", "pulse-glow"],
  ["blur", "blur-glass"],
  ["liquid", "blur-glass"],
  ["liquid-glass", "blur-glass"],
  ["3d", "3d-perspective"],
  ["parallax", "3d-perspective"],
  ["particles", "particles-confetti"],
  ["confetti", "particles-confetti"],
  ["draw", "draw-path"],
  ["linework", "draw-path"],
  ["color", "color-theme-shift"],
  ["gradient", "color-theme-shift"],
  ["theme", "color-theme-shift"],
  ["sound", "haptic-sound"],
]);

const INTERACTION_TEXT_RULES = [
  // Gestures
  { slug: "tap", re: /\b(tap|taps|tapping|tapped|double-?tap|click|clicks|clicking|clicked|press(es|ing)? (a |the )?button)\b/i },
  { slug: "swipe", re: /\b(swipe|swipes|swiping|swiped|flick|flicks|flicking)\b/i },
  { slug: "drag", re: /\b(drag|drags|dragging|dragged|darg and drop|drag-and-drop)\b/i },
  { slug: "scroll", re: /\b(scroll|scrolls|scrolling|scrolled|scroll-linked|scroll-scrubbed|scroll-driven)\b/i },
  { slug: "scrub", re: /\b(scrub|scrubs|scrubbing|scrubbed|scratchcard)\b/i },
  { slug: "long-press", re: /\b(long[- ]press|press[- ]and[- ]hold|hold[- ]to[- ]|touch and hold|holding down)\b/i },
  { slug: "pull", re: /\b(pull[- ]down|pulling (down|up)|pull[- ]to[- ]refresh)\b/i },
  { slug: "pinch-pan", re: /\b(pinch|panning|pan across|fisheye lens distortion)\b/i },
  { slug: "gyroscope-tilt", re: /\b(gyroscope|accelerometer|3d tilt|device tilt|tilts? (as|with|under))\b/i },
  { slug: "typing-voice", re: /\b(typewriter|typing|backspaces?|retypes?|voice (input|mode|command)|dictation)\b/i },
  { slug: "ambient-idle", re: /\b(on page load|upon (initial entrance|page load|loading)|autoplaying|autoplay|ambient loop|continuously rotates?|continuously scales?|looping (animation|sequence|video|geometric|background)|idle animation)\b/i },

  // Motion & optical mechanics
  { slug: "morph", re: /\b(morph|morphs|morphing|morphed|transforms? into)\b/i },
  { slug: "shared-element", re: /\b(shared[- ]element|hero transition|smoothly interpolates? in size|scales? down and morphs? into its matching)\b/i },
  { slug: "spring-physics", re: /\b(spring|springy|elastic|physics|momentum|rubber-band|damping|forcefield)\b/i },
  { slug: "slide", re: /\b(slide|slides|sliding|slid|glides? (in|out|across|down|up))\b/i },
  { slug: "fade", re: /\b(fade|fades|fading|crossfade|crossfades|dissolve|dissolves|opacity)\b/i },
  { slug: "scale", re: /\b(scale|scales|scaling|zoom|zooms|zooming|expands?|shrinks?|grows?|pop(s|ping)? (in|out|up)|enlarges?)\b/i },
  { slug: "rotate-flip", re: /\b(rotate|rotates|rotating|rotation|spin|spins|spinning|flip|flips|flipping|orbit|orbits|orbiting|pinwheel|swirl)\b/i },
  { slug: "reveal-mask", re: /\b(reveal|reveals|revealing|unfold|unfolds|unfurls?|mask|masks|masking|wipe|wipes|unveil|clip-?path|opens? its (top|flaps)|collapses?)\b/i },
  { slug: "stagger-sequence", re: /\b(stagger|staggered|sequence|sequential|choreographed|rhythmic (cuts|deconstruction|scaling)|one by one|cascade|cascading|step-by-step)\b/i },
  { slug: "bounce-wiggle", re: /\b(bounce|bounces|bouncing|bouncy|wiggle|wiggles|wiggly|jittery|jiggle|shake|shakes|squash)\b/i },
  { slug: "pulse-glow", re: /\b(pulse|pulses|pulsing|glow|glows|glowing|shimmer|shimmers|shimmering|ripple|ripples|neon|luminous)\b/i },
  { slug: "blur-glass", re: /\b(blur|blurred|gaussian blur|frosted|translucent|glass|liquid|iridescent|refraction|distortion)\b/i },
  { slug: "3d-perspective", re: /\b(3d|2\.5d|parallax|perspective|isometric|volumetric|webgl|extrusion|depth)\b/i },
  { slug: "particles-confetti", re: /\b(particle|particles|confetti|sparkle|sparkles|pixelated|burst|explod(e|es|ing)|celebration effects?)\b/i },
  { slug: "draw-path", re: /\b(stroke drawing|line-?drawing|line art|vector (path|construction|points)|bezier|traces? (its|a) (path|line|outline)|draws? (a|the|itself))\b/i },
  { slug: "color-theme-shift", re: /\b(color[- ]shift|color transition|color morph|palette transition|gradient|dark[- ]mode|light[- ]mode|hue)\b/i },
  { slug: "haptic-sound", re: /\b(haptic|haptics|sound effect|audio cue|tactile click|chime)\b/i },
];

const INTERACTION_ORDER = new Map(INTERACTION_TYPES.map((t, i) => [t.slug, i]));

function classifyInteractionTypes(entry) {
  const found = new Set();
  const tagSlugs = normalizeTagSet(entry.tags);

  // 1. Direct tag mapping (high precision)
  for (const rawTag of tagSlugs) {
    const mapped = TAG_TO_INTERACTION.get(rawTag);
    if (mapped) found.add(mapped);
  }

  // 2. Text extraction:
  //    - For appsites, motion, and apps (which lack Open UI interaction tags), run full text rules.
  //    - For shots, extract explicit gesture/motion mentions from the title (so untagged gestures
  //      like "Tilt", "Flip", "Drag" or "Scroll" in titles are never missed).
  const titleText = stripAppPrefix(entry.t, entry.app);
  const fullText = `${titleText} ${entry.d || ""}`;

  if (entry.k !== "shots") {
    for (const rule of INTERACTION_TEXT_RULES) {
      if (rule.re.test(fullText)) {
        found.add(rule.slug);
      }
    }
    // Brand motion reels always depict motion; if an abstract reel only matched nothing,
    // check for kinetic typography / cut transitions.
    if (entry.k === "motion" && found.size === 0) {
      found.add("stagger-sequence");
    }
  } else {
    for (const rule of INTERACTION_TEXT_RULES) {
      if (rule.re.test(titleText)) {
        found.add(rule.slug);
      }
    }
  }

  return [...found].sort((a, b) => (INTERACTION_ORDER.get(a) ?? 999) - (INTERACTION_ORDER.get(b) ?? 999));
}

// ---------------------------------------------------------------------------
// Core Pure Pipeline (exported so scripts/sync-index.mjs can call it directly)
// ---------------------------------------------------------------------------

/**
 * Normalizes and classifies all entries from public/data/index.json.
 * Accepts either compact RawIndexEntry objects ({code, k, app, as, t, c, d, tags, v})
 * or normalized sync-index entry objects ({code, kind, app, app_slug, title, category, description, tags, has_video}).
 */
export function buildTaxonomyPayload(rawEntries, meta = {}) {
  const entries = rawEntries.map((e) => ({
    code: String(e.code ?? e.reference_code),
    k: String(e.k ?? e.kind ?? "shots"),
    app: String(e.app || "Unknown"),
    as: String(e.as ?? e.app_slug ?? taxonomySlugify(e.app)),
    t: String(e.t ?? e.title ?? ""),
    c: e.c ?? e.category ?? null,
    d: String(e.d ?? e.description ?? ""),
    tags: Array.isArray(e.tags) ? e.tags : [],
    hasVideo: Boolean(e.v ?? e.video_path ?? e.has_video),
  }));

  // First pass: collect known explicit App Store categories per app slug.
  const appCategoryFromKnownEntries = new Map();
  for (const e of entries) {
    if (e.c && !appCategoryFromKnownEntries.has(e.as)) {
      const resolved = resolveTaxonomySlug("app_categories", e.c);
      if (resolved) appCategoryFromKnownEntries.set(e.as, resolved);
    }
  }

  // Second pass: classify every entry across all 6 dimensions.
  const entryTaxonomy = {};
  const dimCounts = {
    app_categories: new Map(),
    user_flows: new Map(),
    screen_types: new Map(),
    ui_elements: new Map(),
    interaction_types: new Map(),
  };

  const appRollups = new Map();
  const unclassified = {
    app_category: { total: 0, by_kind: {}, codes: [] },
    user_flow: { total: 0, by_kind: {}, recording_codes: [] },
    screen_type: { total: 0, by_kind: {}, recording_codes: [] },
    ui_elements: { total: 0, by_kind: {}, recording_codes: [] },
    interaction_types: { total: 0, by_kind: {}, recording_codes: [] },
  };

  const classifiedCounts = {
    app: 0,
    app_category: 0,
    user_flow: 0,
    screen_type: 0,
    ui_elements: 0,
    interaction_types: 0,
  };

  let recordingCount = 0;
  let appOverviewCount = 0;

  for (const e of entries) {
    const isAppOverview = e.k === "apps";
    if (isAppOverview) appOverviewCount += 1;
    else recordingCount += 1;

    const appCategory = classifyAppCategory(e, appCategoryFromKnownEntries);
    const userFlow = classifyUserFlow(e, appCategory);
    const screenType = classifyScreenType(e, userFlow, appCategory);
    const uiElements = classifyUiElements(e);
    const interactionTypes = classifyInteractionTypes(e);

    entryTaxonomy[e.code] = {
      app: e.as,
      app_category: appCategory,
      user_flow: userFlow,
      screen_type: screenType,
      ui_elements: uiElements,
      interaction_types: interactionTypes,
    };

    classifiedCounts.app += 1;

    if (appCategory) {
      classifiedCounts.app_category += 1;
      dimCounts.app_categories.set(appCategory, (dimCounts.app_categories.get(appCategory) || 0) + 1);
    } else {
      unclassified.app_category.total += 1;
      unclassified.app_category.by_kind[e.k] = (unclassified.app_category.by_kind[e.k] || 0) + 1;
      unclassified.app_category.codes.push(e.code);
    }

    if (userFlow) {
      classifiedCounts.user_flow += 1;
      dimCounts.user_flows.set(userFlow, (dimCounts.user_flows.get(userFlow) || 0) + 1);
    } else {
      unclassified.user_flow.total += 1;
      unclassified.user_flow.by_kind[e.k] = (unclassified.user_flow.by_kind[e.k] || 0) + 1;
      if (!isAppOverview) unclassified.user_flow.recording_codes.push(e.code);
    }

    if (screenType) {
      classifiedCounts.screen_type += 1;
      dimCounts.screen_types.set(screenType, (dimCounts.screen_types.get(screenType) || 0) + 1);
    } else {
      unclassified.screen_type.total += 1;
      unclassified.screen_type.by_kind[e.k] = (unclassified.screen_type.by_kind[e.k] || 0) + 1;
      if (!isAppOverview) unclassified.screen_type.recording_codes.push(e.code);
    }

    if (uiElements.length > 0) {
      classifiedCounts.ui_elements += 1;
      for (const el of uiElements) {
        dimCounts.ui_elements.set(el, (dimCounts.ui_elements.get(el) || 0) + 1);
      }
    } else {
      unclassified.ui_elements.total += 1;
      unclassified.ui_elements.by_kind[e.k] = (unclassified.ui_elements.by_kind[e.k] || 0) + 1;
      if (!isAppOverview) unclassified.ui_elements.recording_codes.push(e.code);
    }

    if (interactionTypes.length > 0) {
      classifiedCounts.interaction_types += 1;
      for (const it of interactionTypes) {
        dimCounts.interaction_types.set(it, (dimCounts.interaction_types.get(it) || 0) + 1);
      }
    } else {
      unclassified.interaction_types.total += 1;
      unclassified.interaction_types.by_kind[e.k] = (unclassified.interaction_types.by_kind[e.k] || 0) + 1;
      if (!isAppOverview) unclassified.interaction_types.recording_codes.push(e.code);
    }

    // Per-app rollup
    let appRec = appRollups.get(e.as);
    if (!appRec) {
      appRec = {
        slug: e.as,
        name: e.app,
        app_category: appCategory,
        entry_count: 0,
        recording_count: 0,
        kinds: new Set(),
        user_flows: new Map(),
        screen_types: new Map(),
        ui_elements: new Map(),
        interaction_types: new Map(),
      };
      appRollups.set(e.as, appRec);
    }
    appRec.entry_count += 1;
    if (e.hasVideo) appRec.recording_count += 1;
    appRec.kinds.add(e.k);
    if (!appRec.app_category && appCategory) appRec.app_category = appCategory;
    if (userFlow) appRec.user_flows.set(userFlow, (appRec.user_flows.get(userFlow) || 0) + 1);
    if (screenType) appRec.screen_types.set(screenType, (appRec.screen_types.get(screenType) || 0) + 1);
    for (const el of uiElements) appRec.ui_elements.set(el, (appRec.ui_elements.get(el) || 0) + 1);
    for (const it of interactionTypes) appRec.interaction_types.set(it, (appRec.interaction_types.get(it) || 0) + 1);
  }

  // Ensure every entry of an app inherits the resolved canonical app_category if one entry found it.
  for (const e of entries) {
    const rec = entryTaxonomy[e.code];
    const appRec = appRollups.get(e.as);
    if (!rec.app_category && appRec?.app_category) {
      rec.app_category = appRec.app_category;
      classifiedCounts.app_category += 1;
      dimCounts.app_categories.set(appRec.app_category, (dimCounts.app_categories.get(appRec.app_category) || 0) + 1);
      unclassified.app_category.total -= 1;
      unclassified.app_category.by_kind[e.k] -= 1;
      if (unclassified.app_category.by_kind[e.k] === 0) delete unclassified.app_category.by_kind[e.k];
      const idx = unclassified.app_category.codes.indexOf(e.code);
      if (idx !== -1) unclassified.app_category.codes.splice(idx, 1);
    }
  }

  function formatVocab(dimension) {
    const defs = TAXONOMY_VOCABULARIES[dimension];
    const counts = dimCounts[dimension];
    return defs
      .map((term) => ({
        slug: term.slug,
        label: term.label,
        ...(term.group ? { group: term.group } : {}),
        description: term.description,
        aliases: [...term.aliases],
        count: counts.get(term.slug) || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }

  function sortKeysByCount(map) {
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k]) => k);
  }

  const apps = [...appRollups.values()]
    .map((a) => ({
      slug: a.slug,
      name: a.name,
      app_category: a.app_category,
      entry_count: a.entry_count,
      recording_count: a.recording_count,
      kinds: [...a.kinds].sort(),
      user_flows: sortKeysByCount(a.user_flows),
      screen_types: sortKeysByCount(a.screen_types),
      ui_elements: sortKeysByCount(a.ui_elements),
      interaction_types: sortKeysByCount(a.interaction_types),
    }))
    .sort((a, b) => b.entry_count - a.entry_count || a.name.localeCompare(b.name));

  const vocabularies = {
    app_categories: formatVocab("app_categories"),
    user_flows: formatVocab("user_flows"),
    screen_types: formatVocab("screen_types"),
    ui_elements: formatVocab("ui_elements"),
    interaction_types: formatVocab("interaction_types"),
  };

  return {
    schema_version: TAXONOMY_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    source: {
      repo: meta.source_repo || "21ar/open-ui",
      commit: meta.source_commit || null,
      commit_date: meta.source_commit_date || null,
      entry_count: entries.length,
    },
    summary: {
      total_entries: entries.length,
      recording_entries: recordingCount,
      app_overview_entries: appOverviewCount,
      counts: {
        apps: apps.length,
        app_categories: APP_CATEGORIES.length,
        user_flows: USER_FLOWS.length,
        screen_types: SCREEN_TYPES.length,
        ui_elements: UI_ELEMENTS.length,
        interaction_types: INTERACTION_TYPES.length,
      },
      classified: classifiedCounts,
      unclassified,
    },
    vocabularies,
    apps,
    entries: entryTaxonomy,
  };
}

/**
 * Emits idempotent D1 SQL statements that populate taxonomy columns and join
 * tables on top of an already-seeded entries/apps database.
 */
export function buildTaxonomySeedSql(payload) {
  const lines = [];
  lines.push("-- Generated by scripts/build-taxonomy.mjs. Canonical taxonomy columns & join tables.");
  lines.push("DELETE FROM entry_ui_elements;");
  lines.push("DELETE FROM entry_interaction_types;");

  for (const app of payload.apps) {
    lines.push(
      `UPDATE apps SET app_category = ${sqlString(app.app_category)} WHERE slug = ${sqlString(app.slug)};`
    );
  }

  for (const [code, tax] of Object.entries(payload.entries)) {
    lines.push(
      `UPDATE entries SET app_category = ${sqlString(tax.app_category)}, ` +
        `user_flow = ${sqlString(tax.user_flow)}, ` +
        `screen_type = ${sqlString(tax.screen_type)}, ` +
        `ui_elements_json = ${sqlString(JSON.stringify(tax.ui_elements))}, ` +
        `interaction_types_json = ${sqlString(JSON.stringify(tax.interaction_types))} ` +
        `WHERE reference_code = ${sqlString(code)};`
    );
    for (const el of tax.ui_elements) {
      lines.push(
        `INSERT INTO entry_ui_elements (reference_code, ui_element) VALUES (${sqlString(code)}, ${sqlString(el)});`
      );
    }
    for (const it of tax.interaction_types) {
      lines.push(
        `INSERT INTO entry_interaction_types (reference_code, interaction_type) VALUES (${sqlString(code)}, ${sqlString(it)});`
      );
    }
  }

  return lines.join("\n") + "\n";
}

export async function generateTaxonomyFiles(options = {}) {
  const rootDir = options.rootDir || ROOT;
  const indexPath = join(rootDir, "public", "data", "index.json");
  const indexPayload = options.indexPayload || JSON.parse(await readFile(indexPath, "utf8"));
  const taxonomyPayload = buildTaxonomyPayload(indexPayload.entries, indexPayload.meta);

  await mkdir(join(rootDir, "public", "data"), { recursive: true });
  await mkdir(join(rootDir, "db"), { recursive: true });

  await writeFile(join(rootDir, "public", "data", "taxonomy.json"), JSON.stringify(taxonomyPayload));
  await writeFile(join(rootDir, "db", "taxonomy-seed.sql"), buildTaxonomySeedSql(taxonomyPayload));

  return taxonomyPayload;
}

// Run as CLI when invoked directly
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  generateTaxonomyFiles()
    .then((payload) => {
      console.log("Taxonomy generation complete:");
      console.log(JSON.stringify(payload.summary, null, 2));
    })
    .catch((err) => {
      console.error("Taxonomy generation failed:", err);
      process.exit(1);
    });
}
