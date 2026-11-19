// aeval body. args: [width, panel ("settings"|"speed"|""), compact(bool)]
const [w, panel, compact] = arguments;
const resolve = arguments[arguments.length - 1];
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  const doc = pip.document, ctl = doc.__pipplus;
  if (compact) Services.prefs.setBoolPref("pipplus.compact", true); else Services.prefs.clearUserPref("pipplus.compact");
  pip.resizeTo(w, Math.round(w * 9 / 16));
  await sleep(500);
  ctl.togglePanel(ctl.ui.settings, false);
  if (panel === "settings") ctl.togglePanel(ctl.ui.settings, true);
  if (panel === "speed") ctl.togglePanel(ctl.ui.speedPanel, true);
  doc.getElementById("controls").setAttribute("donthide", "true");
  doc.getElementById("controls").setAttribute("showing", "true");
  await sleep(600);
  resolve(await ctl.saveReport(`ui-${w}-${panel || "bar"}${compact ? "-compact" : ""}`));
})().catch(e => resolve({ error: String(e) }));
