/* MPL-2.0. Tab overview (after Safari / Exposé): every tab as a thumbnail,
 * grouped by tab group. Type to filter, arrows + Enter to jump, Delete to
 * close, Esc to leave. Thumbnails are taken when you leave a tab and when the
 * overview opens; unloaded tabs show their icon. */
import { animate, h, hotkey } from "../../core/ui.sys.mjs";

const thumbs = new WeakMap(); // tab -> ImageBitmap
let showAll = false; // "All tabs" toggle, remembered for the session

async function snap(tab) {
  try {
    const wg = tab.linkedBrowser?.browsingContext?.currentWindowGlobal;
    if (!wg || tab.hasAttribute("pending")) return;
    const bmp = await wg.drawSnapshot(null, 0.3, "white");
    thumbs.get(tab)?.close?.();
    thumbs.set(tab, bmp);
  } catch {} // background or privileged pages may refuse; the icon stands in
}

export default {
  start(scope, ctx) {
    // A button too, so the overview never depends on one shortcut.
    ctx.widget(scope, { id: "lumen-overview-button", label: "Tab overview", tooltip: `Tab overview (${ctx.opt("key")})`, onCommand: (_e, win) => win.lumenOverview?.() });
  },
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    scope.listen(gB.tabContainer, "TabSelect", e => { if (e.detail?.previousTab) snap(e.detail.previousTab); });

    let ui = null;
    const close = chosen => {
      if (!ui) return;
      const { el, cards } = ui;
      ui = null;
      const card = chosen && cards.find(c => c.tab === chosen)?.el;
      if (card) {
        // The chosen card zooms toward you as the overview fades.
        const r = card.getBoundingClientRect();
        const sx = win.innerWidth / r.width, tx = win.innerWidth / 2 - (r.left + r.width / 2), ty = win.innerHeight / 2 - (r.top + r.height / 2);
        animate(card, [{ transform: "none" }, { transform: `translate(${tx}px, ${ty}px) scale(${Math.min(sx, 4)})`, opacity: 0.2 }], { duration: 260, fill: "forwards" });
      }
      const a = animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: card ? 260 : 160, fill: "forwards" });
      const done = () => el.remove();
      a ? (a.onfinish = done) : done();
      if (chosen) {
        // VivaldiFox workspaces follow a selected tab into its workspace; otherwise unhide it.
        if (chosen.hidden && !win.vfxWorkspaces) gB.showTab(chosen);
        gB.selectedTab = chosen;
      }
      gB.selectedBrowser.focus();
    };

    const open = async () => {
      if (ui) return close();
      await snap(gB.selectedTab);
      const input = h(doc, "input", { class: "lumen-ov-filter", type: "search", placeholder: "Filter tabs…", "aria-label": "Filter tabs" });
      const grid = h(doc, "div", { class: "lumen-ov-grid", role: "listbox", "aria-label": "Tabs" });
      // Hidden tabs are other workspaces' (VivaldiFox) or an extension's; the toggle shows them too.
      const allBtn = h(doc, "button", { class: "lumen-ov-all", "aria-pressed": String(showAll), title: "Alt+A", text: "All tabs", onclick: () => toggleAll() });
      const el = h(doc, "div", { id: "lumen-overview", role: "dialog", "aria-label": "Tab overview" }, [
        h(doc, "div", { class: "lumen-ov-head" }, [input, allBtn, h(doc, "span", { class: "lumen-ov-hint", text: "↑↓←→ move · Enter open · Delete close · Alt+A all tabs · Esc" })]),
        grid,
      ]);
      doc.documentElement.append(el);
      ui = { el, cards: [], sel: 0 };

      const ws = win.vfxWorkspaces;
      const wsName = tab => (ws && !tab.pinned ? ws.list().find(w => w.id === ws.wsOf(tab))?.name : null);
      const listed = () => {
        const tabs = [...gB.tabs].filter(t => !t.hasAttribute("lumen-peek") && (showAll || !(t.hidden && !t.group)));
        if (!showAll || !ws) return tabs;
        // All workspaces: one section each, in the workspace list's order (sort is stable).
        const order = ws.list().map(w => w.id);
        return tabs.sort((a, b) => (a.pinned ? -1 : order.indexOf(ws.wsOf(a))) - (b.pinned ? -1 : order.indexOf(ws.wsOf(b))));
      };
      const toggleAll = () => {
        showAll = !showAll;
        allBtn.setAttribute("aria-pressed", String(showAll));
        const cur = ui.cards[ui.sel]?.tab;
        render();
        ui.sel = Math.max(0, ui.cards.findIndex(c => c.tab === cur));
        mark();
      };

      const render = () => {
        const q = input.value.trim().toLowerCase();
        grid.replaceChildren();
        ui.cards = [];
        let lastGroup, lastWs;
        for (const tab of listed()) {
          const url = tab.linkedBrowser?.currentURI?.spec || "";
          if (q && !`${tab.label} ${url}`.toLowerCase().includes(q)) continue;
          const name = showAll ? wsName(tab) : null;
          if (name && name !== lastWs) {
            lastWs = name;
            lastGroup = undefined;
            grid.append(h(doc, "div", { class: "lumen-ov-group lumen-ov-ws", text: name }));
          }
          if (tab.group !== lastGroup) {
            lastGroup = tab.group;
            if (tab.group) grid.append(h(doc, "div", { class: "lumen-ov-group", style: { "--g": `var(--tab-group-color-${tab.group.color}, var(--lumen-accent))` }, text: tab.group.label || "Group" }));
          }
          const canvas = h(doc, "canvas", { class: "lumen-ov-thumb", width: "320", height: "200" });
          const bmp = thumbs.get(tab);
          if (bmp) {
            const g = canvas.getContext("2d");
            const s = Math.max(320 / bmp.width, 200 / bmp.height);
            g.drawImage(bmp, 0, 0, bmp.width, bmp.height, 0, 0, bmp.width * s, bmp.height * s);
          }
          const icon = tab.getAttribute("image");
          const card = h(doc, "div", { class: "lumen-ov-card", role: "option", "aria-selected": "false", "data-selected": String(tab.selected), onclick: () => close(tab) }, [
            h(doc, "div", { class: "lumen-ov-frame" }, [canvas, bmp ? null : h(doc, "div", { class: "lumen-ov-placeholder" }, [icon ? h(doc, "img", { src: icon, alt: "" }) : null])]),
            h(doc, "div", { class: "lumen-ov-label" }, [
              icon ? h(doc, "img", { class: "lumen-ov-icon", src: icon, alt: "" }) : null,
              h(doc, "span", { text: tab.label }),
              h(doc, "button", { class: "lumen-ov-close", "aria-label": `Close ${tab.label}`, text: "✕", onclick: e => { e.stopPropagation(); gB.removeTab(tab, { animate: true }); render(); } }),
            ]),
          ]);
          ui.cards.push({ tab, el: card });
          grid.append(card);
        }
        ui.sel = Math.max(0, Math.min(ui.sel, ui.cards.length - 1));
        mark();
      };
      const mark = () => ui.cards.forEach((c, i) => {
        c.el.setAttribute("aria-selected", String(i === ui.sel));
        if (i === ui.sel) c.el.scrollIntoView({ block: "nearest" });
      });
      const cols = () => {
        const xs = ui.cards.map(c => c.el.offsetTop);
        return Math.max(1, xs.filter(y => y === xs[0]).length);
      };
      input.addEventListener("input", () => { ui.sel = 0; render(); });
      el.addEventListener("keydown", e => {
        const n = ui.cards.length;
        const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols(), ArrowUp: -cols() }[e.key];
        if (step && n) { ui.sel = Math.max(0, Math.min(n - 1, ui.sel + step)); mark(); e.preventDefault(); }
        else if (e.key === "Enter" && n) { close(ui.cards[ui.sel].tab); e.preventDefault(); }
        else if (e.key === "Delete" && n && !input.value) { gB.removeTab(ui.cards[ui.sel].tab, { animate: true }); render(); e.preventDefault(); }
        else if (e.key === "Escape") { close(); e.preventDefault(); }
        else if (e.altKey && e.code === "KeyA") { toggleAll(); e.preventDefault(); }
      });
      el.addEventListener("click", e => { if (e.target === el || e.target === grid) close(); });
      render();
      ui.sel = Math.max(0, ui.cards.findIndex(c => c.tab === gB.selectedTab));
      mark();
      input.focus();
      animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      ui.cards.forEach((c, i) => animate(c.el, [{ opacity: 0, transform: "translateY(14px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: Math.min(i * 18, 300), fill: "backwards" }));
    };

    hotkey(scope, win, ctx.opt("key"), open);
    win.lumenOverview = open;
    scope.add(() => delete win.lumenOverview);
    scope.add(() => ui?.el.remove());
  },
};
