/* MPL-2.0. Fonts: an interface font and a monospace font, independent of the
 * theme ("concept" follows it), applied to the browser UI and to Firefox's
 * own pages. Websites keep their fonts. All faces are bundled (OFL). */
const DIR = "chrome://lumen/content/fonts/";
export const FACES = {
  geist: { family: "Lumen Geist", src: "Geist-Variable.woff2", weight: "100 900" },
  "instrument-sans": { family: "Lumen Instrument Sans", src: "InstrumentSans-Variable.woff2", weight: "400 700" },
  manrope: { family: "Lumen Manrope", src: "Manrope-Variable.woff2", weight: "200 800" },
  sora: { family: "Lumen Sora", src: "Sora-Variable.ttf", weight: "100 800" },
  figtree: { family: "Lumen Figtree", src: "Figtree-Variable.woff2", weight: "300 900" },
  "geist-mono": { family: "Lumen Geist Mono", src: "GeistMono-Variable.woff2", weight: "100 900" },
  "ibm-plex-mono": { family: "Lumen IBM Plex Mono", src: ["IBMPlexMono-Regular.ttf", 400, "IBMPlexMono-Medium.ttf", 500] },
  "jetbrains-mono": { family: "Lumen JetBrains Mono", src: "JetBrainsMono-Variable.woff2", weight: "100 800" },
  "dm-mono": { family: "Lumen DM Mono", src: ["DMMono-Regular.woff2", 400, "DMMono-Medium.woff2", 500] },
  "fragment-mono": { family: "Lumen Fragment Mono", src: "FragmentMono-Regular.ttf", weight: "400" },
};
// What each concept was designed with.
const CONCEPT = { islands: ["geist", "geist-mono"], prism: ["sora", "dm-mono"] };
const SYSTEM_UI = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
const SYSTEM_MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

export function fontFaceCSS() {
  const fmt = f => (f.endsWith(".ttf") ? "truetype" : "woff2");
  return Object.values(FACES).map(f => Array.isArray(f.src)
    ? f.src.filter((_, i) => i % 2 === 0).map((s, i) => `@font-face { font-family: "${f.family}"; src: url("${DIR}${s}") format("${fmt(s)}"); font-weight: ${f.src[i * 2 + 1]}; }`).join("\n")
    : `@font-face { font-family: "${f.family}"; src: url("${DIR}${f.src}") format("${fmt(f.src)}"); font-weight: ${f.weight}; }`).join("\n");
}

/** The two font stacks for the current options and theme. */
function stacks(ctx) {
  const themeOn = Services.prefs.getBoolPref("lumen.theme.enabled", false) && Services.prefs.getBoolPref("lumen.enabled", true);
  const concept = themeOn ? Services.prefs.getStringPref("lumen.theme.concept", "islands") : null;
  const pick = (choice, i, fallback) => {
    const key = choice === "concept" ? CONCEPT[concept]?.[i] : choice;
    return FACES[key] ? `"${FACES[key].family}", ${fallback}` : fallback;
  };
  return { ui: pick(ctx.opt("ui"), 0, SYSTEM_UI), mono: pick(ctx.opt("mono"), 1, SYSTEM_MONO) };
}

const PAGES = ["about:preferences", "about:settings", "about:addons", "about:downloads", "about:logins", "about:profiles", "about:support", "about:config"];

export default {
  start(scope, ctx) {
    // Firefox's own pages. Only parent-process pages can load chrome:// fonts, so the list
    // leaves out New Tab and other content-process pages (they keep the system font).
    const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
    let uri = null;
    const apply = () => {
      if (uri && sss.sheetRegistered(uri, sss.USER_SHEET)) sss.unregisterSheet(uri, sss.USER_SHEET);
      const { ui, mono } = stacks(ctx);
      const css = `@-moz-document ${PAGES.map(p => `url-prefix("${p}")`).join(", ")} {
${fontFaceCSS()}
:root, body, button, input, select, textarea { font-family: ${ui} !important; }
code, pre, kbd, .monospace { font-family: ${mono} !important; }
}`;
      uri = Services.io.newURI("data:text/css;charset=utf-8," + encodeURIComponent(css));
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    };
    apply();
    for (const p of ["lumen.theme.concept", "lumen.theme.enabled", "lumen.enabled"]) scope.pref(p, apply);
    scope.add(() => { if (uri && sss.sheetRegistered(uri, sss.USER_SHEET)) sss.unregisterSheet(uri, sss.USER_SHEET); });
  },

  window(win, scope, ctx) {
    const root = win.document.documentElement;
    const apply = () => {
      const { ui, mono } = stacks(ctx);
      root.style.setProperty("--lumen-font", ui);
      root.style.setProperty("--lumen-mono", mono);
    };
    apply();
    for (const p of ["lumen.theme.concept", "lumen.theme.enabled", "lumen.enabled"]) scope.pref(p, apply);
    scope.add(() => { root.style.removeProperty("--lumen-font"); root.style.removeProperty("--lumen-mono"); });
  },
};
