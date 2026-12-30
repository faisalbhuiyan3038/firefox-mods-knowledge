// Body of the "misc" suite (run.mjs): the switches for CSS mods and scripts in Firefox Settings.
const win = Services.wm.getMostRecentWindow("navigator:browser");
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
const P = Services.prefs;
const OFF = "fmk.misc.test-style.off", LIST = "userChromeJS.scriptsDisabled";
const styled = () => win.getComputedStyle(win.document.documentElement).getPropertyValue("--fmktest-style") === "on";
check(!Loader.health.errors.length, "no loader errors", Loader.health.errors);
check(P.getStringPref(LIST) === "off.uc.js", "a removed script's \"off\" is forgotten, an installed one's is kept", P.getStringPref(LIST));
check(!P.prefHasUserValue("fmk.misc.gone.off"), "a removed style's \"off\" is forgotten");
check(styled(), "styles are on by default");

win.openPreferences("paneMiscmods");
const tab = await waitFor(() => win.gBrowser.selectedBrowser.currentURI.spec === "about:preferences#miscmods" && win.gBrowser.selectedTab);
const D = () => tab.linkedBrowser.contentDocument;
const pane = await waitFor(() => { const p = [...D().querySelectorAll("setting-pane")].find(e => e.name === "paneMiscmods"); return p?.checkVisibility() && p.querySelectorAll("moz-toggle").length >= 4 && p; });
check(pane?.pageHeaderEl?.getAttribute("heading") === "Misc Mods", "the pane opens");
const toggles = () => [...pane.querySelectorAll("moz-toggle")];
const get = label => toggles().find(t => t.label === label);
check(toggles().map(t => t.label).join() === "Test Style,Off Script,Own Script,Test Script", "every mod has a switch: styles, then scripts, by name", toggles().map(t => t.label));
check(get("Test Script").description === "From the README", "the installer's name and description are used");
check(toggles().map(t => t.pressed).join() === "true,false,true,true", "switches show what is on", toggles().map(t => t.pressed));
const restart = () => [...pane.querySelectorAll("moz-box-item")].find(e => e.label?.startsWith("Restart"))?.checkVisibility() ?? false;
const flip = async label => { get(label).click(); await sleep(400); };

await flip("Test Style");
check(P.getBoolPref(OFF, false) && !styled() && !get("Test Style").pressed, "a style goes off right away");
check(!restart(), "without asking for a restart");
await flip("Test Style");
check(!P.prefHasUserValue(OFF) && styled() && get("Test Style").pressed, "and back on");

await flip("Test Script");
check(P.getStringPref(LIST) === "off.uc.js,test.uc.js" && !get("Test Script").pressed && get("Own Script").pressed, "a script is switched off by itself", P.getStringPref(LIST));
check(restart(), "and the restart button appears");
await flip("Test Script");
check(P.getStringPref(LIST) === "off.uc.js" && !restart(), "back on: nothing to restart for");
await flip("Off Script");
check(P.getStringPref(LIST) === "" && restart(), "a script that was off can be switched on", P.getStringPref(LIST));
resolve(out.join("\n"));
