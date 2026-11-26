/* MPL-2.0. Peek (after Arc Peek / Zen Glance; motion and controls after VividPeek).
 *
 * A peeked link opens in a REAL tab that becomes the selected tab, so Firefox
 * paints it natively; it is shown as a floating card and kept out of the tab
 * strip. Behind it sits a dimmed snapshot of the page you came from (Firefox
 * paints only one tab panel at a time, outside split view; verified).
 *   Rail (right of the card): close, open in tab / here / background, split,
 *     reload / back / forward, copy link, Reader view, Translate (Firefox's own).
 *   Scroll on the backdrop → the card shrinks into an island pill and the real
 *     page behind is selected again; click the pill (or the tab badge) to restore.
 *   Close / Esc / Ctrl+W / click outside / switching tabs → the peek tab is closed.
 */
import { animate, contentScript, h, listen, systemPrincipal, tell, toast } from "../../core/ui.sys.mjs";

// Under-damped spring (stiffness 200, damping 18, ζ≈.64, ~3% overshoot), baked into the
// keyframes so the compositor only interpolates linearly.
const W0 = Math.sqrt(200), ZETA = 18 / (2 * W0), WD = W0 * Math.sqrt(1 - ZETA ** 2);
const spring = t => (t >= 1 ? 1 : 1 - Math.exp(-ZETA * W0 * t / 0.55) * Math.cos(WD * t / 0.55));
const easeOutQuart = t => 1 - (1 - t) ** 4;

/** Keyframes flying a box (transform-origin 0 0, at rect `to`) out of / back into rect `src`. */
export function flight(src, to, { open = true, radius = 14, steps = 60 } = {}) {
  const s = Math.min(Math.max(src.width / to.width, 0.06), Math.max(src.height / to.height, 0.06), 1);
  const tx = src.left + src.width / 2 - (to.left + to.width * s / 2);
  const ty = src.top + src.height / 2 - (to.top + to.height * s / 2);
  const arc = Math.min(Math.hypot(tx, ty) * 0.12, 12);
  const r0 = Math.min(Math.max(src.height / 2, 8), 18);
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const p = i / steps, e = open ? spring(p) : easeOutQuart(p);
    const k = open ? 1 - e : e; // 1 = sitting on the link
    frames.push({
      offset: p,
      transform: `translate(${tx * k}px, ${ty * k - arc * (1 - (2 * k - 1) ** 2)}px) scale(${1 + (s - 1) * k})`,
      borderRadius: `${radius + (r0 - radius) * k}px`,
      opacity: open ? 0.94 + 0.06 * Math.min(e, 1) : p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4,
    });
  }
  return frames;
}

const ISLAND_W = 340, ISLAND_H = 42, ISLAND_TOP = 12;
const MORPH = "cubic-bezier(.22,.61,.36,1)";
const DIM = "brightness(.5) saturate(.8) blur(2px)";
const lazyModule = url => { try { return ChromeUtils.importESModule(url); } catch { return {}; } };

