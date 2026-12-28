/**
 * Canonical, deduplicated taxonomy vocabulary for Cue Index.
 *
 * Organizes interaction references from 21ar/open-ui across six dimensions
 * modeled after Mobbin (app, app category, user flow, screen type, UI element)
 * and details.so (interaction & motion type).
 *
 * Safe for both Cloudflare Workers and Node scripts (zero Node built-in imports).
 */

export type TaxonomyDimension =
  | "app_categories"
  | "user_flows"
  | "screen_types"
  | "ui_elements"
  | "interaction_types";

export type InteractionGroup = "gesture" | "motion";

export interface TaxonomyTermDefinition {
  readonly slug: string;
  readonly label: string;
  readonly description: string;
  readonly aliases: readonly string[];
  readonly group?: InteractionGroup;
}

export const TAXONOMY_SCHEMA_VERSION = "1.0.0";

export const APP_CATEGORIES: readonly TaxonomyTermDefinition[] = [
  {
    slug: "health-fitness",
    label: "Health & Fitness",
    description: "Workout trackers, sleep and biometric monitors, meditation, mindfulness, and wellness apps.",
    aliases: ["Health & Fitness", "Health", "Fitness", "Wellness"],
  },
  {
    slug: "productivity",
    label: "Productivity",
    description: "Task managers, calendars, notes, email clients, AI assistants, focus timers, and workspace tools.",
    aliases: ["Productivity", "AI Assistants", "Tasks", "Notes"],
  },
  {
    slug: "finance",
    label: "Finance",
    description: "Banking, payments, investing, crypto wallets, budgeting, cards, and fintech services.",
    aliases: ["Finance", "Fintech", "Banking", "Payments", "Crypto"],
  },
  {
    slug: "education",
    label: "Education",
    description: "Language learning, study tools, interactive courses, flashcards, and educational apps.",
    aliases: ["Education", "Learning", "EdTech", "Children"],
  },
  {
    slug: "utilities",
    label: "Utilities",
    description: "System OS interfaces, web browsers, clocks, calculators, password and security utilities.",
    aliases: ["Utilities", "System", "OS", "Browser"],
  },
  {
    slug: "lifestyle",
    label: "Lifestyle",
    description: "Dating, smart home, fashion, personal living, journaling, pets, and everyday consumer lifestyle.",
    aliases: ["Lifestyle", "Dating", "Home", "Fashion", "Pet", "Interior Design", "Property"],
  },
  {
    slug: "photo-video",
    label: "Photo & Video",
    description: "Cameras, photo libraries, video editors, filters, and visual capture tools.",
    aliases: ["Photo & Video", "Photography", "Camera", "Video"],
  },
  {
    slug: "social-networking",
    label: "Social Networking",
    description: "Messaging apps, social feeds, communities, dating chats, and creator networks.",
    aliases: ["Social Networking", "Social", "Messaging", "Community"],
  },
  {
    slug: "travel",
    label: "Travel",
    description: "Flights, hotels, trip planners, ridesharing, mobility, and hospitality brands.",
    aliases: ["Travel", "Hospitality", "Hotel", "Transport", "Mobility"],
  },
  {
    slug: "food-drink",
    label: "Food & Drink",
    description: "Food delivery, recipes, coffee and beverage journals, restaurants, and culinary brands.",
    aliases: ["Food & Drink", "Food", "Drink", "Restaurant", "Beverage"],
  },
  {
    slug: "music",
    label: "Music & Audio",
    description: "Music streaming, audio players, vinyl/cassette players, podcasts, and sound tools.",
    aliases: ["Music", "Music & Audio", "Audio", "Podcasts"],
  },
  {
    slug: "games",
    label: "Games",
    description: "Mobile and casual games, gaming platforms, and interactive play experiences.",
    aliases: ["Games", "Gaming"],
  },
  {
    slug: "entertainment",
    label: "Entertainment",
    description: "Streaming video, TV, cinema, live events, venues, ticketing, and pop culture.",
    aliases: ["Entertainment", "Streaming", "Events", "Film"],
  },
  {
    slug: "news-magazines",
    label: "News & Magazines",
    description: "News aggregators, journalism, newsletters, editorial publications, and audio articles.",
    aliases: ["News", "Magazines & Newspapers", "News & Magazines", "Journalism"],
  },
  {
    slug: "graphics-design",
    label: "Graphics & Design",
    description: "Design tools, prototyping apps, illustration, creative studios, portfolios, and art institutions.",
    aliases: ["Graphics & Design", "Design", "Art & Design", "Exhibition", "Portfolio", "Studio"],
  },
  {
    slug: "shopping",
    label: "Shopping",
    description: "E-commerce stores, marketplaces, package tracking, retail, and consumer goods brands.",
    aliases: ["Shopping", "Retail", "E-commerce", "Commerce", "Consumer Brands"],
  },
  {
    slug: "business",
    label: "Business",
    description: "B2B SaaS, project management, CRM, HR, team collaboration, enterprise, and industrial firms.",
    aliases: ["Business", "Enterprise", "B2B", "SaaS", "Manufacturing & Industrials", "Law"],
  },
  {
    slug: "weather",
    label: "Weather",
    description: "Weather forecasts, sun and moon trackers, tides, and atmospheric conditions.",
    aliases: ["Weather", "Forecast"],
  },
  {
    slug: "developer-tools",
    label: "Developer Tools",
    description: "Code editors, cloud hosting, APIs, observability, AI infrastructure, and UI component libraries.",
    aliases: ["Developer Tools", "DevTools", "Infrastructure", "SDK"],
  },
  {
    slug: "sports",
    label: "Sports",
    description: "Sports scores, leagues, motorsport telemetry, clubs, and live match companions.",
    aliases: ["Sports", "Sport"],
  },
  {
    slug: "navigation",
    label: "Navigation",
    description: "Maps, turn-by-turn directions, transit routing, GPS, and compasses.",
    aliases: ["Navigation", "Maps", "GPS"],
  },
  {
    slug: "books-reference",
    label: "Books & Reference",
    description: "E-books, publishing, digital archives, dictionaries, encyclopedias, and reference guides.",
    aliases: ["Books", "Reference", "Books & Reference", "Publishing"],
  },
] as const;

