/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. Pattern adapted from MrOtherGuy/fx-autoconfig (MPL-2.0). */

/**
 * The shared loader, installed as <profile>/chrome/fmk and imported once per
 * session by the config.js hook in the Firefox install folder.
 *
 * 1. Kits: every <profile>/chrome/<folder> with a chrome.manifest and a
 *    boot.sys.mjs is registered, then chrome://<folder>/content/boot.sys.mjs
 *    is imported. An error in one kit is logged and the others still load.
 * 2. uc.js scripts in <profile>/chrome/JS run through scripts.sys.mjs. If real
 *    fx-autoconfig is installed (<profile>/chrome/utils/boot.sys.mjs), it runs
 *    them instead and this loader leaves JS/ alone, so nothing loads twice.
 * 3. "Misc Mods" in Firefox Settings: switches for CSS mods and scripts (misc.sys.mjs).
 *
 * Living in the profile means a loader update never needs admin rights: the
 * config.js hook only ever imports this file.
 */
import { startScripts } from "chrome://fmk/content/scripts.sys.mjs";
import { startMisc } from "chrome://fmk/content/misc.sys.mjs";
import { Health } from "chrome://fmk/content/health.sys.mjs";

// Folders that are never kits: this loader, uc.js scripts and fx-autoconfig's layout.
const RESERVED = new Set(["fmk", "js", "utils", "resources", "css"]);

export const Loader = {
  version: "1.0.0",
  /** [{ name, error }] for every kit found. */
  kits: [],
  /** True when real fx-autoconfig runs the uc.js scripts. */
  fxAutoconfig: false,
  /** Late errors and kit apis, for a doctor (see health.sys.mjs). */
  health: Health,
};

const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
const child = (dir, ...names) => {
  const f = dir.clone();
  for (const n of names) f.append(n);
  return f;
};

function bootKits(chromeDir) {
  for (const dir of chromeDir.directoryEntries) {
    if (!dir.isDirectory() || RESERVED.has(dir.leafName.toLowerCase())) continue;
    const manifest = child(dir, "chrome.manifest");
    if (!manifest.exists() || !child(dir, "boot.sys.mjs").exists()) continue;
    const kit = { name: dir.leafName, error: null };
    Loader.kits.push(kit);
    try {
      registrar.autoRegister(manifest);
      ChromeUtils.importESModule(`chrome://${dir.leafName}/content/boot.sys.mjs`);
    } catch (e) {
      kit.error = String(e?.message || e);
      console.error(`[fmk] kit ${dir.leafName} failed to load`, e);
    }
  }
}

function bootScripts(chromeDir) {
  const fxac = child(chromeDir, "utils", "boot.sys.mjs");
  if (fxac.exists() && child(chromeDir, "utils", "chrome.manifest").exists()) {
    Loader.fxAutoconfig = true;
    registrar.autoRegister(child(chromeDir, "utils", "chrome.manifest"));
    ChromeUtils.importESModule("chrome://userchromejs/content/boot.sys.mjs");
    return;
  }
  registrar.autoRegister(child(chromeDir, "fmk", "compat", "chrome.manifest"));
  startScripts(chromeDir);
}

const chromeDir = Services.dirsvc.get("UChrm", Ci.nsIFile);
if (chromeDir.exists()) {
  try { bootKits(chromeDir); } catch (e) { console.error("[fmk] kits", e); }
  try { bootScripts(chromeDir); } catch (e) { console.error("[fmk] uc.js", e); }
  try { startMisc(chromeDir); } catch (e) { Health.report("fmk", e, "Misc Mods"); }
}
