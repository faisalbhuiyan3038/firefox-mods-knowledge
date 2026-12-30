/* Page Transitions, by faisalbhuiyan3038: WinUI 3 style. A new page rises in; Back slides it in
 * from the left, Forward from the right. With "connected" the old page also slides out the other way.
 * Navigation only: switching tabs is tab-switch-transition's job. Does nothing with reduced motion on. */
import { inTime, slideIn, slideOut, snapshot } from "../../core/slide.sys.mjs";

const OFFSET = { new: [0, 48], back: [-48, 0], forward: [48, 0] };
const WPL = Ci.nsIWebProgressListener;
const SKIP = WPL.LOCATION_CHANGE_RELOAD | WPL.LOCATION_CHANGE_SESSION_STORE;
const indexOf = browser => browser.browsingContext?.sessionHistory?.index ?? -1;

export default {
  window(win, scope, { opt }) {
    const { gBrowser } = win;
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
    const lastIndex = new WeakMap();  // browser -> session history index it showed last
    const snapshots = new WeakMap();  // browser -> Promise<ImageBitmap | null>, taken while the old page is up

    /** Which way a committed navigation went: "new", "back" or "forward"; null when it isn't animated. */
    function kindOf(browser, webProgress, flags) {
      const index = indexOf(browser), prev = lastIndex.get(browser) ?? -1;
      lastIndex.set(browser, index);
      if (flags & SKIP) return null;
      if (webProgress.loadType & Ci.nsIDocShell.LOAD_CMD_HISTORY) return prev >= 0 && index > prev ? "forward" : "back";
      // Same-page moves (anchors, pushState) only animate when they are Back/Forward.
      return flags & WPL.LOCATION_CHANGE_SAME_DOCUMENT ? null : "new";
    }

    async function play(browser, kind) {
      const old = snapshots.get(browser), [x, y] = OFFSET[kind];
      snapshots.delete(browser);
      if (reduced.matches || browser !== gBrowser.selectedBrowser) return;
      const bitmap = old && await inTime(win, old);
      if (scope.disposed) return;
      if (bitmap) slideOut(browser, bitmap, "page-transition-old", [-x, -y]);
      slideIn(browser, [x, y]);
    }

    const listener = {
      onStateChange(browser, webProgress, request, flags) {
        if (!webProgress.isTopLevel || !(flags & WPL.STATE_START) || !(flags & WPL.STATE_IS_DOCUMENT) || opt("style") !== "connected") return;
        const page = browser.browsingContext?.currentWindowGlobal;
        if (page && browser === gBrowser.selectedBrowser) snapshots.set(browser, snapshot(win, page));
      },
      onLocationChange(browser, webProgress, request, location, flags) {
        if (!webProgress.isTopLevel) return;
        const kind = kindOf(browser, webProgress, flags);
        if (kind) play(browser, kind);
        else snapshots.delete(browser);
      },
    };
    gBrowser.addTabsProgressListener(listener);
    scope.add(() => gBrowser.removeTabsProgressListener(listener));
    // Tabs that are open already: remember where they are, so their first Back/Forward has a direction.
    for (const b of gBrowser.browsers) lastIndex.set(b, indexOf(b));
  },
};
