/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Smart Window in Zen, imported once per session by the shared loader.
 *
 * Zen ships Mozilla's Smart Window unchanged but switched off, and changes the
 * parts of the browser it relies on. This turns it on and puts those back:
 *   - default prefs, and the switcher button Zen hides (style.css)
 *   - New Tab opens the chat page in a Smart Window; Zen's address bar elsewhere
 *   - a new window is Smart or not as asked, not as the window Zen copies it from
 *   - "Use Smart Window by default" works, though Zen always restores a session
 *   - a chat tab moves between synced windows like any other tab
 *   - tab groups can be made without saying where, and ungrouped
 *   - chat pages are transparent, so the space's colours show through
 * Nothing of Mozilla's is copied or patched. Everything is registered on a
 * Scope, so switching the kit off restores Zen.
 */
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { IS_ZEN, browserWindows, loadSheet, setDefaultPref } from "chrome://fmk/content/kit.sys.mjs";
import { Settings } from "chrome://fmk/content/settings.sys.mjs";
import { Health } from "chrome://fmk/content/health.sys.mjs";

const TAG = "zensmartwindow";
const ENABLED = "zensmartwindow.enabled";
const FEATURE = "browser.smartwindow.enabled";
const BASE = "chrome://zensmartwindow/content/";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AIWindow: "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  SessionStore: "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  ZenSessionStore: "resource:///modules/zen/ZenSessionManager.sys.mjs",
});

/** One part of Zen may change without taking the others down. */
function attempt(what, fn) {
  try { fn(); } catch (e) { Health.report(TAG, e, what); }
}

/** Replace a property for the life of the scope. */
function override(scope, obj, name, desc) {
  const old = Object.getOwnPropertyDescriptor(obj, name);
  Object.defineProperty(obj, name, { configurable: true, enumerable: true, ...desc });
  scope.add(() => (old ? Object.defineProperty(obj, name, old) : delete obj[name]));
}

/** New Tab: the chat page instead of Zen's floating address bar. */
function newTab(win, scope) {
  const smart = () => lazy.AIWindow.isAIWindowActiveAndEnabled(win);
  const tabs = win.gZenVerticalTabsManager, spaces = win.gZenWorkspaces;
  if (!("_canReplaceNewTab" in tabs) || typeof spaces.selectEmptyTab !== "function") throw new Error("Zen's new tab code has changed");
  override(scope, tabs, "_canReplaceNewTab", {
    get: () => !smart() && Services.prefs.getBoolPref("zen.urlbar.replace-newtab", true),
  });
  const original = spaces.selectEmptyTab;
  override(scope, spaces, "selectEmptyTab", {
    writable: true,
    value: function (target = null) { return original.call(this, target || (smart() ? lazy.AIWindow.newTabURL : null)); },
  });
}

/**
 * Zen's addTabGroup throws without `insertBefore`; Mozilla's callers leave it out.
 * Ungrouping does nothing, because Zen moved a group's tabs into an inner element.
 */
function tabGroups(win, scope) {
  const group = win.customElements.get("tab-group").prototype;
  const items = Object.getOwnPropertyDescriptor(group, "tabsAndSplitViews").get;
  override(scope, group, "tabsAndSplitViews", {
    get() { return this.localName === "tab-group" && !this.hasAttribute("split-view-group") ? [...this.tabs] : items.call(this); },
  });
  const { gBrowser } = win, original = gBrowser.addTabGroup;
  override(scope, gBrowser, "addTabGroup", {
    writable: true,
    value: (tabs, options = {}) => {
      if (options.insertBefore || !tabs?.length) return original.call(gBrowser, tabs, options);
      // Like Firefox: pinned tabs (in Zen also essentials and folders) are never grouped.
      const free = tabs.filter(tab => !tab.pinned);
      if (!free.length) return null;
      return original.call(gBrowser, free, { ...options, insertBefore: free[0].group ?? free[0] });
    },
  });
}