export const USER_FLOWS: readonly TaxonomyTermDefinition[] = [
  {
    slug: "onboarding",
    label: "Onboarding",
    description: "App launch splash screens, welcome tours, get-started carousels, and initial setup flows.",
    aliases: ["Onboarding", "Get Started", "Setup", "Intro", "Splash", "Walkthrough"],
  },
  {
    slug: "authentication",
    label: "Authentication & Account",
    description: "Sign up, sign in, passcode or OTP entry, biometric unlock, and account verification.",
    aliases: ["Authentication", "Auth", "Login", "Sign In", "Sign Up", "Verification"],
  },
  {
    slug: "permissions",
    label: "Permissions & Consent",
    description: "Notification opt-ins, location/camera access requests, and system permission sheets.",
    aliases: ["Permissions", "Consent", "Opt-in"],
  },
  {
    slug: "navigation",
    label: "Navigation & Browsing",
    description: "Tab switching, menus, drawers, app switching, feed or gallery browsing, and card-to-detail transitions.",
    aliases: ["Navigation", "Browsing", "Tabs", "Menu", "App Switcher"],
  },
  {
    slug: "search-filtering",
    label: "Search & Filtering",
    description: "Search bars, Spotlight/command palettes, autocomplete, category filters, and sorting.",
    aliases: ["Search", "Filtering", "Search & Filtering", "Spotlight"],
  },
  {
    slug: "creation-editing",
    label: "Creation & Editing",
    description: "Adding tasks or entries, form inputs, writing/drawing editors, photo/video editing, and uploads.",
    aliases: ["Creation", "Editing", "Creation & Editing", "Composer", "Input", "Logging"],
  },
  {
    slug: "item-management",
    label: "Item Management",
    description: "Checking off tasks, swipe-to-delete, archiving, dismissing, reordering, and organizing items.",
    aliases: ["Item Management", "Delete", "Archive", "Reorder", "Task Completion"],
  },
  {
    slug: "tracking-analytics",
    label: "Tracking & Analytics",
    description: "Workouts, habits, focus timers, sleep/health metrics, financial charts, and interactive dashboards.",
    aliases: ["Tracking", "Analytics", "Tracking & Analytics", "Workout", "Stats", "Graph", "Timer", "Goal"],
  },
  {
    slug: "recap-milestones",
    label: "Recaps & Milestones",
    description: "Year-in-review stories, streak milestones, reward unlocks, achievement celebrations, and gamified quizzes.",
    aliases: ["Recap", "Milestones", "Recaps & Milestones", "Reward", "Gamification", "Streak", "Wrapped"],
  },
  {
    slug: "chat-ai",
    label: "Chat & AI",
    description: "Messaging threads, AI assistants, prompt generation, voice interaction, and chat reactions.",
    aliases: ["Chat", "AI", "Chat & AI", "Assistant", "Messaging", "Voice"],
  },
  {
    slug: "media-playback",
    label: "Media & Playback",
    description: "Music, podcast, and video players, album pickers, timeline scrubbing, and camera capture.",
    aliases: ["Media", "Playback", "Media & Playback", "Player", "Audio", "Camera"],
  },
  {
    slug: "payments-pricing",
    label: "Payments & Pricing",
    description: "Paywalls, pricing plans, subscriptions, checkout, money transfers, card controls, and loans.",
    aliases: ["Payments", "Pricing", "Payments & Pricing", "Paywall", "Checkout", "Subscription"],
  },
  {
    slug: "scheduling-location",
    label: "Scheduling & Location",
    description: "Calendar scheduling, date/time selection, trip booking, interactive maps, and weather forecasts.",
    aliases: ["Scheduling", "Location", "Scheduling & Location", "Calendar", "Map", "Weather", "Booking"],
  },
  {
    slug: "personalization-settings",
    label: "Personalization & Settings",
    description: "Themes, dark mode, wallpapers, watch faces, app icons, widgets, and system preferences.",
    aliases: ["Personalization", "Settings", "Personalization & Settings", "Theme", "Customization", "Widget"],
  },
  {
    slug: "sharing-social",
    label: "Sharing & Social",
    description: "Invite friends, share sheets, referrals, social stories, profiles, and social interactions.",
    aliases: ["Sharing", "Social", "Sharing & Social", "Invite", "Story"],
  },
  {
    slug: "system-feedback",
    label: "System & Feedback States",
    description: "Loading indicators, empty states, error handling, toasts, notifications, pull-to-refresh, and easter eggs.",
    aliases: ["Feedback", "System Feedback", "Loading", "Empty State", "Error State", "Success State", "Easter Egg"],
  },
  {
    slug: "product-showcase",
    label: "Product Showcase & Marketing",
    description: "Interactive product landing pages, hero sections, scroll-driven storytelling, and web demos.",
    aliases: ["Showcase", "Product Showcase", "Marketing", "Landing Page", "Website"],
  },
  {
    slug: "brand-identity",
    label: "Brand Identity & Motion",
    description: "Brand identity motion reels, animated logos, kinetic typography systems, and campaign art direction.",
    aliases: ["Brand Identity", "Identity", "Motion Reel", "Branding"],
  },
] as const;

