/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Lumen boot module, imported once per session by the shared loader.
 * Same lifecycle as VivaldiFox (scope-based teardown, live toggling,
 * per-module failure isolation), trimmed to what Lumen needs.
 *
 * Module contract (modules/<id>/main.sys.mjs, default export, all optional):
 *   start(scope, ctx)        once, when the module turns on (may be async)
 *   window(win, scope, ctx)  for every browser window, existing and future
 * modules/<id>/style.css is loaded as an author sheet into every window.
 */
import { MODULES } from "./modules.sys.mjs";
import { Scope } from "./core/scope.sys.mjs";

export const BASE = "chrome://lumen/content/";
export const PREF = "lumen.";
const MASTER = PREF + "enabled";
const defaults = Services.prefs.getDefaultBranch("");
const state = new Map();

function setDefault(name, type, value) {
  try {
    if (type === "bool") defaults.setBoolPref(name, !!value);
    else if (type === "int") defaults.setIntPref(name, value | 0);
    else defaults.setStringPref(name, String(value));
  } catch (e) { console.error("[lumen] default pref", name, e); }
}

function readOpt(def, key) {
  const o = def.options?.[key];
  if (!o) throw new Error(`${def.id}: unknown option ${key}`);
  const name = `${PREF}${def.id}.${key}`;
  try {
    if (o.type === "bool") return Services.prefs.getBoolPref(name);
    if (o.type === "int") return Services.prefs.getIntPref(name);
    const v = Services.prefs.getStringPref(name);
    // An enum value typed wrongly into about:config falls back to the default.
    return o.type === "enum" && !o.values.includes(v) ? o.default : v;
  } catch {
    return o.default;
  }
}

function loadSheet(win, url) {
  const u = win.windowUtils;
  try { u.loadSheetUsingURIString(url, u.AUTHOR_SHEET); } catch (e) { console.error("[lumen] css", url, e); }
  return () => { try { u.removeSheetUsingURIString(url, u.AUTHOR_SHEET); } catch {} };
}

function makeCtx(st) {
  const def = st.def;
  return {
    id: def.id,
    base: `${BASE}modules/${def.id}/`,
    opt: key => readOpt(def, key),
    isRunning: id => !!state.get(id)?.running,
    log: (...a) => console.log(`[lumen:${def.id}]`, ...a),
    /** Toolbar widget for the lifetime of `scope`. The user may move or remove it. */
    widget(scope, w) {
      const CUI = Services.wm.getMostRecentWindow("navigator:browser").CustomizableUI;
      try { CUI.destroyWidget(w.id); } catch {}
      CUI.createWidget({
        id: w.id,
        type: w.onBuild ? "custom" : w.type || "button",
        onBuild: w.onBuild && (doc => {
          const node = w.onBuild(doc, doc.defaultView);
          node.id = w.id;
          node.classList.add("lumen-widget");
          return node;
        }),
        label: w.label,
        tooltiptext: w.tooltip || w.label,
        defaultArea: w.area === undefined ? CUI.AREA_NAVBAR : w.area,
        removable: true,
        onCreated: node => {
          node.classList.add("lumen-widget");
          try { w.onCreated?.(node, node.ownerDocument.defaultView); } catch (e) { console.error(e); }
        },
        onCommand: w.onCommand && (ev => {
          try { w.onCommand(ev, ev.target.ownerDocument.defaultView); } catch (e) { console.error(`[lumen:${def.id}]`, e); }
        }),
      });
      scope.add(() => { try { CUI.destroyWidget(w.id); } catch {} });
    },
  };
}

function attachWindow(st, win) {
  if (st.wins.has(win) || win.closed) return;
  const scope = st.scope.child();
  st.wins.set(win, scope);
  scope.add(() => st.wins.delete(win));
  scope.listen(win, "unload", () => scope.dispose(), { once: true });
  if (st.def.css) scope.add(loadSheet(win, `${BASE}modules/${st.def.id}/style.css`));
  scope.attr(win.document.documentElement, `lumen-${st.def.id}`, "on");
  if (st.mod?.window) {
    try { st.mod.window(win, scope, st.ctx); } catch (e) { fail(st, e); }
  }
}

function fail(st, e) {
  st.error = String(e?.message || e) + (e?.stack ? "\n" + e.stack.split("\n").slice(0, 4).join("\n") : "");
  console.error(`[lumen:${st.def.id}] FAILED`, e);
  st.running = false;
  st.scope?.dispose();
}

