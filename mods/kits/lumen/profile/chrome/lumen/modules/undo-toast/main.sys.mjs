/* MPL-2.0. Undo close: a toast with Undo after closing tabs. Tabs closed
 * together (Close other tabs, close a group) collapse into one toast. */
import { toast } from "../../core/ui.sys.mjs";

export default {
  window(win, scope, ctx) {
    const gB = win.gBrowser;
    let batch = [], timer = 0, dismiss = null;
    const flush = () => {
      timer = 0;
      const closed = batch;
      batch = [];
      if (!closed.length || win.closed || win.closing) return;
      dismiss?.();
      const text = closed.length === 1 ? `Closed “${closed[0].title}”` : `Closed ${closed.length} tabs`;
      dismiss = toast(win, text, {
        icon: closed.length === 1 ? closed[0].icon : null,
        ms: Math.max(2, Math.min(ctx.opt("seconds"), 30)) * 1000,
        actions: [{ label: "Undo", run: () => restore(closed) }],
      });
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
    scope.listen(gB.tabContainer, "TabClose", e => {
      const tab = e.target;
      if (e.detail?.adoptedBy || tab.hasAttribute("lumen-archiving") || tab.hasAttribute("lumen-peek")) return; // moved to another window, archived, or a peek
      const url = tab.linkedBrowser?.currentURI?.spec;
      if (!url || url === "about:blank" || url === "about:newtab") return;
      batch.push({ url, title: tab.label, icon: tab.getAttribute("image") });
      if (!timer) timer = win.setTimeout(flush, 80);
    });
    scope.add(() => { win.clearTimeout(timer); dismiss?.(); });
  },
};
