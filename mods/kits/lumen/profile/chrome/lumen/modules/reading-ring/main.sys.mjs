/* MPL-2.0. Reading ring: scroll progress drawn around each tab's favicon. */
import { contentScript, listen } from "../../core/ui.sys.mjs";

export default {
  window(win, scope, ctx) {
    const gB = win.gBrowser;
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:reading-ring:progress", (data, browser) => {
      const tab = gB.getTabForBrowser(browser);
      const f = Number(data?.f);
      if (!tab || !Number.isFinite(f)) return;
      tab.style.setProperty("--lumen-read", String(f));
      tab.toggleAttribute("lumen-read", f > 0.02);
    });
    scope.add(() => {
      for (const tab of gB.tabs) { tab.removeAttribute("lumen-read"); tab.style.removeProperty("--lumen-read"); }
    });
  },
};
