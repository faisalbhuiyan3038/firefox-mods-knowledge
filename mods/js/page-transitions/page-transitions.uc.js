// ==UserScript==
// @name           Page Transitions
// @description    WinUI 3 style page transitions: a new page rises in; Back slides it in from the left, Forward from the right.
// @author         faisalbhuiyan3038
// @version        2.0
// @include        main
// ==/UserScript==

// Style, read live from about:config (String pref, default "entrance"):
//   uc.page-transitions.style = "entrance"   the new page slides in
//   uc.page-transitions.style = "connected"  a snapshot of the old page also slides out the other way
// Navigation only: switching tabs is not animated. Does nothing with reduced motion on.
(() => {
  "use strict";

  if (window.PageTransitions) return;
  const PREF = "uc.page-transitions.style";
  const DURATION = 400, EASING = "cubic-bezier(0.1, 0.9, 0.2, 1)";
  const OFFSET = { new: [0, 48], back: [-48, 0], forward: [48, 0] };
  const WPL = Ci.nsIWebProgressListener;
  const SKIP = WPL.LOCATION_CHANGE_RELOAD | WPL.LOCATION_CHANGE_SESSION_STORE;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const style = () => Services.prefs.getStringPref(PREF, "entrance");
  const lastIndex = new WeakMap();  // browser -> session history index it showed last
  const snapshots = new WeakMap();  // browser -> Promise<ImageBitmap | null>, taken while the old page is up

  /** Which way a committed navigation went: "new", "back" or "forward"; null when it isn't animated. */
  function kindOf(browser, webProgress, flags) {
    const index = browser.browsingContext?.sessionHistory?.index ?? -1;
    const prev = lastIndex.has(browser) ? lastIndex.get(browser) : -1;
    lastIndex.set(browser, index);
    if (flags & SKIP) return null;
    const history = (webProgress.loadType & Ci.nsIDocShell.LOAD_CMD_HISTORY) !== 0;
    if (history) return prev >= 0 && index > prev ? "forward" : "back";
    // Same-page moves (anchors, pushState) only animate when they are Back/Forward.
    if (flags & WPL.LOCATION_CHANGE_SAME_DOCUMENT) return null;
    return "new";
  }

  function snapshot(browser) {
    const wg = browser.browsingContext?.currentWindowGlobal;
    if (!wg || browser !== gBrowser.selectedBrowser) return;
    snapshots.set(browser, wg.drawSnapshot(null, window.devicePixelRatio, "white").catch(() => null));
  }

  function slideOut(browser, bitmap, [x, y]) {
    const r = browser.getBoundingClientRect();
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.className = "page-transition-old";
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    Object.assign(canvas.style, {
      position: "fixed", left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px",
      pointerEvents: "none", zIndex: 10,
    });
    document.documentElement.append(canvas);
    canvas.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate(${-x}px, ${-y}px)` }],
      { duration: DURATION / 2, easing: EASING, fill: "forwards" })
      .finished.finally(() => canvas.remove());
  }

  async function play(browser, kind) {
    const old = snapshots.get(browser);
    snapshots.delete(browser);
    if (reduced.matches || browser !== gBrowser.selectedBrowser) return;
    const [x, y] = OFFSET[kind];
    // A snapshot that isn't ready almost at once would show up late: skip it.
    const bitmap = old && await Promise.race([old, new Promise(r => setTimeout(r, 120, null))]);
    if (bitmap) slideOut(browser, bitmap, [x, y]);
    browser.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }],
      { duration: DURATION, easing: EASING });
  }

  const listener = {
    onStateChange(browser, webProgress, request, flags) {
      if (webProgress.isTopLevel && flags & WPL.STATE_START && flags & WPL.STATE_IS_DOCUMENT && style() === "connected")
        snapshot(browser);
    },
    onLocationChange(browser, webProgress, request, location, flags) {
      if (!webProgress.isTopLevel) return;
      const kind = kindOf(browser, webProgress, flags);
      if (kind) play(browser, kind);
      else snapshots.delete(browser);
    },
  };
  gBrowser.addTabsProgressListener(listener);
  // Tabs open before the script ran: remember where they are, so their first Back/Forward has a direction.
  for (const b of gBrowser.browsers) lastIndex.set(b, b.browsingContext?.sessionHistory?.index ?? -1);
  window.addEventListener("unload", () => gBrowser.removeTabsProgressListener(listener), { once: true });

  window.PageTransitions = { kindOf, play, snapshot };
})();
