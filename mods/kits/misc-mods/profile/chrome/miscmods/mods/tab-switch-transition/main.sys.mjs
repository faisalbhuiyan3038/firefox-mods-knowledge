/* Tab Switch Transition, by faisalbhuiyan3038: WinUI 3 style. The page slides in from the side of the
 * tab you picked (from above or below with vertical tabs); a new tab rises in. With "connected" the old tab's
 * page also slides out the other way. Does nothing with reduced motion on. */
import { inTime, slideIn, slideOut, snapshot } from "../../core/slide.sys.mjs";

const OFFSET = 48;
const CONNECTED_OFFSET = 96; // how far the old page travels while it fades out

export default {
  window(win, scope, { opt }) {
    const { gBrowser } = win;
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
    const seen = new WeakSet(gBrowser.tabs); // tabs that have been shown at least once (new tabs rise in once)
    const closedAt = new WeakMap(); // closing tab -> its index, since it leaves gBrowser.tabs before TabSelect
    const position = tab => closedAt.get(tab) ?? gBrowser.tabs.indexOf(tab);
    let running = null; // { animation, canvas } of the transition on screen

    function stopRunning() {
      running?.animation?.cancel();
      running?.canvas?.remove();
      running = null;
    }
    scope.add(stopRunning);

    async function onTabSelect(event) {
      const tab = event.target, previous = event.detail?.previousTab;
      stopRunning();
      const isNew = !seen.has(tab);
      seen.add(tab);
      if (reduced.matches || !previous || previous === tab) return;

      // Direction comes from where the two tabs sit now, so quick switches and closed tabs can't mislead it.
      const side = position(tab) > position(previous) ? 1 : -1;
      const [x, y] = isNew ? [0, 1] : gBrowser.tabContainer.getAttribute("orient") === "vertical" ? [0, side] : [side, 0];
      const browser = tab.linkedBrowser;
      const token = running = {};
      const page = opt("style") === "connected" && !isNew && !previous.closing && previous.linkedBrowser?.browsingContext?.currentWindowGlobal;
      if (page) {
        const bitmap = await inTime(win, snapshot(win, page));
        if (running !== token) { bitmap?.close(); return; } // another switch came first
        if (bitmap) token.canvas = slideOut(browser, bitmap, "tab-switch-transition-old", [-x * CONNECTED_OFFSET, -y * CONNECTED_OFFSET]);
      }
      token.animation = slideIn(browser, [x * OFFSET, y * OFFSET]);
      token.animation.finished.then(() => { if (running === token) running = null; }, () => {});
    }

    scope.listen(gBrowser.tabContainer, "TabSelect", onTabSelect);
    scope.listen(gBrowser.tabContainer, "TabClose", e => closedAt.set(e.target, gBrowser.tabs.indexOf(e.target)));
  },
};
