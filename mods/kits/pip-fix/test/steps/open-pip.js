// aeval body. args: [url, frameUrlPart]. Opens url, toggles PiP on the video
// in the frame whose URL contains frameUrlPart, resolves with PiP window info.
const [url, part] = arguments;
const resolve = arguments[arguments.length - 1];
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (const w of Services.wm.getEnumerator("Toolkit:PictureInPicture")) w.close();
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  win.openTrustedLinkIn(url, "current");
  let bc = null;
  for (let i = 0; i < 60 && !bc; i++) {
    await sleep(250);
    for (const c of win.gBrowser.selectedBrowser.browsingContext.getAllBrowsingContextsInSubtree()) {
      const u = c.currentWindowGlobal?.documentURI?.spec || "";
      if (u.includes(part)) bc = c;
    }
  }
  if (!bc) return resolve({ error: "frame not found" });
  await sleep(1500); // let the video start
  bc.currentWindowGlobal.getActor("PictureInPictureLauncher").sendAsyncMessage("PictureInPicture:KeyToggle");
  let pip = null;
  for (let i = 0; i < 40 && !pip; i++) {
    await sleep(250);
    pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  }
  if (!pip) return resolve({ error: "no PiP window" });
  for (let i = 0; i < 40 && !pip.document.__pipplus?.info; i++) await sleep(250);
  const ctl = pip.document.__pipplus;
  resolve({ ok: true, size: [pip.outerWidth, pip.outerHeight], pipplus: !!ctl, info: ctl?.info, errors: ctl?.errors });
})().catch(e => resolve({ error: String(e), stack: e.stack }));
