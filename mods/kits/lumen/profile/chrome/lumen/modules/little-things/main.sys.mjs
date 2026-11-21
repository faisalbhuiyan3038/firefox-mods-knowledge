/* MPL-2.0. Little things (after Arc): copy the clean page link, or the page
 * as a Markdown link, with a toast. Copied links appear as a suggestion in
 * the address bar (Firefox's own clipboard suggestion, switched on natively). */
import { hotkey, toast } from "../../core/ui.sys.mjs";

// Tracking parameters removed from copied links.
const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|oly_anon_id|oly_enc_id|vero_id|__s|si)$/i;

export function cleanUrl(spec) {
  try {
    const u = new URL(spec);
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    return u.href.replace(/\?$/, "");
  } catch { return spec; }
}

const clip = s => Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(s);

export default {
  window(win, scope) {
    const gB = win.gBrowser;
    hotkey(scope, win, "Alt+Shift+C", () => {
      const url = cleanUrl(gB.currentURI.spec);
      clip(url);
      toast(win, `Copied ${url.length > 60 ? url.slice(0, 57) + "…" : url}`, { ms: 2200 });
    });
    hotkey(scope, win, "Alt+Shift+M", () => {
      const title = (gB.selectedTab.label || "").replace(/([[\]])/g, "\\$1");
      clip(`[${title}](${cleanUrl(gB.currentURI.spec)})`);
      toast(win, "Copied as Markdown", { ms: 2200 });
    });
  },
};