/** Zen dropped Firefox's code that makes chat pages transparent. */
function transparency(win, scope) {
  if (Services.prefs.getBoolPref("browser.tabs.allow_transparent_browser", false)) return;
  const update = (browser, on = lazy.AIWindow.isAIWindowActiveAndEnabled(win)) => {
    const tab = browser && win.gBrowser.getTabForBrowser(browser);
    if (!tab || tab.hasAttribute("zen-empty-tab") || !browser.currentURI) return;
    if (on && lazy.AIWindow.isAIWindowContentPage(browser.currentURI)) browser.setAttribute("transparent", "true");
    else browser.removeAttribute("transparent");
  };
  const all = on => { for (const tab of win.gBrowser.tabs) if (tab.linkedPanel) update(tab.linkedBrowser, on); };
  const listener = { onLocationChange(browser, progress) { if (progress.isTopLevel) attempt("transparency", () => update(browser)); } };
  win.gBrowser.addTabsProgressListener(listener);
  scope.add(() => win.gBrowser.removeTabsProgressListener(listener));
  // Zen moves pages between windows; the attribute stays behind on the old browser.
  scope.listen(win, "EndSwapDocShells", e => update(e.target), true);
  scope.observe("ai-window-state-changed", subject => { if (subject === win) all(); });
  scope.add(() => all(false));
  all();
}

/**
 * A synced tab exists in every window; one copy holds the page, the others are
 * blank, and Zen swaps them when you switch. It refuses when one runs in the
 * browser process (chat pages do) and the other in a web process (blank pages
 * do), so give the blank copies the process type of the page first. Zen queues
 * its swaps, so they run after these listeners.
 */
function sharedTabs(win, scope) {
  const copiesOf = tab => browserWindows().flatMap(w => w.gBrowser.tabs.filter(t => t.id === tab.id && t.linkedPanel && !t.closing));
  // Zen's own flag can be on a blank copy, if it refused the swap.
  const blank = tab => ["about:blank", undefined].includes(tab.linkedBrowser.browsingContext?.currentWindowGlobal?.documentURI?.spec);
  const renew = ({ documentGlobal: { document, gBrowser }, linkedBrowser: browser }, page) => {
    if (document.activeElement === browser) browser.blur(); // or Firefox focuses it again, and its window with it
    gBrowser.updateBrowserRemoteness(browser, { newFrameloader: true, remoteType: page.linkedBrowser.remoteType });
  };
  const align = tab => {
    if (!tab?.id || tab.hasAttribute("zen-empty-tab")) return;
    const copies = copiesOf(tab), pages = copies.filter(t => !blank(t)), page = pages.find(t => t._zenContentsVisible) ?? pages[0];
    if (!page) return;
    for (const copy of copies) if (blank(copy) && copy.linkedBrowser.isRemoteBrowser !== page.linkedBrowser.isRemoteBrowser) renew(copy, page);
  };
  // Zen loads about:blank in the copy a swap emptied, which moves it to a web
  // process a moment later, maybe during the next swap. Give it a new blank
  // browser instead.
  const emptied = tab => {
    const page = tab && !tab._zenContentsVisible && copiesOf(tab).find(t => t._zenContentsVisible);
    if (!page || page.linkedBrowser.isRemoteBrowser) return;
    const { frameLoader } = tab.linkedBrowser;
    Services.tm.dispatchToMainThread(() => {
      if (!win.closed && !tab.closing && tab.linkedBrowser?.frameLoader === frameLoader) attempt("shared tabs", () => renew(tab, page));
    });
  };
  scope.listen(win, "TabSelect", e => { align(e.target); align(e.detail.previousTab); }, true);
  scope.listen(win, "focus", e => { if (e.target === win || e.target === win.document) align(win.gBrowser.selectedTab); }, true);
  scope.listen(win, "EndSwapDocShells", e => attempt("shared tabs", () => emptied(win.gBrowser.getTabForBrowser(e.target))), true);
  // Also when a blank copy or its page changes process later, so closing a window can hand its chat over.
  const listener = { onLocationChange(browser, progress) { if (progress.isTopLevel) attempt("shared tabs", () => align(win.gBrowser.getTabForBrowser(browser))); } };
  win.gBrowser.addTabsProgressListener(listener);
  scope.add(() => win.gBrowser.removeTabsProgressListener(listener));
}

