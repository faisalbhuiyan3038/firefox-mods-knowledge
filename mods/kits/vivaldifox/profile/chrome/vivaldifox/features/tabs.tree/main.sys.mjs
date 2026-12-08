/* MPL-2.0. Tree tabs (ported from the Vivaldi mod tree-tabs): with vertical
 * tabs, a tab opened from another tab is indented under it, Tree Style Tab
 * fashion. Hover a parent for its twisty; click it to collapse the branch.
 *
 * - The parent link comes from Firefox's tab.openerTab. Links survive restarts
 *   as SessionStore custom tab values (a stable id per tab, plus the parent's id).
 * - Depth is worked out from tab order with an ancestor stack: a child counts as
 *   one only while it sits in its parent's run, so a tab dragged elsewhere goes
 *   back to the left edge (the link is kept, as in Vivaldi).
 * - Collapsed tabs are hidden with CSS only, never gBrowser.hideTab(), so the
 *   tree can't clash with workspaces (which use hideTab) or with extensions.
 * - Pinned tabs, tabs in native tab groups and tabs hidden by anything else are
 *   left out of the tree: groups already nest.
 * - With horizontal tabs the feature does nothing until vertical tabs return.
 */
import { h } from "../../core/ui.sys.mjs";
import { Fx } from "../../core/fx.sys.mjs";

const ID_KEY = "vivaldifox-tree-id";
const PARENT_KEY = "vivaldifox-tree-parent";
const COLLAPSED_KEY = "vivaldifox-tree-collapsed";

const getVal = (t, k) => { try { return Fx.SessionStore.getCustomTabValue(t, k) || ""; } catch { return ""; } };
const setVal = (t, k, v) => {
  try { v ? Fx.SessionStore.setCustomTabValue(t, k, v) : Fx.SessionStore.deleteCustomTabValue(t, k); } catch {}
};
function idOf(t) {
  let id = getVal(t, ID_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    setVal(t, ID_KEY, id);
  }
  return id;
}
const inTree = t => !t.pinned && !t.group && !t.hidden && !t.closing;

/**
 * Pure layout. items: tabs in order, each { id, parent, collapsed }.
 * Returns per tab { depth, hidden, isParent, count (hidden descendants) }.
 */
export function layout(items, maxDepth) {
  const out = items.map(() => ({ depth: 0, hidden: false, isParent: false, count: 0 }));
  const stack = []; // indexes of the current ancestor chain
  items.forEach((it, i) => {
    while (stack.length && items[stack.at(-1)].id !== it.parent) stack.pop();
    const depth = stack.length;
    out[i].depth = Math.min(depth, maxDepth);
    if (depth) {
      out[stack.at(-1)].isParent = true;
      // A hidden tab counts toward its outermost collapsed ancestor's badge.
      const top = stack.find(j => items[j].collapsed);
      if (top !== undefined) {
        out[i].hidden = true;
        out[top].count++;
      }
    }
    stack.push(i);
  });
  return out;
}

{ // self-check
  const r = layout([{ id: "a" }, { id: "b", parent: "a" }, { id: "c", parent: "b" }, { id: "d", parent: "a" }, { id: "e" }, { id: "f", parent: "a" }], 6);
  const r2 = layout([{ id: "a", collapsed: true }, { id: "b", parent: "a" }, { id: "c", parent: "b" }], 6);
  if (r.map(x => x.depth).join() !== "0,1,2,1,0,0" || !r[0].isParent || r[4].isParent || r2[0].count !== 2 || !r2[2].hidden) {
    throw new Error("tabs.tree: layout self-check failed");
  }
}

const vertical = () => Services.prefs.getBoolPref("sidebar.verticalTabs", false);

