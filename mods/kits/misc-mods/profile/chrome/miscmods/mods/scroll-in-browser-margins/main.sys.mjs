/* Scroll in Browser Margins, by faisalbhuiyan3038. */

// Firefox uses about 21.33 pixels per line when it scrolls smoothly.
const LINE = 21.33;

export default {
  window(win, scope, { opt }) {
    const root = win.document.documentElement;

    /** Is the pointer in one of the strips around the page? */
    function overStrip({ clientX: x, clientY: y }, r) {
      if (root.hasAttribute("inDOMFullscreen") || root.getAttribute("sizemode") === "fullscreen") return false;
      return (x >= r.left - opt("left") && x < r.left) || (x > r.right && x <= r.right + opt("right")) ||
        (y >= r.top - opt("top") && y < r.top) || (y > r.bottom && y <= r.bottom + opt("bottom"));
    }

    scope.listen(win, "wheel", e => {
      const browser = win.gBrowser.selectedBrowser;
      if (!browser?.messageManager || !overStrip(e, browser.getBoundingClientRect())) return;
      // Pixel deltas already include the user's own speed; lines and pages don't.
      const speed = axis => Services.prefs.getIntPref(`mousewheel.default.delta_multiplier_${axis}`, 100) / 100;
      const [ux, uy] = e.deltaMode === e.DOM_DELTA_LINE ? [LINE * speed("x"), LINE * speed("y")]
        : e.deltaMode === e.DOM_DELTA_PAGE ? [800 * speed("x"), 600 * speed("y")] : [1, 1];
      // One small script per turn of the wheel: nothing stays behind in the page's process.
      browser.messageManager.loadFrameScript(`data:,content?.scrollBy({left:${e.deltaX * ux},top:${e.deltaY * uy},behavior:'smooth'})`, false);
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false, capture: true });
  },
};