export const SCREEN_TYPES: readonly TaxonomyTermDefinition[] = [
  {
    slug: "splash",
    label: "Splash & Launch",
    description: "App launch screen, animated logo boot sequence, or initial loading transition.",
    aliases: ["Splash", "Launch Screen", "Splash & Launch"],
  },
  {
    slug: "onboarding",
    label: "Onboarding & Welcome",
    description: "Welcome screen, Get Started intro, feature tour carousel, or initial setup questionnaire.",
    aliases: ["Onboarding", "Welcome", "Get Started", "Intro", "Setup"],
  },
  {
    slug: "authentication",
    label: "Sign In & Sign Up",
    description: "Login, account creation, passcode/PIN entry, or identity verification screen.",
    aliases: ["Sign In", "Sign Up", "Login", "Authentication", "Passcode"],
  },
  {
    slug: "permissions",
    label: "Permissions Prompt",
    description: "Pre-permission primer or system access dialog for notifications, location, or camera.",
    aliases: ["Permissions", "Permission Prompt"],
  },
  {
    slug: "home-dashboard",
    label: "Home & Dashboard",
    description: "Primary app home screen, overview hub, or summary widget dashboard.",
    aliases: ["Home", "Dashboard", "Home & Dashboard"],
  },
  {
    slug: "feed-list",
    label: "Feed & List",
    description: "Scrollable item feed, inbox, task list, catalog grid, or expandable row list.",
    aliases: ["Feed", "List", "Feed & List", "Inbox", "Catalog"],
  },
  {
    slug: "detail-view",
    label: "Detail & Preview",
    description: "Item, product, article, or store detail view and expanded content preview.",
    aliases: ["Detail", "Detail View", "Preview", "Product Page"],
  },
  {
    slug: "search",
    label: "Search & Explore",
    description: "Search input screen, Spotlight overlay, browse/explore catalog, or filter view.",
    aliases: ["Search", "Explore", "Search & Explore", "Discover"],
  },
  {
    slug: "chat-assistant",
    label: "Chat & AI Assistant",
    description: "Messaging thread, conversational AI prompt screen, or voice assistant interface.",
    aliases: ["Chat", "Assistant", "AI Assistant", "Messaging", "Chat & AI Assistant"],
  },
  {
    slug: "media-player",
    label: "Media Player & Gallery",
    description: "Now Playing music/podcast/video player, album browser, photo gallery, or camera viewfinder.",
    aliases: ["Media Player", "Player", "Gallery", "Camera", "Now Playing"],
  },
  {
    slug: "analytics-stats",
    label: "Analytics & Charts",
    description: "Interactive charts, financial graphs, health reports, and biometric data views.",
    aliases: ["Analytics", "Charts", "Stats", "Graph", "Analytics & Charts"],
  },
  {
    slug: "timer-tracker",
    label: "Timer & Activity Tracker",
    description: "Active workout screen, Pomodoro/countdown timer, meditation/breathing guide, or habit tracker.",
    aliases: ["Timer", "Tracker", "Workout", "Timer & Activity Tracker"],
  },
  {
    slug: "calendar-schedule",
    label: "Calendar & Schedule",
    description: "Calendar grid, date/time picker screen, or event timeline schedule.",
    aliases: ["Calendar", "Schedule", "Calendar & Schedule"],
  },
  {
    slug: "map-location",
    label: "Map & Location",
    description: "Interactive 2D/3D map, globe view, trip route, or location picker screen.",
    aliases: ["Map", "Location", "Globe", "Map & Location"],
  },
  {
    slug: "weather",
    label: "Weather",
    description: "Forecast screen, sun/moon position view, tide chart, or atmospheric display.",
    aliases: ["Weather", "Forecast"],
  },
  {
    slug: "composer-editor",
    label: "Composer & Editor",
    description: "Creation form, note/task composer, canvas/drawing tool, photo editor, or interactive lesson.",
    aliases: ["Composer", "Editor", "Form", "Quiz", "Lesson", "Composer & Editor"],
  },
  {
    slug: "paywall-checkout",
    label: "Paywall & Checkout",
    description: "Pricing tiers, subscription paywall, payment/transfer confirmation, card wallet, or cart.",
    aliases: ["Paywall", "Checkout", "Pricing", "Wallet", "Paywall & Checkout"],
  },
  {
    slug: "profile-settings",
    label: "Profile & Settings",
    description: "User profile, account overview, settings menu, theme picker, or customization screen.",
    aliases: ["Profile", "Settings", "Preferences", "Profile & Settings"],
  },
  {
    slug: "modal-sheet",
    label: "Modal & Sheet",
    description: "Focused bottom sheet, dialog overlay, context menu, or floating action panel.",
    aliases: ["Modal", "Bottom Sheet", "Sheet", "Dialog", "Modal & Sheet"],
  },
  {
    slug: "story-recap",
    label: "Story & Recap",
    description: "Full-screen tappable stories, year-in-review / Wrapped slides, and milestone showcase cards.",
    aliases: ["Story", "Recap", "Wrapped", "Story & Recap"],
  },
  {
    slug: "feedback-state",
    label: "Loading, Empty & Feedback",
    description: "Loading states, empty states, error states, and reward/success confirmation screens.",
    aliases: ["Empty State", "Error State", "Success State", "Loading", "Feedback State"],
  },
  {
    slug: "system-os",
    label: "System & OS",
    description: "Device Lock Screen, Home Screen, Watch Face, Control Center, widgets, and OS gestures.",
    aliases: ["System", "OS", "Home Screen", "Lock Screen", "Watch Face", "Control Center", "System & OS"],
  },
  {
    slug: "landing-page",
    label: "Landing & Marketing Page",
    description: "Product website hero section, interactive scroll showcase, web navigation, or marketing footer.",
    aliases: ["Landing Page", "Website", "Hero", "Marketing Page", "Appsite"],
  },
  {
    slug: "brand-reel",
    label: "Brand & Motion Reel",
    description: "Brand identity showcase reel, animated logo system, or studio motion design piece.",
    aliases: ["Brand Reel", "Motion Reel", "Brand Identity", "Reel"],
  },
] as const;

