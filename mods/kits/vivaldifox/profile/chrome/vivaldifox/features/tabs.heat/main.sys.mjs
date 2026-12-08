/* MPL-2.0. Tab heat: tabs fade the longer they go unused, so the ones you
 * actually use stand out. Hovering a tab shows it at full strength with how
 * long ago it was last used. Port of the Vivaldi mod tab-heat; reads Firefox's
 * own tab.lastAccessed (restored with the session), so nothing is stored.
 * The selected tab, pinned tabs, playing tabs and unloaded tabs (which Firefox
 * already dims) are never faded. */

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
// [age below, opacity]
const STEPS = [[15 * MIN, 1], [HOUR, 0.85], [6 * HOUR, 0.72], [DAY, 0.6], [Infinity, 0.48]];

export const heatOf = age => STEPS.find(([max]) => age < max)[1];

export function ageLabel(ms) {
  const m = Math.floor(ms / MIN);
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  const hrs = Math.floor(m / 60);
  if (hrs < 24) return hrs + "h";
  const d = Math.floor(hrs / 24);
  return d < 14 ? d + "d" : Math.floor(d / 7) + "w";
}

const exempt = t => t.selected || t.pinned || t.soundPlaying || t.closing || t.hasAttribute("pending") || !(t.lastAccessed < Infinity);

function paint(tab, showAge) {
  const age = Date.now() - tab.lastAccessed;
  let label = tab.querySelector(".vfx-heat-age");
  if (exempt(tab)) {
    tab.removeAttribute("vfx-heat");
    tab.style.removeProperty("--vfx-heat");
    label?.remove();
    return;
  }
  tab.setAttribute("vfx-heat", "");
  tab.style.setProperty("--vfx-heat", String(heatOf(age)));
  if (!showAge) return label?.remove();
  if (!label) {
    const content = tab.querySelector(".tab-content");
    if (!content) return;
    label = tab.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml", "span");
    label.className = "vfx-heat-age";
    content.insertBefore(label, content.querySelector(".tab-close-button"));
  }
  label.textContent = ageLabel(age);
}

function clear(tab) {
  tab.removeAttribute("vfx-heat");
  tab.style.removeProperty("--vfx-heat");
  tab.querySelector(".vfx-heat-age")?.remove();
}

export default {
  window(win, scope, ctx) {
    const gB = win.gBrowser, strip = gB.tabContainer;
    const all = () => { for (const t of gB.tabs) paint(t, ctx.opt("showAge")); };
    // The tab just left gets a fresh lastAccessed only after TabSelect has run.
    const soon = () => win.setTimeout(all, 0);
    scope.interval(win, all, 60e3);
    scope.listen(strip, "TabSelect", soon);
    scope.listen(strip, "TabOpen", soon);
    scope.listen(strip, "TabPinned", soon);
    scope.listen(strip, "TabUnpinned", soon);
    scope.listen(strip, "TabAttrModified", e => {
      if (e.detail?.changed?.some(a => a === "soundplaying" || a === "pending")) paint(e.target, ctx.opt("showAge"));
    });
    scope.add(() => { for (const t of gB.tabs) clear(t); });
    all();
  },
};
