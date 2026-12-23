/* Halo's settings: how they are grouped and explained, and the pane in Firefox
 * Settings built from that. The kit's own settings page (options/) uses the
 * same SECTIONS. Labels, defaults and types come from Halo.PREFS.
 *
 * halo.sys.mjs imports this file lazily: a copy of that script run by
 * fx-autoconfig has neither chrome://halo nor chrome://fmk. */

export const SECTIONS = [
  {
    title: "Theme",
    items: {
      "preset": "The overall look. Glass, Ember and Terminal are dark-only; Halo and Daylight follow the DevTools light/dark setting.",
      "accent": "Highlight colour. “Preset” uses the preset’s own.",
      "compact": "Denser layout with a shorter tab strip.",
      "terminal.scanlines": "Terminal preset only: the scanline and vignette overlay.",
    },
  },
  {
    title: "Modules",
    sub: "These apply to every preset. Turning one off returns that area to stock Firefox styling.",
    items: {
      "palette": "Recolours Firefox’s own colour variables, so unstyled panels follow the preset too.",
      "font": "Use the preset’s bundled interface font.",
      "mono-font": "Use the preset’s bundled code font.",
      "tabs": "Toolbox and sidebar tab styling.",
      "toolbars": "Inputs, buttons, splitters, popups, notification bars.",
      "console": "Console panel styling.",
      "inspector": "Inspector panel styling.",
      "debugger": "Debugger and editor styling.",
      "netmonitor": "Network panel styling.",
      "scrollbars": "Thin scrollbars.",
      "motion": "Transitions, panel fade-in, popup scale-in. Respects reduced motion.",
      "glow": "Accent glow (and the text glow in Terminal).",
    },
  },
  {
    title: "Typography",
    sub: "Needs “JS mods” to be on.",
    items: {
      "ui-font-size": "Interface text size (8–28 px).",
      "code-font-size": "Code and console text size (8–28 px).",
      "ui-font-family": "Overrides the preset’s interface font, e.g. Inter. Empty = preset font.",
      "mono-font-family": "Overrides the preset’s code font, e.g. \"JetBrains Mono\". Empty = preset font.",
    },
  },
  {
    title: "JS mods",
    items: {
      "js.enabled": "Master switch for every JS mod. The CSS theme keeps working without them.",
      "js.tab-indicator": "The selected-tab shape slides between tabs.",
      "js.ripple": "Accent ripple on clicks.",
      "js.tab-scrollbar": "3px draggable scrollbar on sidebar tab strips; the wheel scrolls them sideways.",
      "js.console-copy": "Hover a console message to get a Copy button.",
      "js.toasts": "A small toast in DevTools confirms each setting change.",
      "js.hotkeys": "In DevTools, Ctrl+Alt+Shift with H (theme on/off), D (compact), M (motion), A (next accent), P (next preset) or O (these settings).",
    },
  },
  {
    title: "DevTools tools",
    sub: "Chrome-style extras. Snippets and live expressions are saved in <profile>/halo/.",
    items: {
      "js.live-expressions": "Pinned expressions above the console input, re-evaluated every 250 ms while the console is visible.",
      "js.snippets": "A Snippets button in the console toolbar: run, edit, delete or add named JS snippets.",
      "js.inspector-copy": "Inspector context menu › Copy › Copy JS Path and Copy Styles.",
      "js.command-palette": "Ctrl+Shift+P in DevTools: panels, cache/JS toggles, responsive mode, colour-scheme emulation, screenshots, clear site data, snippets.",
      "js.css-overview": "Palette command that prints the page’s colours, fonts, font sizes and media queries to the console.",
      "js.geo-override": "Palette command that fakes the geolocation until the toolbox closes.",
      "js.auto-open-popups": "Open DevTools in popups opened from a tab whose toolbox is open.",
      "js.relative-timestamps": "With the console’s Show Timestamps on, show time since navigation instead of the clock.",
    },
  },
];

/** Keys applied by the JS module (greyed out while js.enabled is off). */
export const NEEDS_JS = new Set(["accent", "ui-font-size", "code-font-size", "ui-font-family", "mono-font-family"]);
export const PRESET_NOTES = {
  halo: "Graphite, violet · light & dark",
  glass: "Aurora, frosted panes · dark",
  ember: "Warm IDE, copper · dark",
  terminal: "Phosphor on black · dark",
  daylight: "Floating panes, cobalt · light & dark",
};
export const FAMILY_OK = /^[\w\s"',-]+$/;

const upper = s => s[0].toUpperCase() + s.slice(1);

/** Add the pane; returns the Settings object that opens it. */
export function registerPane(Halo, icon) {
  const { Settings, resetItem } = ChromeUtils.importESModule("chrome://fmk/content/settings.sys.mjs");
  const { PREFIX, PREFS } = Halo;
  const master = PREFIX + "enabled", js = PREFIX + "js.enabled", preset = PREFIX + "preset";

  const item = (key, description) => {
    const [def, label] = PREFS[key];
    const needsJS = NEEDS_JS.has(key) || (key.startsWith("js.") && key !== "js.enabled");
    const base = {
      pref: PREFIX + key, default: def, label, description, watch: [master, js, preset],
      type: typeof def === "boolean" ? "bool" : typeof def === "number" ? "int" : "string",
      // The hotkeys work with the theme off, so they can switch it back on.
      disabled: () => (needsJS && !Halo.pref("js.enabled")) || (key !== "js.enabled" && key !== "js.hotkeys" && !Halo.pref("enabled")),
    };
    if (key === "preset") return { ...base, type: "enum", values: Halo.PRESETS, form: "cards", valueNotes: PRESET_NOTES };
    if (key === "accent") return { ...base, form: "namedColor", custom: "#22c55e", named: [["", "Preset"], ...Object.keys(Halo.ACCENTS).map(a => [a, upper(a)])] };
    if (key === "terminal.scanlines") return { ...base, visible: () => Halo.pref("preset") === "terminal" };
    if (key === "js.enabled") return { ...base, toggle: true };
    if (base.type === "int") return { ...base, unit: "px", min: 8, max: 28, description: "" };
    if (key.endsWith("font-family")) {
      return { ...base, placeholder: "Preset font", check: s => (!s || FAMILY_OK.test(s) ? "" : "Use letters, digits, spaces, quotes, commas or hyphens only.") };
    }
    return base;
  };

  Settings.register({
    id: "halo", title: "Halo DevTools", icon, fallbackURL: Halo.settingsURL,
    groups: () => [
      { id: "master", items: [{ type: "bool", toggle: true, default: true, pref: master, label: "Use the Halo theme in DevTools", description: "Changes apply right away." }] },
      ...SECTIONS.map((s, i) => ({ id: `section-${i}`, label: s.title, description: s.sub, items: Object.entries(s.items).map(([k, help]) => item(k, help)) })),
      { id: "reset", label: "Reset", items: [resetItem("Halo DevTools", Object.keys(PREFS).filter(k => k !== "enabled").map(k => PREFIX + k))] },
    ],
  });
  return Settings;
}