export const UI_ELEMENTS: readonly TaxonomyTermDefinition[] = [
  {
    slug: "button",
    label: "Button",
    description: "Primary CTA, icon button, pill button, floating action button, or slide-to-confirm control.",
    aliases: ["Button", "CTA", "FAB"],
  },
  {
    slug: "card",
    label: "Card",
    description: "Content card, metric tile, product card, wallet/credit card, or preview container.",
    aliases: ["Card", "Tile"],
  },
  {
    slug: "card-stack",
    label: "Card Stack",
    description: "Layered, overlapping, or swipeable deck of cards.",
    aliases: ["Card Stack", "Deck"],
  },
  {
    slug: "carousel",
    label: "Carousel",
    description: "Horizontal, circular, or 3D scrolling strip of cards or media items.",
    aliases: ["Carousel", "Pager"],
  },
  {
    slug: "bottom-sheet",
    label: "Bottom Sheet",
    description: "Drawer or sheet sliding upward from the bottom edge of the viewport.",
    aliases: ["Bottom Sheet", "Drawer", "Sheet"],
  },
  {
    slug: "modal-dialog",
    label: "Modal & Dialog",
    description: "Centered modal overlay, alert dialog, or confirmation popup.",
    aliases: ["Modal", "Dialog", "Popup", "Modal & Dialog"],
  },
  {
    slug: "tab-bar",
    label: "Tab Bar",
    description: "Bottom tab bar, floating pill tabs, or tab switcher.",
    aliases: ["Tabs", "Tab Bar", "Bottom Bar"],
  },
  {
    slug: "navigation-bar",
    label: "Navigation Bar",
    description: "Top header bar, sticky app bar, or website navigation header.",
    aliases: ["Navigation Bar", "Header", "Top Bar", "Navbar"],
  },
  {
    slug: "segmented-control",
    label: "Segmented Control",
    description: "Inline multi-option segmented toggle or sliding pill switcher.",
    aliases: ["Segmented Control", "Pill Switcher"],
  },
  {
    slug: "menu",
    label: "Menu & Quick Actions",
    description: "Dropdown menu, context menu, radial menu, or floating quick-action cluster.",
    aliases: ["Menu", "Quick Actions", "Context Menu", "Action Menu", "Dropdown"],
  },
  {
    slug: "list-row",
    label: "List & Accordion",
    description: "Scrollable list rows, swipeable table cells, or expandable accordion items.",
    aliases: ["List", "Row", "Accordion", "List & Accordion"],
  },
  {
    slug: "text-input",
    label: "Text Input & Search Bar",
    description: "Text field, search bar, chat composer box, or OTP/PIN input.",
    aliases: ["Input", "Text Input", "Search Bar", "Text Field"],
  },
  {
    slug: "slider",
    label: "Slider",
    description: "Linear slider, ruler dial, range scrubber, or circular scrub slider.",
    aliases: ["Slider", "Range Slider", "Dial"],
  },
  {
    slug: "picker",
    label: "Picker",
    description: "Wheel picker, style/color/date selector, or interactive option chooser.",
    aliases: ["Picker", "Selector", "Wheel Picker"],
  },
  {
    slug: "toggle-switch",
    label: "Toggle & Checkbox",
    description: "Binary switch, toggle control, checkbox, or selection checkmark.",
    aliases: ["Toggle", "Switch", "Checkbox", "Checkmark", "Toggle & Checkbox"],
  },
  {
    slug: "progress-indicator",
    label: "Progress Indicator",
    description: "Progress bar, circular ring, step indicator, or loading spinner.",
    aliases: ["Progress", "Progress Bar", "Spinner", "Loader", "Progress Indicator"],
  },
  {
    slug: "counter-ticker",
    label: "Counter & Ticker",
    description: "Animated numeric counter, rolling odometer/ticker, or streak/score readout.",
    aliases: ["Counter", "Ticker", "Odometer", "Counter & Ticker"],
  },
  {
    slug: "chart-graph",
    label: "Chart & Graph",
    description: "Line, bar, area, ring, or radar chart visualizing metrics and trends.",
    aliases: ["Graph", "Chart", "Stats", "Chart & Graph"],
  },
  {
    slug: "badge-pill",
    label: "Badge & Pill",
    description: "Status badge, reward emblem, category chip, or pill label.",
    aliases: ["Badge", "Pill", "Chip", "Tag", "Badge & Pill"],
  },
  {
    slug: "tooltip-popover",
    label: "Tooltip & Popover",
    description: "Contextual callout, coach mark, scrubber readout bubble, or popover.",
    aliases: ["Tooltip", "Popover", "Callout", "Tooltip & Popover"],
  },
  {
    slug: "toast-banner",
    label: "Toast & Notification",
    description: "Transient toast, snackbar, status pill banner, or push notification card.",
    aliases: ["Toast", "Notification", "Banner", "Snackbar", "Toast & Notification"],
  },
  {
    slug: "avatar",
    label: "Avatar",
    description: "User profile portrait, circular avatar, or overlapping avatar stack.",
    aliases: ["Avatar", "Profile Photo"],
  },
  {
    slug: "icon",
    label: "Icon",
    description: "UI symbol, animated tab/action icon, or iconography set.",
    aliases: ["Icon", "Icons"],
  },
  {
    slug: "illustration",
    label: "Illustration",
    description: "Custom vector or 3D scene illustration and editorial artwork.",
    aliases: ["Illustration", "Artwork"],
  },
  {
    slug: "mascot",
    label: "Mascot",
    description: "Animated brand character or expressive companion figure.",
    aliases: ["Mascot", "Character"],
  },
  {
    slug: "logo",
    label: "Logo & Wordmark",
    description: "Brand emblem, app mark, monogram, or animated wordmark.",
    aliases: ["Logo", "Wordmark", "Brandmark", "Logo & Wordmark"],
  },
  {
    slug: "typography",
    label: "Typography & Text",
    description: "Kinetic headlines, expressive text layouts, or dynamic copy transitions.",
    aliases: ["Text", "Typography", "Tagline", "Custom Typeface", "Typography & Text"],
  },
  {
    slug: "media-player",
    label: "Media & Video Player",
    description: "Audio/music player controls, embedded video preview, or audio waveform.",
    aliases: ["Player", "Video", "Audio Player", "Media Player", "Media & Video Player"],
  },
  {
    slug: "calendar",
    label: "Calendar",
    description: "Date grid, day strip, or calendar schedule component.",
    aliases: ["Calendar", "Date Picker"],
  },
  {
    slug: "map",
    label: "Map & Globe",
    description: "Interactive 2D map, 3D globe, pins, or route overlay.",
    aliases: ["Map", "Globe", "Map & Globe"],
  },
  {
    slug: "timer",
    label: "Timer & Clock",
    description: "Countdown dial, stopwatch readout, or watch/clock face.",
    aliases: ["Timer", "Clock", "Stopwatch", "Timer & Clock"],
  },
  {
    slug: "widget",
    label: "Widget",
    description: "Home Screen, Lock Screen, or watchOS glanceable widget.",
    aliases: ["Widget", "Live Activity"],
  },
] as const;

