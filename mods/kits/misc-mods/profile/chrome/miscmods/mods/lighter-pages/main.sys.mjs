/* Lighter Pages: takes costly effects out of web pages, on the sites you choose or on all of them. */
import { siteOf } from "chrome://fmk/content/settings/forms.sys.mjs";
import { globalSheet } from "../../core/sheets.sys.mjs";

const SHARED = "miscmods:lighter-pages";
// Frame scripts are cached by address: a new one per session picks up an updated file.
const SCRIPT = `chrome://miscmods/content/mods/lighter-pages/content.js?${Date.now()}`;

const EFFECTS = {
  backdrop: ["backdrop-filter: none"],
  // Not `none`: pages that wait for an animation's end still hear about it, and what fades in still shows.
  animations: ["animation-duration: 0.01ms", "animation-iteration-count: 1"],
  // 0s, though pages then hear no transitionend: 0.01ms starts a transition for every element that changes,
  // which made the longest frame about 12 ms longer on a page with 900 cards.
  transitions: ["transition-duration: 0s"],
  "fixed-backgrounds": ["background-attachment: scroll"],
  layers: ["will-change: auto"],
  shadows: ["box-shadow: none", "text-shadow: none"],
  filters: ["filter: none"],
  blending: ["mix-blend-mode: normal", "background-blend-mode: normal"],
};

/** The stored sites as plain host names. siteOf drops whatever isn't one, so nothing else reaches the stylesheet. */
const hosts = text => [...new Set(text.split(/[\s,]+/).filter(Boolean).map(siteOf).filter(Boolean).map(s => s.replace(/^\*\./, "")))];
const covers = (site, host) => host === site || host.endsWith("." + site);

/** The @-moz-document condition for the chosen sites, or "" for none. */
function condition(everywhere, list) {
  if (!everywhere) return list.map(site => `domain("${site}")`).join(", ");
  const except = list.length ? `(?!([^/]*[.])?(${list.map(site => site.replaceAll(".", "[.]")).join("|")})(:|/|$))` : "";
  return `regexp("https?://${except}.*")`;
}

export default {
  start(scope, { opt }) {
    const everywhere = opt("everywhere"), list = hosts(opt(everywhere ? "exclude" : "sites"));
    const where = condition(everywhere, list);
    const css = Object.keys(EFFECTS).filter(opt).flatMap(id => EFFECTS[id]).map(d => `${d} !important;`).join(" ");
    if (where && css) globalSheet(scope, "data:text/css;charset=UTF-8," + encodeURIComponent(`@-moz-document ${where} { *, *::before, *::after, *::backdrop { ${css} } }`), "USER_SHEET");
    if (opt("wheel")) {
      const { sharedData } = Services.ppmm;
      sharedData.set(SHARED, { everywhere, list });
      sharedData.flush();
      scope.add(() => { sharedData.delete(SHARED); sharedData.flush(); });
    }
  },

  window(win, scope, { opt, setOpt }) {
    if (opt("wheel")) {
      const mm = win.messageManager;
      mm.loadFrameScript(SCRIPT, true);
      scope.add(() => {
        mm.removeDelayedFrameScript(SCRIPT);
        // Frame scripts can't be unloaded; each one removes its own listeners on this message.
        mm.broadcastAsyncMessage(SHARED + ":unload");
      });
    }

    const everywhere = opt("everywhere"), key = everywhere ? "exclude" : "sites";
    const menu = win.document.getElementById("contentAreaContextMenu");
    const item = scope.node(win.document.createXULElement("menuitem"));
    item.id = "miscmods-lighten-site";
    item.setAttribute("type", "checkbox");
    item.setAttribute("autocheck", "false");
    item.setAttribute("label", "Lighten This Site");
    menu.append(item);

    /** The open page's site, or null when it isn't a website. */
    const site = () => {
      const uri = (win.gContextMenu?.browser || win.gBrowser.selectedBrowser).currentURI;
      return uri.schemeIs("http") || uri.schemeIs("https") ? siteOf(uri.host) : null;
    };
    const listed = host => hosts(opt(key)).some(s => covers(s, host));
    scope.listen(menu, "popupshowing", e => {
      if (e.target !== menu) return;
      const host = site();
      item.hidden = !host;
      if (host && listed(host) !== everywhere) item.setAttribute("checked", "true");
      else item.removeAttribute("checked");
    });
    scope.listen(item, "command", () => {
      const host = site();
      if (!host) return;
      const all = hosts(opt(key));
      setOpt(key, (listed(host) ? all.filter(s => !covers(s, host)) : [...all, host]).join("\n"));
    });
  },
};
