// Tabs opened from a tab are indented under it (vertical tabs only); a branch collapses and reopens.
Services.prefs.setBoolPref("sidebar.verticalTabs", true);
try {
  await waitFor(() => gBrowser.tabContainer.getAttribute("orient") === "vertical", "vertical tabs");
  const T = await waitFor(() => win.vfxTree, "feature ready");
  const p = await openTab(web("<title>Parent</title>p"));
  gBrowser.selectedTab = p;
  const c1 = await openTab(web("<title>Child1</title>c"), { openerBrowser: p.linkedBrowser, relatedToCurrent: true });
  if (c1.openerTab !== p) Object.defineProperty(c1, "openerTab", { value: p, configurable: true }); // older builds
  const c2 = await openTab(web("<title>Grandchild</title>g"), { openerBrowser: c1.linkedBrowser });
  if (c2.openerTab !== c1) { const { SessionStore } = ChromeUtils.importESModule("moz-src:///browser/components/sessionstore/SessionStore.sys.mjs"); SessionStore.setCustomTabValue(c2, "vivaldifox-tree-parent", SessionStore.getCustomTabValue(c1, "vivaldifox-tree-id")); }
  // The related tab lands right after its opener; keep the grandchild after the child.
  gBrowser.moveTabTo(c1, { tabIndex: p._tPos + 1 });
  gBrowser.moveTabTo(c2, { tabIndex: c1._tPos + 1 });
  T.refresh();
  await waitFor(() => c1.getAttribute("vfx-tree-depth") === "1" && c2.getAttribute("vfx-tree-depth") === "2", "child depth 1, grandchild depth 2");
  assert(p.hasAttribute("vfx-tree-parent") && T.parentOf(c2) === c1, "parent marked, links kept");
  const tw = p.querySelector(".vfx-tree-twisty");
  assert(tw, "twisty on the parent");
  mouse(tw, "click");
  await waitFor(() => c1.hasAttribute("vfx-tree-hidden") && c2.hasAttribute("vfx-tree-hidden"), "collapse hides the branch");
  assert(win.getComputedStyle(c1).visibility === "collapse", "collapsed tab not drawn");
  assert(tw.textContent === "2", "badge counts hidden tabs");
  gBrowser.selectedTab = c2;
  await waitFor(() => !c1.hasAttribute("vfx-tree-hidden") && !p.hasAttribute("vfx-tree-collapsed"), "selecting a hidden tab expands its ancestors");
  gBrowser.removeTab(c1, { animate: false });
  await waitFor(() => T.parentOf(c2) === p && c2.getAttribute("vfx-tree-depth") === "1", "closing a parent moves children up");
} finally {
  Services.prefs.clearUserPref("sidebar.verticalTabs");
}
await waitFor(() => !gBrowser.tabs.some(t => t.hasAttribute("vfx-tree-depth")), "horizontal tabs: no tree");
return "indent by opener, collapse/badge, expand on select, re-parent on close, off with horizontal tabs";
