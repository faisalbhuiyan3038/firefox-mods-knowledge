/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Shared feature runtime for kits: chrome://fmk/content/kit.sys.mjs
 *
 * A kit declares a list of features and gets, for free:
 *   - default prefs on the default branch (nothing written to prefs.js):
 *     <prefRoot>enabled (master switch), <prefRoot><id>.enabled (default off),
 *     <prefRoot><id>.<option> for each declared option
 *   - live start/stop when a feature's pref or the master switch changes
 *   - failure isolation: a feature that throws is rolled back and marked failed;
 *     it never takes another feature (or the browser) down with it
 *   - per-window attach for every browser window, existing and future
 *   - a pane in Firefox Settings built from the definitions below (settings.sys.mjs)
 *   - a "<menuLabel>" item in the Tools menu that opens it
 *
 * Feature definition (one entry of `defs`):
 *   id       pref root and folder name: <base><dir>/<id>/
 *   module   <dir>/<id>/main.sys.mjs exists
 *   css      <dir>/<id>/style.css exists (author sheet in every browser window)
 *   native   Firefox prefs overridden on the default branch while the feature runs
 *   options  { key: { type: bool|int|string|enum|json, default, values?, live? } }
 *            `live: true` means the feature reads the option on demand, so
 *            changing it doesn't restart the feature.
 *            For the Settings pane an option also takes label, description, form,
 *            valueLabels, min, max, unit... (settings/controls.sys.mjs), plus
 *              when: { key: value | [values] }  shown only while another option has that value
 *              internal: true                   never shown (the feature manages it)
 *
 * In Zen Browser (a Firefox fork; Firefox ignores all of this):
 *   zen        reason the feature can't be used there: it never starts, and Settings
 *              shows its switch disabled with this text
 *   zenNative  like native, for Zen's own prefs
 *   options    { key: { zen: { value } } } fixes the option to that value and hides it
 *
 * Feature module (default export, every member optional):
 *   start(scope, ctx)        once, when the feature turns on (may be async)
 *   window(win, scope, ctx)  for every browser window, existing and future
 * Teardown is implicit: register everything on `scope` (see scope.sys.mjs).
 */
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { Health } from "chrome://fmk/content/health.sys.mjs";
import { setDefaultPref, readPref, writePref } from "chrome://fmk/content/prefs.sys.mjs";
import { Settings, resetItem } from "chrome://fmk/content/settings.sys.mjs";

export { setDefaultPref };

export const IS_ZEN = AppConstants.MOZ_APP_NAME === "zen";
const blockedReason = def => (IS_ZEN && def.zen) || null;

export function loadSheet(win, url, tag = "fmk") {
  const u = win.windowUtils;
  try { u.loadSheetUsingURIString(url, u.AUTHOR_SHEET); } catch (e) { Health.report(tag, e, "css " + url); }
  return () => { try { u.removeSheetUsingURIString(url, u.AUTHOR_SHEET); } catch {} };
}

/** Browser windows that finished delayed startup (gBrowser, CustomizableUI usable). */
export function browserWindows() {
  return [...Services.wm.getEnumerator("navigator:browser")].filter(w => !w.closed && w.gBrowser && w.gBrowserInit?.delayedStartupFinished);
}

/**
 * @param {object} kit
 * @param {string} kit.tag          log prefix and root attribute, e.g. "vivaldifox"
 * @param {string} kit.prefRoot     e.g. "vivaldifox."
 * @param {string} kit.base         e.g. "chrome://vivaldifox/content/"
 * @param {string} kit.dir          feature folder under base, e.g. "features"
 * @param {object[]} kit.defs       feature definitions (see above)
 * @param {string} [kit.title]      name in Firefox Settings (default: tag)
 * @param {string} [kit.icon]       icon there: a chrome:// SVG using context-fill
 * @param {object[]} [kit.extraGroups]  more groups for the Settings pane (settings/controls.sys.mjs)
 * @param {object} [kit.forms]      list forms used by the options (settings/forms.sys.mjs)
 * @param {Function} [kit.commands] (win) => [{ id, label }] for options that pick a command
 * @param {Function} [kit.comboOf]  (keydown event) => shortcut name, for options that are shortcuts
 * @param {Function} [kit.normalizeCombo] (typed shortcut) => shortcut name
 * @param {string} [kit.menuLabel]  Tools menu item label ("" = no item)
 * @param {string} [kit.menuId]
 * @param {string} [kit.optionsURL] page to use when Firefox Settings can't show the pane (default: <base>options/options.html)
 * @param {string} [kit.widgetClass] class on the kit's toolbar widgets (default <tag>-widget)
 * @param {string[]} [kit.sheets]   kit-wide sheets (relative to base) for every window
 * @param {Function} [kit.extraCtx]      (st) => extra ctx members for a feature
 * @param {Function} [kit.customizableUI] () => CustomizableUI (default: a browser window's)
 * @param {Function} [kit.onAttach]      (st, win, scope) before a feature attaches to a window
 * @param {Function} [kit.onWindow]      (win) for every new browser window, before features attach
 * @param {Function} [kit.onFirstWindow] (win) once, before any feature starts
 */
