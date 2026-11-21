/* MPL-2.0. Frame script: report how far the top-level page is scrolled (0..1). */
(() => {
  let last = -1, timer = 0;
  const send = () => {
    timer = 0;
    try {
      const d = content.document.scrollingElement;
      const max = d ? d.scrollHeight - content.innerHeight : 0;
      const f = max > 200 ? Math.min(1, Math.max(0, content.scrollY / max)) : 0; // short pages: no ring
      if (Math.abs(f - last) < 0.01 && f !== 0 && f !== 1) return;
      last = f;
      sendAsyncMessage("lumen:reading-ring:progress", { f: Math.round(f * 1000) / 1000 });
    } catch {}
  };
  const onScroll = e => { if (e.target === content.document && !timer) timer = content.setTimeout(send, 120); };
  const onShow = e => { if (e.target === content.document) { last = -1; send(); } };
  addEventListener("scroll", onScroll, true);
  addEventListener("pageshow", onShow);
  addMessageListener("lumen:reading-ring:unload", function off() {
    removeEventListener("scroll", onScroll, true);
    removeEventListener("pageshow", onShow);
    removeMessageListener("lumen:reading-ring:unload", off);
  });
})();
