/* Minimal URL, by faisalbhuiyan3038. */
import { BrowserUIUtils } from "resource:///modules/BrowserUIUtils.sys.mjs";
import { browserWindows } from "chrome://fmk/content/kit.sys.mjs";

/** Show the current address again, unless someone is typing one. */
const refresh = win => { if (!win.gURLBar.focused) win.gURLBar.setURI(); };

// Firefox formats the address bar's resting text with BrowserUIUtils.trimURL. This replaces
// it so http(s) addresses show only their host, without a leading "www.". Other addresses
// (about:, file:, …) keep Firefox's own trimming.
function hostOnly(address) {
  const text = this.removeSingleTrailingSlashFromURL(address);
  try {
    const url = new URL(text);
    if (url.protocol === "http:" || url.protocol === "https:") return url.host.replace(/^www\./, "");
  } catch {}
  return text;
}

export default {
  start(scope) {
    const stock = BrowserUIUtils.trimURL;
    BrowserUIUtils.trimURL = hostOnly;
    scope.add(() => {
      BrowserUIUtils.trimURL = stock;
      browserWindows().forEach(refresh);
    });
  },
  window: refresh,
};
