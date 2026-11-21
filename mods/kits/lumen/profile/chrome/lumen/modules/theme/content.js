/* MPL-2.0. Frame script: report the page's <meta name="theme-color"> (with the page URL,
 * so a late report from the previous page can be told apart) to the theme module. */
(() => {
  const report = () => {
    try {
      if (content.top !== content) return;
      const metas = [...content.document.querySelectorAll('meta[name="theme-color"]')];
      // The meta matching the current colour scheme, else the first one.
      const m = metas.find(x => x.media && content.matchMedia(x.media).matches) || metas.find(x => !x.media);
      sendAsyncMessage("lumen:theme:color", { color: (m?.content || "").slice(0, 64), url: content.location.href });
    } catch {}
  };
  const onLoad = e => { if (e.target === content.document) report(); };
  addEventListener("DOMContentLoaded", onLoad);
  addEventListener("pageshow", onLoad);
  addMessageListener("lumen:theme:unload", function off() {
    removeEventListener("DOMContentLoaded", onLoad);
    removeEventListener("pageshow", onLoad);
    removeMessageListener("lumen:theme:unload", off);
  });
  if (content.document?.readyState !== "loading") report();
})();
