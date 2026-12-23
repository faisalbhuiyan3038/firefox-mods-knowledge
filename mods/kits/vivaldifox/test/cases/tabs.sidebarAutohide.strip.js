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

  // Fullscreen (F11, then a page element): no space is kept for the strip, which is back afterwards.
  P.setBoolPref("full-screen-api.allow-trusted-requests-only", false);
  const inPage = code => d.linkedBrowser.messageManager.loadFrameScript("data:," + encodeURIComponent(code), false);
  const view = () => rect(gBrowser.selectedBrowser);
  const fills = () => view().left < 1 && view().right > win.innerWidth - 1;
  for (const side of ["left", "right"]) {
    P.setBoolPref("sidebar.position_start", side === "left");
    const beside = () => Math.abs(side === "left" ? view().left - rect(c).right : rect(c).left - view().right) < 2 && Math.abs(rect(c).width - strip) < 1;
    await waitFor(beside, `strip on the ${side}`, 2000);
    for (const [kind, flag, enter, leave] of [
      ["F11", "inFullscreen", () => { win.fullScreen = true; }, () => { win.fullScreen = false; }],
      ["video", "inDOMFullscreen", () => inPage("content.document.body.requestFullscreen()"), () => inPage("content.document.exitFullscreen()")],
    ]) {
      enter();
      await waitFor(() => root.hasAttribute(flag), `${kind} fullscreen starts`, 4000);
      await waitFor(fills, `${kind} fullscreen fills the window, strip on the ${side}`, 2000);
      leave();
      await waitFor(() => !root.hasAttribute("inFullscreen") && !root.hasAttribute("inDOMFullscreen"), `${kind} fullscreen ends`, 4000);
      await waitFor(beside, `the strip is back on the ${side} after ${kind} fullscreen`, 2000);
    }
  }

  // With the floating page card and the panel bar, on every combination of sides: the bar is at
  // its own edge, and bar, icons and page sit side by side.
  P.setBoolPref("vivaldifox.tabs.appearance.enabled", true);
  P.setBoolPref("vivaldifox.panels.notes.enabled", true);
  await waitFor(() => $("#vfx-panels"), "panel bar");
  for (const panels of ["left", "right"]) for (const side of ["right", "left"]) {
    P.setStringPref("vivaldifox.panels.side", panels);
    P.setBoolPref("sidebar.position_start", side === "left");
    await sleep(700);
    const bar = rect($("#vfx-panels")), icons = rect(c), v = view(), what = `panel bar ${panels}, strip ${side}`;
    const at = `bar ${bar.left}..${bar.right}, icons ${icons.left}..${icons.right}, page ${v.left}..${v.right} of ${win.innerWidth}`;
    assert(panels === "left" ? bar.left < 1 : bar.right > win.innerWidth - 1, `${what}: the bar is at its edge (${at})`);
    assert(side === "left" ? icons.right <= v.left + 1 : v.right <= icons.left + 1, `${what}: the page is not under the icons (${at})`);
    assert(bar.right <= Math.min(icons.left, v.left) + 1 || bar.left >= Math.max(icons.right, v.right) - 1, `${what}: the bar covers nothing (${at})`);
  }
  return `strip ${strip}px: tab icons, stack labels and ${tools.length} tool buttons whole and centred; hover opens over a still page; collapses on leave; no gap in fullscreen`;
} finally {
  if (win.fullScreen) win.fullScreen = false;
  P.clearUserPref("full-screen-api.allow-trusted-requests-only");
  P.clearUserPref("sidebar.position_start");
  P.clearUserPref("vivaldifox.panels.side");
  // The runner keeps the first tab: make that the one it started with.
  for (const t of [...gBrowser.tabs]) if (t !== first) gBrowser.removeTab(t, { animate: false });
  P.clearUserPref("sidebar.verticalTabs");
  P.clearUserPref("sidebar.revamp");
}
