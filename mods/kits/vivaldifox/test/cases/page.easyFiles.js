// Clicking a file input offers a finished download; picking it fills the input. No native dialog is opened.
const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
const mod = ChromeUtils.importESModule("chrome://vivaldifox/content/features/page.easyFiles/main.sys.mjs");
assert(mod.accepts(".txt,.html", "report.html", "text/html") && !mod.accepts("image/*", "report.html", "text/html"), "accept filter");
// A real finished download in the public list.
const target = PathUtils.join(PathUtils.tempDir, "vfx-easyfiles-report.html");
await IOUtils.remove(target, { ignoreAbsent: true });
const list = await Downloads.getList(Downloads.PUBLIC);
const dl = await Downloads.createDownload({ source: web("<p>report</p>"), target });
await list.add(dl);
await dl.start();
await waitFor(() => dl.succeeded, "download finished");
// Safety net: if interception failed, no native dialog may block the test run.
Services.prefs.setBoolPref("widget.disable_file_pickers", true);
try {
  const tab = await openTab(web('<input id="f" type="file" accept=".html" style="position:fixed;left:20px;top:20px;width:200px;height:40px">'));
  gBrowser.selectedTab = tab;
  await sleep(300);
  // The way most sites open a picker: their own button calls input.click()
  // during a user gesture (granted here from the content process).
  inContent(tab, "content.document.notifyUserGestureActivation(); content.document.getElementById('f').click(); return 1;");
  const panel = await waitFor(() => { const p = $("#vfx-easyfiles"); return p?.state === "open" && p; }, "Choose a File popup");
  const item = [...panel.querySelectorAll(".vfx-ef-item")].find(i => i.textContent.includes("vfx-easyfiles-report.html"));
  assert(item, "the finished download is offered");
  assert($("#vfx-ef-browse"), "Browse button present");
  item.click();
  const got = await waitFor(async () => {
    const r = await inContent(tab, "const f = content.document.getElementById('f').files[0]; return f ? f.name + ':' + f.size : '';");
    return r || null;
  }, "input received the file");
  assert(got.startsWith("vfx-easyfiles-report.html:") && Number(got.split(":")[1]) > 0, "file name and bytes: " + got);
  assert(panel.state !== "open", "popup closed");
} finally {
  Services.prefs.clearUserPref("widget.disable_file_pickers");
  await list.remove(dl);
  await dl.finalize(true);
  await IOUtils.remove(target, { ignoreAbsent: true });
}
return "download offered at a trusted click; picking it fills input.files";
