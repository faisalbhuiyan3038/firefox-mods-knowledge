/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Typed prefs, shared by the kit runtime and the settings panes, so both read
 * and store an option the same way.
 * An option is { type: bool|int|string|enum|json, default, values? }.
 */
const defaults = Services.prefs.getDefaultBranch("");

export function setDefaultPref(name, type, value) {
  try {
    if (type === "bool") defaults.setBoolPref(name, !!value);
    else if (type === "int") defaults.setIntPref(name, value | 0);
    else defaults.setStringPref(name, type === "json" ? JSON.stringify(value) : String(value));
  } catch (e) { console.error("[fmk] default pref", name, e); }
}

export function readPref(name, o) {
  try {
    if (o.type === "bool") return Services.prefs.getBoolPref(name);
    if (o.type === "int") return Services.prefs.getIntPref(name);
    const s = Services.prefs.getStringPref(name);
    if (o.type === "json") return JSON.parse(s);
    // An enum value typed wrongly into about:config falls back to the default.
    return o.type === "enum" && !o.values.includes(s) ? o.default : s;
  } catch {
    // Corrupt user value (e.g. invalid JSON typed into about:config).
    return o.default;
  }
}

export function writePref(name, o, value) {
  if (o.type === "bool") Services.prefs.setBoolPref(name, !!value);
  else if (o.type === "int") Services.prefs.setIntPref(name, value | 0);
  else Services.prefs.setStringPref(name, o.type === "json" ? JSON.stringify(value) : String(value));
}
