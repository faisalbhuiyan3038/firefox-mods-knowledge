/* MPL-2.0. Extension popups that survive switching windows, like Vivaldi's.
 *
 * Firefox shows a toolbar extension's popup in an autohide panel, and the popup
 * manager rolls every autohide panel up as soon as its window loses focus.
 * Vivaldi keeps the popup until the user clicks somewhere else in the same
 * window. Here:
 *   - the panel gets `noautohide` while it shows an extension popup, so losing
 *     focus no longer closes it. noautohide panels are also parent-level, so
 *     the popup goes behind other apps' windows with its own window instead of
 *     floating on top of them;
 *   - a mouse press anywhere else in the window closes it: browser UI through
 *     a capturing listener here, page content through content.js. The press
 *     still reaches its target, as in Vivaldi;
 *   - a press on the button the popup hangs from closes it and is swallowed,
 *     which is what Firefox's rollup did, so the button still toggles the
 *     popup instead of reopening it. Escape is handled natively.
 * Scope: popups shown in their own panel (toolbar buttons and the Extensions
 * panel). A popup shown as a sub-view of the overflow menu keeps Firefox's
 * behaviour, because that panel is already open before the popup loads.
 */
import { contentScript, listen } from "../../core/content.sys.mjs";

const ID = "extensions.stickyPopups";
const POPUP = "browser.webextension-popup-browser";
const MARK = "vfx-sticky-popup";

export default {
  window(win, scope) {
    /** Panels this feature made sticky and that are still showing. */
    const sticky = new Set();

    const release = panel => {
      sticky.delete(panel);
      if (panel.hasAttribute(MARK)) {
        panel.removeAttribute(MARK);
        panel.removeAttribute("noautohide");
      }
    };

    // The popup's <browser> is attached before the panel opens (ViewShowing
    // blocker), so it can be recognised at popupshowing, the last moment
    // noautohide still applies.
    scope.listen(win, "popupshowing", e => {
      const panel = e.originalTarget;
      if (panel.localName !== "panel" || panel.hasAttribute("noautohide") || !panel.querySelector(POPUP)) return;
      panel.setAttribute("noautohide", "true");
      panel.setAttribute(MARK, "true");
      sticky.add(panel);
      const onHidden = ev => {
        if (ev.originalTarget !== panel) return;
        panel.removeEventListener("popuphidden", onHidden);
        release(panel);
      };
      panel.addEventListener("popuphidden", onHidden);
    }, true);

    /** Close every sticky popup `target` is outside of. True if it was the button of one. */
    const closeAll = target => {
      let onAnchor = false;
      for (const panel of sticky) {
        if (panel.state === "closed" || panel.state === "hiding" || panel.contains(target)) continue;
        if (panel.anchorNode?.closest("toolbarbutton, toolbaritem")?.contains(target)) onAnchor = true;
        panel.hidePopup();
      }
      return onAnchor;
    };

    // Swallow the click that follows a press on the popup's button, or the
    // button would open the popup again right after it closed.
    const swallowClick = () => {
      const block = ev => { ev.preventDefault(); ev.stopPropagation(); };
      win.addEventListener("click", block, { capture: true, once: true });
      win.setTimeout(() => win.removeEventListener("click", block, { capture: true }), 1000);
    };

    scope.listen(win, "mousedown", e => {
      if (!sticky.size || !closeAll(e.originalTarget)) return;
      e.preventDefault();
      e.stopPropagation();
      swallowClick();
    }, true);

    // The popup manager only sends Escape to autohide panels, so close a
    // sticky popup here when Escape is pressed inside it. The parent sees the
    // key before the popup's page does, as with Firefox's own handling.
    scope.listen(win, "keydown", e => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      for (const panel of sticky) {
        if (panel.state !== "open" || !panel.contains(e.originalTarget)) continue;
        e.preventDefault();
        panel.hidePopup();
      }
    }, true);

    // The frame script also runs in the popup's own <browser>; closeAll skips
    // presses there because that browser is inside the panel.
    contentScript(scope, win, ID);
    listen(scope, win, `vfx:${ID}:mousedown`, (_data, browser) => {
      if (sticky.size) closeAll(browser);
    });

    scope.add(() => {
      for (const panel of [...sticky]) {
        release(panel);
        try { panel.hidePopup(); } catch {}
      }
    });
  },
};
