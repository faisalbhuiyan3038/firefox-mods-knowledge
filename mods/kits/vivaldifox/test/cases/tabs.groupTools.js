// Bookmark folder -> tab group; pasted links -> tab group offer.
const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
const folder = await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, type: PlacesUtils.bookmarks.TYPE_FOLDER, title: "VfxFolder" });
for (const n of [1, 2]) await PlacesUtils.bookmarks.insert({ parentGuid: folder.guid, url: web(`<title>B${n}</title>${n}`), title: "B" + n });
try {
  const mod = ChromeUtils.importESModule("chrome://vivaldifox/content/features/tabs.groupTools/main.sys.mjs");
  assert(mod.extractUrls("- a.com\nhttps://b.org/x").length === 2, "parser");
  assert($("#vfx-groups-folder"), "folder menu item added");
  // The menu's own path: a folder node from the bookmarks toolbar.
  const urls = PlacesUtils.getURLsForContainerNode(PlacesUtils.getFolderContents(folder.guid).root).map(u => u.uri);
  const before = gBrowser.tabs.length;
  const g = mod.openAsGroup(win, urls, "VfxFolder");
  await waitFor(() => gBrowser.tabs.length === before + 2 && g?.label === "VfxFolder" && g.tabs.length === 2, "folder opened as a group");
  gBrowser.removeTabGroup?.(g) ?? g.tabs.forEach(t => gBrowser.removeTab(t));
  // Paste offer.
  // A real paste: script-made ClipboardEvents carry no data.
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString("https://example.com/a\nhttps://example.org/b");
  win.gURLBar.focus();
  win.goDoCommand("cmd_paste");
  const menu = await waitFor(() => { const m = $("#vfx-groups-paste"); return m?.state === "open" && m; }, "paste offer shown");
  assert($("#vfx-groups-paste-open").getAttribute("label") === "Open 2 Links as a Tab Group", "offer names the count");
  assert(!win.gURLBar.value.includes("example.org"), "links were not pasted as text");
  menu.hidePopup();
} finally {
  await PlacesUtils.bookmarks.remove(folder.guid);
}
return "parser, folder -> group, paste offer";
