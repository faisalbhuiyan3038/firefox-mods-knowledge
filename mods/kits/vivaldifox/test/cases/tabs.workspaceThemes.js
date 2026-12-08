// A workspace's theme shows while it is active; the normal theme comes back elsewhere and on disable.
const AM = win.AddonManager;
const DARK = "firefox-compact-dark@mozilla.org";
const isOn = async id => (await AM.getAddonByID(id))?.isActive;
const before = (await AM.getAddonsByTypes(["theme"])).find(a => a.isActive).id;
assert(before !== DARK, "test starts without the dark theme");
Services.prefs.setBoolPref("vivaldifox.tabs.workspaces.enabled", true);
const W = await waitFor(() => win.vfxWorkspaces, "workspaces ready");
const { _test, holding } = ChromeUtils.importESModule("chrome://vivaldifox/content/features/tabs.workspaceThemes/main.sys.mjs");
let ws = null;
try {
  ws = W.create("Themed");
  // The menu entry is added to the workspace button's menu.
  const btn = $("#vfx-workspaces");
  const popup = btn.querySelector("menupopup");
  popup.openPopup(btn, "after_start");
  await waitFor(() => $("#vfx-ws-theme-menu"), "Theme for This Workspace menu");
  popup.hidePopup();
  _test.setTheme(win, ws.id, DARK);
  await _test.idle();
  await waitFor(() => isOn(DARK), "workspace theme shown");
  assert(holding() && _test.data().base === before, "own theme remembered as base");
  W.switchTo("default");
  await waitFor(async () => (await isOn(before)) && !holding(), "normal theme back in a workspace without one");
  W.switchTo(ws.id);
  await waitFor(() => isOn(DARK), "theme follows the workspace again");
  Services.prefs.setBoolPref("vivaldifox.tabs.workspaceThemes.enabled", false);
  await waitFor(() => isOn(before), "turning the feature off restores the normal theme");
} finally {
  W.switchTo("default");
  if (ws) W.remove(ws.id);
  if (!(await isOn(before))) await (await AM.getAddonByID(before)).enable();
}
return "theme per workspace, base restored on switch and on disable, menu entry present";
