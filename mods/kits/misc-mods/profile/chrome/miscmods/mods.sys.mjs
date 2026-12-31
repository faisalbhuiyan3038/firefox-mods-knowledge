/**
 * The mods, in the order Settings shows them. Every one is independent and starts switched off
 * (miscmods.<id>.enabled). The fields are explained in chrome://fmk/content/kit.sys.mjs, plus:
 *
 *   sheets  (opt) => stylesheets in mods/<id>/, for every browser window
 *   vars    (opt) => CSS variables those stylesheets read
 */
import { IS_ZEN } from "chrome://fmk/content/kit.sys.mjs";

const UNTESTED = "it hasn't been tested there.";
const TRANSITION = { entrance: "Slide in", slide: "Slide in", connected: "Slide in, and the old page slides out" };
const px = (label, def, min, max, more) => ({ type: "int", default: def, label, unit: "px", min, max, ...more });

export const MODS = [
  // ─────────────────────────── Tabs ───────────────────────────
  ...(IS_ZEN ? [{
    id: "zen-horizontal-tabs", cat: "Tabs", title: "Zen Horizontal Tabs",
    desc: "Zen’s tabs in a bar across the window instead of the sidebar, with Spaces, Essentials, pinned tabs and folders.",
    module: true, css: true,
    zenNative: { "zen.view.show-newtab-button-top": false }, // the + and new tabs go to the end of the bar
    options: { position: { type: "enum", values: ["above", "below"], default: "above", label: "Position", valueLabels: { above: "Above the address bar", below: "Below the address bar" } } },
  }] : []),
  {
    id: "tab-width", cat: "Tabs", title: "Tab Width",
    desc: "Wider tabs: up to a width you choose, or as wide as the tab bar allows. For tabs on top.",
    zen: "Zen's tabs are in the sidebar.",
    sheets: opt => [opt("style") === "full" ? "tabs_take_full_bar_width.css" : "tab_maxwidth.css"],
    vars: opt => ({ "--uc-tab-width-max": opt("max") + "px" }),
    options: {
      style: { type: "enum", values: ["max", "full"], default: "max", label: "Width", valueLabels: { max: "Up to a maximum", full: "Fill the tab bar" } },
      max: px("Maximum width", 250, 80, 2000, { when: { style: "max" } }),
    },
  },
  {
    id: "tab-throbbers", cat: "Tabs", title: "Tab Throbbers",
    desc: "Another loading animation on tabs.",
    zen: "Zen replaces the loading animation on tabs.",
    sheets: opt => [opt("style") + ".css"],
    options: {
      style: {
        type: "enum", default: "chrome_tab_throbber", label: "Style",
        values: ["chrome_tab_throbber", "tab_throbber_blue", "tab_throbber_blue_fx56", "tab_throbber_green", "tab_throbber_grey_classic", "tab_throbber_orange_ubuntu"],
        valueLabels: { chrome_tab_throbber: "Chrome’s ring", tab_throbber_blue: "Blue", tab_throbber_blue_fx56: "Blue, Firefox 56", tab_throbber_green: "Green", tab_throbber_grey_classic: "Grey", tab_throbber_orange_ubuntu: "Orange, Ubuntu" },
      },
    },
  },
  {
    id: "tab-switch-transition", cat: "Tabs", title: "Tab Switch Transition",
    desc: "Switching tabs slides the page in from that tab’s side. New tabs rise in.",
    module: true,
    options: { style: { type: "enum", values: ["slide", "connected"], default: "slide", label: "Style", valueLabels: TRANSITION, live: true } },
  },

  // ─────────────────────────── Look ───────────────────────────
  {
    id: "back-forward-button", cat: "Look", title: "Back/Forward Button Animation",
    desc: "The Back and Forward arrows squeeze and bounce when you press them.",
    zen: UNTESTED, module: true, css: true,
  },
  {
    id: "context-menu-slide-down", cat: "Look", title: "Animate Context Menus",
    desc: "Right-click menus slide into place. Low on the screen they slide up.",
    zen: UNTESTED, module: true,
  },

  // ─────────────────────────── Pages and media ───────────────────────────
  {
    id: "page-transitions", cat: "Pages and media", title: "Page Transitions",
    desc: "New pages rise in. Back and Forward slide in from their side.",
    module: true,
    options: { style: { type: "enum", values: ["entrance", "connected"], default: "entrance", label: "Style", valueLabels: TRANSITION, live: true } },
  },
  {
    id: "scroll-in-browser-margins", cat: "Pages and media", title: "Scroll in Browser Margins",
    desc: "The mouse wheel also scrolls the page with the pointer just outside it, for example over the sidebar’s edge.",
    zen: UNTESTED, module: true,
    options: {
      left: px("Left strip", 4, 0, 100, { live: true }),
      right: px("Right strip", 4, 0, 100, { live: true }),
      bottom: px("Bottom strip", 4, 0, 100, { live: true }),
      top: px("Top strip", 1, 0, 100, { live: true }),
    },
  },

  {
    id: "lighter-pages", cat: "Pages and media", title: "Lighter Pages",
    desc: "Takes costly effects out of heavy sites, so they scroll and respond faster. Right-click a page and choose “Lighten This Site”, or add sites here.",
    module: true,
    options: {
      everywhere: { type: "bool", default: false, label: "Use on every site" },
      sites: { type: "string", multiline: true, default: "", label: "Sites", description: "Pages on these sites are lightened.", form: "sites", when: { everywhere: false } },
      exclude: { type: "string", multiline: true, default: "", label: "Sites to leave alone", description: "Pages on these sites keep all their effects.", form: "sites", when: { everywhere: true } },
      backdrop: { type: "bool", default: true, label: "Remove background blur", description: "The frosted glass look behind menus and bars. Often the most costly effect." },
      animations: { type: "bool", default: true, label: "Skip animations", description: "Endless ones stop too, such as loading shimmers and spinners." },
      transitions: { type: "bool", default: true, label: "Skip transitions", description: "Menus open and posters grow at once instead of gliding." },
      "fixed-backgrounds": { type: "bool", default: true, label: "Let fixed backgrounds scroll" },
      layers: { type: "bool", default: true, label: "Ignore requests for extra layers", description: "Some sites ask for so many (will-change) that it slows them down." },
      shadows: { type: "bool", default: false, label: "Remove shadows" },
      filters: { type: "bool", default: false, label: "Remove filters", description: "Blur, tint and invert on pictures. Icons can get the wrong colour, and dark modes made with a filter turn light." },
      blending: { type: "bool", default: false, label: "Remove blend modes" },
      wheel: { type: "bool", default: false, label: "Stop sites from taking over the mouse wheel", description: "For sites that still scroll badly. Reload the page afterwards. Sites that move one screen at a time can stop scrolling." },
    },
  },

  // ─────────────────────────── Bars and panels ───────────────────────────
  ...(IS_ZEN ? [{
    id: "zen-extension-row", cat: "Bars and panels", title: "Zen Extension Row",
    desc: "Extension icons get their own row below the address bar instead of hiding inside it. For the Single Toolbar layout.",
    sheets: () => ["zen-extension-row.css"],
  }] : []),
  {
    id: "minimal-url", cat: "Bars and panels", title: "Minimal URL",
    desc: "The address bar shows only the site’s name until you click it.",
    zen: UNTESTED, module: true,
  },
  {
    id: "smooth-download-progress", cat: "Bars and panels", title: "Smooth Download Progress",
    desc: "Download progress as a ring that glides instead of jumping.",
    zen: UNTESTED, module: true,
    options: {
      "ring-radius": { type: "int", default: 12, min: 1, max: 20, label: "Ring size", description: "In fortieths of the button’s progress box." },
      "ring-width": { type: "int", default: 6, min: 1, max: 20, label: "Ring thickness", description: "In the same unit." },
      "inner-radius": { type: "int", default: 2, min: 0, max: 20, label: "Hole in the middle", description: "In the same unit." },
      scale: { type: "int", default: 100, min: 25, max: 200, unit: "%", label: "Size of the whole drawing", description: "Above 100 its edges can get cut off." },
      "offset-x": px("Move sideways", 0, -20, 20, { description: "Negative moves it left." }),
      "offset-y": px("Move up or down", 0, -20, 20, { description: "Negative moves it up." }),
    },
  },
  {
    id: "status-panel-under-cursor", cat: "Bars and panels", title: "Status Panel Under Cursor",
    desc: "The address of a link you hover shows next to the pointer.",
    zen: UNTESTED, module: true, css: true,
    options: { offset: px("Distance from the pointer", 0, -200, 200, { live: true, description: "Negative puts it below the pointer." }) },
  },

  // ─────────────────────────── Tools ───────────────────────────
  {
    id: "firefox-lock", cat: "Tools", title: "Firefox Lock",
    desc: "Asks for a password at every start. Switching it on locks right away, and the first time you choose the password. A privacy screen, not security.",
    module: true,
    options: {
      "max-tries": { type: "int", default: 5, min: 1, max: 50, label: "Wrong tries before a pause", live: true },
      "lockout-seconds": { type: "int", default: 30, min: 1, max: 3600, unit: "s", label: "Length of the pause", live: true },
    },
  },
  {
    id: "devtools-refined", cat: "Tools", title: "DevTools Refined",
    desc: "Colour themes and animations for the web developer tools. Don’t use it together with Halo DevTools: both restyle the same parts.",
    module: true,
    options: {
      theme: {
        type: "enum", default: "dracula", label: "Colours",
        values: ["ayu", "cyberpunk2077", "dracula", "lws", "one-monokai", "one-monokai-lightweight", "onedark-pro", "onedark-pro-lightweight", "synthwave"],
        valueLabels: { ayu: "Ayu", cyberpunk2077: "Cyberpunk 2077", dracula: "Dracula", lws: "LWS", "one-monokai": "One Monokai", "one-monokai-lightweight": "One Monokai, colours only", "onedark-pro": "One Dark Pro", "onedark-pro-lightweight": "One Dark Pro, colours only", synthwave: "Synthwave" },
      },
      animations: { type: "bool", default: true, label: "Animations and softer shapes" },
      font: { type: "string", default: "JetBrains Mono", label: "Code font", description: "A font installed on your computer. Without it, the system’s code font is used.", when: { animations: true } },
      "duration-fast": { type: "int", default: 200, min: 0, max: 1000, unit: "ms", label: "Quick animations", when: { animations: true } },
      "duration-normal": { type: "int", default: 300, min: 0, max: 2000, unit: "ms", label: "Other animations", when: { animations: true } },
      "space-xs": px("Small gaps", 3, 0, 16, { when: { animations: true } }),
      "space-sm": px("Normal gaps", 6, 0, 24, { when: { animations: true } }),
      "radius-sm": px("Small corners", 4, 0, 16, { when: { animations: true } }),
      "radius-md": px("Normal corners", 6, 0, 24, { when: { animations: true } }),
    },
  },
  {
    id: "agent-author-sheets", cat: "Tools", title: "Agent & Author Sheets",
    desc: "For your own CSS: loads userChrome.ag.css (every document) and userChrome.au.css (browser windows) from chrome/resources. After editing them, switch this off and on.",
    zen: UNTESTED, module: true,
  },
];
