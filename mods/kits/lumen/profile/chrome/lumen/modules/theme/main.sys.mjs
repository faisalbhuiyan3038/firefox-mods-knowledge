/* MPL-2.0. Theme: Islands / Prism for every layout (spec: docs/05-concept-spec.md).
 *
 * Layout (top / left / right) is Firefox's own: horizontal tabs, or native
 * vertical tabs on either side. Choosing it here writes Firefox's prefs (and
 * restores them when the module is switched off); the CSS reacts to the real
 * state, so Firefox's own "Turn on vertical tabs" keeps working too.
 */
import { contentScript, frameTint, h, listen, userPref } from "../../core/ui.sys.mjs";

const XHTML = "http://www.w3.org/1999/xhtml";

/** Dominant saturated colour of an image, as [r,g,b], or null. */
function faviconColor(win, url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const img = new win.Image();
    const timer = win.setTimeout(() => resolve(null), 2500);
    img.onerror = () => { win.clearTimeout(timer); resolve(null); };
    img.onload = () => {
      win.clearTimeout(timer);
      try {
        const c = win.document.createElementNS(XHTML, "canvas");
        c.width = c.height = 16;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data;
        let r = 0, gr = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
          const wt = (max - min) / 255 + 0.02; // a colourful logo beats its white/black background
          r += d[i] * wt; gr += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
        }
        resolve(w > 0.5 ? [r / w, gr / w, b / w].map(Math.round) : null);
      } catch { resolve(null); }
    };
    img.src = url;
  });
}

/** CSS colour string → [r,g,b] through a 1px canvas (any syntax the page used). */
function parseColor(win, str) {
  if (!str || str.length > 64 || !win.CSS.supports("color", str)) return null;
  const c = win.document.createElementNS(XHTML, "canvas");
  c.width = c.height = 1;
  const g = c.getContext("2d");
  g.fillStyle = str;
  g.fillRect(0, 0, 1, 1);
  const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
  return a < 200 ? null : [r, gg, b];
}

/** Token overrides for privileged in-content pages. User sheet → !important. */
function contentCSS(concept, accent, r, scheme) {
  const pages = ["about:preferences", "about:settings", "about:addons", "about:downloads", "about:logins", "about:profiles",
    "about:support", "about:config", "about:newtab", "about:home", "about:privatebrowsing", "about:welcome", "about:firefoxview"];
  const prism = concept === "prism";
  // One colour for the page *and* the canvas token: sticky headers paint the token.
  const bg = prism ? `color-mix(in oklch, ${accent} 7%, light-dark(#efedf6, #110e1c))` : "light-dark(#eceef3, #0d0e14)";
  const box = prism ? `color-mix(in oklch, ${accent} 6%, light-dark(#ffffff, #1a1626))` : "light-dark(#ffffff, #161722)";
  return `@-moz-document ${pages.map(p => `url-prefix("${p}")`).join(", ")} {
  :root {
    ${scheme === "auto" ? "" : `color-scheme: ${scheme} !important;`}
    --color-accent-primary: ${accent} !important;
    --color-accent-primary-hover: color-mix(in oklch, ${accent} 85%, white) !important;
    --color-accent-primary-active: color-mix(in oklch, ${accent} 80%, black) !important;
    --focus-outline-color: ${accent} !important;
    --border-radius-small: ${Math.round(r * 0.5)}px !important;
    --border-radius-medium: ${Math.round(r * 0.75)}px !important;
    --border-radius-large: ${r}px !important;
    --background-color-canvas: ${bg} !important;
    --background-color-box: ${box} !important;
  }
  body { background: ${bg} !important; }
  moz-card { border-radius: ${r}px !important; }
  @media (prefers-reduced-motion: no-preference) {
    moz-card, addon-card { animation: lumen-rise .32s cubic-bezier(.2,.8,.2,1) backwards; }
    @keyframes lumen-rise { from { opacity: 0; translate: 0 8px; } }
  }
}`;
}

