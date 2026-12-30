/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/** PiP Plus preferences. Defaults live on the default branch only. */
export const PREFIX = "pipplus.";

export const DEFAULTS = {
  enabled: true,
  // Look
  layout: "quiet", // quiet | bar (the control bar)
  accent: "", // "" follows the browser's theme
  compact: false,
  title: true,
  // Timeline / controls
  remaining: false,
  skip: 10,
  wheel: true,
  dblseek: true,
  speed: true,
  loop: true,
  snapshot: true,
  snap: true,
  // Buttons that stay visible in the quiet layout; the rest sit behind More
  "pin.cc": true,
  "pin.speed": true,
  "pin.loop": false,
  "pin.snapshot": false,
  "pin.volume": false,
  "pin.fullscreen": false,
  "pin.unpip": false,
  // Video
  fit: "contain", // contain | cover | fill
  zoom: 100, // percent
  // Subtitles
  "subs.bridge": true,
  "subs.size": 100, // percent of Firefox's size
  "subs.bg": 65, // background opacity percent
  "subs.lift": 0, // extra distance from the bottom, percent of window height
  "subs.offset": 0, // ms, applied to captured subtitle files
  "subs.font": "system-ui",
  "subs.color": "#ffffff",
  // Diagnostics
  debug: false,
};

export function pref(name) {
  const full = PREFIX + name;
  const def = DEFAULTS[name];
  try {
    if (typeof def === "boolean") return Services.prefs.getBoolPref(full, def);
    if (typeof def === "number") return Services.prefs.getIntPref(full, def);
    return Services.prefs.getStringPref(full, def ?? "");
  } catch {
    return def;
  }
}

export function setPref(name, value) {
  const full = PREFIX + name;
  if (typeof value === "boolean") Services.prefs.setBoolPref(full, value);
  else if (typeof value === "number") Services.prefs.setIntPref(full, Math.round(value));
  else Services.prefs.setStringPref(full, String(value));
}
