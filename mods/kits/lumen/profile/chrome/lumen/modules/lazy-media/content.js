/* MPL-2.0. Frame script: defer below-the-fold media in the top document until it scrolls into view.
 * Frame scripts only run for the tab's top document, so cross-origin frames (captchas) are never touched. */
(() => {
  const GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  const EMPTY = { IMG: GIF, SOURCE: GIF, VIDEO: "data:,", AUDIO: "data:," }; // never IFRAME/FRAME/EMBED
  const SELECTOR = Object.keys(EMPTY).join(",");
  const SETTLE_MS = 2500;

  const excluded = host => {
    const list = Services.cpmm.sharedData.get("lumen:lazy-media")?.exclude || [];
    host = host.replace(/^www\./, "");
    return list.some(s => host === s || host.endsWith("." + s));
  };

  const onWindow = e => {
    const doc = e.target, win = doc.defaultView;
    if (win !== content || !/^(https?|file):$/.test(win.location.protocol) || excluded(win.location.hostname)) return;

    // Only media waiting below or right of the viewport. Anything parked above/left of the page
    // or hidden is a probe a script needs loaded now (captcha frames, pixels), so it is left alone.
    const deferrable = n => {
      const el = n.tagName === "SOURCE" ? n.parentElement : n;
      if (!el || n.loading === "lazy") return false;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.right < 0 || win.getComputedStyle(el).visibility === "hidden") return false;
      return r.top > win.innerHeight || r.left > win.innerWidth;
    };
    const swap = (n, attr) => {
      const v = n[attr];
      if (v) { n[attr] = EMPTY[n.tagName]; return v; }
    };
    const restore = (n, attr, v) => {
      if (n[attr] !== EMPTY[n.tagName]) return; // the page changed it meanwhile
      if (v) n[attr] = v;
      else { n.removeAttribute(attr); if (n.readyState === 0) n.load?.(); }
    };
    const defer = n => {
      const saved = { src: swap(n, "src"), srcset: n.tagName === "IMG" || n.tagName === "SOURCE" ? swap(n, "srcset") : undefined, poster: n.tagName === "VIDEO" ? swap(n, "poster") : undefined };
      const io = new win.IntersectionObserver(([entry]) => {
        if (!entry || entry.intersectionRatio <= 0) return;
        io.disconnect();
        for (const [attr, v] of Object.entries(saved)) if (attr === "src" || v !== undefined) restore(n, attr, v);
      });
      io.observe(n.tagName === "SOURCE" ? n.parentElement : n);
    };

    let timer = 0;
    const mo = new win.MutationObserver(records => {
      let hit = false;
      for (const rec of records) for (const node of rec.addedNodes) {
        if (node.nodeType !== 1) continue;
        const found = node.matches(SELECTOR) ? [node] : [];
        found.push(...node.querySelectorAll(SELECTOR));
        for (const n of found) if (deferrable(n)) { defer(n); hit = true; }
      }
      if (hit) settle();
    });
    const settle = () => { win.clearTimeout(timer); timer = win.setTimeout(() => mo.disconnect(), SETTLE_MS); };
    mo.observe(doc, { childList: true, subtree: true });
    win.addEventListener("DOMContentLoaded", settle, { once: true });
  };

  addEventListener("DOMWindowCreated", onWindow);
  addMessageListener("lumen:lazy-media:unload", function off() {
    removeEventListener("DOMWindowCreated", onWindow);
    removeMessageListener("lumen:lazy-media:unload", off);
  });
})();