export const INTERACTION_TYPES: readonly TaxonomyTermDefinition[] = [
  // Gestures & user triggers
  {
    slug: "tap",
    label: "Tap & Click",
    group: "gesture",
    description: "Direct tap, press, double-tap, or click trigger.",
    aliases: ["Tap", "Click", "Press"],
  },
  {
    slug: "swipe",
    label: "Swipe & Flick",
    group: "gesture",
    description: "Directional swipe, horizontal paging, or momentum flick gesture.",
    aliases: ["Swipe", "Flick", "Swipe & Flick"],
  },
  {
    slug: "drag",
    label: "Drag & Drop",
    group: "gesture",
    description: "Direct manipulation drag, reorder, or drag-and-drop placement.",
    aliases: ["Drag", "Drag & Drop", "Drag and Drop"],
  },
  {
    slug: "scroll",
    label: "Scroll",
    group: "gesture",
    description: "Vertical or horizontal scroll-driven and scroll-linked motion.",
    aliases: ["Scroll", "Scroll-linked"],
  },
  {
    slug: "scrub",
    label: "Scrub",
    group: "gesture",
    description: "Continuous pointer or finger scrubbing across a slider, chart, dial, or timeline.",
    aliases: ["Scrub", "Scrubbing"],
  },
  {
    slug: "long-press",
    label: "Long Press & Hold",
    group: "gesture",
    description: "Press-and-hold gesture for progressive confirmation, menus, or previews.",
    aliases: ["Long Press", "Hold", "Touch and Hold", "Long Press & Hold"],
  },
  {
    slug: "pull",
    label: "Pull",
    group: "gesture",
    description: "Pull-down or pull-up elastic threshold gesture (refresh, Spotlight, sheets).",
    aliases: ["Pull", "Pull to Refresh"],
  },
  {
    slug: "pinch-pan",
    label: "Pinch & Pan",
    group: "gesture",
    description: "Multi-touch pinch-to-zoom or freeform 2D canvas panning.",
    aliases: ["Pinch", "Pan", "Pinch & Pan"],
  },
  {
    slug: "gyroscope-tilt",
    label: "Gyroscope & Tilt",
    group: "gesture",
    description: "Device motion, accelerometer, or cursor-driven 3D tilt reaction.",
    aliases: ["Gyroscope", "Tilt", "Device Motion", "Gyroscope & Tilt"],
  },
  {
    slug: "typing-voice",
    label: "Typing & Voice",
    group: "gesture",
    description: "Keyboard input, animated typewriter text, or voice/speech trigger.",
    aliases: ["Typing", "Voice", "Speech", "Typing & Voice"],
  },
  {
    slug: "ambient-idle",
    label: "Ambient & Autoplay",
    group: "gesture",
    description: "Looping idle motion or automatic on-load sequence requiring no user gesture.",
    aliases: ["Idle Animation", "Idle", "Autoplay", "Ambient", "Ambient & Autoplay"],
  },

  // Motion, transitions & optical mechanics
  {
    slug: "morph",
    label: "Morph",
    group: "motion",
    description: "Fluid shape, container, or icon morphing between distinct visual states.",
    aliases: ["Morph", "Morphing"],
  },
  {
    slug: "shared-element",
    label: "Shared Element Transition",
    group: "motion",
    description: "Hero continuity where an element smoothly expands or travels across views.",
    aliases: ["Shared Element", "Hero Transition", "Shared Element Transition"],
  },
  {
    slug: "spring-physics",
    label: "Spring Physics",
    group: "motion",
    description: "Organic spring damping, momentum, rubber-banding, or physical resistance.",
    aliases: ["Spring Physics", "Spring", "Physics"],
  },
  {
    slug: "slide",
    label: "Slide",
    group: "motion",
    description: "Directional translation, push transition, or sheet slide.",
    aliases: ["Slide", "Translate"],
  },
  {
    slug: "fade",
    label: "Fade",
    group: "motion",
    description: "Opacity crossfade, dissolve, or gradual appearance/disappearance.",
    aliases: ["Fade", "Crossfade", "Dissolve"],
  },
  {
    slug: "scale",
    label: "Scale & Zoom",
    group: "motion",
    description: "Growing, shrinking, popping, or zooming elements in or out.",
    aliases: ["Scale", "Grow", "Shrink", "Zoom", "Scale & Zoom"],
  },
  {
    slug: "rotate-flip",
    label: "Rotate, Flip & Orbit",
    group: "motion",
    description: "Spinning, 3D card/page flips, and circular orbital motion.",
    aliases: ["Spin", "Flip", "Orbit", "Rotate", "Rotate, Flip & Orbit"],
  },
  {
    slug: "reveal-mask",
    label: "Reveal & Mask",
    group: "motion",
    description: "Clip-path masks, wipes, unveil transitions, and show/hide disclosures.",
    aliases: ["Reveal", "Show/Hide", "Mask", "Wipe", "Reveal & Mask"],
  },
  {
    slug: "stagger-sequence",
    label: "Stagger & Sequence",
    group: "motion",
    description: "Choreographed multi-step timelines and staggered list/element entrances.",
    aliases: ["Stagger", "Sequence", "Choreography", "Stagger & Sequence"],
  },
  {
    slug: "bounce-wiggle",
    label: "Bounce & Wiggle",
    group: "motion",
    description: "Playful bounce, squash-and-stretch, shake, or wiggle emphasis.",
    aliases: ["Bounce", "Wiggle", "Shake", "Bounce & Wiggle"],
  },
  {
    slug: "pulse-glow",
    label: "Pulse, Glow & Shimmer",
    group: "motion",
    description: "Rhythmic pulsing, luminous aura glow, or metallic/skeleton shimmer.",
    aliases: ["Pulse", "Glow", "Shimmer", "Pulse, Glow & Shimmer"],
  },
  {
    slug: "blur-glass",
    label: "Blur & Glass",
    group: "motion",
    description: "Gaussian blur transitions, frosted translucency, and liquid-glass refraction.",
    aliases: ["Blur", "Liquid", "Liquid Glass", "Glassmorphism", "Blur & Glass"],
  },
  {
    slug: "3d-perspective",
    label: "3D & Parallax",
    group: "motion",
    description: "3D spatial transforms, depth perspective, isometric views, and parallax layers.",
    aliases: ["3D", "Parallax", "Depth", "3D & Parallax"],
  },
  {
    slug: "particles-confetti",
    label: "Particles & Confetti",
    group: "motion",
    description: "Celebratory confetti bursts, sparkles, dissolves, and particle physics.",
    aliases: ["Particles", "Confetti", "Sparkles", "Particles & Confetti"],
  },
  {
    slug: "draw-path",
    label: "Path & Stroke Draw",
    group: "motion",
    description: "Animated vector stroke drawing, line tracing, or bezier path motion.",
    aliases: ["Draw", "Path Draw", "Stroke", "Linework", "Path & Stroke Draw"],
  },
  {
    slug: "color-theme-shift",
    label: "Color & Theme Shift",
    group: "motion",
    description: "Dynamic color morphing, gradient shifts, or light/dark theme transitions.",
    aliases: ["Color", "Gradient", "Theme", "Color & Theme Shift"],
  },
  {
    slug: "haptic-sound",
    label: "Sound & Haptics",
    group: "motion",
    description: "Tactile sound effects, audio feedback, or synchronized haptic cues.",
    aliases: ["Sound", "Haptics", "Audio Feedback", "Sound & Haptics"],
  },
] as const;

