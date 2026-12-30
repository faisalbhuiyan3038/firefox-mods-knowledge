// aeval body: exercises PiP Plus features on the open PiP window.
// Resolves { pass, fail, results:[{name, ok, detail}] }.
const resolve = arguments[arguments.length - 1];
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  const pip = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture");
  const doc = pip.document;
  const ctl = doc.__pipplus;
  const info = () => ctl.ask("info");
  const key = (k, mods = {}) => pip.windowUtils.sendKeyEvent?.("keydown", 0, 0, 0) ?? null;
  const press = (k, mods = {}) => {
    const e = new pip.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...mods });
    doc.getElementById("controls").dispatchEvent(e);
  };
  const click = el => el.dispatchEvent(new pip.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));

  check("controller attached", !!ctl);
  check("root marked", doc.documentElement.getAttribute("pipplus") === "true");
  for (const cls of ["pp-gear", "pp-title", "pp-timeline", "pp-time", "pp-speed", "pp-loop", "pp-shot", "pp-settings-panel", "pp-speed-panel", "pp-toast"]) {
    check(`ui .${cls}`, !!doc.querySelector("." + cls));
  }
  let i0 = await info();
  check("frame script answers info", i0?.ready && i0.d > 100, i0 && { t: i0.t, d: i0.d });
  check("timeline active", doc.documentElement.hasAttribute("pp-timeline"));

  // Seek
  await ctl.ask("seek", { t: 30 });
  await sleep(400);
  let i1 = await info();
  check("seek to 30s", Math.abs(i1.t - 30) < 2, i1.t);
  click(doc.getElementById("seekForward"));
  await sleep(400);
  let i2 = await info();
  check("seekForward uses skip step (10s)", i2.t - i1.t > 8 && i2.t - i1.t < 13, i2.t - i1.t);
  press("ArrowLeft");
  await sleep(400);
  let i3 = await info();
  check("ArrowLeft seeks back by step", i2.t - i3.t > 7 && i2.t - i3.t < 12, i2.t - i3.t);

  // Speed
  press("]");
  await sleep(300);
  let s1 = await info();
  check("] raises speed to 1.25", Math.abs(s1.rate - 1.25) < 0.01, s1.rate);
  ctl.setRate(2.5);
  await sleep(300);
  let s2 = await info();
  check("speed 2.5x (beyond Firefox's 2x)", Math.abs(s2.rate - 2.5) < 0.01, s2.rate);
  await sleep(300);
  check("speed label", doc.querySelector(".pp-speed").textContent === "2.5×", doc.querySelector(".pp-speed").textContent);
  press("\\");
  await sleep(300);
  check("\ resets speed", Math.abs((await info()).rate - 1) < 0.01);

  // Loop
  await ctl.ask("seek", { t: 50 });
  await sleep(300);
  ctl.info = await info();
  ctl.cycleLoop(); // A
  await ctl.ask("seek", { t: 53 });
  await sleep(300);
  ctl.info = await info();
  ctl.cycleLoop(); // B
  await sleep(300);
  let l = await info();
  check("A-B loop set", l.loop && l.loop.b - l.loop.a > 2, l.loop);
  await sleep(4500);
  let l2 = await info();
  check("A-B loop holds playback in range", l2.t >= l.loop.a - 0.5 && l2.t <= l.loop.b + 0.6, l2.t);
  ctl.info = l2;
  ctl.cycleLoop(); // off
  await sleep(300);
  check("A-B loop cleared", !(await info()).loop);

  // Volume via wheel
  const vol0 = (await info()).vol;
  doc.getElementById("controls").dispatchEvent(new pip.WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true }));
  await sleep(300);
  const vol1 = (await info()).vol;
  check("wheel down lowers volume", vol1 < vol0 || vol0 === 0, [vol0, vol1]);

  // Settings panel + prefs
  click(doc.querySelector(".pp-gear"));
  await sleep(200);
  check("settings opens", !doc.querySelector(".pp-settings-panel").hidden);
  Services.prefs.setIntPref("pipplus.subs.size", 160);
  Services.prefs.setStringPref("pipplus.fit", "cover");
  Services.prefs.setStringPref("pipplus.accent", "#2ed3a0");
  await sleep(400);
  check("accent applied live", doc.documentElement.style.getPropertyValue("--pp-accent") === "rgb(46, 211, 160)");
  check("subtitle size in style", ctl.styleCss().includes("* 1.6"));
  check("fit cover in style", ctl.styleCss().includes("object-fit: cover"));
  Services.prefs.setBoolPref("pipplus.compact", true);
  await sleep(100);
  check("compact mode attr", doc.documentElement.hasAttribute("pp-compact"));
  Services.prefs.setBoolPref("pipplus.loop", false);
  await sleep(100);
  check("loop button hides via pref", doc.querySelector(".pp-loop").hidden);
  for (const p of ["subs.size", "fit", "accent", "compact", "loop"]) Services.prefs.clearUserPref("pipplus." + p);
  press("Escape");
  await sleep(200);
  check("Escape closes settings", doc.querySelector(".pp-settings-panel").hidden);

  // Snapshot
  const snap = await ctl.ask("snapshot", null, 5000);
  check("snapshot captures frame", snap?.url?.startsWith("data:image/png") && snap.w === 1280, snap?.error || snap?.w);

  // Snap to corner
  ctl.snapCorner("l", "t");
  await sleep(300);
  check("snap top-left", Math.abs(pip.screenX - pip.screen.availLeft) < 12 && Math.abs(pip.screenY - pip.screen.availTop) < 12, [pip.screenX, pip.screenY]);
  ctl.snapCorner("r", "b");
  await sleep(300);

  // Subtitle style reaches the player document
  check("subtitle bridge reported on", (await info()).subs.on);

  // Disable / re-enable live
  Services.prefs.setBoolPref("pipplus.enabled", false);
  await sleep(400);
  check("disable removes UI", !doc.querySelector("[class*='pp-']") && !doc.documentElement.hasAttribute("pipplus"), doc.querySelector("[class*='pp-']")?.className);
  Services.prefs.clearUserPref("pipplus.enabled");
  await sleep(1500);
  check("re-enable restores UI", !!doc.querySelector(".pp-timeline") && !!doc.__pipplus.info);
  check("no controller errors", doc.__pipplus.errors.length === 0, doc.__pipplus.errors);

  const fail = results.filter(r => !r.ok);
  resolve({ pass: results.length - fail.length, fail: fail.length, failures: fail, total: results.length });
})().catch(e => resolve({ error: String(e), stack: e.stack }));
