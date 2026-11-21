/* MPL-2.0. Peek (after Arc Peek / Zen Glance).
 *
 * A peeked link opens in a REAL tab that becomes the selected tab, so Firefox
 * paints it natively; it is shown as a floating card and kept out of the tab
 * strip. Behind it sits a dimmed snapshot of the page you came from (Firefox
 * paints only one tab panel at a time, outside split view; verified).
 *   Open in tab → drop the card styling: same page, scroll, history; no reload.
 *   Split       → the same, then a split view with the page you came from.
 *   Close / Esc / click outside / switching tabs → the peek tab is closed.
 */
import { animate, contentScript, h, listen, systemPrincipal, tell } from "../../core/ui.sys.mjs";

export default {
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    const config = { mod: ctx.opt("modifier"), longPress: ctx.opt("longPress") };
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:peek:hello", (_d, browser) => tell(browser, "lumen:peek:config", config));
    for (const tab of gB.tabs) tell(tab.linkedBrowser, "lumen:peek:config", config);

    const box = doc.getElementById("tabbrowser-tabbox");
    const deck = doc.getElementById("tabbrowser-tabpanels");
    let cur = null; // { tab, from, panel, bar, shot, ro }

    const clear = c => {
      c.ro.disconnect();
      c.bar.remove();
      c.shot.remove();
      box.removeAttribute("lumen-peeking");
      c.panel.removeAttribute("lumen-peek-card");
      c.panel.getAnimations().forEach(a => a.cancel());
      c.from.removeAttribute("lumen-peek-parent");
      c.tab.removeAttribute("lumen-peek");
    };
    const close = () => {
      if (!cur) return;
      const c = cur;
      cur = null;
      const done = () => {
        clear(c);
        if (c.from.isConnected) gB.selectedTab = c.from;
        if (c.tab.isConnected) gB.removeTab(c.tab, { animate: false, skipSessionStore: true });
      };
      const a = animate(c.panel, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(16px) scale(.97)" }], { duration: 150, fill: "forwards" });
      animate(c.bar, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
      a ? (a.onfinish = done) : done();
    };
    // The peek tab already is a real, selected tab: promoting only removes the card.
    const promote = split => {
      if (!cur) return;
      const c = cur;
      cur = null;
      const before = c.panel.getBoundingClientRect();
      clear(c);
      try { gB.moveTabTo(c.tab, { tabIndex: c.from.elementIndex + 1 }); } catch {}
      if (split && c.from.isConnected) {
        try { gB.addTabSplitView([c.from, c.tab], { insertBefore: c.from }); } catch (e) { console.error("[lumen:peek] split", e); }
        return;
      }
      // FLIP: the card grows into the full page.
      const after = c.panel.getBoundingClientRect();
      if (after.width && after.height) {
        animate(c.panel, [
          { transformOrigin: "0 0", transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})` },
          { transformOrigin: "0 0", transform: "none" },
        ], { duration: 240 });
      }
      c.tab.linkedBrowser.focus();
    };

    const snapshot = async from => {
      const canvas = h(doc, "canvas", { class: "lumen-peek-shot", "aria-hidden": "true" });
      try {
        const r = from.linkedBrowser.getBoundingClientRect(), dpr = win.devicePixelRatio || 1;
        const bmp = await from.linkedBrowser.browsingContext.currentWindowGlobal.drawSnapshot(null, dpr, "white");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        canvas.getContext("2d").drawImage(bmp, 0, 0);
        bmp.close?.();
        canvas.style.width = `${r.width}px`;
        canvas.style.height = `${r.height}px`;
      } catch {} // privileged or blank pages may refuse: the dimmed frame alone is fine
      return canvas;
    };

    const open = async (url, sx, sy) => {
      if (cur) close();
      const from = gB.selectedTab;
      const shot = await snapshot(from);
      const tab = gB.addTab(url, { triggeringPrincipal: systemPrincipal(), ownerTab: from, relatedToCurrent: true, skipAnimation: true });
      tab.setAttribute("lumen-peek", "");
      from.setAttribute("lumen-peek-parent", "");
      const panel = gB.getPanel(tab.linkedBrowser);

      const title = h(doc, "span", { class: "lumen-peek-title", text: new URL(url).host });
      const btn = (label, tip, fn) => h(doc, "button", { class: "lumen-peek-btn", title: tip, "aria-label": tip, text: label, onclick: fn });
      const bar = h(doc, "div", { class: "lumen-peek-bar", role: "toolbar", "aria-label": "Peek" }, [
        title,
        btn("Open in tab", "Keep it as a tab (no reload)", () => promote(false)),
        btn("Split", "Open in split view with the page behind", () => promote(true)),
        btn("✕", "Close peek (Esc)", close),
      ]);
      box.prepend(shot);
      box.append(bar);
      box.setAttribute("lumen-peeking", "");
      panel.setAttribute("lumen-peek-card", "");
      const place = () => {
        const r = box.getBoundingClientRect();
        const w = Math.min(1100, r.width * 0.86), hh = r.height * 0.88;
        const left = (r.width - w) / 2, top = (r.height - hh) / 2;
        for (const el of [bar, panel]) { el.style.setProperty("--lumen-peek-l", `${left}px`); el.style.setProperty("--lumen-peek-w", `${w}px`); }
        bar.style.setProperty("--lumen-peek-t", `${top}px`);
        panel.style.setProperty("--lumen-peek-t", `${top + 40}px`);
        panel.style.setProperty("--lumen-peek-h", `${hh - 40}px`);
      };
      const ro = new win.ResizeObserver(place);
      ro.observe(box);
      place();
      cur = { tab, from, panel, bar, shot, ro };
      gB.selectedTab = tab;
      tab.linkedBrowser.addEventListener("pagetitlechanged", () => { if (cur?.tab === tab) title.textContent = tab.label || title.textContent; });

      // Grow out of the click point.
      const r = box.getBoundingClientRect();
      const ox = sx != null ? sx - win.mozInnerScreenX - r.left : r.width / 2, oy = sy != null ? sy - win.mozInnerScreenY - r.top : r.height / 2;
      panel.style.transformOrigin = `${ox - parseFloat(panel.style.getPropertyValue("--lumen-peek-l"))}px ${oy - parseFloat(panel.style.getPropertyValue("--lumen-peek-t"))}px`;
      animate(panel, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.9,.25,1.05)" });
      animate(bar, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 260 });
      animate(shot, [{ filter: "none" }, { filter: "brightness(.5) saturate(.8) blur(2px)" }], { duration: 220 });
    };
    win.lumenPeek = url => { if (/^https?:/.test(url || "")) open(url); };
    scope.add(() => delete win.lumenPeek);

    listen(scope, win, "lumen:peek:open", (data, browser) => {
      if (browser !== gB.selectedBrowser || typeof data?.url !== "string" || !/^https?:/.test(data.url)) return;
      open(data.url, data.x, data.y);
    });
    // Outside the card, clicks land on the panel deck or the snapshot. Only a click whose
    // press also started outside counts: releasing a long-press must not close the peek.
    let downOutside = false;
    const outside = t => !!cur && (t === deck || t === cur.shot);
    scope.listen(box, "mousedown", e => { downOutside = outside(e.target); }, true);
    scope.listen(box, "click", e => { if (downOutside && outside(e.target)) close(); downOutside = false; }, true);
    scope.listen(win, "keydown", e => {
      if (cur && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    }, true);
    // Selecting any other tab ends the peek.
    scope.listen(gB.tabContainer, "TabSelect", e => { if (cur && e.target !== cur.tab) close(); });
    scope.listen(gB.tabContainer, "TabClose", e => { if (cur && (e.target === cur.tab || e.target === cur.from)) close(); });
    scope.add(() => { if (cur) { const c = cur; cur = null; clear(c); if (c.tab.isConnected) gB.removeTab(c.tab, { animate: false, skipSessionStore: true }); } });
  },
};
