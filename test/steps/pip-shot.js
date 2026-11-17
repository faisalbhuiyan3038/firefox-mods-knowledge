// aeval body. args: [showControls(bool), waitMs, resizeW?]. Saves a debug report
// (JSON + PNG of the PiP window) and resolves with its base path + frame report.
const [show, wait, rw] = arguments;
const resolve = arguments[arguments.length - 1];
(async () => {
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  if (!pip) return resolve({ error: "no PiP" });
  if (rw) pip.resizeTo(rw, Math.round(rw * 9 / 16));
  const c = pip.document.getElementById("controls");
  if (show) c.setAttribute("showing", "true"); else c.removeAttribute("showing");
  await new Promise(r => setTimeout(r, wait || 1500));
  const ctl = pip.document.__pipplus;
  const base = await ctl.saveReport("test");
  const rep = JSON.parse(await IOUtils.readUTF8(base + ".json"));
  resolve({ base, frame: rep.frame, errors: rep.errors, cc: rep.ccButtonDisabled });
})().catch(e => resolve({ error: String(e), stack: e.stack }));
