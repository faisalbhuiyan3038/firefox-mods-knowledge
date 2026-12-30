// aeval body: the quiet layout and Theme Match on the open PiP window.
// Resolves { pass, failures, total } like features.js.
const resolve = arguments[arguments.length - 1];
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  const doc = pip.document, root = doc.documentElement, ctl = doc.__pipplus;
  const zen = !!doc.getElementById("minimize");
  const seen = sel => {
    const e = doc.querySelector(sel);
    const r = e?.getBoundingClientRect();
    return !!r && r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= pip.innerWidth && r.bottom <= pip.innerHeight;
  };
  const click = sel => doc.querySelector(sel).dispatchEvent(new pip.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
  const all = ["#audio", ".pp-speed", ".pp-loop", ".pp-shot", "#closed-caption", "#fullscreen", ".pp-gear", "#unpip", ...(zen ? ["#minimize"] : [])];
  const accent = () => root.style.getPropertyValue("--pp-accent");

  check("quiet is the default", root.hasAttribute("pp-quiet"));
  for (const [w, h] of [[900, 506], [455, 256], [320, 180]]) {
    pip.resizeTo(w, h);
    await sleep(500);
    check(`${w}px: play, skip, timeline, More and Close show`, ["#playpause", "#seekBackward", "#seekForward", ".pp-timeline", ".pp-more", "#close"].every(seen));
    check(`${w}px: snapshot waits behind More`, !seen(".pp-shot"));
    click(".pp-more");
    await sleep(100);
    const missing = all.filter(s => !seen(s));
    check(`${w}px: More shows every button`, !missing.length, missing);
    click(".pp-more");
    await sleep(100);
    check(`${w}px: More closes`, !seen(".pp-shot") && !doc.getElementById("controls").hasAttribute("donthide"));
  }
  pip.resizeTo(900, 506);
  await sleep(400);

  check("subtitles and speed are pinned", seen("#closed-caption") && seen(".pp-speed"));
  Services.prefs.setBoolPref("pipplus.pin.speed", false);
  await sleep(50);
  check("unpinned speed hides", !seen(".pp-speed"));
  ctl.setRate(1.5);
  await sleep(50);
  check("changed speed shows although unpinned", seen(".pp-speed"));
  ctl.setRate(1);
  Services.prefs.clearUserPref("pipplus.pin.speed");

  // Theme Match, driven the way each browser changes its colours.
  const bdoc = ctl.browserWin.document.documentElement;
  const variable = zen ? "--zen-primary-color" : "--color-accent-primary";
  const old = [bdoc.style.getPropertyValue(variable), bdoc.style.getPropertyPriority(variable)];
  bdoc.style.setProperty(variable, "rgb(255, 120, 40)", "important");
  await sleep(200);
  check("accent follows the browser", accent() === "rgb(255, 120, 40)", accent());
  bdoc.style.setProperty(variable, "rgb(0, 0, 60)", "important");
  await sleep(200);
  check("a dark theme colour is lightened", accent() !== "rgb(0, 0, 60)" && !!accent(), accent());
  Services.prefs.setStringPref("pipplus.accent", "#2ed3a0");
  await sleep(100);
  check("a picked accent wins", accent() === "rgb(46, 211, 160)", accent());
  Services.prefs.clearUserPref("pipplus.accent");
  bdoc.style.setProperty(variable, ...old);

  Services.prefs.setStringPref("pipplus.layout", "bar");
  await sleep(300);
  check("classic layout: bar buttons and top buttons back", !root.hasAttribute("pp-quiet") && seen(".pp-shot") && seen(".pp-gear") && !seen(".pp-more")
    && doc.getElementById("unpip").parentNode.id === "controls");
  Services.prefs.clearUserPref("pipplus.layout");
  await sleep(300);
  Services.prefs.setBoolPref("pipplus.enabled", false);
  await sleep(300);
  check("disabling puts Firefox's buttons back", doc.getElementById("unpip").parentNode.id === "controls" && !doc.querySelector("[pp-pin]") && !root.hasAttribute("pp-quiet"));
  Services.prefs.clearUserPref("pipplus.enabled");
  await sleep(1500);
  check("no controller errors", doc.__pipplus.errors.length === 0, doc.__pipplus.errors);

  const fail = results.filter(r => !r.ok);
  resolve({ pass: results.length - fail.length, failures: fail, total: results.length });
})().catch(e => resolve({ error: String(e), stack: e.stack }));