export default {
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    const autoOpen = ctx.opt("autoOpen").split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    const base = {
      mod: ctx.opt("modifier"), longPress: ctx.opt("longPress"), button: ctx.opt("longPressButton"),
      auto: autoOpen.filter(s => s !== "pin").map(s => s.replace(/^\*\./, "").replace(/^www\./, "")),
    };
    const push = browser => tell(browser, "lumen:peek:config", { ...base, pinned: autoOpen.includes("pin") && !!gB.getTabForBrowser(browser)?.pinned });
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:peek:hello", (_d, browser) => push(browser));
    for (const tab of gB.tabs) push(tab.linkedBrowser);
    for (const t of ["TabPinned", "TabUnpinned"]) scope.listen(gB.tabContainer, t, e => push(e.target.linkedBrowser));

    const box = doc.getElementById("tabbrowser-tabbox");
    const deck = doc.getElementById("tabbrowser-tabpanels");
    const scaled = () => (ctx.opt("scaleBackground") ? "scale(.97)" : "none");
    scope.attr(box, "lumen-peek-scale", ctx.opt("scaleBackground") ? "" : null);
    let cur = null; // { tab, from, panel, shot, rail, b (buttons), island, badge, geo, src, minimized, busy }

    const radiusOf = el => parseFloat(win.getComputedStyle(el).borderTopLeftRadius) || 14;
    const place = c => {
      const r = box.getBoundingClientRect();
      const w = Math.min(1100, r.width * 0.8), hh = r.height * 0.9;
      c.geo = { l: (r.width - w) / 2, t: (r.height - hh) / 2, w, hh };
      for (const [k, v] of Object.entries({ l: c.geo.l, t: c.geo.t, w, h: hh })) box.style.setProperty(`--lumen-peek-${k}`, `${v}px`);
    };
    const cardRect = c => ({ left: c.geo.l, top: c.geo.t, width: c.geo.w, height: c.geo.hh });
    const showCard = c => { box.setAttribute("lumen-peeking", ""); c.panel.setAttribute("lumen-peek-card", ""); c.rail.hidden = false; };
    const hideCard = c => {
      box.removeAttribute("lumen-peeking");
      c.panel.removeAttribute("lumen-peek-card");
      c.panel.getAnimations().forEach(a => a.cancel());
      c.rail.hidden = true;
      c.shot?.remove();
      c.shot = null;
    };
    const teardown = c => {
      c.ro.disconnect();
      hideCard(c);
      c.rail.remove();
      c.island.remove();
      c.badge.remove();
      for (const k of ["l", "t", "w", "h"]) box.style.removeProperty(`--lumen-peek-${k}`);
      box.removeAttribute("lumen-peek-home");
      c.from.removeAttribute("lumen-peek-parent");
      c.tab.removeAttribute("lumen-peek");
    };
    const drop = tab => { if (tab.isConnected && !tab.closing) gB.removeTab(tab, { animate: false, skipSessionStore: true }); };
    const setIsland = (c, on) => {
      c.island.style.transition = "none"; // it takes over from the morph in place: no entrance of its own
      c.island.classList.toggle("visible", on);
      c.island.getBoundingClientRect();
      c.island.style.transition = "";
    };

    const close = () => {
      if (!cur) return;
      const c = cur;
      cur = null;
      if (c.minimized) { teardown(c); return drop(c.tab); }
      const done = () => { teardown(c); if (c.from.isConnected) gB.selectedTab = c.from; drop(c.tab); };
      const a = animate(c.panel, flight(c.src, cardRect(c), { open: false, radius: radiusOf(c.panel) }), { duration: 240, easing: "linear", fill: "forwards" });
      animate(c.shot, [{ filter: DIM, transform: scaled() }, { filter: "none", transform: "none" }], { duration: 240, fill: "forwards" });
      animate(c.rail, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
      a ? (a.onfinish = done) : done();
    };
    const moveNext = c => { try { gB.moveTabTo(c.tab, { tabIndex: c.from.elementIndex + 1 }); } catch {} };
    // The peek tab already is a real, selected tab: promoting only removes the card.
    const promote = mode => {
      if (!cur || cur.minimized) return;
      const c = cur;
      cur = null;
      if (mode === "background") {
        const fin = () => { teardown(c); moveNext(c); if (c.from.isConnected) gB.selectedTab = c.from; };
        const a = animate(c.panel, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(24px) scale(.9)" }], { duration: 300, fill: "forwards" });
        animate(c.shot, [{ filter: DIM, transform: scaled() }, { filter: "none", transform: "none" }], { duration: 300, fill: "forwards" });
        return a ? (a.onfinish = fin) : fin();
      }
      const before = c.panel.getBoundingClientRect();
      teardown(c);
      moveNext(c);
      if (mode === "split" && c.from.isConnected) {
        try { gB.addTabSplitView([c.from, c.tab], { insertBefore: c.from }); } catch (e) { console.error("[lumen:peek] split", e); }
        return;
      }
      // FLIP: the card grows into the full page.
      const after = c.panel.getBoundingClientRect();
      if (after.width && after.height) {
        animate(c.panel, [
          { transformOrigin: "0 0", transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})` },
          { transformOrigin: "0 0", transform: "none" },
        ], { duration: 340, easing: "cubic-bezier(.16,.88,.22,1)" });
      }
      c.tab.linkedBrowser.focus();
    };
    const openHere = () => {
      const c = cur;
      if (!c || c.minimized) return;
      try { c.from.linkedBrowser.fixupAndLoadURIString(c.tab.linkedBrowser.currentURI.spec, { triggeringPrincipal: systemPrincipal() }); } catch (e) { console.error("[lumen:peek] open here", e); }
      close();
    };

    // Scroll on the backdrop: the card is clipped down to the island pill (content is never
    // distorted), then the real page behind takes over from its snapshot.
    const pillFrames = c => {
      const x = (c.geo.w - ISLAND_W) / 2;
      return [
        { clipPath: `inset(0px 0px 0px 0px round ${radiusOf(c.panel)}px)`, transform: "none" },
        { clipPath: `inset(${ISLAND_TOP}px ${x}px ${c.geo.hh - ISLAND_TOP - ISLAND_H}px ${x}px round ${ISLAND_H / 2}px)`, transform: `translateY(${-c.geo.t}px)` },
      ];
    };
    const minimize = () => {
      const c = cur;
      if (!c || c.minimized || c.busy) return;
      c.busy = true;
      const a = animate(c.panel, pillFrames(c), { duration: 360, easing: MORPH, fill: "forwards" });
      animate(c.shot, [{ filter: DIM, transform: scaled() }, { filter: "none", transform: "none" }], { duration: 360, easing: MORPH, fill: "forwards" });
      animate(c.rail, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
      const fin = () => {
        c.busy = false;
        if (cur !== c) return;
        c.minimized = true;
        setIsland(c, true);
        gB.selectedTab = c.from; // first, so the un-carded peek panel never paints full size
        hideCard(c);
        refresh(c);
      };
      a ? (a.onfinish = fin) : fin();
    };
    const restore = async () => {
      const c = cur;
      if (!c?.minimized || c.busy) return;
      c.busy = true;
      if (gB.selectedTab !== c.from) {
        gB.selectedTab = c.from;
        await new Promise(r => win.requestAnimationFrame(() => win.requestAnimationFrame(r)));
      }
      c.shot = await snapshot(c.from);
      if (cur !== c) return;
      box.prepend(c.shot);
      c.minimized = false;
      place(c);
      showCard(c);
      gB.selectedTab = c.tab;
      setIsland(c, false);
      box.removeAttribute("lumen-peek-home");
      animate(c.panel, pillFrames(c).reverse(), { duration: 380, easing: MORPH });
      animate(c.shot, [{ filter: "none", transform: "none" }, { filter: DIM, transform: scaled() }], { duration: 380, easing: MORPH });
      animate(c.rail, [{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: 220, delay: 220, fill: "backwards" });
      c.busy = false;
      c.tab.linkedBrowser.focus();
    };

    const snapshot = async from => {
      const canvas = h(doc, "canvas", { class: "lumen-peek-shot", "aria-hidden": "true" });
      try {
        const r = from.linkedBrowser.getBoundingClientRect(), dpr = win.devicePixelRatio || 1;
        const bmp = await from.linkedBrowser.browsingContext.currentWindowGlobal.drawSnapshot(null, dpr, "white");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        canvas.getContext("2d").drawImage(bmp, 0, 0);
        bmp.close?.();
        canvas.style.width = `${r.width}px`;
        canvas.style.height = `${r.height}px`;
      } catch {} // privileged or blank pages may refuse: the dimmed frame alone is fine
      return canvas;
    };

    // ── Firefox's own Reader view and full-page Translations, on the peek tab
    const translationsFor = browser => {
      if (!Services.prefs.getBoolPref("browser.translations.enable", false)) return null;
      const { TranslationsParent } = lazyModule("resource://gre/actors/TranslationsParent.sys.mjs");
      try {
        if (!TranslationsParent?.getIsTranslationsEngineSupported() || TranslationsParent.isFullPageTranslationsRestrictedForPage(browser)) return null;
        return { TranslationsParent, actor: TranslationsParent.getTranslationsActor(browser) };
      } catch { return null; }
    };
    const translate = async c => {
      const t = translationsFor(c.tab.linkedBrowser);
      if (!t) return;
      if (t.actor.languageState?.requestedLanguagePair) return t.actor.restorePage();
      const tags = await t.actor.getLangTags();
      const source = tags?.docLangTag;
      const target = tags?.userLangTag || (await t.TranslationsParent.getTopPreferredSupportedToLang({ excludeLangTags: [source] }));
      if (!source || !tags.isDocLangTagSupported) return toast(win, "Translations can't detect a supported language on this page.");
      if (source === target) return toast(win, "This page is already in your language.");
      t.actor.translate({ sourceLanguage: source, targetLanguage: target }, false);
    };
    const toggleReader = e => lazyModule("resource:///actors/AboutReaderParent.sys.mjs").AboutReaderParent?.toggleReaderMode(e);

    const feedback = (el, cls, ms = 800) => {
      el.classList.remove(cls);
      el.getBoundingClientRect(); // restart the animation
      el.classList.add(cls);
      win.setTimeout(() => el.classList.remove(cls), ms);
    };
    const buildRail = c => {
      const b = {};
      const mk = (name, label, fn) => (b[name] = h(doc, "button", {
        class: `lumen-peek-btn lumen-peek-${name}`, title: label, "aria-label": label,
        onclick: e => { e.stopPropagation(); fn(e); },
      }));
      const group = (main, ...more) => h(doc, "div", { class: "lumen-peek-group" }, [main, h(doc, "div", { class: "lumen-peek-more" }, more)]);
      const br = () => c.tab.linkedBrowser;
      c.b = b;
      return h(doc, "div", { class: "lumen-peek-rail", role: "toolbar", "aria-label": "Peek", "aria-orientation": "vertical" }, [
        mk("close", "Close peek (Esc)", close),
        group(mk("open", "Open in new tab", () => promote("tab")),
          mk("here", "Open here, in the page behind", openHere),
          mk("background", "Open in a background tab", () => promote("background"))),
        mk("split", "Open in split view", () => promote("split")),
        group(mk("reload", "Reload", () => { br().reload(); feedback(b.reload, "spin"); }),
          mk("back", "Back", () => { br().goBack(); feedback(b.back, "bump"); }),
          mk("forward", "Forward", () => { br().goForward(); feedback(b.forward, "bump"); })),
        mk("copy", "Copy link", () => {
          Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(br().currentURI.spec);
          feedback(b.copy, "copied", 1400);
        }),
        mk("reader", "Reader view", toggleReader),
        mk("translate", "Translate page", () => translate(c)),
      ]);
    };
    const buildIsland = c => {
      const close_ = h(doc, "button", { class: "lumen-peek-island-close", title: "Close peek", "aria-label": "Close peek", onclick: e => { e.stopPropagation(); close(); } });
      c.islandIcon = h(doc, "img", { class: "lumen-peek-island-icon", alt: "" });
      c.islandTitle = h(doc, "span", { class: "lumen-peek-island-title" });
      c.islandSpin = h(doc, "span", { class: "lumen-peek-island-spin", "aria-hidden": "true" }, [h(doc, "span", { class: "lumen-peek-island-spinner" }), close_]);
      return h(doc, "div", { class: "lumen-peek-island", role: "button", tabindex: "0", title: "Restore peek", onclick: restore, onkeydown: e => { if (e.key === "Enter" || e.key === " ") restore(); } },
        [c.islandIcon, c.islandTitle, c.islandSpin]);
    };
    const buildBadge = c => {
      const badge = h(doc, "img", {
        class: "lumen-peek-badge", alt: "", title: "Peek open: click to show it",
        onmousedown: e => { e.stopPropagation(); e.preventDefault(); },
        onclick: e => { e.stopPropagation(); if (cur === c) c.minimized ? restore() : c.tab.linkedBrowser.focus(); },
      });
      const label = c.from.querySelector(".tab-label-container");
      label ? label.after(badge) : c.from.querySelector(".tab-content")?.append(badge);
      return badge;
    };
    const refresh = c => {
      const br = c.tab.linkedBrowser, spec = br.currentURI?.spec || "";
      const icon = c.tab.image || "chrome://global/skin/icons/defaultFavicon.svg";
      c.b.back.disabled = !br.canGoBack;
      c.b.forward.disabled = !br.canGoForward;
      const reading = spec.startsWith("about:reader");
      c.b.reader.hidden = !(reading || br.isArticle);
      c.b.reader.classList.toggle("active", reading);
      const t = translationsFor(br);
      c.b.translate.hidden = !t;
      c.b.translate.classList.toggle("active", !!t?.actor.languageState?.requestedLanguagePair);
      c.islandTitle.textContent = c.tab.label;
      if (c.islandIcon.src !== icon) c.islandIcon.src = c.badge.src = icon;
      c.islandSpin.classList.toggle("busy", c.tab.hasAttribute("busy"));
    };
    scope.interval(win, () => cur && refresh(cur), 500);

    const open = async (url, data = {}) => {
      if (cur) close();
      const from = gB.selectedTab;
      const shot = await snapshot(from);
      const tab = gB.addTab(url, { triggeringPrincipal: systemPrincipal(), ownerTab: from, relatedToCurrent: true, skipAnimation: true });
      tab.setAttribute("lumen-peek", "");
      from.setAttribute("lumen-peek-parent", "");
      const c = { tab, from, shot, panel: gB.getPanel(tab.linkedBrowser), minimized: false, busy: false };
      c.rail = buildRail(c);
      c.island = buildIsland(c);
      c.badge = buildBadge(c);
      box.prepend(shot);
      box.append(c.rail, c.island);
      c.ro = new win.ResizeObserver(() => place(c));
      c.ro.observe(box);
      place(c);
      showCard(c);
      cur = c;
      gB.selectedTab = tab;
      refresh(c);

      // Fly out of the link (or the middle of the page when there is none, e.g. the context menu).
      const r = box.getBoundingClientRect(), q = data.rect;
      c.src = q ? { left: q.left - win.mozInnerScreenX - r.left, top: q.top - win.mozInnerScreenY - r.top, width: Math.max(q.width, 1), height: Math.max(q.height, 1) }
        : { left: r.width / 2 - 80, top: r.height / 2 - 20, width: 160, height: 40 };
      animate(c.panel, flight(c.src, cardRect(c), { open: true, radius: radiusOf(c.panel) }), { duration: 260, easing: "linear" });
      animate(shot, [{ filter: "none", transform: "none" }, { filter: DIM, transform: scaled() }], { duration: 350, easing: "cubic-bezier(.16,.88,.22,1)" });
      animate(c.rail, [{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: 220, delay: 140, fill: "backwards" });
    };
    win.lumenPeek = url => { if (/^https?:/.test(url || "")) open(url); };
    scope.add(() => delete win.lumenPeek);

    listen(scope, win, "lumen:peek:open", (data, browser) => {
      if (browser !== gB.selectedBrowser || typeof data?.url !== "string" || !/^https?:/.test(data.url)) return;
      open(data.url, data);
    });
    // Outside the card, input lands on the panel deck or the snapshot. Only a click whose
    // press also started outside counts: releasing a long-press must not close the peek.
    let downOutside = false;
    const outside = t => !!cur && !cur.minimized && (t === deck || t === cur.shot);
    scope.listen(box, "mousedown", e => { downOutside = outside(e.target); }, true);
    scope.listen(box, "click", e => { if (downOutside && outside(e.target)) close(); downOutside = false; }, true);
    scope.listen(box, "wheel", e => { if (outside(e.target)) minimize(); }, { capture: true, passive: true });
    scope.listen(win, "keydown", e => {
      if (!cur || cur.minimized) return;
      const accelW = e.key.toLowerCase() === "w" && (Services.appinfo.OS === "Darwin" ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey;
      if (e.key === "Escape" || accelW) { e.preventDefault(); e.stopPropagation(); close(); }
    }, true);
    // Selecting any other tab ends an open peek; a minimized one waits on its island.
    scope.listen(gB.tabContainer, "TabSelect", e => {
      if (!cur) return;
      if (!cur.minimized) { if (e.target !== cur.tab) close(); return; }
      if (e.target === cur.tab) return restore(); // reached the hidden tab some other way (Ctrl+Tab)
      box.toggleAttribute("lumen-peek-home", e.target === cur.from);
    });
    scope.listen(gB.tabContainer, "TabClose", e => { if (cur && (e.target === cur.tab || e.target === cur.from)) close(); });
    scope.add(() => { if (cur) { const c = cur; cur = null; teardown(c); drop(c.tab); } });
  },
};
