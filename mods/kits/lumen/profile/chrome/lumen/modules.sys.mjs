/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Module registry. Every entry is independent: its own switch
 * (lumen.<id>.enabled, default off), no module requires another.
 *
 *   module  modules/<id>/main.sys.mjs exists
 *   css     modules/<id>/style.css exists
 *   zen     reason the module is unavailable in Zen Browser; zenNative: Zen prefs overridden there
 *   native  Firefox prefs overridden on the default branch while on
 *   options lumen.<id>.<key>; type bool | int | string | enum; live = read on demand;
 *           label, description, form, valueLabels, min, max, unit: the Settings pane (loader/fmk/settings)
 */
export const MODULES = [
  // ─────────────────────────── Look ───────────────────────────
  {
    id: "theme", cat: "Look", title: "Theme",
    zen: "it is drawn for Firefox's toolbar and clashes with Zen's own themes.",
    desc: "Islands or Prism, for any layout: tabs on top, vertical tabs on the left or on the right.",
    module: true, css: true,
    options: {
      concept: { type: "enum", values: ["islands", "prism"], default: "islands", label: "Style" },
      layout: { type: "enum", values: ["top", "left", "right"], default: "top", label: "Tab position" },
      scheme: { type: "enum", values: ["auto", "dark", "light"], default: "auto", label: "Colour scheme", valueLabels: { auto: "Automatic" } },
      accent: { type: "string", default: "#8b7bff", label: "Accent colour", form: "color" },
      tint: { type: "enum", values: ["auto", "accent", "site"], default: "auto", label: "Frame colour", description: "Automatic uses the accent colour with Islands and the site’s colour with Prism.", valueLabels: { auto: "Automatic", accent: "Accent", site: "Site" } },
      density: { type: "enum", values: ["compact", "normal", "roomy"], default: "normal", label: "Density" },
      gap: { type: "int", default: 10, label: "Space between islands", unit: "px", min: 0, max: 40 },
      radius: { type: "int", default: 14, label: "Corner radius", unit: "px", min: 0, max: 40 },
      glass: { type: "bool", default: true, label: "Translucent menus and panels" },
    },
  },
  {
    id: "fonts", cat: "Look", title: "Fonts",
    desc: "Interface and monospace fonts for the browser and Firefox's own pages. Websites keep theirs.",
    module: true, css: true,
    options: {
      ui: { type: "enum", values: ["concept", "system", "geist", "instrument-sans", "manrope", "sora", "figtree"], default: "concept", label: "Interface font", valueLabels: { concept: "Match the theme", system: "System font", "instrument-sans": "Instrument Sans" } },
      mono: { type: "enum", values: ["concept", "system", "geist-mono", "ibm-plex-mono", "jetbrains-mono", "dm-mono", "fragment-mono"], default: "concept", label: "Monospace font", description: "Used for addresses and shortcuts.", valueLabels: { concept: "Match the theme", system: "System font", "geist-mono": "Geist Mono", "ibm-plex-mono": "IBM Plex Mono", "jetbrains-mono": "JetBrains Mono", "dm-mono": "DM Mono", "fragment-mono": "Fragment Mono" } },
    },
  },
  {
    id: "autohide", cat: "Look", title: "Auto-hide everything",
    zen: "use Zen's Compact Mode.",
    desc: "Toolbars, tabs and the sidebar hide; touch an edge, focus the address bar or open a menu and they slide back. Works with every layout.",
    module: true, css: true,
    options: {
      toolbars: { type: "bool", default: true, label: "Hide the toolbars and top tabs" },
      sidebar: { type: "bool", default: true, label: "Hide the sidebar and vertical tabs" },
      peekOnSwitch: { type: "bool", default: false, label: "Show briefly when switching tabs" },
      delay: { type: "int", default: 350, label: "Wait before hiding", unit: "ms", min: 0, max: 10000 },
      key: { type: "string", default: "Ctrl+Alt+H", label: "Shortcut to pin or unpin the interface", form: "shortcut" },
    },
  },
  {
    id: "motion", cat: "Look", title: "Motion",
    desc: "Animated tab switching, opening and closing, menus and panels, and feedback on toolbar actions. Respects reduced motion.",
    module: true, css: true,
    options: {
      tabSwitch: { type: "enum", values: ["slide", "fade", "none"], default: "slide", label: "When switching tabs" },
      speed: { type: "enum", values: ["fast", "normal", "slow"], default: "normal", label: "Speed" },
    },
  },
  {
    id: "throbber", cat: "Look", title: "Smart throbber",
    zenNative: { "zen.theme.hide-tab-throbber": false },
    desc: "The tab icon shows real progress: a spinning arc while connecting, a filling ring while loading, a pop when done, a red notch on error.",
    module: true, css: true,
  },

  // ─────────────────────────── Tabs ───────────────────────────
  {
    id: "peek", cat: "Tabs", title: "Peek",
    zen: "use Zen's Glance.",
    desc: "Alt-click (or hold the left or middle button on) a link to open it in a floating card. Scroll outside it to shrink it to a pill; Esc closes; the side buttons open it as a tab, here, in the background or in a split view.",
    module: true, css: true,
    options: {
      modifier: { type: "enum", values: ["alt", "shift", "ctrl+alt"], default: "alt", label: "Key to hold while clicking", valueLabels: { "ctrl+alt": "Ctrl+Alt" } },
      longPress: { type: "bool", default: true, label: "Press and hold a link to peek" },
      longPressButton: { type: "enum", values: ["both", "left", "middle"], default: "both", label: "Mouse button to hold", when: { longPress: true }, valueLabels: { both: "Either" } },
      autoOpen: { type: "string", multiline: true, default: "pin", label: "Peek automatically from these sites", description: "Links that leave one of these sites open in peek.", form: "sites", token: { value: "pin", label: "Peek links that leave a pinned tab’s site" } },
      scaleBackground: { type: "bool", default: true, label: "Shrink the page behind" },
    },
  },
  {
    id: "overview", cat: "Tabs", title: "Tab overview",
    desc: "Ctrl+Shift+Space (or the toolbar button) shows every tab as a thumbnail grid. Type to filter, arrows and Enter to jump, Delete to close.",
    module: true, css: true,
    options: { key: { type: "string", default: "Ctrl+Shift+Space", label: "Shortcut", form: "shortcut" } },
  },
  {
    id: "tab-islands", cat: "Tabs", title: "Tab islands",
    desc: "Links you open from a tab join a tab group with it. Islands you're not using collapse.",
    module: true,
    options: { collapse: { type: "bool", default: true, label: "Collapse inactive islands", live: true } },
  },
  {
    id: "auto-archive", cat: "Tabs", title: "Auto-archive",
    zen: "it can lose tabs when it brings back an archived group.",
    desc: "Tabs you haven't looked at for a while close into a searchable archive (toolbar button). Pinned, playing and grouped tabs stay. Snooze ▸ in the tab menu closes a tab until later today, tomorrow, next week or (with VivaldiFox workspaces) the next time you open a workspace.",
    module: true, css: true,
    options: {
      autoArchive: { type: "bool", default: true, label: "Archive tabs you haven’t used for a while", description: "When off, tabs are only archived when you snooze them.", live: true },
      hours: { type: "int", default: 12, label: "Archive after", unit: "hours", min: 1, max: 8760, when: { autoArchive: true }, live: true },
    },
  },
  {
    id: "pinned-home", cat: "Tabs", title: "Pinned home",
    zen: "Zen resets pinned tabs to their page itself.",
    desc: "A pinned tab remembers its page. When you wander off, a dot appears; double-click the tab to go back.",
    module: true, css: true,
  },
  {
    id: "undo-toast", cat: "Tabs", title: "Undo close",
    desc: "Closing a tab, a whole tab group or a window shows a toast with Undo and a countdown for a few seconds.",
    module: true,
    options: { seconds: { type: "int", default: 5, label: "Show for", unit: "seconds", min: 1, max: 60, live: true } },
  },
  {
    id: "reading-ring", cat: "Tabs", title: "Reading ring",
    desc: "A thin ring around each tab's icon shows how far you've scrolled the page.",
    module: true, css: true,
  },

  // ───────────────────────── Everyday ─────────────────────────
  {
    id: "now-playing", cat: "Everyday", title: "Now playing",
    zen: "Zen has its own media controls.",
    desc: "A toolbar pill for the tab playing media: play/pause, next, and jump to the tab.",
    module: true, css: true,
  },
  {
    id: "download-toasts", cat: "Everyday", title: "Download toasts",
    desc: "Finished downloads show a toast with Open and Show in folder, instead of popping the downloads panel.",
    module: true,
    native: { "browser.download.alwaysOpenPanel": false },
  },
  {
    id: "key-hints", cat: "Everyday", title: "Key hints",
    desc: "Hold Ctrl for a moment to see shortcut badges on the toolbar and a cheat sheet.",
    module: true, css: true,
  },
  {
    id: "little-things", cat: "Everyday", title: "Little things",
    desc: "Alt+Shift+C copies the clean page link, Alt+Shift+M copies it as Markdown. Copied links show up in the address bar.",
    module: true,
    native: { "browser.urlbar.clipboard.featureGate": true },
  },
  {
    id: "focus-session", cat: "Everyday", title: "Focus session",
    desc: "A toolbar timer. During a session, distracting sites are covered by a calm screen and other tab groups collapse.",
    module: true, css: true,
    options: {
      sites: { type: "string", multiline: true, default: "youtube.com\nreddit.com\nx.com\ntwitter.com\nfacebook.com\ninstagram.com\ntiktok.com", label: "Sites to hold back", description: "Covered by a calm screen during a session.", form: "sites", live: true },
      collapseGroups: { type: "bool", default: true, label: "Collapse other tab groups", live: true },
    },
  },
  {
    id: "lazy-media", cat: "Everyday", title: "Lazy media",
    desc: "Videos, audio and images below the fold wait until you scroll to them. Iframes and things a page hides on purpose (captcha and login checks) are left alone.",
    module: true,
    options: {
      exclude: { type: "string", multiline: true, default: "claude.ai\naccounts.google.com\nlogin.microsoftonline.com", label: "Sites to leave alone", description: "Media on these sites loads as usual.", form: "sites" },
    },
  },
  {
    id: "extension-pages", cat: "Everyday", title: "Extensions on extension pages",
    desc: "Extensions also work on other extensions' pages, such as an audio effect on another extension's video player. Only extensions that can already run on every website get in.",
    module: true,
    options: {
      exclude: { type: "string", multiline: true, default: "", label: "Extensions to leave out", description: "Their pages get no other extensions, and they don’t run on other extensions’ pages. Use this for password managers and wallets.", form: "extensions" },
    },
  },
];
