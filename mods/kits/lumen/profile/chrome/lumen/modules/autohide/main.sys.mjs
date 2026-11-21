/* MPL-2.0. Auto-hide every UI region, for every layout.
 *
 * Regions: the toolbox (nav bar, bookmarks, and the tab strip in the top
 * layout) slides up; the sidebar container (vertical tabs + launcher) slides
 * out to its own edge, left or right. Each leaves a thin hot strip; hovering
 * it, focusing inside (Ctrl+L, Ctrl+T, F6), or opening one of the region's
 * menus brings it back. The shortcut pins the interface (global, like Vivaldi).
 * Nothing leaves the DOM: transforms + negative margins only (technique from
 * MrOtherGuy's autohide_toolbox.css, MPL-2.0).
 */
import { hotkey } from "../../core/ui.sys.mjs";

let pinned = false;
const listeners = new Set();
const setPinned = v => { pinned = v; for (const fn of listeners) fn(); };

export default {
  start(scope, ctx) {
    scope.add(() => { pinned = false; });
    // Auto-hide wins over Firefox's "expand on hover": while the sidebar auto-hides, it
    // reveals at full width and hover-expand is parked (restored when auto-hide stops).
    if (ctx.opt("sidebar")) {
      let parked = false;
      // Registered before the observer so teardown removes the observer first.
      scope.add(() => { if (parked) Services.prefs.setStringPref("sidebar.visibility", "expand-on-hover"); });
      const park = () => {
        if (Services.prefs.getStringPref("sidebar.visibility", "") !== "expand-on-hover") return;
        parked = true;
        Services.prefs.setStringPref("sidebar.visibility", "always-show");
      };
      park();
      scope.pref("sidebar.visibility", park);
    }
  },
  window(win, scope, ctx) {
    const doc = win.document, root = doc.documentElement;
    const toolbox = doc.getElementById("navigator-toolbox");
    const sidebar = doc.getElementById("sidebar-container");
    if (!toolbox) throw new Error("#navigator-toolbox not found");
    const regions = { toolbars: ctx.opt("toolbars") ? toolbox : null, sidebar: ctx.opt("sidebar") ? sidebar : null };
    scope.cssVar(root, "--lumen-hide-delay", Math.max(0, Math.min(ctx.opt("delay"), 3000)) + "ms");

    const apply = () => {
      for (const [name, el] of Object.entries(regions)) {
        if (el && !pinned) root.setAttribute(`lumen-autohide-${name}`, "");
        else root.removeAttribute(`lumen-autohide-${name}`);
      }
    };
    listeners.add(apply);
    scope.add(() => {
      listeners.delete(apply);
      for (const name of Object.keys(regions)) for (const a of ["autohide", "reveal"]) root.removeAttribute(`lumen-${a}-${name}`);
    });

    // Slide distances must match the regions' real sizes.
    const ro = new win.ResizeObserver(() => {
      root.style.setProperty("--lumen-toolbox-h", toolbox.getBoundingClientRect().height + "px");
      if (sidebar) root.style.setProperty("--lumen-sidebar-w", sidebar.getBoundingClientRect().width + "px");
    });
    ro.observe(toolbox);
    if (sidebar) ro.observe(sidebar);
    scope.add(() => { ro.disconnect(); for (const v of ["--lumen-toolbox-h", "--lumen-sidebar-w"]) root.style.removeProperty(v); });

    // A region stays out while one of its own menus or panels is open.
    const open = { toolbars: new Set(), sidebar: new Set() };
    const reveal = (name, on) => on ? root.setAttribute(`lumen-reveal-${name}`, "") : root.removeAttribute(`lumen-reveal-${name}`);
    const owner = popup => {
      const t = popup.triggerNode || popup.anchorNode;
      if (t && toolbox.contains(t)) return "toolbars";
      if (t && sidebar?.contains(t)) return "sidebar";
      return null;
    };
    scope.listen(doc, "popupshown", e => {
      const name = owner(e.target);
      if (!name || !regions[name]) return;
      open[name].add(e.target);
      reveal(name, true);
    });
    scope.listen(doc, "popuphidden", e => {
      for (const name of Object.keys(open)) {
        if (open[name].delete(e.target) && !open[name].size) reveal(name, false);
      }
    });

    // Optional: show the tabs for a moment after a tab switch, so you see where you landed.
    if (ctx.opt("peekOnSwitch")) {
      let timer = 0;
      scope.listen(win.gBrowser.tabContainer, "TabSelect", () => {
        const name = regions.sidebar && Services.prefs.getBoolPref("sidebar.verticalTabs", false) ? "sidebar" : "toolbars";
        if (!regions[name]) return;
        reveal(name, true);
        win.clearTimeout(timer);
        timer = win.setTimeout(() => { if (!open[name].size) reveal(name, false); }, 1200);
      });
    }

    hotkey(scope, win, ctx.opt("key"), () => setPinned(!pinned));
    apply();
  },
};