/**
 * Zen fills a new window with a copy of another window's session data, which
 * includes whether that one is Smart. Keep what this window was opened as.
 */
function newWindows(scope) {
  const store = lazy.ZenSessionStore, original = store.restoreNewWindow;
  if (typeof original !== "function") throw new Error("Zen's session code has changed");
  override(scope, store, "restoreNewWindow", {
    writable: true,
    value: (win, sessionStore, fromClosedWindow = false, ...rest) => {
      const smart = lazy.AIWindow.isAIWindowActive(win);
      const proxy = fromClosedWindow ? sessionStore : new Proxy(sessionStore, {
        get(target, key) {
          const value = target[key];
          if (key === "initializeWindow") {
            return (w, state) => {
              for (const data of state?.windows || []) data.isAIWindow = smart;
              return value.call(target, w, state);
            };
          }
          return typeof value === "function" ? value.bind(target) : value;
        },
        set(target, key, value) { target[key] = value; return true; },
      });
      return original.call(store, win, proxy, fromClosedWindow, ...rest);
    },
  });
}

/** Mozilla skips its "Use Smart Window by default" on a restore, and to Zen every start is one. */
async function openByDefault() {
  await lazy.SessionStore.promiseAllWindowsRestored;
  if (!session || !lazy.AIWindow.shouldOpenAsSmartWindow() || browserWindows().some(win => lazy.AIWindow.isAIWindowActive(win))) return;
  const win = lazy.BrowserWindowTracker.getTopWindow({ private: false, allowPopups: false });
  if (win) await lazy.AIWindow.launchWindow(win.gBrowser.selectedBrowser, false, "startup");
}

let session = null;

function attach(win) {
  const { scope, windows } = session;
  if (windows.has(win) || win.closed) return;
  windows.add(win);
  const own = scope.child();
  own.listen(win, "unload", () => own.dispose(), { once: true });
  own.add(() => windows.delete(win));
  own.add(loadSheet(win, BASE + "style.css", TAG));
  attempt("new tab", () => newTab(win, own));
  attempt("tab groups", () => tabGroups(win, own));
  attempt("shared tabs", () => sharedTabs(win, own));
  attempt("transparency", () => transparency(win, own));
}

function start() {
  const scope = new Scope(TAG);
  session = { scope, windows: new Set() };
  // Mozilla's launch code also stores this one as a user value.
  scope.add(() => Services.prefs.clearUserPref(FEATURE));
  scope.nativePref(FEATURE, true);
  scope.nativePref("browser.ml.enable", true); // on-device models, for tab grouping
  scope.nativePref("browser.preferences.aiControls", true); // the AI controls page in Settings
  attempt("new windows", () => newWindows(scope));
  scope.observe("browser-delayed-startup-finished", win => attach(win));
  for (const win of browserWindows()) attach(win);
}

function stop() {
  for (const win of browserWindows()) attempt("switch back", () => lazy.AIWindow.toggleAIWindow(win, false));
  session.scope.dispose();
  session = null;
}

function sync() {
  const on = Services.prefs.getBoolPref(ENABLED, true);
  if (on && !session) start();
  else if (!on && session) stop();
}

if (IS_ZEN) {
  setDefaultPref(ENABLED, "bool", true);
  Services.prefs.addObserver(ENABLED, { observe: () => attempt("switch", sync) });
  attempt("start", sync);
  openByDefault().catch(e => Health.report(TAG, e, "Smart Window by default"));
  attempt("settings", () => Settings.register({
    id: TAG, title: "Smart Window for Zen", icon: BASE + "icon.svg",
    groups: () => [{ id: "master", items: [{
      type: "bool", toggle: true, default: true, pref: ENABLED, label: "Use Smart Window in Zen",
      description: "Smart Window’s own settings are under AI controls. Switching this off keeps your chats and memories.",
    }] }],
  }));
}

export const ZenSmartWindow = { get running() { return !!session; } };
