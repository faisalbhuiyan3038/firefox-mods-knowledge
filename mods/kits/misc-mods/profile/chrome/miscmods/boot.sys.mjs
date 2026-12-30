/**
 * Misc Mods: small mods that are too small for a kit of their own, each with its own switch.
 * Imported once per session by the shared loader (<repo>/loader).
 *
 * mods.sys.mjs lists them. A mod is styles (`sheets`, `vars`) or a module, mods/<id>/main.sys.mjs,
 * following the contract in chrome://fmk/content/kit.sys.mjs. Switching one off undoes everything
 * it registered on its scope, so nothing here needs a restart.
 */
import { createKit } from "chrome://fmk/content/kit.sys.mjs";
import { Windows } from "chrome://fmk/content/uc_api.sys.mjs";
import { MODS } from "./mods.sys.mjs";
import { cover } from "./mods/firefox-lock/main.sys.mjs";

const BASE = "chrome://miscmods/content/";
const PREF = "miscmods.";

/** A mod's stylesheets, as user sheets: that's what they were written for (their !important beats the browser's). */
function addStyles({ def, ctx }, win, scope) {
  for (const file of def.sheets?.(ctx.opt) || []) {
    const url = ctx.base + file, u = win.windowUtils;
    u.loadSheetUsingURIString(url, u.USER_SHEET);
    scope.add(() => u.removeSheetUsingURIString(url, u.USER_SHEET));
  }
  for (const [name, value] of Object.entries(def.vars?.(ctx.opt) || {})) scope.cssVar(win.document.documentElement, name, value);
}

export const MiscMods = createKit({
  tag: "miscmods",
  prefRoot: PREF,
  base: BASE,
  dir: "mods",
  defs: MODS,
  title: "Misc Mods",
  icon: BASE + "icon.svg",
  menuLabel: "Misc Mods Settings",
  optionsURL: "about:config",
  onAttach: addStyles,
});

// Mods start once a window is fully loaded. The lock has to be there before anything shows.
Windows.onCreated(win => {
  const on = Services.prefs.getBoolPref(PREF + "enabled", true) && Services.prefs.getBoolPref(PREF + "firefox-lock.enabled", false);
  if (on && Windows.isBrowserWindow(win)) cover(win);
});