export const TAXONOMY_VOCABULARIES: Record<TaxonomyDimension, readonly TaxonomyTermDefinition[]> = {
  app_categories: APP_CATEGORIES,
  user_flows: USER_FLOWS,
  screen_types: SCREEN_TYPES,
  ui_elements: UI_ELEMENTS,
  interaction_types: INTERACTION_TYPES,
};

export function taxonomySlugify(value: string): string {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildLookup(terms: readonly TaxonomyTermDefinition[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const term of terms) {
    map.set(term.slug, term.slug);
    map.set(taxonomySlugify(term.label), term.slug);
    for (const alias of term.aliases) {
      const normalized = taxonomySlugify(alias);
      if (normalized && !map.has(normalized)) {
        map.set(normalized, term.slug);
      }
    }
  }
  return map;
}

const LOOKUPS: Record<TaxonomyDimension, Map<string, string>> = {
  app_categories: buildLookup(APP_CATEGORIES),
  user_flows: buildLookup(USER_FLOWS),
  screen_types: buildLookup(SCREEN_TYPES),
  ui_elements: buildLookup(UI_ELEMENTS),
  interaction_types: buildLookup(INTERACTION_TYPES),
};

const TERM_BY_SLUG: Record<TaxonomyDimension, Map<string, TaxonomyTermDefinition>> = {
  app_categories: new Map(APP_CATEGORIES.map((t) => [t.slug, t])),
  user_flows: new Map(USER_FLOWS.map((t) => [t.slug, t])),
  screen_types: new Map(SCREEN_TYPES.map((t) => [t.slug, t])),
  ui_elements: new Map(UI_ELEMENTS.map((t) => [t.slug, t])),
  interaction_types: new Map(INTERACTION_TYPES.map((t) => [t.slug, t])),
};

/**
 * Resolves a slug, human label, or known synonym/alias to its canonical slug.
 * Returns null if the input does not match any canonical term in that dimension.
 */
export function resolveTaxonomySlug(dimension: TaxonomyDimension, raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const key = taxonomySlugify(raw);
  if (!key) return null;
  return LOOKUPS[dimension].get(key) ?? null;
}

export function getTaxonomyTerm(
  dimension: TaxonomyDimension,
  slug: string | null | undefined
): TaxonomyTermDefinition | null {
  if (!slug) return null;
  return TERM_BY_SLUG[dimension].get(slug) ?? null;
}
