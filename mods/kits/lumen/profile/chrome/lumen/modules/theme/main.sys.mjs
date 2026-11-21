/* MPL-2.0. Theme: Islands / Prism for every layout.
 *
 * Layout (top / left / right) is Firefox's own: horizontal tabs, or native
 * vertical tabs on either side. Choosing it here writes Firefox's prefs (and
 * restores them when the module is switched off); the CSS reacts to the real
 * state, so Firefox's own "Turn on vertical tabs" keeps working too.
 */
import { contentScript, listen } from "../../core/ui.sys.mjs";

const XHTML = "http://www.w3.org/1999/xhtml";
const FONTS = { islands: '"Lumen Geist", "Segoe UI Variable Text", system-ui, sans-serif', prism: '"Lumen Manrope", "Segoe UI Variable Text", system-ui, sans-serif' };

/** Set a user pref for the scope's lifetime, restoring the previous user value afterwards. */
function userPref(scope, name, value) {
  const P = Services.prefs;
  const had = P.prefHasUserValue(name), old = had ? P.getBoolPref(name) : null;
  P.setBoolPref(name, value);
  scope.add(() => (had ? P.setBoolPref(name, old) : P.clearUserPref(name)));
}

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

/** Token overrides for privileged in-content pages. User sheet → !important. */
function contentCSS(concept, accent, r, scheme, fonts) {
  const pages = ["about:preferences", "about:settings", "about:addons", "about:downloads", "about:logins", "about:profiles",
    "about:support", "about:config", "about:newtab", "about:home", "about:privatebrowsing", "about:welcome", "about:firefoxview"];
  const prism = concept === "prism";
  // Fonts only where chrome:// is reachable (parent-process pages); others keep a system stack.
  const font = prism ? '"Lumen Manrope"' : '"Lumen Geist"';
  const file = prism ? "Manrope-Variable.woff2" : "Geist-Variable.woff2";
  return `@-moz-document ${pages.map(p => `url-prefix("${p}")`).join(", ")} {
  ${fonts ? `@font-face { font-family: ${font}; src: url("chrome://lumen/content/fonts/${file}") format("woff2"); font-weight: 100 900; }` : ""}
  :root {
    ${scheme === "auto" ? "" : `color-scheme: ${scheme} !important;`}
    --color-accent-primary: ${accent} !important;
    --color-accent-primary-hover: color-mix(in oklch, ${accent} 85%, white) !important;
    --color-accent-primary-active: color-mix(in oklch, ${accent} 80%, black) !important;
    --focus-outline-color: ${accent} !important;
    --border-radius-small: ${Math.round(r * 0.5)}px !important;
    --border-radius-medium: ${Math.round(r * 0.75)}px !important;
    --border-radius-large: ${r}px !important;
    --border-radius-circle: 9999px !important;
    --card-border-radius: ${r}px !important;
    --button-border-radius: ${prism ? "9999px" : Math.round(r * 0.6) + "px"} !important;
    --background-color-canvas: light-dark(#eceef3, #0d0e14) !important;
    --background-color-box: light-dark(#ffffff, #161722) !important;
    ${fonts ? `--font-family-system: ${font}, system-ui, sans-serif !important;` : ""}
  }
  ${fonts ? `:root, body { font-family: ${font}, "Segoe UI Variable Text", system-ui, sans-serif !important; }` : ""}
  /* Flat on purpose: page sections paint the canvas colour, a gradient would show seams. */
  body { background: ${prism ? `color-mix(in oklch, ${accent} 8%, light-dark(#eceaf5, #0f0c1c))` : "light-dark(#eceef3, #0d0e14)"} !important; }
  moz-card, .card, setting-group, addon-card .card { border-radius: ${r}px !important; }
  moz-card { box-shadow: 0 1px 0 light-dark(rgb(0 0 0 / .04), transparent), 0 10px 30px light-dark(rgb(30 30 60 / .08), rgb(0 0 0 / .25)) !important; }
  moz-page-nav-button, .category, button-group button { border-radius: ${Math.round(r * 0.7)}px !important; }
  @media (prefers-reduced-motion: no-preference) {
    moz-card, addon-card { animation: lumen-rise .32s cubic-bezier(.2,.8,.2,1) backwards; }
    @keyframes lumen-rise { from { opacity: 0; translate: 0 8px; } }
  }
}`;
}

export default {
  start(scope, ctx) {
    const layout = ctx.opt("layout");
    userPref(scope, "sidebar.revamp", true);
    userPref(scope, "sidebar.verticalTabs", layout !== "top");
    if (layout !== "top") userPref(scope, "sidebar.position_start", layout === "left");

    // In-content pages (Settings, Add-ons, New Tab…) share the design tokens:
    // one global sheet, scoped with @-moz-document, built from the options.
    const accent = /^#[0-9a-f]{3,8}$/i.test(ctx.opt("accent")) ? ctx.opt("accent") : "#8b7bff";
    const r = Math.max(0, Math.min(ctx.opt("radius"), 32));
    const css = contentCSS(ctx.opt("concept"), accent, r, ctx.opt("scheme"), ctx.opt("fonts"));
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
    if (ctx.opt("fonts")) scope.attr(root, "lumen-fonts", "");
    const accent = win.CSS.supports("color", ctx.opt("accent")) ? ctx.opt("accent") : "#8b7bff";
    scope.cssVar(root, "--lumen-accent", accent);
    scope.cssVar(root, "--lumen-gap", Math.max(0, Math.min(ctx.opt("gap"), 32)) + "px");
    scope.cssVar(root, "--lumen-radius", Math.max(0, Math.min(ctx.opt("radius"), 32)) + "px");
    scope.cssVar(root, "--lumen-font", FONTS[concept]);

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

    if (!ctx.opt("siteColor")) return;
    scope.attr(root, "lumen-sitecolor", "");
    // theme-color from the page wins; otherwise the favicon's dominant colour.
    const themeColors = new WeakMap();
    contentScript(scope, win, ctx.id);
    listen(scope, win, "lumen:theme:color", (data, browser) => {
      if (!browser?.permanentKey) return;
      themeColors.set(browser.permanentKey, data?.color || "");
      if (browser === gB.selectedBrowser) update();
    });
    let token = 0;
    const update = async () => {
      const my = ++token;
      const browser = gB.selectedBrowser;
      const tc = themeColors.get(browser.permanentKey);
      if (tc && win.CSS.supports("color", tc)) return root.style.setProperty("--lumen-site", tc);
      const rgb = await faviconColor(win, gB.selectedTab.getAttribute("image"));
      if (my !== token) return;
      if (rgb) root.style.setProperty("--lumen-site", `rgb(${rgb.join(" ")})`);
      else root.style.removeProperty("--lumen-site");
    };
    scope.listen(gB.tabContainer, "TabSelect", update);
    scope.listen(gB.tabContainer, "TabAttrModified", e => {
      if (e.target === gB.selectedTab && e.detail?.changed?.includes("image")) update();
    });
    scope.add(() => root.style.removeProperty("--lumen-site"));
    update();
  },
};
