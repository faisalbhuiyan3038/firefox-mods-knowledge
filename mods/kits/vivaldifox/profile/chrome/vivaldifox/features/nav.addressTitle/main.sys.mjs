/* MPL-2.0. Address title (ported from the Vivaldi mod yandex-address-bar):
 * while the address bar isn't being edited, it shows the site's domain as a
 * button on the left and the page title in the middle, Yandex Browser style.
 * Click the domain to go to the site's front page; click anywhere else (or
 * press Ctrl+L) and the real address is back for editing.
 *
 * Only our own overlay element is added; the address field keeps its text and
 * is merely drawn transparent underneath, so typing, selection, copy and
 * every Firefox address-bar feature behave as before. */
import { h } from "../../core/ui.sys.mjs";

/** { label, origin|null } for a URI: what the domain button shows and opens. */
export function domainOf(spec) {
  let u;
  try { u = new URL(spec); } catch { return null; }
  if (/^https?:$/.test(u.protocol)) return { label: u.hostname.replace(/^www\./, ""), origin: u.origin };
  if (u.protocol === "about:") return { label: "about:" + u.pathname, origin: null };
  if (u.protocol === "file:") return { label: "file", origin: null };
  if (u.protocol === "moz-extension:") return { label: "extension", origin: null };
  return null;
}
if (domainOf("https://www.example.com/a?b").label !== "example.com" || domainOf("about:config").origin !== null || domainOf("not a url") !== null) {
  throw new Error("nav.addressTitle: domainOf self-check failed");
}

export default {
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    const urlbar = doc.getElementById("urlbar");
    const box = urlbar?.querySelector(".urlbar-input-box");
    if (!box) throw new Error("address bar layout not found");

    const pill = h(doc, "html:button", { class: "vfx-addrtitle-domain", tabindex: "-1" });
    const title = h(doc, "html:span", { class: "vfx-addrtitle-title" });
    const overlay = scope.node(h(doc, "html:div", { id: "vfx-addrtitle", "aria-hidden": "true" }, [pill, title]));
    box.append(overlay);

    // The pill is the only clickable part; the rest lets clicks reach the field.
    pill.addEventListener("mousedown", e => { if (e.button === 0) { e.preventDefault(); e.stopPropagation(); } });
    pill.addEventListener("click", e => {
      e.stopPropagation();
      const origin = pill.dataset.origin;
      if (origin) win.openTrustedLinkIn(origin, e.ctrlKey || e.metaKey || e.button === 1 ? "tab" : "current");
    });

    function update() {
      const browser = gB.selectedBrowser;
      const d = domainOf(browser.currentURI?.spec || "");
      if (!d || browser.currentURI.spec === "about:blank" || win.isBlankPageURL?.(browser.currentURI.spec)) {
        urlbar.removeAttribute("vfx-addrtitle");
        return;
      }
      pill.textContent = d.label;
      if (d.origin) pill.dataset.origin = d.origin;
      else delete pill.dataset.origin;
      pill.toggleAttribute("disabled", !d.origin);
      const path = browser.currentURI.spec.split(/[?#]/)[0].split("/").filter(Boolean).pop() || "";
      title.textContent = ctx.opt("showTitle") ? (browser.contentTitle || gB.selectedTab.label || decodeURIComponent(path)) : "";
      urlbar.setAttribute("vfx-addrtitle", ctx.opt("showTitle") ? "full" : "domain");
    }

    const strip = gB.tabContainer;
    scope.listen(strip, "TabSelect", update);
    scope.listen(strip, "TabAttrModified", e => { if (e.target.selected && e.detail?.changed?.includes("label")) update(); });
    const listener = {
      onLocationChange(webProgress) { if (webProgress.isTopLevel) update(); },
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    };
    gB.addProgressListener(listener);
    scope.add(() => {
      gB.removeProgressListener(listener);
      urlbar.removeAttribute("vfx-addrtitle");
    });
    update();
  },
};