export default {
  start(scope, ctx) {
    ctx.Commands.register(scope, { id: "tree.collapseAll", label: "Collapse all tab branches", run: w => w.vfxTree?.setAll(true) });
    ctx.Commands.register(scope, { id: "tree.expandAll", label: "Expand all tab branches", run: w => w.vfxTree?.setAll(false) });
    scope.pref("sidebar.verticalTabs", () => {
      for (const w of Services.wm.getEnumerator("navigator:browser")) w.vfxTree?.refresh();
    });
  },

  window(win, scope, ctx) {
    const gB = win.gBrowser, strip = gB.tabContainer, doc = win.document;
    scope.cssVar(strip, "--vfx-tree-indent", Math.max(4, ctx.opt("indent")) + "px");

    const clear = t => {
      for (const a of ["vfx-tree-depth", "vfx-tree-hidden", "vfx-tree-parent", "vfx-tree-collapsed"]) t.removeAttribute(a);
      t.style.removeProperty("--vfx-tree-depth");
      t.querySelector(".vfx-tree-twisty")?.remove();
    };

    function twistyOf(t) {
      let b = t.querySelector(".vfx-tree-twisty");
      if (b) return b;
      const content = t.querySelector(".tab-content");
      if (!content) return null;
      b = h(doc, "html:span", { class: "vfx-tree-twisty", role: "button" }, [h(doc, "html:span", { class: "vfx-tree-count" })]);
      // Toggling must not select the tab or start a drag.
      b.addEventListener("mousedown", e => { e.stopPropagation(); e.preventDefault(); });
      b.addEventListener("click", e => {
        e.stopPropagation();
        setVal(t, COLLAPSED_KEY, getVal(t, COLLAPSED_KEY) ? "" : "1");
        refresh();
      });
      content.prepend(b);
      return b;
    }

    function refresh() {
      if (scope.disposed) return;
      if (!vertical()) {
        for (const t of gB.tabs) clear(t);
        return;
      }
      const tabs = gB.tabs.filter(inTree);
      const items = tabs.map(t => ({ id: idOf(t), parent: getVal(t, PARENT_KEY), collapsed: !!getVal(t, COLLAPSED_KEY) }));
      const res = layout(items, Math.max(1, ctx.opt("maxDepth")));
      for (const t of gB.tabs) if (!tabs.includes(t)) clear(t);
      tabs.forEach((t, i) => {
        const r = res[i], collapsed = items[i].collapsed && r.isParent;
        t.style.setProperty("--vfx-tree-depth", String(r.depth));
        t.setAttribute("vfx-tree-depth", String(r.depth));
        t.toggleAttribute("vfx-tree-hidden", r.hidden && !t.selected);
        t.toggleAttribute("vfx-tree-parent", r.isParent);
        t.toggleAttribute("vfx-tree-collapsed", collapsed);
        if (!r.isParent) {
          t.querySelector(".vfx-tree-twisty")?.remove();
          return;
        }
        const b = twistyOf(t);
        if (b) {
          b.title = collapsed ? `Show ${r.count} tabs` : "Hide tabs";
          b.firstChild.textContent = collapsed && r.count ? String(r.count) : "";
        }
      });
    }

    let pending = 0;
    const later = () => { win.clearTimeout(pending); pending = win.setTimeout(refresh, 0); };
    scope.add(() => win.clearTimeout(pending));

    // A tab opened from another remembers the opener as its parent.
    scope.listen(strip, "TabOpen", e => {
      const t = e.target, op = t.openerTab;
      if (op && op !== t && !op.pinned && !op.group && !op.closing) setVal(t, PARENT_KEY, idOf(op));
      idOf(t);
      later();
    });
    // Closing a parent moves its children up to the grandparent.
    scope.listen(strip, "TabClose", e => {
      const t = e.target, id = getVal(t, ID_KEY);
      if (id) {
        const up = getVal(t, PARENT_KEY);
        for (const c of gB.tabs) if (c !== t && getVal(c, PARENT_KEY) === id) setVal(c, PARENT_KEY, up);
      }
      later();
    });
    // Selecting a tab inside a collapsed branch opens its ancestors.
    scope.listen(strip, "TabSelect", e => {
      const byId = new Map(gB.tabs.map(t => [getVal(t, ID_KEY), t]));
      let p = byId.get(getVal(e.target, PARENT_KEY)), guard = 0;
      while (p && guard++ < 50) {
        if (getVal(p, COLLAPSED_KEY)) setVal(p, COLLAPSED_KEY, "");
        p = byId.get(getVal(p, PARENT_KEY));
      }
      later();
    });
    for (const type of ["TabMove", "TabPinned", "TabUnpinned", "TabShow", "TabHide", "TabGrouped", "TabUngrouped", "SSTabRestoring"]) scope.listen(strip, type, later);
    scope.listen(win, "SSWindowRestored", later);

    win.vfxTree = {
      refresh,
      setAll(collapsed) {
        for (const t of gB.tabs.filter(inTree)) if (t.hasAttribute("vfx-tree-parent")) setVal(t, COLLAPSED_KEY, collapsed ? "1" : "");
        refresh();
      },
      parentOf(t) {
        const pid = getVal(t, PARENT_KEY);
        return (pid && gB.tabs.find(p => getVal(p, ID_KEY) === pid)) || null;
      },
    };
    scope.add(() => {
      delete win.vfxTree;
      for (const t of gB.tabs) clear(t);
    });
    refresh();
  },
};
