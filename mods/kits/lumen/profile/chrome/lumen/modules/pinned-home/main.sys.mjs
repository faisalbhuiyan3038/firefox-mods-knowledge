/* MPL-2.0. Pinned home (after Arc): a pinned tab remembers the page it was
 * pinned on (SessionStore, so it survives restarts). Away from it, the tab
 * gets a dot; double-click the tab, or use its context menu, to go back. */
import { animate, systemPrincipal } from "../../core/ui.sys.mjs";

const KEY = "lumen-home";

export default {
  window(win, scope) {
    const doc = win.document, gB = win.gBrowser, SS = win.SessionStore;
    const home = tab => { try { return SS.getCustomTabValue(tab, KEY); } catch { return ""; } };
    const setHome = (tab, url) => { try { SS.setCustomTabValue(tab, KEY, url); } catch {} };
    const urlOf = tab => tab.linkedBrowser?.currentURI?.spec || "";
    const check = tab => tab.toggleAttribute("lumen-away", tab.pinned && !!home(tab) && urlOf(tab) !== home(tab) && urlOf(tab) !== "about:blank");
    const goHome = tab => {
      const url = home(tab);
      if (!url) return;
      tab.linkedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: systemPrincipal() });
      animate(tab.querySelector(".tab-icon-image"), [{ rotate: "0deg", scale: 1 }, { rotate: "-360deg", scale: 0.8 }, { rotate: "-360deg", scale: 1 }], { duration: 420 });
    };

    for (const tab of gB.tabs) if (tab.pinned && !home(tab) && urlOf(tab) !== "about:blank") setHome(tab, urlOf(tab));
    scope.listen(gB.tabContainer, "TabPinned", e => { setHome(e.target, urlOf(e.target)); check(e.target); });
    scope.listen(gB.tabContainer, "TabUnpinned", e => { try { SS.deleteCustomTabValue(e.target, KEY); } catch {} e.target.removeAttribute("lumen-away"); });
    scope.listen(gB.tabContainer, "dblclick", e => {
      const tab = e.target.closest?.(".tabbrowser-tab");
      if (tab?.hasAttribute("lumen-away")) { e.stopPropagation(); goHome(tab); }
    }, true);
    const listener = { onLocationChange(browser) { const t = gB.getTabForBrowser(browser); if (t?.pinned) check(t); } };
    gB.addTabsProgressListener(listener);
    scope.add(() => gB.removeTabsProgressListener(listener));

    // Tab context menu entry.
    const menu = doc.getElementById("tabContextMenu");
    const item = doc.createXULElement("menuitem");
    item.id = "lumen-pinned-home";
    item.setAttribute("label", "Back to pinned page");
    item.addEventListener("command", () => goHome(win.TabContextMenu.contextTab));
    menu?.insertBefore(item, doc.getElementById("context_pinTab"));
    scope.node(item);
    scope.listen(menu, "popupshowing", () => { item.hidden = !win.TabContextMenu.contextTab?.hasAttribute("lumen-away"); });

    for (const tab of gB.tabs) check(tab);
    scope.add(() => { for (const tab of gB.tabs) tab.removeAttribute("lumen-away"); });
  },
};
