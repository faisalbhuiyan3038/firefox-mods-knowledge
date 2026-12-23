/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Lumen boot module, imported once per session by the shared loader
 * (<repo>/loader, installed as <profile>/chrome/fmk).
 *
 * The module lifecycle (default prefs, live start/stop, per-window attach,
 * failure isolation) is the loader's kit runtime, chrome://fmk/content/kit.sys.mjs,
 * which documents the module contract:
 *   modules/<id>/main.sys.mjs  default export { start(scope, ctx), window(win, scope, ctx) }
 *   modules/<id>/style.css     author sheet in every window while the module runs
 */
import { createKit } from "chrome://fmk/content/kit.sys.mjs";
import { MODULES } from "./modules.sys.mjs";
import { comboOf, normalizeCombo } from "./core/ui.sys.mjs";

export const BASE = "chrome://lumen/content/";
export const PREF = "lumen.";

let kit = null;
const reportBoot = (tag, e) => {
  try { ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs").Health.report(tag, e, "boot failed"); }
  catch { console.error(`[${tag}] boot failed`, e); }
};
try {
  kit = createKit({
    tag: "lumen",
    prefRoot: PREF,
    base: BASE,
    dir: "modules",
    defs: MODULES,
    title: "Lumen",
    icon: BASE + "icons/lumen.svg",
    comboOf, normalizeCombo,
    menuLabel: "Lumen Settings",
    sheets: ["core/core.css"],
    // CSS keys off <html lumen-<id>="on"> while a module runs.
    onAttach: (st, win, scope) => scope.attr(win.document.documentElement, `lumen-${st.def.id}`, "on"),
  });
} catch (e) {
  reportBoot("lumen", e);
}

export const Lumen = { ...kit, MODULES };
