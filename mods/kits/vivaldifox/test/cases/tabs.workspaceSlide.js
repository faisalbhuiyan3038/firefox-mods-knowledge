// Switching workspace names it in an overlay ("Name · i of N"); nothing without Workspaces.
Services.prefs.setBoolPref("vivaldifox.tabs.workspaces.enabled", true);
const W = await waitFor(() => win.vfxWorkspaces, "workspaces ready");
const ws = W.create("Slide Test");
const ov = await waitFor(() => $("#vfx-ws-slide-overlay"), "overlay shown");
assert(ov.textContent.includes("Slide Test") && ov.textContent.includes("2 of 2"), "overlay names the workspace and its place: " + ov.textContent);
await waitFor(() => !$("#vfx-ws-slide-overlay"), "overlay goes away", 3000);
W.switchTo("default");
await waitFor(() => $("#vfx-ws-slide-overlay")?.textContent.includes("1 of 2"), "switch back names Default");
W.remove(ws.id);
Services.prefs.setBoolPref("vivaldifox.tabs.workspaces.enabled", false);
return "overlay with name and position on each switch";
