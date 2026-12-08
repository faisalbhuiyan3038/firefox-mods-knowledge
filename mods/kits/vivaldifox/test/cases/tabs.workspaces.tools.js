// Workspace switch event, window title prefix, last-workspace shortcut, sleeping idle workspaces.
const W = await waitFor(() => win.vfxWorkspaces, "feature ready");
const events = [];
const onSwitch = e => events.push(e.detail);
win.addEventListener("VfxWorkspaceSwitch", onSwitch);
let ws = null;
try {
  const a = await openTab(web("<title>TitleA</title>a"));
  ws = W.create("Deep Work");
  await waitFor(() => events.some(d => d.to === ws.id && d.from === "default"), "switch event with from/to");
  await waitFor(() => doc.title.startsWith("Deep Work · "), "title prefixed with the workspace name");
  const b = await openTab(web("<title>Other</title>b"));
  gBrowser.selectedTab = b;
  await waitFor(() => doc.title.startsWith("Deep Work · ") && doc.title.includes("Other"), "prefix survives Firefox rewriting the title: " + doc.title);
  // Alt+` flips back to the last workspace.
  keydown(doc.documentElement, "`", { altKey: true });
  await waitFor(() => W.active() === "default", "Alt+` returns to the last workspace");
  await waitFor(() => !doc.title.includes("·"), "Default workspace has no prefix");
  VivaldiFox.Commands.run("workspaces.last", win);
  await waitFor(() => W.active() === ws.id, "workspaces.last goes forward again");
  // Idle workspace: back-date Default and let the sleep check unload its tabs.
  const { Store } = ChromeUtils.importESModule("chrome://vivaldifox/content/core/store.sys.mjs");
  const data = await Store.load("workspaces");
  data.lastSeen.default = Date.now() - 10 * 3600e3;
  W.sleepIdle(4);
  await waitFor(() => !a.linkedPanel || a.hasAttribute("pending"), "tab of an idle workspace unloaded");
} finally {
  win.removeEventListener("VfxWorkspaceSwitch", onSwitch);
  // Leave no hidden tabs behind: the runner closes tabs one by one afterwards.
  W.switchTo("default");
  if (ws) W.remove(ws.id);
}
return "switch event, title prefix, Alt+` and workspaces.last, idle workspace unloaded";
