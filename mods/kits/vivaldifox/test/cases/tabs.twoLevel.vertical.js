// With vertical tabs there is no second row: the active stack unfolds in place.
const P = Services.prefs;
const click = g => g.querySelector(".tab-group-label").dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, view: win }));
const shown = t => rect(t).height > 10;
try {
  const [a, b, d, e] = [await openTab(web("<title>A</title>a")), await openTab(web("<title>B</title>b")), await openTab(web("<title>D</title>d")), await openTab(web("<title>E</title>e"))];
  const g1 = gBrowser.addTabGroup([a, b], { label: "One", color: "red" });
  const g2 = gBrowser.addTabGroup([d, e], { label: "Two", color: "blue" });
  gBrowser.selectedTab = b;
  await waitFor(() => g1.collapsed && g2.collapsed, "horizontal: every stack folded");

  P.setBoolPref("sidebar.revamp", true);
  P.setBoolPref("sidebar.verticalTabs", true);
  await waitFor(() => gBrowser.tabContainer.getAttribute("orient") === "vertical", "vertical tabs");
  await waitFor(() => !g1.collapsed && g2.collapsed, "switching to vertical unfolds the active stack only");
  await waitFor(() => shown(a) && shown(b) && !shown(d), "its tabs can be reached");
  assert(rect($("#vfx-stack-row")).height === 0, "no second row");

  gBrowser.selectedTab = e;
  await waitFor(() => g1.collapsed && !g2.collapsed, "selecting a tab in another stack swaps them");
  click(g1);
  await waitFor(() => gBrowser.selectedTab === b && !g1.collapsed && g2.collapsed, "label click opens the stack at its last tab");

  // Folding the active stack by hand sticks, even when a tab changes.
  click(g1);
  await waitFor(() => g1.collapsed, "active stack's label folds it");
  b.linkedBrowser.loadURI(Services.io.newURI(web("<title>Renamed</title>b")), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  await waitFor(() => b.label === "Renamed", "title change");
  await sleep(200);
  assert(g1.collapsed, "a title change does not undo a manual fold");
  click(g1);
  await waitFor(() => !g1.collapsed, "and unfolds it again");
  await sleep(150);
  assert(!g1.collapsed && gBrowser.selectedTab === b, "it stays open");

  gBrowser.selectedTab = gBrowser.tabs.find(t => !t.group);
  await waitFor(() => g1.collapsed && g2.collapsed, "a tab outside any stack folds them all");
  gBrowser.selectedTab = a;
  await waitFor(() => !g1.collapsed, "unfolds again");

  P.clearUserPref("sidebar.verticalTabs");
  await waitFor(() => gBrowser.tabContainer.getAttribute("orient") === "horizontal", "horizontal tabs");
  await waitFor(() => g1.collapsed && !$("#vfx-stack-row").hidden && rect($("#vfx-stack-row")).height > 20, "back to a folded stack and the second row");
  return "active stack unfolds in place, others fold; labels switch and fold; follows the tab direction live";
} finally {
  P.clearUserPref("sidebar.verticalTabs");
  P.clearUserPref("sidebar.revamp");
}
