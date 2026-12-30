// Body of the "settings-kits" suite (run.mjs): every kit in the repo installed
// together, each with its own pane in Firefox Settings.
const win = Services.wm.getMostRecentWindow("navigator:browser");
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
const P = Services.prefs;
const { Health } = ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs");
const errors = [];
const listener = { observe(m) { try { if (m instanceof Ci.nsIScriptError && !(m.flags & Ci.nsIScriptError.warningFlag) && /fmk|preferences|vivaldifox|lumen|halo|pipplus|miscmods/i.test(m.sourceName + m.errorMessage)) errors.push(m.errorMessage + " @" + m.sourceName + ":" + m.lineNumber); } catch {} } };
Services.console.registerListener(listener);
check(Loader.kits.length === 5 && Loader.kits.every(k => !k.error), "all five kits boot", Loader.kits);

win.openPreferences("paneHalo");
const tab = await waitFor(() => win.gBrowser.selectedBrowser.currentURI.spec === "about:preferences#halo" && win.gBrowser.selectedTab);
const D = () => tab.linkedBrowser.contentDocument, W = () => tab.linkedBrowser.contentWindow;
const pane = name => [...D().querySelectorAll("setting-pane")].find(e => e.name === name);
const go = id => D().getElementById(id).shadowRoot.querySelector("button, a").click();
await waitFor(() => D().getElementById("category-fmk-vivaldifox"));
const order = [...D().querySelectorAll('[id^="category-fmk-"]')].map(n => n.textContent);
check(order.join() === "Halo DevTools,Lumen,Misc Mods,PiP Plus,VivaldiFox", "one sidebar entry per kit, by title", order);

for (const [id, title, least] of [["halo", "Halo DevTools", 35], ["lumen", "Lumen", 60], ["miscmods", "Misc Mods", 14], ["pipplus", "PiP Plus", 20], ["vivaldifox", "VivaldiFox", 150]]) {
  const name = "pane" + id[0].toUpperCase() + id.slice(1);
  go("category-fmk-" + id);
  const p = await waitFor(() => { const e = pane(name); return e?.checkVisibility() && e.querySelectorAll("setting-control").length >= least && e; });
  check(p?.pageHeaderEl?.getAttribute("heading") === title, `${title}: pane opens`, pane(name)?.querySelectorAll("setting-control").length);
  await sleep(300);
  // What a screen reader announces: every control needs a name, and nobody should have to read a raw value.
  const controls = [...(p?.querySelectorAll("setting-control") || [])].map(c => c.controlEl).filter(Boolean);
  const unnamed = controls.filter(c => !["moz-message-bar", "moz-box-group"].includes(c.localName) && !(c.label || c.getAttribute("label"))).map(c => c.id);
  check(!unnamed.length, `${title}: every control is labelled`, unnamed);
  const blank = controls.filter(c => c.localName === "moz-select" && ![...c.options].some(o => o.value === c.value)).map(c => c.id);
  check(!blank.length, `${title}: every menu shows its current choice`, blank);
}

const control = async (paneName, pref) => (await waitFor(() => [...pane(paneName).querySelectorAll("setting-control")].find(c => c.id.replace(/-\d+$/, "").endsWith("-" + pref.replace(/\./g, "-"))))).controlEl;
const set = async (el, v) => { el.focus(); el.value = v; for (const t of ["input", "change"]) el.dispatchEvent(new (W().Event)(t, { bubbles: true, composed: true })); await sleep(150); };

// ---- Halo
go("category-fmk-halo"); await sleep(200);
const preset = await control("paneHalo", "halo.devtools.preset");
[...preset.querySelectorAll("moz-visual-picker-item")].find(i => i.getAttribute("label") === "Terminal").click(); await sleep(200);
check(P.getStringPref("halo.devtools.preset") === "terminal", "Halo: preset card is saved", P.getStringPref("halo.devtools.preset"));
check((await control("paneHalo", "halo.devtools.terminal.scanlines")).checkVisibility(), "Halo: Terminal's own option appears");
const accent = await control("paneHalo", "halo.devtools.accent");
await set(accent, "custom");
check(P.getStringPref("halo.devtools.accent") === "#22c55e" && accent.value === "custom", "Halo: custom accent", [P.getStringPref("halo.devtools.accent"), accent.value]);
await set(accent, "");
check(P.getStringPref("halo.devtools.accent") === "", "Halo: accent back to the preset's");
const family = await control("paneHalo", "halo.devtools.ui-font-family");
await set(family, "x; } * { color: red");
check(P.getStringPref("halo.devtools.ui-font-family") === "", "Halo: unsafe font name refused");
P.setBoolPref("halo.devtools.js.enabled", false); await sleep(150);
check(accent.disabled, "Halo: JS settings are disabled with JS mods off");
const { Halo } = ChromeUtils.importESModule("chrome://halo/content/js/halo.sys.mjs");
check(!Halo.errors.length, "Halo: no errors recorded", Halo.errors);

// ---- PiP Plus
go("category-fmk-pipplus"); await sleep(200);
await set(await control("panePipplus", "pipplus.skip"), "30");
check(P.getIntPref("pipplus.skip") === 30, "PiP Plus: numeric choice stays a number");
await set(await control("panePipplus", "pipplus.zoom"), "500");
check(P.getIntPref("pipplus.zoom") === 100, "PiP Plus: zoom out of range refused");

// ---- the kits' own pages still work
for (const url of ["chrome://halo/content/js/options/options.html", "chrome://lumen/content/options/options.html", "chrome://vivaldifox/content/options/options.html"]) {
  const t = win.gBrowser.addTab(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  check(await waitFor(() => t.linkedBrowser.contentDocument?.querySelectorAll("input[type=checkbox]").length > 10), "own page works: " + url);
  win.gBrowser.removeTab(t);
}
check(!errors.length, "no errors logged", errors);
Services.console.unregisterListener(listener);
resolve(out.join("\n"));
