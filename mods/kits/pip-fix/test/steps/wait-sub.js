// aeval body: waits until PiP shows subtitle text, then saves a shot. args: [showControls]
const [show] = arguments;
const resolve = arguments[arguments.length - 1];
(async () => {
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  const ctl = pip.document.__pipplus;
  const c = pip.document.getElementById("controls");
  if (show) c.setAttribute("showing", "true"); else c.removeAttribute("showing");
  let text = "";
  for (let i = 0; i < 40; i++) {
    const r = await ctl.ask("report", null, 2000);
    text = r?.pipTexttracks || "";
    if (text) break;
    await new Promise(r => setTimeout(r, 150));
  }
  const base = await ctl.saveReport("sub");
  resolve({ text, base });
})().catch(e => resolve({ error: String(e) }));
