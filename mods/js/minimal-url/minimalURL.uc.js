// ==UserScript==
// @name           Minimal URL
// @description    The address bar shows only the site's host until you click into it.
// @author         faisalbhuiyan3038
// @version        1.1
// @include        main
// ==/UserScript==

// Firefox formats the address bar's resting text with BrowserUIUtils.trimURL. This replaces
// it so http(s) addresses show only their host, without a leading "www.". Other addresses
// (about:, file:, …) keep Firefox's own trimming.
BrowserUIUtils.trimURL = function trimURL(aURL) {
  const urlString = this.removeSingleTrailingSlashFromURL(aURL);
  try {
    const url = new URL(urlString);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.host.startsWith("www.") ? url.host.slice(4) : url.host;
    }
  } catch {}
  return urlString;
};
