/* MPL-2.0. Focus session: a toolbar timer. While it runs, sites on your list
 * are covered by a calm screen (Go back / Allow 5 min) and, optionally, tab
 * groups other than the current one collapse (restored afterwards). */
import { h, isPlainGroup, toast } from "../../core/ui.sys.mjs";

const ID = "lumen-focus-button";
let until = 0, total = 0, tick = 0;
const allowed = new Map(); // host -> allowed until
const listeners = new Set();
const notify = () => { for (const fn of listeners) fn(); };

function startSession(min) {
  total = min * 60e3;
  until = Date.now() + total;
  allowed.clear();
  notify();
}
function stopSession() { until = 0; notify(); }
const active = () => until > Date.now();

export default {
  start(scope, ctx) {
    ctx.widget(scope, {
      id: ID,
      label: "Focus",
      tooltip: "Start a focus session",
      onCommand: (ev, win) => win.document.getElementById("lumen-focus-menu")?.openPopup(ev.target, "after_end"),
    });
    // One clock for every window.
    tick = Services.wm.getMostRecentWindow("navigator:browser").setInterval(() => {
      if (until && !active()) {
        until = 0;
        const w = Services.wm.getMostRecentWindow("navigator:browser");
        if (w) toast(w, "Focus session finished. Nice work.", { ms: 6000 });
      }
      notify();
    }, 15e3);
    const owner = Services.wm.getMostRecentWindow("navigator:browser");
    scope.add(() => { owner.clearInterval(tick); until = 0; notify(); });
  },

  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    const hosts = () => ctx.opt("sites").split(/[\s,]+/).map(s => s.trim().toLowerCase().replace(/^www\./, "")).filter(Boolean);
    const blocked = uri => {
      let host = "";
      try { host = uri.host.toLowerCase().replace(/^www\./, ""); } catch { return null; }
      const hit = hosts().find(s => host === s || host.endsWith("." + s));
      return hit && !(allowed.get(hit) > Date.now()) ? hit : null;
    };

    // ── Menu
    const menu = doc.createXULElement("menupopup");
    menu.id = "lumen-focus-menu";
    const item = (label, fn) => {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", label);
      mi.addEventListener("command", fn);
      return mi;
    };
    const stopItem = item("End session", stopSession);
    menu.append(item("Focus for 25 minutes", () => startSession(25)), item("Focus for 50 minutes", () => startSession(50)), item("Focus for 90 minutes", () => startSession(90)), doc.createXULElement("menuseparator"), stopItem);
    menu.addEventListener("popupshowing", () => { stopItem.disabled = !active(); });
    doc.getElementById("mainPopupSet").append(menu);
    scope.node(menu);

    // ── Covers over held-back sites
    const covers = new Map(); // browser -> cover element
    const uncover = browser => { covers.get(browser)?.remove(); covers.delete(browser); };
    const cover = (browser, host) => {
      if (covers.has(browser)) return;
      const left = () => `${Math.max(1, Math.ceil((until - Date.now()) / 60e3))} min left in your focus session.`;
      const note = h(doc, "p", { text: left() });
      const el = h(doc, "div", { class: "lumen-focus-cover", role: "alertdialog", "aria-label": "Site held back" }, [
        h(doc, "div", { class: "lumen-focus-card" }, [
          h(doc, "div", { class: "lumen-focus-ring" }),
          h(doc, "h2", { text: `${host} can wait` }),
          note,
          h(doc, "div", { class: "lumen-focus-actions" }, [
            h(doc, "button", { text: "Go back", onclick: () => (browser.canGoBack ? browser.goBack() : gB.removeTab(gB.getTabForBrowser(browser))) }),
            h(doc, "button", { class: "secondary", text: "Allow 5 minutes", onclick: () => { allowed.set(host, Date.now() + 5 * 60e3); uncover(browser); } }),
          ]),
        ]),
      ]);
      el.refresh = () => { note.textContent = left(); };
      browser.parentNode.append(el); // the tab's .browserStack
      covers.set(browser, el);
    };
    const check = browser => {
      const host = active() && blocked(browser.currentURI);
      host ? cover(browser, host) : uncover(browser);
    };
    const listener = { onLocationChange(browser, webProgress) { if (webProgress.isTopLevel) check(browser); } };
    gB.addTabsProgressListener(listener);
    scope.add(() => { gB.removeTabsProgressListener(listener); for (const b of [...covers.keys()]) uncover(b); });

    // ── Collapse other groups while focused
    let collapsed = null; // groups we collapsed, to restore
    const groups = on => {
      if (on && !collapsed && ctx.opt("collapseGroups")) {
        collapsed = gB.tabGroups.filter(g => isPlainGroup(g) && !g.collapsed && !g.tabs.includes(gB.selectedTab));
        for (const g of collapsed) g.collapsed = true;
      } else if (!on && collapsed) {
        for (const g of collapsed) if (g.isConnected) g.collapsed = false;
        collapsed = null;
      }
    };
    scope.add(() => groups(false));

    // ── Button state: minutes left + a draining ring
    const update = () => {
      const btn = doc.getElementById(ID), on = active();
      if (btn) {
        btn.toggleAttribute("lumen-focusing", on);
        const left = on ? Math.ceil((until - Date.now()) / 60e3) : 0;
        if (on) btn.setAttribute("badge", String(left)); else btn.removeAttribute("badge");
        btn.style.setProperty("--lumen-focus", on ? String((until - Date.now()) / total) : "0");
        btn.setAttribute("tooltiptext", on ? `Focus session: ${left} min left` : "Start a focus session");
      }
      groups(on);
      for (const tab of gB.tabs) check(tab.linkedBrowser);
      for (const el of covers.values()) el.refresh();
    };
    listeners.add(update);
    scope.add(() => listeners.delete(update));
    update();
  },
};
