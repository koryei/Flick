/**
 * How the library is organised. The source gives every recording a flat list of
 * tags; this file sorts those tags into the groups people browse by.
 *
 * If the data already carries its own groups (for example `flows` or
 * `elements` on an entry), those are used and this list only decides order.
 */
export const FACETS = {
  flow: {
    label: "Flow",
    fields: ["flows", "flow"],
    sections: [
      ["Getting started", ["Splash", "Intro", "Get Started", "Onboarding", "Setup", "Permissions", "Permissions & Consent", "Authentication & Account"]],
      ["Everyday use", ["Search", "Chat", "Assistant", "Quick Actions", "Workout", "Theme", "Invite", "Delete", "Navigation & Browsing", "Tracking & Analytics", "Chat & AI", "Media & Playback", "Personalization & Settings", "Scheduling & Location", "Sharing & Social", "Creation & Editing", "Search & Filtering", "Item Management"]],
      ["Feedback", ["Loading", "Success State", "Error State", "Empty State", "System & Feedback States"]],
      ["Rewards and habits", ["Reward", "Streak", "Goal", "Recap", "Story", "Reaction", "Recaps & Milestones"]],
      ["Buying", ["Pricing", "Payments & Pricing"]],
      ["Brand and marketing", ["Brand Identity & Motion", "Product Showcase & Marketing"]],
    ],
  },
  element: {
    label: "Element",
    fields: ["elements", "element"],
    sections: [
      ["Controls", ["Button", "Picker", "Input", "Slider", "Tabs", "Menu", "Calendar", "Timer", "Player", "Segmented Control", "Toggle & Checkbox", "Text Input & Search Bar", "Menu & Quick Actions", "Tab Bar", "Timer & Clock", "Media & Video Player"]],
      ["Surfaces", ["Card", "Bottom Sheet", "Carousel", "Gallery", "Tooltip", "Modal", "Card Stack", "Map", "Widget", "Toast", "Navigation Bar", "Notification", "Tooltip & Popover", "Modal & Dialog", "List & Accordion", "Map & Globe", "Toast & Notification"]],
      ["Content", ["Text", "Illustration", "Icon", "Logo", "Progress", "Badge", "Mascot", "Counter", "Stats", "Ticker", "Video", "Graph", "Checkmark", "Avatar", "Typography & Text", "Logo & Wordmark", "Progress Indicator", "Badge & Pill", "Counter & Ticker", "Chart & Graph"]],
    ],
  },
  // Only filled when public/data/taxonomy.json is present; hidden otherwise.
  screen: { label: "Screen", fields: ["screens"], sections: [] },
  gesture: {
    label: "Gesture",
    fields: ["gestures", "gesture"],
    sections: [
      ["Gestures", ["Tap", "Drag", "Swipe", "Scroll", "Scrub", "Typing", "Voice", "Long Press", "Hold", "Pull", "Gyroscope", "Flick", "Pan", "Pinch"]],
    ],
  },
  motion: {
    label: "Motion",
    fields: ["motions", "effects", "motion"],
    sections: [
      ["Motion", ["Fade", "Slide", "Spring Physics", "Grow", "Reveal", "Sequence", "Morph", "Shrink", "Stagger", "3D", "Idle Animation", "Bounce", "Pulse", "Spin", "Particles", "Glow", "Zoom", "Blur", "Confetti", "Draw", "Wiggle", "Show/Hide", "Shared Element", "Orbit", "Flip", "Parallax", "Shimmer", "Liquid"]],
    ],
  },
};

/** What the source calls each kind of entry, in words visitors will recognise. */
export const TYPES = { shots: "App", appsites: "Website", motion: "Brand" };

/** Everyday words for things the library files under another name. */
export const SYNONYMS = {
  paywall: "pricing", subscription: "pricing", dialog: "modal", popup: "modal",
  drawer: "bottom sheet", chart: "graph", spinner: "loading", loader: "loading",
  dropdown: "menu", signup: "onboarding", permission: "permissions", keyboard: "typing",
  snackbar: "toast", animation: "motion", refresh: "pull",
};

export const slugify = (text) =>
  String(text ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const facetByTag = new Map();
for (const [facet, { sections }] of Object.entries(FACETS)) {
  for (const [, names] of sections) for (const name of names) facetByTag.set(name, facet);
}

/**
 * Returns a function that adds the groups from the optional taxonomy.json to an
 * entry, turning its ids ("payments-pricing") into labels ("Payments & Pricing").
 */
export function taxonomyReader(taxonomy) {
  if (!taxonomy?.entries || !taxonomy.vocabularies) return (raw) => raw;
  const words = Object.fromEntries(Object.entries(taxonomy.vocabularies).map(([name, list]) => [name, new Map(list.map((w) => [w.slug, w]))]));
  const labels = (name, ids, group) => [ids ?? []].flat().map((id) => words[name]?.get(id))
    .filter((word) => word && (!group || word.group === group)).map((word) => word.label);
  return (raw) => {
    const entry = taxonomy.entries[raw.code];
    if (!entry) return raw;
    return {
      ...raw,
      c: labels("app_categories", entry.app_category)[0] ?? raw.c,
      flows: labels("user_flows", entry.user_flow),
      screens: labels("screen_types", entry.screen_type),
      elements: labels("ui_elements", entry.ui_elements),
      gestures: labels("interaction_types", entry.interaction_types, "gesture"),
      motions: labels("interaction_types", entry.interaction_types, "motion"),
    };
  };
}

/** Sorts one entry's tags into { flow, element, screen, gesture, motion, other }. */
export function groupTags(raw) {
  const groups = { flow: [], element: [], screen: [], gesture: [], motion: [], other: [] };
  for (const tag of raw.tags ?? []) groups[facetByTag.get(tag) ?? "other"].push(tag);
  for (const [facet, { fields }] of Object.entries(FACETS)) {
    const supplied = fields.map((field) => raw[field]).find((value) => value != null);
    if (supplied) groups[facet] = [supplied].flat().map((v) => (typeof v === "string" ? v : v?.name)).filter(Boolean);
  }
  return groups;
}
