/* MPL-2.0. Workspace themes (ported from the Vivaldi mod workspace-themes,
 * Edge-style): each workspace can have its own Firefox theme. Switch workspace
 * and the theme follows; workspaces without one show your normal theme.
 *
 * - Pick it from the workspace button's menu: "Theme for This Workspace".
 * - Firefox themes are browser-wide, so the focused window's workspace decides.
 * - While a workspace theme is showing, `base` remembers your own theme (saved,
 *   so a crash can't strand you on a workspace theme). Going to a workspace
 *   without a theme, or turning the feature off, puts it back.
 * - look.themeSchedule stays out of the way while a workspace theme holds
 *   (holding()), and re-applies its pick when it is released.
 * Data: <profile>/vivaldifox-data/workspace-themes.json { map: { wsId: addonId }, base }.
 * Listens to tabs.workspaces' VfxWorkspaceSwitch; without it nothing happens.
 */
import { h } from "../../core/ui.sys.mjs";
import { Fx } from "../../core/fx.sys.mjs";
import { Store } from "../../core/store.sys.mjs";

const DOC = "workspace-themes";
const DEFAULT_THEME = "default-theme@mozilla.org";
export const RELEASED_TOPIC = "vivaldifox-workspace-theme-released";

let data = { map: {}, base: null };
let running = false;

/** True while a workspace theme is showing instead of the user's own. */
export const holding = () => running && data.base != null;

// Theme changes run one after another, never interleaved.
let queue = Promise.resolve();
const enqueue = fn => (queue = queue.then(fn).catch(e => console.error("[vivaldifox:tabs.workspaceThemes]", e)));

const activeTheme = async () => (await Fx.AddonManager.getAddonsByTypes(["theme"])).find(a => a.isActive)?.id || DEFAULT_THEME;

async function release() {
  if (data.base == null) return;
  const base = await Fx.AddonManager.getAddonByID(data.base) || await Fx.AddonManager.getAddonByID(DEFAULT_THEME);
  data.base = null;
  Store.save(DOC);
  if (base && !base.isActive) await base.enable();
  Services.obs.notifyObservers(null, RELEASED_TOPIC);
}

/** Show the theme of `win`'s active workspace, or the user's own theme. */
function applyFor(win) {
  const W = win?.vfxWorkspaces;
  if (!W) return;
  const wsId = W.active();
  enqueue(async () => {
    if (!running) return;
    const want = data.map[wsId];
    const addon = want && await Fx.AddonManager.getAddonByID(want);
    if (!addon) return release(); // no theme, or it was uninstalled
    if (data.base == null) {
      data.base = await activeTheme();
      Store.save(DOC);
    }
    if (!addon.isActive) await addon.enable();
  });
}

const isFront = win => Services.wm.getMostRecentWindow("navigator:browser") === win;

function setTheme(win, wsId, addonId) {
  if (addonId) data.map[wsId] = addonId;
  else delete data.map[wsId];
  Store.save(DOC);
  applyFor(win);
}

async function fillThemes(popup, win) {
  const doc = win.document, W = win.vfxWorkspaces;
  if (!W) return;
  const wsId = W.active(), current = data.map[wsId] || "";
  const ws = W.list().find(w => w.id === wsId);
  const themes = (await Fx.AddonManager.getAddonsByTypes(["theme"])).sort((a, b) => a.name.localeCompare(b.name));
  popup.replaceChildren(
    h(doc, "menuitem", { label: `Theme for “${ws?.name || "Workspace"}”`, disabled: true }),
    h(doc, "menuitem", { type: "radio", label: "Your Normal Theme", checked: !current, oncommand: () => setTheme(win, wsId, "") }),
    h(doc, "menuseparator"),
    ...themes.map(t => h(doc, "menuitem", { type: "radio", label: t.name, checked: current === t.id, oncommand: () => setTheme(win, wsId, t.id) })),
  );
}

export default {
  async start(scope) {
    data = await Store.load(DOC, data);
    if (!data.map || typeof data.map !== "object") data.map = {};
    if (scope.disposed) return;
    running = true;
    scope.add(() => {
      running = false;
      enqueue(release);
    });
    // A workspace removed elsewhere: forget its theme.
    scope.add(Store.onChange("workspaces", () => {
      const win = Services.wm.getMostRecentWindow("navigator:browser");
      const ids = new Set(win?.vfxWorkspaces?.list().map(w => w.id) || []);
      if (!ids.size) return;
      let changed = false;
      for (const id of Object.keys(data.map)) if (!ids.has(id)) { delete data.map[id]; changed = true; }
      if (changed) Store.save(DOC);
    }));
  },

  window(win, scope) {
    const doc = win.document;
    scope.listen(win, "VfxWorkspaceSwitch", () => { if (isFront(win)) applyFor(win); });
    // The focused window's workspace decides the theme.
    scope.listen(win, "activate", () => applyFor(win));

    // "Theme for This Workspace" in the workspace button's menu, added after
    // tabs.workspaces has filled it (popupshowing bubbles up to the window).
    scope.listen(win, "popupshowing", e => {
      const popup = e.target;
      if (popup.parentNode?.id !== "vfx-workspaces" || !win.vfxWorkspaces) return;
      const sub = h(doc, "menupopup");
      sub.addEventListener("popupshowing", ev => { if (ev.target === sub) fillThemes(sub, win); });
      popup.append(h(doc, "menuseparator"), h(doc, "menu", { id: "vfx-ws-theme-menu", label: "Theme for This Workspace" }, sub));
    });

    // At startup, wait for tabs.workspaces to attach to this window.
    let tries = 0;
    const first = () => {
      if (scope.disposed) return;
      if (win.vfxWorkspaces) { if (isFront(win)) applyFor(win); return; }
      if (++tries < 20) timer = win.setTimeout(first, 250);
    };
    let timer = win.setTimeout(first, 0);
    scope.add(() => win.clearTimeout(timer));
  },
};

/** For tests: the stored map and the change queue. */
export const _test = { data: () => data, idle: () => queue, setTheme, applyFor };
