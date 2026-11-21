/* MPL-2.0. Peek (after Arc Peek / Zen Glance): a link opens in a floating card
 * over the current page. Esc or a click on the backdrop closes it; buttons
 * promote it to a tab or to a split view with the current tab. */
import { animate, contentScript, h, listen, systemPrincipal, tell } from "../../core/ui.sys.mjs";

export default {
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    const config = { mod: ctx.opt("modifier"), longPress: ctx.opt("longPress") };
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:peek:hello", (_d, browser) => tell(browser, "lumen:peek:config", config));
    for (const tab of gB.tabs) tell(tab.linkedBrowser, "lumen:peek:config", config);

    let current = null; // { el, browser, closing }
    const host = doc.getElementById("tabbrowser-tabbox");

    const close = () => {
      if (!current || current.closing) return;
      const c = current;
      c.closing = true;
      current = null;
      const a = animate(c.card, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(16px) scale(.96)" }], { duration: 160 });
      animate(c.el, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
      const done = () => c.el.remove();
      a ? (a.onfinish = done) : done();
      gB.selectedBrowser.focus();
    };
    // shortcut: promoting reloads the page in a real tab (no docshell swap), fine for a preview.
    const promote = split => {
      if (!current) return;
      const url = current.browser.currentURI?.spec;
      const from = gB.selectedTab;
      close();
      if (!url || url === "about:blank") return;
      const tab = gB.addTab(url, { triggeringPrincipal: systemPrincipal(), ownerTab: from, relatedToCurrent: true });
      if (split) {
        try { gB.addTabSplitView([from, tab], { insertBefore: from }); } catch (e) { console.error("[lumen:peek] split", e); }
      }
      gB.selectedTab = tab;
    };

    const open = (url, sx, sy) => {
      if (current) current.el.remove();
      const browser = doc.createXULElement("browser");
      for (const [k, v] of Object.entries({
        type: "content", remote: "true", maychangeremoteness: "true", messagemanagergroup: "browsers",
        context: "contentAreaContextMenu", tooltip: "aHTMLTooltip", autocompletepopup: "PopupAutoComplete",
        class: "lumen-peek-browser", flex: "1",
      })) browser.setAttribute(k, v);
      const title = h(doc, "span", { class: "lumen-peek-title", text: new URL(url).host });
      const btn = (label, tip, fn) => h(doc, "button", { class: "lumen-peek-btn", title: tip, "aria-label": tip, text: label, onclick: fn });
      const card = h(doc, "div", { class: "lumen-peek-card", role: "dialog", "aria-label": "Peek" }, [
        h(doc, "div", { class: "lumen-peek-bar" }, [
          title,
          btn("Open in tab", "Open in a new tab", () => promote(false)),
          btn("Split", "Open in split view with this tab", () => promote(true)),
          btn("✕", "Close peek (Esc)", close),
        ]),
        browser,
      ]);
      const el = h(doc, "div", { id: "lumen-peek", onclick: e => { if (e.target === el) close(); } }, [card]);
      host.append(el);
      browser.fixupAndLoadURIString(url, { triggeringPrincipal: systemPrincipal() });
      current = { el, card, browser };
      // Grow out of the click point.
      const r = host.getBoundingClientRect();
      const ox = sx != null ? sx - win.mozInnerScreenX - r.left : r.width / 2, oy = sy != null ? sy - win.mozInnerScreenY - r.top : r.height / 2;
      card.style.transformOrigin = `${ox}px ${oy}px`;
      animate(card, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.9,.25,1.05)" });
      animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      // Title follows the page. The listener is held weakly by Firefox, so keep it on `current`.
      current.progress = {
        QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
        onLocationChange() { try { title.textContent = browser.currentURI.host || browser.currentURI.spec; } catch {} },
      };
      try { browser.addProgressListener(current.progress, Ci.nsIWebProgress.NOTIFY_LOCATION); } catch {}
    };

    listen(scope, win, "lumen:peek:open", (data, browser) => {
      if (browser !== gB.selectedBrowser || typeof data?.url !== "string" || !/^https?:/.test(data.url)) return;
      open(data.url, data.x, data.y);
    });
    scope.listen(win, "keydown", e => {
      if (current && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    }, true);
    scope.listen(gB.tabContainer, "TabSelect", close);
    scope.add(() => current?.el.remove());
  },
};
