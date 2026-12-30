/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. Script model and header rules follow MrOtherGuy/fx-autoconfig
 * (MPL-2.0), so scripts written for it run here unchanged. */

/**
 * uc.js runner: chrome://fmk/content/scripts.sys.mjs
 *
 * Runs every script in <profile>/chrome/JS/ (served as chrome://userscripts/content/):
 *   *.uc.js    classic script, loaded into each matching chrome window
 *   *.uc.mjs   ES module, imported into each matching chrome window
 *              (or once in the background with // @backgroundmodule)
 *   *.sys.mjs  background ES module, imported once at startup
 *
 * Header lines read from the ==UserScript== block:
 *   @name @description @version @author   shown by UC_API.Scripts.getScriptData()
 *   @include / @exclude   chrome URLs, `*` wildcard, `main` = the browser window
 *                         (default when no @include is given)
 *   @onlyonce             run in the first matching window only
 *   @loadOrder <n>        lower runs first (default 10)
 *   @ignorecache          bypass the startup cache for this script
 *
 * Prefs (the same ones fx-autoconfig uses):
 *   userChromeJS.enabled          false = run no scripts
 *   userChromeJS.scriptsDisabled  comma-separated file names to skip
 * Script changes apply after a restart; the loader clears the startup cache
 * when a script is toggled through UC_API.Scripts.toggleScript().
 */
const BROWSERCHROME = "chrome://browser/content/browser.xhtml";
const PREF_ENABLED = "userChromeJS.enabled";
export const PREF_DISABLED = "userChromeJS.scriptsDisabled";
const FILE_RE = /^[A-Za-z0-9].*(\.uc\.js|\.uc\.mjs|\.sys\.mjs)$/i;
// Same window filter as fx-autoconfig: chrome documents and about: pages,
// never modal prompts or alert popups.
const WINDOW_RE = /^chrome:(?!\/\/global\/content\/(commonDialog|alerts\/alert)\.xhtml)|about:(?!blank)/i;

const disabledList = () => Services.prefs.getStringPref(PREF_DISABLED, "").split(",").map(s => s.trim()).filter(Boolean);

const headerTag = (text, tag) => text.match(new RegExp(`^\\s*// @${tag}\\s+(.+?)\\s*$`, "im"))?.[1];

class Script {
  isRunning = false;
  injectionFailed = false;
  error = null;

  constructor(filename, text) {
    const header = text.match(/==UserScript==([\s\S]*?)==\/UserScript==/)?.[1] ?? "";
    this.filename = filename;
    this.name = headerTag(header, "name") || filename;
    this.description = headerTag(header, "description") || "";
    this.version = headerTag(header, "version") || "";
    this.author = headerTag(header, "author") || "";
    this.isESM = filename.endsWith(".mjs");
    this.onlyonce = /^\s*\/\/ @onlyonce\b/m.test(header);
    this.inbackground = filename.endsWith(".sys.mjs") || (this.isESM && /^\s*\/\/ @backgroundmodule\b/m.test(header));
    this.ignoreCache = /^\s*\/\/ @ignorecache\b/m.test(header);
    this.chromeURI = `chrome://userscripts/content/${filename}`;
    this.loadOrder = this.inbackground ? -1 : Number.parseInt(headerTag(header, "loadOrder")) || 10;
    this.regex = this.inbackground ? null : Script.#matcher(header);
  }

  static #matcher(header) {
    const rex = { include: [], exclude: [] };
    for (const m of header.matchAll(/^\s*\/\/ @(include|exclude)\s+(.+?)\s*$/gm)) {
      const glob = m[2] === "main" ? BROWSERCHROME : m[2];
      rex[m[1]].push(glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*?"));
    }
    if (!rex.include.length) rex.include.push(BROWSERCHROME.replace(/[.]/g, "\\."));
    const exclude = rex.exclude.length ? `(?!(?:${rex.exclude.join("|")})$)` : "";
    return new RegExp(`^${exclude}(?:${rex.include.join("|")})$`, "i");
  }

  get isEnabled() {
    return !disabledList().includes(this.filename);
  }

  fail(e) {
    this.injectionFailed = true;
    this.error = String(e?.message || e);
    console.error(new Error(`[fmk] uc.js ${this.filename}: ${this.error}`, { cause: e }));
  }

