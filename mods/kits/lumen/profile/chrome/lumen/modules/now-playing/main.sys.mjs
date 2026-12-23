/* MPL-2.0. Now playing: a toolbar pill for the tab playing media, with
 * previous / play-pause / next (the page's Media Session, via Firefox's
 * MediaController) and click-to-jump. Hidden while nothing plays. */
const ID = "lumen-now-playing";
const XUL = (doc, tag, attrs = {}) => {
  const el = doc.createXULElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export default {
  start(scope, ctx) {
    ctx.widget(scope, {
      id: ID,
      label: "Now playing",
      onBuild(doc) {
        // overflows=false: it stays in the toolbar. Firefox only re-checks what fits on resize, not when
        // the pill appears, and a pill moved to the » menu while hidden can't be reached. style.css makes room.
        const item = XUL(doc, "toolbaritem", { label: "Now playing", removable: "true", overflows: "false", hidden: "true", align: "center" });
        item.append(
          XUL(doc, "image", { class: "lumen-np-icon" }),
          XUL(doc, "label", { class: "lumen-np-title", crop: "end" }),
          XUL(doc, "toolbarbutton", { class: "lumen-np-btn", "data-act": "prev", tooltiptext: "Previous" }),
          XUL(doc, "toolbarbutton", { class: "lumen-np-btn", "data-act": "toggle", tooltiptext: "Play / pause" }),
          XUL(doc, "toolbarbutton", { class: "lumen-np-btn", "data-act": "next", tooltiptext: "Next" }),
        );
        return item;
      },
    });
  },

  window(win, scope) {
    const doc = win.document, gB = win.gBrowser;
    let current = null, off = null;
    const node = () => doc.getElementById(ID);
    const mc = tab => tab?.linkedBrowser?.browsingContext?.mediaController;

    const render = () => {
      const n = node();
      if (!n) return;
      const c = mc(current);
      if (!current || !current.isConnected || !c?.isActive) {
        n.hidden = true;
        return;
      }
      let meta = {};
      try { meta = c.getMetadata() || {}; } catch {} // throws when the page has no metadata
      n.hidden = false;
      n.toggleAttribute("playing", c.isPlaying);
      n.querySelector(".lumen-np-icon").setAttribute("src", current.getAttribute("image") || "");
      const text = meta.title ? (meta.artist ? `${meta.title} · ${meta.artist}` : meta.title) : current.label;
      n.querySelector(".lumen-np-title").setAttribute("value", text);
      n.setAttribute("tooltiptext", `${text}\nClick to go to the tab`);
      const keys = c.supportedKeys || [];
      n.querySelector('[data-act="prev"]').hidden = !keys.includes("previoustrack");
      n.querySelector('[data-act="next"]').hidden = !keys.includes("nexttrack");
    };
    const follow = tab => {
      off?.();
      current = tab;
      const c = mc(tab);
      if (c) {
        const h = () => render();
        for (const t of ["playbackstatechange", "metadatachange", "supportedkeyschange", "deactivated"]) c.addEventListener(t, h);
        off = () => { for (const t of ["playbackstatechange", "metadatachange", "supportedkeyschange", "deactivated"]) c.removeEventListener(t, h); };
      }
      render();
    };
    scope.add(() => { off?.(); const n = node(); if (n) n.hidden = true; });

    scope.listen(gB.tabContainer, "TabAttrModified", e => {
      if (!e.detail?.changed?.includes("soundplaying")) return;
      if (e.target.hasAttribute("soundplaying") && e.target !== current) follow(e.target);
      else render();
    });
    scope.listen(gB.tabContainer, "TabClose", e => { if (e.target === current) follow([...gB.tabs].find(t => t !== current && t.hasAttribute("soundplaying")) || null); });
    scope.listen(doc, "command", e => {
      const n = node();
      if (!n || !n.contains(e.target)) return;
      const c = mc(current), act = e.target.getAttribute("data-act");
      if (!c) return;
      if (act === "toggle") c.isPlaying ? c.pause() : c.play();
      else if (act === "next") c.nextTrack();
      else if (act === "prev") c.prevTrack();
    });
    scope.listen(doc, "click", e => {
      const n = node();
      if (e.button === 0 && n?.contains(e.target) && !e.target.closest(".lumen-np-btn") && current) gB.selectedTab = current;
    });
    follow([...gB.tabs].find(t => t.hasAttribute("soundplaying")) || null);
  },
};
