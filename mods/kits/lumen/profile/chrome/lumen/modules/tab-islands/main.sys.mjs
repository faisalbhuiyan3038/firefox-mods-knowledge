/* MPL-2.0. Tab islands (after Opera): a link opened from a tab joins a native
 * tab group with it. Only islands this module made are ever collapsed, so
 * your own groups are left alone. */
import { plainGroupOf } from "../../core/ui.sys.mjs";

const COLORS = ["blue", "purple", "cyan", "orange", "yellow", "pink", "green", "red"];
const ours = new Set(); // group ids created by this module (this session)

export default {
  start(scope) { scope.add(() => ours.clear()); },
  window(win, scope, ctx) {
    const gB = win.gBrowser;
    let next = 0;
    scope.listen(gB.tabContainer, "TabOpen", e => {
      const tab = e.target, opener = tab.openerTab;
      if (!opener || opener.pinned || tab.pinned || opener.closing) return;
      // Let Firefox place the tab first (it may already put it in the opener's group).
      win.setTimeout(() => {
        if (!tab.isConnected || tab.group || tab.pinned || tab.hidden || tab.hasAttribute("lumen-peek")) return;
        if (opener.group && !plainGroupOf(opener)) return; // in a Zen split view or folder
        try {
          if (opener.group) return gB.moveTabToExistingGroup(tab, opener.group);
          let host = "";
          try { host = opener.linkedBrowser.currentURI.host.replace(/^www\./, ""); } catch {}
          const group = gB.addTabGroup([opener, tab], { color: COLORS[next++ % COLORS.length], label: host, insertBefore: opener });
          if (group?.id) ours.add(group.id);
        } catch (err) { console.error("[lumen:tab-islands]", err); }
      }, 0);
    });
    scope.listen(gB.tabContainer, "TabSelect", () => {
      if (!ctx.opt("collapse")) return;
      const sel = gB.selectedTab;
      for (const group of gB.tabGroups) {
        if (!ours.has(group.id)) continue;
        const mine = group.tabs.includes(sel);
        if (group.collapsed === mine) group.collapsed = !mine;
      }
    });
  },
};
