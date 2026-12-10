// ==UserScript==
// @name           Tab Switch Transition
// @description    WinUI 3 style tab switching: the page slides in from the side of the tab you picked; a new tab rises in.
// @author         faisalbhuiyan3038
// @version        2.0
// @include        main
// ==/UserScript==

// Style, read live from about:config (String pref, default "slide"):
//   uc.tab-switch-transition.style = "slide"      the new tab's page slides in
//   uc.tab-switch-transition.style = "connected"  the old tab's page also slides out the other way
// Does nothing with reduced motion on. Pairs with page-transitions, which animates Back/Forward.
(() => {
  "use strict";

  if (window.TabSwitchTransition) return;
  const PREF = "uc.tab-switch-transition.style";
  const DURATION = 400, EASING = "cubic-bezier(0.1, 0.9, 0.2, 1)";
  const OFFSET = { new: [0, 48], right: [48, 0], left: [-48, 0] };
  const CONNECTED_OFFSET = 96; // how far the old page travels while it fades out

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const style = () => Services.prefs.getStringPref(PREF, "slide");
  const seen = new WeakSet();   // tabs that have been shown at least once (new tabs rise in once)
  let running = null;           // { animation, canvas } of the transition on screen
  const closedAt = new WeakMap(); // closing tab -> its index, since it leaves gBrowser.tabs before TabSelect
  const position = tab => closedAt.get(tab) ?? gBrowser.tabs.indexOf(tab);
  const onTabClose = e => closedAt.set(e.target, gBrowser.tabs.indexOf(e.target));

  for (const tab of gBrowser.tabs) seen.add(tab);
  seen.add(gBrowser.selectedTab);

  function stopRunning() {
    if (!running) return;
    running.animation?.cancel();
    running.canvas?.remove();
    running = null;
  }

  /** Snapshot of the tab we're leaving, or null if it can't be had quickly. */
  async function snapshotOf(tab) {
    const wg = !tab.closing && tab.linkedBrowser?.browsingContext?.currentWindowGlobal;
    if (!wg) return null;
    const shot = wg.drawSnapshot(null, window.devicePixelRatio, "white").catch(() => null);
    // A snapshot that isn't ready almost at once would show up late: skip it.
    return Promise.race([shot, new Promise(r => setTimeout(r, 120, null))]);
  }

  function slideOut(browser, bitmap, x) {
    const r = browser.getBoundingClientRect();
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.className = "tab-switch-transition-old";
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    Object.assign(canvas.style, {
      position: "fixed", left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px",
      pointerEvents: "none", zIndex: 10,
    });
    document.documentElement.append(canvas);
    canvas.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-Math.sign(x) * CONNECTED_OFFSET}px)` }],
      { duration: DURATION / 2, easing: EASING, fill: "forwards" })
      .finished.finally(() => canvas.remove());
    return canvas;
  }

  async function onTabSelect(event) {
    const tab = event.target, previous = event.detail?.previousTab;
    stopRunning();
    const isNew = !seen.has(tab);
    seen.add(tab);
    if (reduced.matches || !previous || previous === tab) return;

    // Direction comes from where the two tabs sit now, so quick switches and closed tabs can't mislead it.
    const kind = isNew ? "new" : (position(tab) > position(previous) ? "right" : "left");
    const [x, y] = OFFSET[kind];
    const browser = tab.linkedBrowser;
    const token = running = {};
    if (style() === "connected" && kind !== "new") {
      const bitmap = await snapshotOf(previous);
      if (running !== token) { bitmap?.close(); return; } // another switch came first
      if (bitmap) token.canvas = slideOut(browser, bitmap, x);
    }
    token.animation = browser.animate(
      [{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }],
      { duration: DURATION, easing: EASING });
    token.animation.finished.then(() => { if (running === token) running = null; }, () => {});
  }

  gBrowser.tabContainer.addEventListener("TabSelect", onTabSelect);
  gBrowser.tabContainer.addEventListener("TabClose", onTabClose);
  window.addEventListener("unload", () => {
    gBrowser.tabContainer.removeEventListener("TabSelect", onTabSelect);
    gBrowser.tabContainer.removeEventListener("TabClose", onTabClose);
  }, { once: true });

  window.TabSwitchTransition = { stop: stopRunning };
})();
