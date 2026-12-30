/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * PiP Plus in Firefox Settings: the same prefs as the panel inside the
 * Picture-in-Picture window (player/settings.sys.mjs). Open PiP windows follow
 * a change at once, through the pref observer in boot.sys.mjs.
 */
import { Settings, resetItem } from "chrome://fmk/content/settings.sys.mjs";
import { PREFIX, DEFAULTS } from "chrome://pipplus/content/core/prefs.sys.mjs";
import { FONTS, PINS } from "chrome://pipplus/content/player/settings.sys.mjs";
import { FALLBACK_ACCENT } from "chrome://pipplus/content/player/theme.sys.mjs";

const off = () => !Services.prefs.getBoolPref(PREFIX + "enabled", true);
const names = [];

/** One setting; type and default come from DEFAULTS. */
function item(key, label, extra = {}) {
  const def = DEFAULTS[key];
  names.push(PREFIX + key);
  return {
    pref: PREFIX + key, default: def, label, disabled: off, watch: [PREFIX + "enabled"],
    type: typeof def === "boolean" ? "bool" : typeof def === "number" ? "int" : "string",
    ...extra,
  };
}

const GROUPS = [
  { id: "subtitles", label: "Subtitles", items: [
    item("subs.bridge", "Show the page’s own subtitles", { description: "Copies subtitles drawn by the site’s player into the Picture-in-Picture window." }),
    item("subs.size", "Size", { unit: "%", min: 50, max: 250 }),
    item("subs.bg", "Background opacity", { unit: "%", min: 0, max: 100 }),
    item("subs.lift", "Distance from the bottom", { unit: "% of the window", min: 0, max: 60 }),
    item("subs.offset", "Sync offset", { unit: "ms", min: -600000, max: 600000, description: "Works when the subtitle file could be read." }),
    item("subs.font", "Font", { type: "enum", values: FONTS.map(f => f[0]), valueLabels: Object.fromEntries(FONTS) }),
    item("subs.color", "Text colour", { form: "color" }),
  ] },
  { id: "video", label: "Video", items: [
    item("fit", "When the shapes differ", { type: "enum", values: ["contain", "cover", "fill"], valueLabels: { contain: "Show the whole video", cover: "Fill the window and crop", fill: "Stretch to the window" } }),
    item("zoom", "Zoom", { unit: "%", min: 100, max: 200 }),
  ] },
  { id: "controls", label: "Controls", items: [
    item("skip", "Skip buttons move by", { values: [5, 10, 15, 30], valueLabels: { 5: "5 seconds", 10: "10 seconds", 15: "15 seconds", 30: "30 seconds" } }),
    item("dblseek", "Double-click the sides to skip"),
    item("wheel", "Mouse wheel changes the volume", { description: "Shift and the wheel seek 5 seconds." }),
    item("speed", "Speed button"),
    item("loop", "A-B loop button"),
    item("snapshot", "Snapshot button"),
    item("remaining", "Show the remaining time"),
    item("snap", "Ctrl and the arrow keys snap the window to an edge"),
  ] },
  { id: "pins", label: "Always visible in the quiet layout", items: PINS.map(([key, label]) => item("pin." + key, label)) },
  { id: "look", label: "Look", items: [
    item("layout", "Layout", { type: "enum", values: ["quiet", "bar"], valueLabels: { quiet: "Quiet: controls on the picture", bar: "Classic: control bar" } }),
    item("accent", "Accent colour", { form: "namedColor", named: [["", "Match the browser"]], custom: FALLBACK_ACCENT }),
    item("compact", "Compact controls"),
    item("title", "Show the page title"),
  ] },
];

export function registerPane() {
  Settings.register({
    id: "pipplus", title: "PiP Plus", icon: "chrome://pipplus/content/icons/pip.svg",
    groups: () => [
      { id: "master", items: [{ type: "bool", toggle: true, default: true, pref: PREFIX + "enabled", label: "Use PiP Plus", description: "Changes apply right away, also to a Picture-in-Picture window that is open." }] },
      ...GROUPS,
      { id: "reset", label: "Reset", items: [resetItem("PiP Plus", names)] },
    ],
  });
}
