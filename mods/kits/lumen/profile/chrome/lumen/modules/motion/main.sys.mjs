/* MPL-2.0. Motion: tab switch, tab open, menus and panels, toolbar actions.
 *
 * Everything runs through the Web Animations API on events Firefox already
 * fires, so nothing is patched and nothing is left behind when switched off.
 * CSS transitions can't animate popups in Fx 160 (no before-change style when
 * a popup opens; verified), WAAPI can.
 */
import { animate, reducedMotion } from "../../core/ui.sys.mjs";

const SPEED = { fast: 0.7, normal: 1, slow: 1.5 };

export default {
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser, root = doc.documentElement;
    const k = SPEED[ctx.opt("speed")] || 1;
    const ms = n => Math.round(n * k);
    scope.cssVar(root, "--lumen-speed", String(k));
    const vertical = () => gB.tabContainer.getAttribute("orient") === "vertical";

    // ── Tab switch: the page slides in from the side of the tab you came from.
    const mode = ctx.opt("tabSwitch");
    if (mode !== "none") {
      scope.listen(gB.tabContainer, "TabSelect", e => {
        const tab = e.target, prev = e.detail?.previousTab;
        const inSplit = t => !!t.closest("tab-split-view-wrapper");
        // Split views stay put; Peek animates its own card.
        if (!prev || inSplit(tab) || inSplit(prev) || tab.hasAttribute("lumen-peek") || prev.hasAttribute("lumen-peek")) return;
        const panel = gB.getPanel(tab.linkedBrowser);
        // Not elementIndex: it throws for a tab that is hidden or in a folded group.
        const dir = Math.sign(gB.tabs.indexOf(tab) - gB.tabs.indexOf(prev)) || 1;
        const off = mode === "slide" ? (vertical() ? `translateY(${dir * 18}px)` : `translateX(${dir * 28}px)`) : "none";
        animate(panel, [
          { opacity: 0, transform: `${off} scale(.985)` },
          { opacity: 1, transform: "none" },
        ], { duration: ms(240) });
        // The tab itself gets a small press.
        animate(tab.querySelector(".tab-background"), [{ scale: 0.94 }, { scale: 1 }], { duration: ms(260), easing: "cubic-bezier(.3,1.5,.5,1)" });
      });
    }

    // ── Tab open: grows in. Close is CSS ([closing]) because the tab is gone afterwards.
    scope.listen(gB.tabContainer, "TabOpen", e => {
      const tab = e.target;
      win.requestAnimationFrame(() => animate(tab.querySelector(".tab-stack"), [
        { opacity: 0, transform: vertical() ? "translateX(-10px)" : "translateY(8px) scale(.9)" },
        { opacity: 1, transform: "none" },
      ], { duration: ms(260) }));
    });

    // ── Menus and panels: bloom from their anchor; submenus slide from the side.
    scope.listen(doc, "popupshowing", e => {
      const p = e.target;
      if (!(p.localName === "menupopup" || p.localName === "panel") || p.getAttribute("animate") === "false") return;
      if (p.parentElement?.localName === "menulist") return; // <select> dropdowns: native feel
      const sub = p.parentElement?.localName === "menu";
      animate(p, [
        { opacity: 0, transform: sub ? "translateX(-6px)" : "translateY(-6px) scale(.97)" },
        { opacity: 1, transform: "none" },
      ], { duration: ms(sub ? 140 : 180) });
    });
    // App menu sub-views slide; Firefox swaps them with its own transition, we add depth.
    scope.listen(doc, "ViewShowing", e => {
      animate(e.target, [{ opacity: 0.4, transform: "translateX(12px)" }, { opacity: 1, transform: "none" }], { duration: ms(200) });
    });

    // ── Toolbar actions: each button answers with a gesture that says what happened.
    const icon = id => doc.getElementById(id)?.querySelector(".toolbarbutton-icon");
    const actions = {
      "reload-button": () => animate(icon("reload-button"), [{ rotate: "0deg" }, { rotate: "360deg" }], { duration: ms(520) }),
      "back-button": () => animate(icon("back-button"), [{ translate: "0" }, { translate: "-4px" }, { translate: "0" }], { duration: ms(260) }),
      "forward-button": () => animate(icon("forward-button"), [{ translate: "0" }, { translate: "4px" }, { translate: "0" }], { duration: ms(260) }),
      "new-tab-button": () => animate(icon("new-tab-button"), [{ rotate: "0deg" }, { rotate: "90deg" }], { duration: ms(260) }),
      "tabs-newtab-button": () => animate(icon("tabs-newtab-button"), [{ rotate: "0deg" }, { rotate: "90deg" }], { duration: ms(260) }),
      "sidebar-button": () => animate(icon("sidebar-button"), [{ scale: 1 }, { scale: 0.8 }, { scale: 1 }], { duration: ms(240) }),
      "PanelUI-menu-button": () => animate(icon("PanelUI-menu-button"), [{ rotate: "0deg" }, { rotate: "90deg" }, { rotate: "0deg" }], { duration: ms(320) }),
    };
    scope.listen(doc, "command", e => {
      const btn = e.target.closest?.("toolbarbutton");
      if (btn && actions[btn.id]) actions[btn.id]();
    }, true);

    // Bookmark star: pops when a page is bookmarked.
    const star = doc.getElementById("star-button");
    if (star) {
      const mo = new win.MutationObserver(() => {
        if (star.hasAttribute("starred")) animate(star, [{ scale: 1 }, { scale: 1.45 }, { scale: 0.92 }, { scale: 1 }], { duration: ms(480) });
      });
      mo.observe(star, { attributes: true, attributeFilter: ["starred"] });
      scope.add(() => mo.disconnect());
    }

    // Downloads button bounces when a download starts.
    const dl = doc.getElementById("downloads-button");
    if (dl) {
      const mo = new win.MutationObserver(() => {
        if (dl.getAttribute("notification") === "start") animate(dl, [{ translate: "0 0" }, { translate: "0 -5px" }, { translate: "0 0" }], { duration: ms(420), easing: "cubic-bezier(.3,1.6,.5,1)" });
      });
      mo.observe(dl, { attributes: true, attributeFilter: ["notification"] });
      scope.add(() => mo.disconnect());
    }

    // Address bar: a soft lift when it takes focus.
    const urlbar = doc.getElementById("urlbar");
    scope.listen(urlbar, "focus", () => {
      if (!reducedMotion(win)) animate(urlbar.querySelector(".urlbar-background"), [{ scale: 0.985 }, { scale: 1 }], { duration: ms(200) });
    }, true);

    // Tab group collapse/expand.
    for (const type of ["TabGroupExpand", "TabGroupCollapse"]) {
      scope.listen(win, type, e => animate(e.target.querySelector?.(".tab-group-label") || e.target, [{ scale: 0.92 }, { scale: 1 }], { duration: ms(220) }));
    }

    // Hover-expanding sidebar: Firefox swaps widths instantly. Reveal the new width with a
    // clip instead of animating width, so nothing reflows mid-animation.
    const sidebar = doc.getElementById("sidebar-container");
    if (sidebar) {
      const collapsed = () => parseFloat(win.getComputedStyle(doc.getElementById("tabbrowser-tabbox")).getPropertyValue("--sidebar-launcher-collapsed-width")) || 52;
      const mo = new win.MutationObserver(() => {
        if (!root.hasAttribute("sidebar-expand-on-hover") || !sidebar.hasAttribute("sidebar-launcher-expanded")) return;
        const w = sidebar.getBoundingClientRect().width, c = collapsed();
        if (w <= c) return;
        const end = sidebar.hasAttribute("sidebar-positionend");
        const from = end ? `inset(0 0 0 ${w - c}px round 16px)` : `inset(0 ${w - c}px 0 0 round 16px)`;
        animate(sidebar, [{ clipPath: from }, { clipPath: "inset(0 0 0 0 round 16px)" }], { duration: ms(200) });
      });
      mo.observe(sidebar, { attributes: true, attributeFilter: ["sidebar-launcher-expanded"] });
      scope.add(() => mo.disconnect());
    }
  },
};