const wanted = def => Services.prefs.getBoolPref(MASTER, true) && Services.prefs.getBoolPref(`${PREF}${def.id}.enabled`, false);
const browserWindows = () => [...Services.wm.getEnumerator("navigator:browser")].filter(w => !w.closed && w.gBrowser && w.gBrowserInit?.delayedStartupFinished);

function startModule(st) {
  if (st.running) return;
  st.error = null;
  st.scope = new Scope();
  st.wins = new Map();
  st.ctx = makeCtx(st);
  st.running = true;
  const scope = st.scope;
  const attachAll = () => {
    st.ready = true;
    for (const win of browserWindows()) {
      if (!st.running || st.scope !== scope) break;
      attachWindow(st, win);
    }
  };
  try {
    for (const [name, value] of Object.entries(st.def.native || {})) scope.nativePref(name, value);
    st.ready = false;
    let pending = null;
    if (st.def.module) {
      st.mod = ChromeUtils.importESModule(`${BASE}modules/${st.def.id}/main.sys.mjs`).default;
      pending = st.mod.start?.(scope, st.ctx);
    }
    if (pending?.then) pending.then(() => { if (st.running && st.scope === scope) attachAll(); }, e => { if (st.scope === scope) fail(st, e); });
    else attachAll();
  } catch (e) {
    fail(st, e);
  }
}

function stopModule(st) {
  if (!st.running) return;
  st.running = false;
  st.scope.dispose();
}

const sync = st => (wanted(st.def) ? startModule(st) : stopModule(st));

function restart(st) {
  if (st.restartPending) return;
  st.restartPending = true;
  Services.tm.dispatchToMainThread(() => {
    st.restartPending = false;
    stopModule(st);
    sync(st);
  });
}

function onWindow(win) {
  loadSheet(win, `${BASE}core/core.css`);
  win.document.documentElement.setAttribute("lumen", "true");
  for (const st of state.values()) if (st.running && st.ready) attachWindow(st, win);
  try {
    const popup = win.document.getElementById("menu_ToolsPopup");
    if (popup && !win.document.getElementById("lumen-menu-options")) {
      const mi = win.document.createXULElement("menuitem");
      mi.id = "lumen-menu-options";
      mi.setAttribute("label", "Lumen Settings");
      mi.addEventListener("command", () => Lumen.openOptions(win));
      popup.appendChild(mi);
    }
  } catch (e) { console.error(e); }
}

export const Lumen = {
  BASE, PREF, MODULES,
  optionsURL: BASE + "options/options.html",
  status() {
    return MODULES.map(def => {
      const st = state.get(def.id);
      return { id: def.id, enabled: Services.prefs.getBoolPref(`${PREF}${def.id}.enabled`, false), running: !!st.running, error: st.error || null };
    });
  },
  opt: (id, key) => readOpt(state.get(id).def, key),
  isRunning: id => !!state.get(id)?.running,
  openOptions(win) {
    win.switchToTabHavingURI(this.optionsURL, true, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  },
};

let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  setDefault(MASTER, "bool", true);
  for (const def of MODULES) {
    setDefault(`${PREF}${def.id}.enabled`, "bool", false);
    for (const [key, o] of Object.entries(def.options || {})) setDefault(`${PREF}${def.id}.${key}`, o.type === "enum" ? "string" : o.type, o.default);
    state.set(def.id, { def, running: false, wins: new Map(), error: null });
  }
  Services.prefs.addObserver(PREF, {
    observe(_s, _t, name) {
      if (name === MASTER) {
        for (const st of state.values()) sync(st);
        return;
      }
      let hit = null;
      for (const st of state.values()) {
        if (name.startsWith(`${PREF}${st.def.id}.`) && (!hit || st.def.id.length > hit.def.id.length)) hit = st;
      }
      if (!hit) return;
      const key = name.slice(PREF.length + hit.def.id.length + 1);
      if (key === "enabled") sync(hit);
      else if (hit.running && hit.def.options?.[key] && !hit.def.options[key].live) restart(hit);
    },
  });
  let started = false;
  const ready = win => {
    if (!started) {
      started = true;
      for (const st of state.values()) {
        try { sync(st); } catch (e) { fail(st, e); }
      }
    }
    try { onWindow(win); } catch (e) { console.error("[lumen]", e); }
  };
  Services.obs.addObserver({ observe: ready }, "browser-delayed-startup-finished");
  // Imported late (another loader, or by hand): windows already exist.
  for (const win of browserWindows()) ready(win);
}

try {
  boot();
} catch (e) {
  console.error("[lumen] boot failed", e);
}