export function createKit(kit) {
  const { tag, prefRoot: PREF, base: BASE, dir, defs } = kit;
  const MASTER = PREF + "enabled";
  /** The kit's own page: used when Firefox Settings can't show the pane. */
  const optionsURL = kit.optionsURL || BASE + "options/options.html";
  const title = kit.title || tag;
  const paneId = tag.toLowerCase().replace(/[^a-z0-9]/g, "");
  /** id -> { def, scope, wins: Map<win, Scope>, error, running, ready, mod, ctx } */
  const state = new Map();
  const widgetClass = kit.widgetClass || `${tag}-widget`;
  const cui = kit.customizableUI || (() => Services.wm.getMostRecentWindow("navigator:browser").CustomizableUI);

  function readOpt(def, key) {
    const o = def.options?.[key];
    if (!o) throw new Error(`${def.id}: unknown option ${key}`);
    return IS_ZEN && o.zen ? o.zen.value : readPref(`${PREF}${def.id}.${key}`, o);
  }

  function writeOpt(def, key, value) {
    writePref(`${PREF}${def.id}.${key}`, def.options[key], value);
  }

  function makeCtx(st) {
    const def = st.def;
    const ftag = `${tag}:${def.id}`;
    return {
      id: def.id,
      base: `${BASE}${dir}/${def.id}/`,
      opt: key => readOpt(def, key),
      setOpt: (key, v) => writeOpt(def, key, v),
      Scope,
      /** True if another feature is currently running (for *optional* bridges only). */
      isRunning: id => !!state.get(id)?.running,
      log: (...a) => console.log(`[${ftag}]`, ...a),

      /**
       * Toolbar widget for the lifetime of `scope`. `area` is only the
       * first-time placement; afterwards Firefox remembers the user's
       * customization, including removal.
       */
      widget(scope, w) {
        const CUI = cui();
        const id = w.id;
        try { CUI.destroyWidget(id); } catch {}
        CUI.createWidget({
          id,
          type: w.onBuild ? "custom" : w.type || "button",
          label: w.label,
          tooltiptext: w.tooltip || w.label,
          defaultArea: w.area === undefined ? CUI.AREA_NAVBAR : w.area,
          removable: true,
          overflows: w.overflows ?? true,
          onCreated: node => {
            node.classList.add(widgetClass);
            if (w.icon) node.style.listStyleImage = `url("${w.icon}")`;
            try { w.onCreated?.(node, node.ownerDocument.defaultView); } catch (e) { Health.report(ftag, e); }
          },
          onBuild: w.onBuild && (doc => {
            const node = w.onBuild(doc, doc.defaultView);
            node.id = id;
            node.classList.add(widgetClass);
            return node;
          }),
          onCommand: w.onCommand && (ev => {
            try { w.onCommand(ev, ev.target.ownerDocument.defaultView); } catch (e) { Health.report(ftag, e); }
          }),
        });
        // A widget remembered in an area that no longer exists (e.g. a status
        // bar that was switched off) would be invisible; bring it back.
        try {
          const place = CUI.getPlacementOfWidget(id);
          if (place && !CUI.areas.includes(place.area)) CUI.addWidgetToArea(id, CUI.AREA_NAVBAR);
        } catch {}
        scope.add(() => { try { CUI.destroyWidget(id); } catch {} });
        return id;
      },
      ...kit.extraCtx?.(st),
    };
  }

  function fail(st, e) {
    st.error = String(e?.message || e) + (e?.stack ? "\n" + e.stack.split("\n").slice(0, 4).join("\n") : "");
    console.error(`[${tag}:${st.def.id}] FAILED`, e);
    // Roll back whatever part of the feature did start.
    st.running = false;
    st.scope?.dispose();
  }

  function attachWindow(st, win) {
    if (st.wins.has(win) || win.closed) return;
    const scope = st.scope.child();
    st.wins.set(win, scope);
    scope.add(() => st.wins.delete(win));
    scope.listen(win, "unload", () => scope.dispose(), { once: true });
    try { kit.onAttach?.(st, win, scope); } catch (e) { Health.report(tag, e); }
    if (st.def.css) scope.add(loadSheet(win, `${BASE}${dir}/${st.def.id}/style.css`, tag));
    if (st.mod?.window) {
      try { st.mod.window(win, scope, st.ctx); } catch (e) { fail(st, e); }
    }
  }

  const wanted = def => !blockedReason(def) && Services.prefs.getBoolPref(MASTER, true) && Services.prefs.getBoolPref(`${PREF}${def.id}.enabled`, false);

  function start(st) {
    if (st.running) return;
    st.error = null;
    st.scope = new Scope(`${tag}:${st.def.id}`);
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
      const native = { ...st.def.native, ...(IS_ZEN && st.def.zenNative) };
      for (const [name, value] of Object.entries(native)) scope.nativePref(name, value);
      st.ready = false;
      let pending = null;
      if (st.def.module) {
        st.mod = ChromeUtils.importESModule(`${BASE}${dir}/${st.def.id}/main.sys.mjs`).default;
        pending = st.mod.start?.(scope, st.ctx);
      }
      // start() may be async (e.g. it loads stored data); windows attach afterwards.
      if (typeof pending?.then === "function") {
        pending.then(() => { if (st.running && st.scope === scope) attachAll(); }, e => { if (st.scope === scope) fail(st, e); });
      } else {
        attachAll();
      }
    } catch (e) {
      fail(st, e);
    }
  }

  function stop(st) {
    if (!st.running) return;
    st.running = false;
    st.scope.dispose();
  }

  const sync = st => (wanted(st.def) ? start(st) : stop(st));

  /** Restart a running feature (one of its non-live options changed). */
  function restart(st) {
    if (st.restartPending) return;
    st.restartPending = true;
    Services.tm.dispatchToMainThread(() => {
      st.restartPending = false;
      stop(st);
      sync(st);
    });
  }

  const api = {
    BASE, PREF, optionsURL,
    status() {
      return defs.map(def => {
        const st = state.get(def.id);
        return { id: def.id, enabled: Services.prefs.getBoolPref(`${PREF}${def.id}.enabled`, false), running: !!st.running, error: st.error || null, blocked: blockedReason(def) };
      });
    },
    opt: (id, key) => readOpt(state.get(id).def, key),
    setOpt: (id, key, v) => writeOpt(state.get(id).def, key, v),
    isRunning: id => !!state.get(id)?.running,
    openOptions(win) {
      Settings.open(win, paneId);
    },
  };

  /** The kit's Settings pane: a master switch, one group per category, extras, reset. */
  function settingsGroups() {
    const kitOff = () => !Services.prefs.getBoolPref(MASTER, true);
    const shown = [];
    const optionItem = (def, key, o) => {
      const enabled = `${PREF}${def.id}.enabled`;
      const conditions = Object.entries(o.when || {});
      const pref = `${PREF}${def.id}.${key}`;
      shown.push(pref);
      return {
        ...o, pref, label: o.label || key,
        watch: [enabled, ...conditions.map(([k]) => `${PREF}${def.id}.${k}`)],
        visible: () => Services.prefs.getBoolPref(enabled, false) && conditions.every(([k, v]) => [v].flat().includes(readOpt(def, k))),
      };
    };
    const categories = new Map();
    for (const def of defs) {
      const blocked = blockedReason(def);
      const cat = def.cat || "Features";
      if (!categories.has(cat)) categories.set(cat, { id: `cat-${categories.size}`, label: cat, items: [] });
      categories.get(cat).items.push({
        type: "bool", toggle: true, default: false, pref: `${PREF}${def.id}.enabled`,
        label: def.title || def.id, description: blocked ? `Not available in Zen: ${blocked}` : def.desc,
        watch: [MASTER], disabled: () => !!blocked || kitOff(),
        error: () => state.get(def.id).error && `This feature was switched off for this session after an error: ${state.get(def.id).error.split("\n")[0]}`,
        items: Object.entries(def.options || {}).filter(([, o]) => !blocked && !o.internal && !(IS_ZEN && o.zen)).map(([key, o]) => optionItem(def, key, o)),
      });
    }
    const extra = kit.extraGroups || [];
    for (const g of extra) shown.push(...g.items.map(i => i.pref).filter(Boolean));
    return [
      { id: "master", items: [{ type: "bool", toggle: true, default: true, pref: MASTER, label: `Use ${title}`, description: "Changes apply right away." }] },
      ...categories.values(),
      ...extra,
      {
        id: "reset", label: "Reset", items: [
          {
            action: "all-off", label: "Turn off every feature", description: "Your options are kept for when you turn a feature back on.", button: "Turn off…",
            confirm: { title: `Turn off every ${title} feature?`, text: "You can turn them back on one by one." },
            run: () => { for (const def of defs) Services.prefs.clearUserPref(`${PREF}${def.id}.enabled`); },
          },
          resetItem(title, shown, "Features that are on stay on."),
        ],
      },
    ];
  }

  function addToolsMenuItem(win) {
    const doc = win.document;
    const popup = doc.getElementById("menu_ToolsPopup");
    const id = kit.menuId || `${tag}-menu-options`;
    if (!popup || doc.getElementById(id)) return;
    const mi = doc.createXULElement("menuitem");
    mi.id = id;
    mi.setAttribute("label", kit.menuLabel);
    mi.addEventListener("command", () => api.openOptions(win));
    popup.appendChild(mi);
  }

  function onWindow(win) {
    for (const sheet of kit.sheets || []) loadSheet(win, BASE + sheet, tag);
    win.document.documentElement.setAttribute(tag, "true");
    try { kit.onWindow?.(win); } catch (e) { Health.report(tag, e); }
    for (const st of state.values()) if (st.running && st.ready) attachWindow(st, win);
    if (kit.menuLabel) {
      try { addToolsMenuItem(win); } catch (e) { Health.report(tag, e); }
    }
  }

  setDefaultPref(MASTER, "bool", true);
  for (const def of defs) {
    setDefaultPref(`${PREF}${def.id}.enabled`, "bool", false);
    for (const [key, o] of Object.entries(def.options || {})) setDefaultPref(`${PREF}${def.id}.${key}`, o.type === "enum" ? "string" : o.type, o.default);
    state.set(def.id, { def, running: false, wins: new Map(), error: null });
  }

  Services.prefs.addObserver(PREF, {
    observe(_s, _t, name) {
      if (name === MASTER) {
        for (const st of state.values()) sync(st);
        return;
      }
      // Longest-id match, because ids may be prefixes of one another.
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

  // Features start once the first window is ready: they may need gBrowser,
  // CustomizableUI etc., which are not usable before that.
  let started = false;
  const ready = win => {
    if (!started) {
      started = true;
      try { kit.onFirstWindow?.(win); } catch (e) { Health.report(tag, e); }
      for (const st of state.values()) {
        try { sync(st); } catch (e) { fail(st, e); }
      }
    }
    try { onWindow(win); } catch (e) { Health.report(tag, e); }
  };
  Health.kits.set(tag, api);
  Settings.register({
    id: paneId, title, icon: kit.icon, prefRoot: PREF, groups: settingsGroups, fallbackURL: optionsURL,
    forms: kit.forms, commands: kit.commands, comboOf: kit.comboOf, normalizeCombo: kit.normalizeCombo,
  });
  Services.obs.addObserver({ observe: ready }, "browser-delayed-startup-finished");
  // Imported late (by hand, or after the first window): windows already exist.
  for (const win of browserWindows()) ready(win);

  return api;
}
