// aeval body: PiP is already open; with the PiP Plus bridge OFF, report what
// Firefox's own text-track rendering shows (fed by the userscript's track).
const resolve = arguments[arguments.length - 1];
(async () => {
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  const ctl = pip.document.__pipplus;
  let r = null;
  for (let i = 0; i < 40; i++) {
    r = await ctl.ask("report", null, 2000);
    if (r?.pipTexttracks) break;
    await new Promise(res => setTimeout(res, 200));
  }
  resolve({ text: r?.pipTexttracks, nativeWebVTT: r?.nativeWebVTT, bridge: r?.bridge, tracks: r?.video?.tracks, cc: pip.document.getElementById("closed-caption").disabled });
})();
