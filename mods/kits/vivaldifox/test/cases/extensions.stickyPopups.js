// An extension popup stays open while another window has focus, and closes on
// a press anywhere else in its own window (page or browser UI), like Vivaldi.
// The press still reaches the page. Escape and the extension's button keep
// their native behaviour. Turned off, Firefox's own behaviour is back.
const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
const CUI = win.CustomizableUI;
const POPUP = "browser.webextension-popup-browser";
const WIDGET = "vfx-popup-probe_test-browser-action";
const addon = await AddonManager.installTemporaryAddon(new FileUtils.File(fixture("popup-probe")));
let w2 = null;
const clickAt = (x, y) => {
  EU.synthesizeMouseAtPoint(x, y, { type: "mousedown" }, win);
  EU.synthesizeMouseAtPoint(x, y, { type: "mouseup" }, win);
};
const click = el => { const r = rect(el); clickAt(r.left + r.width / 2, r.top + r.height / 2); };
const openPanels = () => [...doc.querySelectorAll(POPUP)].map(b => b.closest("panel")).filter(p => p && p.state === "open");
try {
  const tab = await openTab(web("<title>page</title><body style='height:100vh;margin:0' onmousedown='document.title=\"pressed\"'>page</body>"));
  gBrowser.selectedTab = tab;
  CUI.addWidgetToArea(WIDGET, CUI.AREA_NAVBAR);
  const btn = await waitFor(() => doc.getElementById(WIDGET)?.querySelector(".unified-extensions-item-action-button"), "toolbar button");
  await sleep(300);
  const open = async () => {
    click(btn);
    const panel = await waitFor(() => openPanels()[0], "popup open");
    await sleep(400);
    return panel;
  };
  const closed = (panel, what) => waitFor(() => panel.state === "closed", what, 3000);

  // 1. Another window takes focus (a real OS activation change) and the popup stays.
  let panel = await open();
  assert(panel.getAttribute("noautohide") === "true", "popup panel made sticky");
  w2 = win.OpenBrowserWindow();
  await waitFor(() => w2.gBrowserInit?.delayedStartupFinished, "second window");
  w2.focus();
  await waitFor(() => Services.focus.activeWindow === w2, "second window active");
  await sleep(800);
  assert(panel.state === "open", "stays open while another window is active");
  w2.close();
  w2 = null;
  win.focus();
  await waitFor(() => Services.focus.activeWindow === win, "back to the first window");
  await sleep(400);
  assert(panel.state === "open", "still open after coming back");

  // 2. A press on the page closes it, and the page still gets the press.
  const br = rect(gBrowser.selectedBrowser);
  clickAt(br.left + br.width / 2, br.top + br.height / 2);
  await closed(panel, "closed by a page press");
  await waitFor(() => tab.linkedBrowser.contentTitle === "pressed", "page received the press");
  assert(!panel.hasAttribute("noautohide") || !panel.isConnected, "sticky mark removed");

  // 3. A press on browser UI closes it.
  panel = await open();
  click(doc.getElementById("urlbar"));
  await closed(panel, "closed by a toolbar press");

  // 4. A press inside the popup keeps it open.
  panel = await open();
  click(panel.querySelector(POPUP));
  await sleep(700);
  assert(panel.state === "open", "press inside the popup keeps it open");

  // 4b. A <select> in the popup: its dropdown is a separate parent popup, so
  // picking options (repeatedly) and Escape on the dropdown leave it open.
  const pb = panel.querySelector(POPUP);
  const dropdown = () => [...doc.querySelectorAll("menulist[popuponly] > menupopup")].find(p => p.state === "open");
  const pick = async (index, value) => {
    const r = rect(pb);
    clickAt(r.left + 20, r.top + 30);
    const dd = await waitFor(dropdown, "select dropdown open");
    await sleep(300);
    click(dd.querySelectorAll("menuitem")[index]);
    await waitFor(() => pb.contentTitle.endsWith(`sel=${value}`), `option ${value} picked`);
    await sleep(300);
    assert(panel.state === "open", `picking option ${value} keeps the popup open`);
  };
  await pick(1, "b");
  await pick(2, "c");
  await pick(0, "a");
  const r4 = rect(pb);
  clickAt(r4.left + 20, r4.top + 30);
  const dd = await waitFor(dropdown, "select dropdown open for Escape");
  await sleep(300);
  EU.synthesizeKey("KEY_Escape", {}, win);
  await waitFor(() => dd.state === "closed", "Escape closes the dropdown");
  await sleep(400);
  assert(panel.state === "open", "Escape on the dropdown keeps the popup open");

  // 5. The extension's button still toggles it closed (and doesn't reopen it).
  click(btn);
  await closed(panel, "closed by its button");
  await sleep(700);
  assert(openPanels().length === 0, "button press did not reopen the popup");

  // 6. Escape closes it.
  panel = await open();
  panel.querySelector(POPUP).focus();
  EU.synthesizeKey("KEY_Escape", {}, win);
  await closed(panel, "closed by Escape");

  // 7. Feature off: Firefox's own behaviour (focus loss closes the popup).
  Services.prefs.setBoolPref("vivaldifox.extensions.stickyPopups.enabled", false);
  await sleep(300);
  panel = await open();
  assert(!panel.hasAttribute("noautohide"), "off: panel left alone");
  w2 = win.OpenBrowserWindow();
  await waitFor(() => w2.gBrowserInit?.delayedStartupFinished, "second window");
  w2.focus();
  await closed(panel, "off: focus loss closes the popup as stock Firefox does");
  return "stays open across window switches; closes on page, UI, button and Escape; select dropdowns leave it open";
} finally {
  if (w2) w2.close();
  win.focus();
  for (const p of openPanels()) p.hidePopup();
  try { CUI.removeWidgetFromArea(WIDGET); } catch {}
  // Leave the pointer over the page: hovering the toolbar would keep later
  // cases' auto-hidden toolbars revealed.
  const pr = rect(gBrowser.selectedBrowser);
  mouseAt(pr.left + pr.width / 2, pr.top + pr.height / 2);
  await addon.uninstall();
  gBrowser.removeAllTabsBut(gBrowser.tabs[0]);
}