  /** Plain snapshot for UC_API.Scripts.getScriptData(). */
  info() {
    const { filename, name, description, version, author, isESM, onlyonce, inbackground, ignoreCache, chromeURI, loadOrder, isRunning, injectionFailed, error } = this;
    return { filename, name, description, version, author, isESM, onlyonce, inbackground, ignoreCache, chromeURI, loadOrder, isRunning, injectionFailed, error, isEnabled: this.isEnabled };
  }
}

/** Every script found in chrome/JS, sorted by load order then file name. */
export const scripts = [];
const pendingModules = new WeakMap();

function readScripts(dir) {
  if (!dir.exists() || !dir.isDirectory()) return;
  for (const file of dir.directoryEntries) {
    if (!file.isFile() || !FILE_RE.test(file.leafName)) continue;
    try {
      scripts.push(new Script(file.leafName, Cu.readUTF8File(file)));
    } catch (e) {
      console.error(`[fmk] uc.js ${file.leafName}: could not read`, e);
    }
  }
  scripts.sort((a, b) => a.loadOrder - b.loadOrder || a.filename.localeCompare(b.filename));
}

function runBackground() {
  for (const s of scripts) {
    if (!s.inbackground || !s.isEnabled) continue;
    try {
      ChromeUtils.importESModule(s.chromeURI);
      s.isRunning = true;
    } catch (e) {
      s.fail(e);
    }
  }
}

function injectInto(win) {
  const href = win.location.href;
  if (!WINDOW_RE.test(href)) return;
  ChromeUtils.defineLazyGetter(win, "UC_API", () => ChromeUtils.importESModule("chrome://userchromejs/content/uc_api.sys.mjs"));
  const due = scripts.filter(s => s.regex?.test(href) && s.isEnabled && !s.injectionFailed && !(s.onlyonce && s.isRunning));
  const modules = [];
  for (const s of due) {
    if (s.isESM) {
      modules.push(s);
      continue;
    }
    try {
      Services.scriptloader.loadSubScriptWithOptions(s.chromeURI, { target: win, ignoreCache: s.ignoreCache });
      s.isRunning = true;
    } catch (e) {
      s.fail(e);
    }
  }
  if (!modules.length) return;
  // import() has to run in the window's own global for the module to see
  // `window`, `document` and `gBrowser`; module-loader.js does that and then
  // asks for this window's list through takeModules().
  for (const s of modules) if (s.onlyonce) s.isRunning = true;
  pendingModules.set(win, modules);
  try {
    Services.scriptloader.loadSubScript("chrome://fmk/content/module-loader.js", win);
  } catch (e) {
    for (const s of modules) s.fail(e);
  }
}

/** Called by module-loader.js inside the window. */
export function takeModules(win) {
  const list = pendingModules.get(win) || [];
  pendingModules.delete(win);
  return list.map(s => ({
    url: s.chromeURI,
    done: () => { s.isRunning = true; },
    failed: e => s.fail(e),
  }));
}

function onWindowOpened(win) {
  // Not { once: true }: a new window's initial about:blank fires DOMContentLoaded
  // first, and the real document's event comes after it.
  const onLoad = ev => {
    const doc = ev.originalTarget;
    if (doc !== win.document || doc.location.href === "about:blank") return;
    win.removeEventListener("DOMContentLoaded", onLoad, true);
    try { injectInto(win); } catch (e) { console.error("[fmk] uc.js", e); }
  };
  win.addEventListener("DOMContentLoaded", onLoad, true);
}

let started = false;
export function startScripts(chromeDir) {
  if (started) return;
  started = true;
  if (!Services.prefs.getBoolPref(PREF_ENABLED, true)) return;
  const js = chromeDir.clone();
  js.append("JS");
  readScripts(js);
  // A script that was removed while off starts on when it comes back.
  const off = disabledList(), left = off.filter(f => scripts.some(s => s.filename === f));
  if (left.length < off.length) Services.prefs.setStringPref(PREF_DISABLED, left.join(","));
  if (!scripts.length) return;
  runBackground();
  Services.obs.addObserver({ observe: win => onWindowOpened(win) }, "domwindowopened");
  // Imported after the first window opened (unusual): catch up on open windows.
  for (const win of Services.wm.getEnumerator(null)) {
    if (win.document.readyState === "loading") onWindowOpened(win);
    else injectInto(win);
  }
}

export function toggleScript(filename) {
  const s = scripts.find(x => x.filename === filename);
  if (!s) return null;
  const list = disabledList();
  Services.prefs.setStringPref(PREF_DISABLED, (s.isEnabled ? [...list, filename] : list.filter(f => f !== filename)).join(","));
  Services.appinfo.invalidateCachesOnRestart();
  return s.info();
}