/*
 * Quick actions at the top of the page context menu (from the concepts):
 * Islands shows them as rows with their shortcut, Prism as a row of tiles.
 * Each one runs Firefox's own command, so behaviour stays native.
 */
const ACTIONS = [
  { id: "peek", label: "Peek link", tile: "Peek", accel: "Alt Click", run: (win, cm) => win.lumenPeek?.(cm.linkURL), when: win => !!win.lumenPeek },
  { id: "split", label: "Open in split view", tile: "Split", native: "context-openlinkinsplitview" },
  { id: "copy", label: "Copy clean link", tile: "Copy", native: "context-stripOnShareLink", fallback: "context-copylink" },
  { id: "save", label: "Bookmark link", tile: "Save", native: "context-bookmarklink" },
];

function contextActions(win, scope, concept) {
  const doc = win.document;
  const menu = doc.getElementById("contentAreaContextMenu");
  if (!menu) return;
  const group = doc.createXULElement("menugroup");
  group.id = "lumen-ctx-actions";
  group.setAttribute("lumen-style", concept === "prism" ? "tiles" : "rows");
  if (concept === "prism") group.setAttribute("orient", "horizontal");
  else group.setAttribute("orient", "vertical");
  const items = ACTIONS.map(a => {
    const mi = doc.createXULElement("menuitem");
    mi.id = `lumen-ctx-${a.id}`;
    mi.className = "lumen-ctx-action";
    mi.setAttribute("label", concept === "prism" ? a.tile : a.label);
    if (a.accel && concept !== "prism") mi.setAttribute("acceltext", a.accel);
    mi.addEventListener("command", () => {
      const cm = win.gContextMenu;
      if (a.run) return a.run(win, cm);
      (usable(a.native) || usable(a.fallback))?.doCommand();
    });
    group.append(mi);
    return [a, mi];
  });
  // A native item Firefox offers here (present, shown, enabled), or null.
  const usable = id => {
    const el = id && doc.getElementById(id);
    return el && !el.hidden && el.getAttribute("disabled") !== "true" ? el : null;
  };
  const sep = doc.createXULElement("menuseparator");
  sep.id = "lumen-ctx-sep";
  menu.prepend(group, sep);
  scope.node(group);
  scope.node(sep);
  // Native entries we stand in for are hidden while the menu is open, so nothing appears twice.
  let tucked = [];
  const untuck = () => { for (const el of tucked) el.hidden = false; tucked = []; };
  scope.listen(menu, "popupshowing", e => {
    if (e.target !== menu) return;
    untuck();
    const cm = win.gContextMenu;
    const onLink = !!cm?.onLink && /^https?:/.test(cm.linkURL || "");
    let shown = 0;
    for (const [a, mi] of items) {
      const target = a.when ? null : usable(a.native) || usable(a.fallback);
      const ok = onLink && (a.when ? a.when(win) : !!target);
      mi.hidden = !ok;
      if (!ok) continue;
      shown++;
      for (const id of [a.native, a.fallback === "context-copylink" ? null : a.fallback]) {
        const el = id && doc.getElementById(id);
        if (el && !el.hidden) { el.hidden = true; tucked.push(el); }
      }
    }
    group.hidden = sep.hidden = !shown;
  });
  scope.listen(menu, "popuphidden", e => { if (e.target === menu) untuck(); });
  scope.add(untuck);
}

