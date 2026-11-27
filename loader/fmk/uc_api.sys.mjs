/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. API shape follows MrOtherGuy/fx-autoconfig (MPL-2.0). */

/**
 * UC_API subset: chrome://userchromejs/content/uc_api.sys.mjs (when real
 * fx-autoconfig isn't installed) and chrome://fmk/content/uc_api.sys.mjs.
 * Window scripts also get it as the global `UC_API`.
 *
 * Provided: Windows, Prefs, Runtime, Scripts (the parts below).
 * Not provided: Hotkeys, Notifications, SharedStorage, Utils, FileSystem,
 * Experimental. A script that needs those still works with real fx-autoconfig:
 * put its `utils` folder in <profile>/chrome and this loader steps aside.
 */
// No static imports of the loader's own modules: a .uc.mjs script that imports
// this file loads it into its window's module map, and a static import from
// there would start a second copy of the loader. ChromeUtils.importESModule
// always returns the one shared instance.
const loader = () => ChromeUtils.importESModule("chrome://fmk/content/scripts.sys.mjs");
const version = () => ChromeUtils.importESModule("chrome://fmk/content/boot.sys.mjs").Loader.version;

const MAIN = "navigator:browser";

export const Windows = {
  getLastFocused: (windowType = MAIN) => Services.wm.getMostRecentWindow(windowType),
  getAll: (onlyBrowsers = true) => [...Services.wm.getEnumerator(onlyBrowsers ? MAIN : null)],
  forEach(fn, onlyBrowsers = true) {
    for (const w of Windows.getAll(onlyBrowsers)) fn(w.document, w);
  },
  isBrowserWindow: win => win.document.documentElement.getAttribute("windowtype") === MAIN,
  /** fn(window) for every chrome window opened from now on, at DOMContentLoaded. */
  onCreated(fn) {
    Services.obs.addObserver({
      observe: win => {
        const onLoad = ev => {
          if (ev.originalTarget !== win.document || win.document.location.href === "about:blank") return;
          win.removeEventListener("DOMContentLoaded", onLoad, true);
          try { fn(win); } catch (e) { console.error(e); }
        };
        win.addEventListener("DOMContentLoaded", onLoad, true);
      },
    }, "domwindowopened");
  },
  /** Resolves once a browser window finished delayed startup (other windows: load). */
  waitWindowLoading(win) {
    if (!win?.isChromeWindow) return Promise.reject(new Error("reference is not a window"));
    if (!Windows.isBrowserWindow(win)) {
      return win.document.readyState === "complete" ? Promise.resolve(win) : new Promise(r => win.addEventListener("load", () => r(win), { once: true }));
    }
    if (win.gBrowserInit?.delayedStartupFinished) return Promise.resolve(win);
    return new Promise(resolve => {
      const obs = subject => {
        if (subject !== win) return;
        Services.obs.removeObserver(obs, "browser-delayed-startup-finished");
        resolve(win);
      };
      Services.obs.addObserver(obs, "browser-delayed-startup-finished");
    });
  },
};

const { PREF_STRING, PREF_INT, PREF_BOOL } = Ci.nsIPrefBranch;
const typeOf = v => (typeof v === "string" ? PREF_STRING : typeof v === "number" ? PREF_INT : typeof v === "boolean" ? PREF_BOOL : 0);

function readPref(name, type) {
  if (type === PREF_STRING) return Services.prefs.getStringPref(name);
  if (type === PREF_INT) return Services.prefs.getIntPref(name);
  if (type === PREF_BOOL) return Services.prefs.getBoolPref(name);
  return null;
}

function writePref(name, value) {
  const t = typeOf(value);
  if (t === PREF_STRING) Services.prefs.setStringPref(name, value);
  else if (t === PREF_INT) Services.prefs.setIntPref(name, value);
  else if (t === PREF_BOOL) Services.prefs.setBoolPref(name, value);
  else throw new Error(`Unsupported pref value for ${name}: ${value}`);
}

