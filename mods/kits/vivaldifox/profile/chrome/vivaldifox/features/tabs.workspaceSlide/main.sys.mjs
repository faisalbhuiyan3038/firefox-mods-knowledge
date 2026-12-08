/* MPL-2.0. Workspace slide (ported from the Vivaldi mod workspace-slide):
 * switching workspace slides the tabs in from the side the new workspace sits
 * on (by its place in the workspace list), and a short overlay names it,
 * e.g. "Home · 2 of 3". With reduced motion only the overlay shows.
 * Listens to the VfxWorkspaceSwitch event of tabs.workspaces; without that
 * feature it does nothing. */
import { h } from "../../core/ui.sys.mjs";

const SLIDE_MS = 240;
const OVERLAY_MS = 900;
const EASE = "cubic-bezier(.2,.8,.2,1)";

export default {
  window(win, scope, ctx) {
    const doc = win.document;
    const reduced = () => win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let overlay = null, hideTimer = 0, removeTimer = 0;
    scope.add(() => { win.clearTimeout(hideTimer); win.clearTimeout(removeTimer); overlay?.remove(); });

    function showOverlay(name, i, n, dir) {
      win.clearTimeout(hideTimer);
      win.clearTimeout(removeTimer);
      overlay?.remove();
      overlay = h(doc, "html:div", { id: "vfx-ws-slide-overlay", role: "status", "aria-live": "polite" }, [
        h(doc, "html:div", { class: "vfx-ws-slide-name", text: name || "Workspace" }),
        n > 1 ? h(doc, "html:small", { text: `${i + 1} of ${n}` }) : null,
      ]);
      doc.documentElement.append(overlay);
      if (!reduced()) overlay.animate([{ opacity: 0, transform: `translate(calc(-50% + ${dir * 24}px), 0)` }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 160, easing: EASE });
      // setTimeout, not onfinish: a hidden window runs no animation frames.
      hideTimer = win.setTimeout(() => {
        overlay?.classList.add("vfx-out");
        const el = overlay;
        removeTimer = win.setTimeout(() => { el?.remove(); if (overlay === el) overlay = null; }, 220);
      }, OVERLAY_MS);
    }

    scope.listen(win, "VfxWorkspaceSwitch", e => {
      const W = win.vfxWorkspaces;
      if (!W) return;
      const list = W.list();
      const from = list.findIndex(w => w.id === e.detail?.from), to = list.findIndex(w => w.id === e.detail?.to);
      if (to < 0) return;
      const dir = Math.sign(to - from) || 1;
      if (!reduced()) {
        const strip = win.gBrowser.tabContainer;
        const vertical = strip.getAttribute("orient") === "vertical";
        const target = doc.getElementById("tabbrowser-arrowscrollbox") || strip;
        target.animate([
          { opacity: 0, transform: vertical ? `translateY(${dir * 28}px)` : `translateX(${dir * 48}px)` },
          { opacity: 1, transform: "none" },
        ], { duration: SLIDE_MS, easing: EASE });
      }
      if (ctx.opt("overlay")) showOverlay(list[to].name, to, list.length, dir);
    });
  },
};