export default {
  start(scope, ctx) {
    const layout = ctx.opt("layout");
    userPref(scope, "sidebar.revamp", true);
    userPref(scope, "sidebar.verticalTabs", layout !== "top");
    if (layout !== "top") userPref(scope, "sidebar.position_start", layout === "left");

    const accent = /^#[0-9a-f]{3,8}$/i.test(ctx.opt("accent")) ? ctx.opt("accent") : "#8b7bff";
    const r = Math.max(0, Math.min(ctx.opt("radius"), 32));
    const css = contentCSS(ctx.opt("concept"), accent, r, ctx.opt("scheme"));
    const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
    const uri = Services.io.newURI("data:text/css;charset=utf-8," + encodeURIComponent(css));
    sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    scope.add(() => { if (sss.sheetRegistered(uri, sss.USER_SHEET)) sss.unregisterSheet(uri, sss.USER_SHEET); });
  },

  window(win, scope, ctx) {
    const doc = win.document, root = doc.documentElement, gB = win.gBrowser;
    const concept = ctx.opt("concept");
    scope.attr(root, "lumen-theme", concept);
    scope.attr(root, "lumen-scheme", ctx.opt("scheme"));
    scope.attr(root, "lumen-density", ctx.opt("density"));
    if (ctx.opt("glass")) scope.attr(root, "lumen-glass", "");
    const accent = win.CSS.supports("color", ctx.opt("accent")) ? ctx.opt("accent") : "#8b7bff";
    scope.cssVar(root, "--lumen-accent", accent);
    scope.cssVar(root, "--lumen-gap", Math.max(0, Math.min(ctx.opt("gap"), 32)) + "px");
    scope.cssVar(root, "--lumen-radius", Math.max(0, Math.min(ctx.opt("radius"), 32)) + "px");

    // Real layout, whoever changed it (us, Firefox's own toggle, about:config).
    const layout = () => {
      const vertical = Services.prefs.getBoolPref("sidebar.verticalTabs", false);
      const start = Services.prefs.getBoolPref("sidebar.position_start", true);
      root.setAttribute("lumen-layout", !vertical ? "top" : start ? "left" : "right");
    };
    layout();
    scope.pref("sidebar.verticalTabs", layout);
    scope.pref("sidebar.position_start", layout);
    scope.add(() => root.removeAttribute("lumen-layout"));

    contextActions(win, scope, concept);

    // The concept's shortcut hint at the end of the address bar (hidden while typing).
    const box = doc.querySelector("#urlbar .urlbar-input-container");
    if (box && concept === "islands") {
      const key = doc.getElementById("focusURLBar");
      let text = "Ctrl L";
      try { text = ChromeUtils.importESModule("resource://gre/modules/ShortcutUtils.sys.mjs").ShortcutUtils.prettifyShortcut(key).replace(/\+/g, " "); } catch {}
      scope.node(box.appendChild(h(doc, "span", { class: "lumen-urlbar-key", "aria-hidden": "true", text })));
    }

    // ── Frame tint
    const tint = ctx.opt("tint");
    const useSite = tint === "site" || (tint === "auto" && concept === "prism");
    if (!useSite) return;
    scope.attr(root, "lumen-sitecolor", "");
    const themeColors = new WeakMap(); // browser.permanentKey -> { url, color }
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:theme:color", (data, browser) => {
      if (!browser?.permanentKey) return;
      themeColors.set(browser.permanentKey, { url: data?.url || "", color: data?.color || "" });
      if (browser === gB.selectedBrowser) update();
    });
    let token = 0;
    const update = async () => {
      const my = ++token;
      const browser = gB.selectedBrowser;
      const tc = themeColors.get(browser.permanentKey);
      // A report from the previous page of this tab is stale.
      let rgb = tc && tc.url === browser.currentURI?.spec ? parseColor(win, tc.color) : null;
      let out = rgb && frameTint(rgb);
      if (!out) {
        rgb = await faviconColor(win, gB.selectedTab.getAttribute("image"));
        if (my !== token) return;
        out = rgb && frameTint(rgb);
      }
      if (out) root.style.setProperty("--lumen-site", out);
      else root.style.removeProperty("--lumen-site"); // greys and no favicon: the accent
    };
    scope.listen(gB.tabContainer, "TabSelect", update);
    scope.listen(gB.tabContainer, "TabAttrModified", e => {
      if (e.target === gB.selectedTab && e.detail?.changed?.includes("image")) update();
    });
    scope.add(() => root.style.removeProperty("--lumen-site"));
    update();
  },
};
