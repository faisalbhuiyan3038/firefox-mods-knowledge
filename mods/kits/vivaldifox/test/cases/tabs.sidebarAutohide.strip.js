// prefs: {"mode": "strip"}
// Icon strip: Firefox's icons-only layout at rest, with nothing cut off;
// hovering opens the full sidebar over the page.
const P = Services.prefs;
P.setBoolPref("sidebar.revamp", true);
P.setBoolPref("sidebar.verticalTabs", true);
const root = doc.documentElement;
const first = gBrowser.selectedTab;
try {
  await waitFor(() => root.getAttribute("vfx-sb-mode") === "strip", "strip mode active");
  const c = $("#sidebar-container"), main = c.querySelector("sidebar-main"), page = $("#tabbrowser-tabbox");
  const away = () => { const r = rect(page); mouseAt(r.left + r.width / 2, r.top + r.height / 2); };
  const over = () => mouseAt(rect(c).left + 20, rect(c).top + 200);
  const peeking = () => root.hasAttribute("vfx-sb-peek");
  const expanded = () => c.hasAttribute("sidebar-launcher-expanded");
  away();
  // The first tabs are the awkward ones: a folded stack, then an open one.
  const [a, b, d, e] = [await openTab(web("<title>A</title>a")), await openTab(web("<title>B</title>b")), await openTab(web("<title>D</title>d")), await openTab(web("<title>E</title>e"))];
  const pinned = await openTab(web("<title>P</title>p"));
  gBrowser.pinTab(pinned);
  const folded = gBrowser.addTabGroup([a, b], { label: "Folded stack", color: "red", insertBefore: gBrowser.tabs[1] });
  const open = gBrowser.addTabGroup([d, e], { label: "Open stack", color: "blue", insertBefore: gBrowser.tabs[3] });
  // tabs.twoLevel (all features on) keeps only the active stack open.
  gBrowser.selectedTab = d;
  folded.collapsed = true;
  open.collapsed = false;
  await waitFor(() => !expanded(), "sidebar really collapsed at rest", 2000);
  await sleep(500);

  const strip = parseFloat(root.style.getPropertyValue("--vfx-sb-strip"));
  const left = rect(c).left;
  assert(strip >= 40 && strip <= 80, "strip width: " + strip);
  assert(Math.abs(rect(c).width - strip) < 1, `the sidebar is as wide as the strip (${rect(c).width} vs ${strip})`);
  const pageX = rect(page).left;
  assert(Math.abs(pageX - (left + strip)) < 2, `page starts after the strip (${pageX} vs ${left + strip})`);

  const inside = (el, what) => {
    const r = rect(el);
    assert(r.width > 0, what + " is shown");
    assert(r.left >= left - 0.5 && r.right <= left + strip + 0.5, `${what} is cut off: ${r.left}..${r.right} in ${left}..${left + strip}`);
    return r;
  };
  for (const t of [pinned, d, e, first]) {
    const r = inside(t.querySelector(".tab-icon-stack"), "icon of " + t.label);
    assert(Math.abs(r.left + r.width / 2 - (left + strip / 2)) <= 2, `icon of ${t.label} is centred (${r.left + r.width / 2} in ${strip})`);
  }
  for (const g of [folded, open]) inside(g.querySelector(".tab-group-label"), "label of " + g.label);
  const tools = [...main.shadowRoot.querySelectorAll("moz-button")].filter(x => rect(x).width > 0);
  for (const t of tools) inside(t, "tool button " + (t.getAttribute("view") || t.className));

  // Hover: opens over the page, which stays where it is.
  over();
  await waitFor(peeking, "hover expands it", 800);
  await sleep(350);
  assert(expanded() && rect(c).width > strip + 60, "full sidebar: " + rect(c).width);
  assert(win.getComputedStyle(main).clipPath.includes("round"), "unclipped with rounded corners");
  assert(Math.abs(rect(page).left - pageX) < 1, "page did not move");
  assert(rect(d.querySelector(".tab-label")).width > 5, "titles are shown");

  // Leaving and coming straight back during the closing animation keeps it open.
  away();
  await waitFor(() => !peeking(), "closes after the pointer leaves", 1500);
  over();
  await waitFor(peeking, "opens again", 800);
  await sleep(350);
  assert(expanded(), "an old close does not collapse the reopened sidebar");

  away();
  await waitFor(() => !peeking() && !expanded(), "collapses after the pointer leaves", 1500);
  await sleep(100);
  assert(Math.abs(rect(page).left - pageX) < 1, "page still did not move");
  return `strip ${strip}px: tab icons, stack labels and ${tools.length} tool buttons whole and centred; hover opens over a still page; collapses on leave`;
} finally {
  // The runner keeps the first tab: make that the one it started with.
  for (const t of [...gBrowser.tabs]) if (t !== first) gBrowser.removeTab(t, { animate: false });
  P.clearUserPref("sidebar.verticalTabs");
  P.clearUserPref("sidebar.revamp");
}