/** One pref, as fx-autoconfig's Pref object. */
class Pref {
  #callbacks = new Set();
  constructor(name) {
    this.name = name;
  }
  get #type() { return Services.prefs.getPrefType(this.name); }
  exists() { return this.#type !== 0; }
  get type() {
    return { [PREF_STRING]: "string", [PREF_INT]: "number", [PREF_BOOL]: "boolean" }[this.#type] || "invalid";
  }
  get value() {
    try { return readPref(this.name, this.#type); } catch { return null; }
  }
  set value(v) { this.setTo(v); }
  setTo(v) {
    const t = this.#type;
    if (t && t !== typeOf(v)) throw new Error("Can't set pref to a different type");
    writePref(this.name, v);
  }
  defaultTo(v) {
    if (this.exists()) return false;
    writePref(this.name, v);
    return true;
  }
  orFallback(v) { return this.exists() ? this.value : v; }
  hasUserValue() { return Services.prefs.prefHasUserValue(this.name); }
  reset() { Services.prefs.clearUserPref(this.name); }
  observe() {
    for (const cb of this.#callbacks) {
      try { cb(this); } catch (e) { console.error(e); }
    }
  }
  addListener(cb) {
    if (!this.#callbacks.size) Services.prefs.addObserver(this.name, this);
    this.#callbacks.add(cb);
    return this;
  }
  removeListener(cb) {
    this.#callbacks.delete(cb);
    if (!this.#callbacks.size) Services.prefs.removeObserver(this.name, this);
  }
  forget() {
    if (this.#callbacks.size) Services.prefs.removeObserver(this.name, this);
    this.#callbacks.clear();
  }
}

export const Prefs = {
  get: name => new Pref(name),
  set: (name, value) => new Pref(name).setTo(value),
  setIfUnset: (name, value) => new Pref(name).defaultTo(value),
  /** fn(pref, name) for name and every pref under it. Returns a handle for removeListener. */
  addListener(name, fn) {
    const observer = (_s, _t, changed) => fn(new Pref(changed), changed);
    Services.prefs.addObserver(name, observer);
    return { pref: name, observer };
  },
  removeListener: handle => Services.prefs.removeObserver(handle.pref, handle.observer),
};

export const Runtime = {
  appVariant: "Firefox",
  brandName: Services.appinfo.name,
  config: null,
  get loaderVersion() { return version(); },
  get loaderInfo() { return { name: "fmk", version: version() }; },
  /** Resolves once the startup windows are restored. */
  startupFinished() {
    if (Services.startup.getStartupInfo().sessionRestored) return Promise.resolve();
    return new Promise(resolve => {
      Services.obs.addObserver(function obs() {
        Services.obs.removeObserver(obs, "sessionstore-windows-restored");
        resolve();
      }, "sessionstore-windows-restored");
    });
  },
  restart(clearCache) {
    if (clearCache) Services.appinfo.invalidateCachesOnRestart();
    const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(Ci.nsISupportsPRBool);
    Services.obs.notifyObservers(cancel, "quit-application-requested", "restart");
    if (cancel.data) return false;
    Services.startup.quit(Services.startup.eAttemptQuit | Services.startup.eRestart);
    return true;
  },
};

export const Scripts = {
  /** No argument: every script. A file name: that script or null. A function: the ones it accepts. */
  getScriptData(filter) {
    const { scripts } = loader();
    if (typeof filter === "string") return scripts.find(s => s.filename === filter)?.info() ?? null;
    const all = scripts.map(s => s.info());
    return typeof filter === "function" ? all.filter(filter) : all;
  },
  /** Enable or disable a script by file name; takes effect after a restart. */
  toggleScript: filename => loader().toggleScript(filename),
};

export const UC_API = { Windows, Prefs, Runtime, Scripts };
export default UC_API;
