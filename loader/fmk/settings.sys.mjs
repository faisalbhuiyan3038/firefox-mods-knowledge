/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Kit panes inside Firefox Settings: chrome://fmk/content/settings.sys.mjs
 *
 * Each kit registers one pane. It becomes a sidebar entry in about:preferences,
 * built from Firefox's own pane registry and controls, so styling, dark mode,
 * keyboard use and the Settings search work as they do for Firefox's panes.
 *
 * This file and settings/ are the only code that knows Firefox's Settings page.
 * If the page changes and a pane can't be added, open() uses the kit's own
 * options page (`fallbackURL`) instead.
 */
import { Health } from "chrome://fmk/content/health.sys.mjs";
import { buildGroups } from "chrome://fmk/content/settings/controls.sys.mjs";

const PAGE = /^about:(preferences|settings)([?#]|$)/;
const panes = new Map();
/** Panes that could not be added this session. */
const broken = new Set();
let watching = false;

const internalName = id => "pane" + id[0].toUpperCase() + id.slice(1);

function addPane(win, pane, place) {
  const doc = win.document;
  const groupIds = buildGroups(win, pane);
  win.SettingPaneManager.registerPane(pane.id, { l10nId: "", iconSrc: pane.icon, groupIds });
  const name = internalName(pane.id);
  const el = [...doc.querySelectorAll("setting-pane")].find(e => e.name === name);
  // Firefox takes a pane's title only as a Fluent id; a kit has a plain string.
  const init = el.init;
  el.init = function () {
    init.call(this);
    const header = this.pageHeaderEl;
    header.removeAttribute("data-l10n-id");
    header.setAttribute("heading", pane.title);
  };
  const button = doc.createElement("moz-page-nav-button");
  button.id = `category-fmk-${pane.id}`;
  button.setAttribute("view", name);
  button.setAttribute("iconsrc", pane.icon);
  button.textContent = pane.title;
  place(button);
}

function addPanes(win) {
  const doc = win.document;
  const failed = (pane, e) => {
    Health.report(pane.id, e, "settings pane");
    broken.add(pane.id);
    // This page was opened for that pane: show the kit's own page instead.
    if (pane.fallbackURL && win.location.hash === `#${pane.id}`) win.location.replace(pane.fallbackURL);
  };
  const nav = doc.getElementById("categories");
  let last = nav?.querySelector("#category-more-from-mozilla") || nav?.querySelector("moz-page-nav-button:not([slot], .hidden-category):last-of-type");
  const place = node => { last.after(node); last = node; };
  let separated = false;
  for (const pane of [...panes.values()].sort((a, b) => a.title.localeCompare(b.title))) {
    try {
      if (!last || !win.SettingPaneManager?.registerPane || !win.SettingGroupManager?.registerGroup || !win.Preferences?.addSetting) {
        throw new Error("Firefox's Settings page has no pane registry");
      }
      addPane(win, pane, button => {
        if (!separated) {
          const hr = doc.createElement("hr");
          hr.className = "nav-separator";
          hr.setAttribute("role", "presentation");
          place(hr);
          separated = true;
        }
        place(button);
      });
      broken.delete(pane.id);
    } catch (e) { failed(pane, e); }
  }
}

function watch() {
  if (watching) return;
  watching = true;
  Services.obs.addObserver({
    observe(doc) {
      if (!PAGE.test(doc?.documentURI || "") || !doc.nodePrincipal?.isSystemPrincipal) return;
      const win = doc.defaultView;
      // Capturing on the window: Firefox's scripts have run, but its own (document)
      // listener, which opens the pane named in the address, has not.
      win?.addEventListener("DOMContentLoaded", () => {
        try { addPanes(win); } catch (e) { Health.report("fmk", e, "settings panes"); }
      }, { once: true, capture: true });
    },
  }, "document-element-inserted");
}

/** "Restore defaults" for a pane's Reset group: clears these prefs, after asking. */
export const resetItem = (title, names, description) => ({
  action: "reset-options", label: "Restore default options", description, button: "Restore…",
  confirm: { title: `Restore the default options of ${title}?`, text: "Your own choices on this page will be lost." },
  run: () => { for (const name of names) Services.prefs.clearUserPref(name); },
});

export const Settings = {
  /**
   * @param {object} pane
   * @param {string} pane.id            lower-case letters and digits; about:preferences#<id>
   * @param {string} pane.title
   * @param {string} [pane.icon]        chrome:// SVG using context-fill
   * @param {string} [pane.fallbackURL] the kit's own options page
   * @param {Function} pane.groups      () => groups, see settings/controls.sys.mjs
   * @param {string} [pane.prefRoot]    commands may change when a pref under it does
   * @param {Function} [pane.comboOf]   (keydown event) => the kit's name for that shortcut
   * @param {Function} [pane.normalizeCombo] (typed shortcut) => the same name
   * @param {Function} [pane.commands]  (browser window) => [{ id, label }]
   * @param {object} [pane.forms]       extra list forms by name, see settings/forms.sys.mjs
   */
  register(pane) {
    if (!/^[a-z0-9]+$/.test(pane.id)) throw new Error(`Bad settings pane id "${pane.id}"`);
    panes.set(pane.id, { icon: "chrome://mozapps/skin/extensions/extension.svg", ...pane });
    watch();
  },

  open(win, id) {
    const pane = panes.get(id);
    if (broken.has(id) && pane?.fallbackURL) {
      win.switchToTabHavingURI(pane.fallbackURL, true, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    } else {
      win.openPreferences(internalName(id));
    }
  },
};
