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
      ["Getting started", ["Splash", "Intro", "Get Started", "Onboarding", "Setup", "Permissions"]],
      ["Everyday use", ["Search", "Chat", "Assistant", "Quick Actions", "Workout", "Theme", "Invite", "Delete"]],
      ["Feedback", ["Loading", "Success State", "Error State", "Empty State"]],
      ["Rewards and habits", ["Reward", "Streak", "Goal", "Recap", "Story", "Reaction"]],
      ["Buying", ["Pricing"]],
    ],
  },
  element: {
    label: "Element",
    fields: ["elements", "element"],
    sections: [
      ["Controls", ["Button", "Picker", "Input", "Slider", "Tabs", "Menu", "Calendar", "Timer", "Player", "Segmented Control"]],
      ["Surfaces", ["Card", "Bottom Sheet", "Carousel", "Gallery", "Tooltip", "Modal", "Card Stack", "Map", "Widget", "Toast", "Navigation Bar", "Notification"]],
      ["Content", ["Text", "Illustration", "Icon", "Logo", "Progress", "Badge", "Mascot", "Counter", "Stats", "Ticker", "Video", "Graph", "Checkmark", "Avatar"]],
    ],
  },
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

/** Sorts one entry's tags into { flow, element, gesture, motion, other }. */
export function groupTags(raw) {
  const groups = { flow: [], element: [], gesture: [], motion: [], other: [] };
  for (const tag of raw.tags ?? []) groups[facetByTag.get(tag) ?? "other"].push(tag);
  for (const [facet, { fields }] of Object.entries(FACETS)) {
    const supplied = fields.map((field) => raw[field]).find((value) => value?.length);
    if (supplied) groups[facet] = [supplied].flat().map((v) => (typeof v === "string" ? v : v?.name)).filter(Boolean);
  }
  return groups;
}
