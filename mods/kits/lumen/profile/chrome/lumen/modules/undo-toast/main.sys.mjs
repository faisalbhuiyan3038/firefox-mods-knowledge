/* MPL-2.0. Undo close: a toast with Undo and a countdown bar after closing
 * tabs, a whole tab group, or a window (upgrades ported from the Vivaldi mod
 * undo-toast).
 * - Tabs closed together (Close other tabs, a burst of Ctrl+W) collapse into
 *   one toast; a newer close replaces the toast and restarts the countdown.
 * - A tab group closed as a whole says so and comes back as the same group,
 *   through SessionStore's own closed-group record.
 * - Closing a window shows the toast in the window you land in; Undo reopens
 *   the window with all its tabs. Private windows are not kept by Firefox, so
 *   they get no toast.
 * Tabs closed by Auto-archive (lumen-archiving), a Peek, or moved to another
 * window are not announced. */
import { toast } from "../../core/ui.sys.mjs";

const BURST_MS = 350;
const isPrivate = w => { try { return w.PrivateBrowsingUtils.isWindowPrivate(w); } catch { return false; } };

export default {
  window(win, scope, ctx) {
    const gB = win.gBrowser;
    const ms = () => Math.max(2, Math.min(ctx.opt("seconds"), 30)) * 1000;
    let batch = [], removedGroups = new Map(), timer = 0, dismiss = null, windowClosing = false;

    const show = (target, text, icon, run) => {
      dismiss?.();
      dismiss = toast(target, text, { icon, ms: ms(), progress: true, actions: [{ label: "Undo", run }] });
    };

    const flush = () => {
      timer = 0;
      const closed = batch, groups = removedGroups;
      batch = [];
      removedGroups = new Map();
      if (!closed.length || win.closed || windowClosing) return;
      // Every tab came from one group that is now gone: that group was closed.
      const gid = closed[0].groupId;
      const group = gid && closed.every(c => c.groupId === gid) && groups.get(gid);
      if (group) {
        show(win, `Closed group “${group.label || "Unnamed"}” (${closed.length} tab${closed.length > 1 ? "s" : ""})`, null, () => restoreGroup(gid, closed));
        return;
      }
      const text = closed.length === 1 ? `Closed “${closed[0].title}”` : `Closed ${closed.length} tabs`;
      show(win, text, closed.length === 1 ? closed[0].icon : null, () => restore(closed));
    };

    // Match each closed tab to its SessionStore record by URL, newest first.
    const restore = closed => {
      const SS = win.SessionStore;
      const data = SS.getClosedTabDataForWindow(win);
      const used = new Set();
      for (const c of closed) {
        const hit = data.find(d => !used.has(d.closedId) && d.state?.entries?.[d.state.index - 1]?.url === c.url);
        if (!hit) continue;
        used.add(hit.closedId);
        try { SS.undoCloseById(hit.closedId, true, win); } catch (e) { console.error("[lumen:undo-toast]", e); }
      }
    };
    const restoreGroup = (gid, closed) => {
      const SS = win.SessionStore;
      try {
        if (SS.getClosedTabGroups?.({ sourceWindow: win }).some(g => g.id === gid)) {
          SS.undoCloseTabGroup(win, gid, win);
          return;
        }
      } catch (e) { console.error("[lumen:undo-toast]", e); }
      restore(closed); // no group record (older Firefox): at least the tabs come back
    };

    const strip = gB.tabContainer;
    scope.listen(strip, "TabClose", e => {
      const tab = e.target;
      if (windowClosing || e.detail?.adoptedBy || tab.hasAttribute("lumen-archiving") || tab.hasAttribute("lumen-peek")) return;
      const url = tab.linkedBrowser?.currentURI?.spec;
      if (!url || url === "about:blank" || url === "about:newtab") return;
      batch.push({ url, title: tab.label, icon: tab.getAttribute("image"), groupId: tab.group?.id || null });
      win.clearTimeout(timer);
      timer = win.setTimeout(flush, BURST_MS);
    });
    scope.listen(strip, "TabGroupRemoved", e => {
      const g = e.target;
      if (g?.id) removedGroups.set(g.id, { label: g.label, color: g.color });
    });

    // Window closing: announce it in the window the user lands in.
    scope.listen(win, "SSWindowClosing", () => {
      windowClosing = true;
      win.clearTimeout(timer);
      if (isPrivate(win)) return;
      const n = gB.tabs.length;
      const title = gB.selectedTab?.label || "";
      const target = [...Services.wm.getEnumerator("navigator:browser")].reverse().find(w => w !== win && !w.closed && w.gBrowser);
      if (!target) return; // the last window: Firefox is quitting
      // SessionStore records the closed window only after this event.
      target.setTimeout(() => {
        const SS = target?.SessionStore;
        const data = SS?.getClosedWindowData?.()[0];
        if (!data) return;
        const closedId = data.closedId;
        toast(target, `Closed window (${n} tab${n > 1 ? "s" : ""})${title ? ` — “${title}”` : ""}`, {
          ms: ms(), progress: true,
          actions: [{ label: "Undo", run: () => {
            try {
              const i = SS.getClosedWindowData().findIndex(d => d.closedId === closedId);
              if (i >= 0) SS.undoCloseWindow(i);
            } catch (e) { console.error("[lumen:undo-toast]", e); }
          } }],
        });
      }, 300);
    });
    scope.add(() => { win.clearTimeout(timer); dismiss?.(); });
  },
};
