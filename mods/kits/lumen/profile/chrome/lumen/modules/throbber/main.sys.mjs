/* MPL-2.0. Smart throbber: tells the truth about loading.
 * connecting (busy, no response yet) → spinning arc
 * loading (response started)         → ring filling with real progress
 * done                               → one pop          ([lumen-done], 700 ms)
 * error                              → red ring         ([lumen-error], until the next load)
 */
const { STATE_START, STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;

export default {
  window(win, scope) {
    const gB = win.gBrowser;
    const timers = new WeakMap();
    const listener = {
      onStateChange(browser, webProgress, _req, flags, status) {
        if (!webProgress?.isTopLevel || !(flags & STATE_IS_NETWORK)) return;
        const tab = gB.getTabForBrowser(browser);
        if (!tab) return;
        if (flags & STATE_START) {
          tab.removeAttribute("lumen-done");
          tab.removeAttribute("lumen-error");
          tab.style.setProperty("--lumen-p", "0");
        } else if (flags & STATE_STOP) {
          tab.style.setProperty("--lumen-p", "1");
          const failed = !Components.isSuccessCode(status) && status !== Cr.NS_BINDING_ABORTED;
          if (failed) return tab.setAttribute("lumen-error", "");
          tab.setAttribute("lumen-done", "");
          win.clearTimeout(timers.get(tab));
          timers.set(tab, win.setTimeout(() => tab.removeAttribute("lumen-done"), 700));
        }
      },
      onProgressChange(browser, webProgress, _req, _cs, _ms, cur, max) {
        if (!webProgress?.isTopLevel || max <= 0) return;
        gB.getTabForBrowser(browser)?.style.setProperty("--lumen-p", String(Math.min(cur / max, 1).toFixed(3)));
      },
    };
    gB.addTabsProgressListener(listener);
    scope.add(() => {
      gB.removeTabsProgressListener(listener);
      for (const tab of gB.tabs) {
        tab.removeAttribute("lumen-done");
        tab.removeAttribute("lumen-error");
        tab.style.removeProperty("--lumen-p");
      }
    });
  },
};
