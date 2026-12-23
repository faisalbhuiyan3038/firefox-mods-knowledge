// Body of the "settings" suite (run.mjs): kit panes in Firefox Settings, driven
// through the real controls, with VivaldiFox as the kit because it uses every form.
const win = Services.wm.getMostRecentWindow("navigator:browser");
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
const P = Services.prefs;
const { Settings } = ChromeUtils.importESModule("chrome://fmk/content/settings.sys.mjs");
const { VivaldiFox } = ChromeUtils.importESModule("chrome://vivaldifox/content/boot.sys.mjs");
const V = "vivaldifox.";
const EU = { window: win, parent: win, _EU_Ci: Ci, _EU_Cc: Cc };
Services.scriptloader.loadSubScript("chrome://remote/content/external/EventUtils.js", EU);

// Nothing may be logged by the panes or by Firefox's page because of them.
const errors = [];
const listener = { observe(m) { try { if (m instanceof Ci.nsIScriptError && !(m.flags & Ci.nsIScriptError.warningFlag) && /fmk|preferences|vivaldifox/i.test(m.sourceName + m.errorMessage)) errors.push(m.errorMessage + " @" + m.sourceName + ":" + m.lineNumber); } catch {} } };
Services.console.registerListener(listener);

const json = name => JSON.parse(P.getStringPref(V + name));
const FALLBACK = "chrome://vivaldifox/content/options/options.html";

// ---- every kit setting has a real control
const noForm = VivaldiFox.FEATURES.flatMap(f => Object.entries(f.options || {}).filter(([, o]) => o.type === "json" && !o.form && !o.internal).map(([k]) => `${f.id}.${k}`));
check(!noForm.length, "no JSON setting without a form", noForm);

// ---- a pane that throws must not affect the others
Settings.register({ id: "broken", title: "Broken", fallbackURL: FALLBACK, groups() { throw new Error("fixture: broken pane"); } });
let calls = 0;
Settings.register({ id: "fixture", title: "Fixture", groups: () => [{ id: "g", label: "Fixture group", items: [
  { type: "bool", toggle: true, default: false, pref: "fmktest.bool", label: "Fixture switch", error: () => P.getBoolPref("fmktest.bool", false) && "Fixture error text" },
  { action: "go", label: "Fixture action", button: "Go…", confirm: { title: "Sure?", text: "Text" }, run: () => calls++ },
] }] });

win.openPreferences("paneVivaldifox");
const tab = await waitFor(() => win.gBrowser.selectedTab.linkedBrowser.currentURI.spec === "about:preferences#vivaldifox" && win.gBrowser.selectedTab);
check(!!tab, "openPreferences links to a kit pane");
const W = () => tab.linkedBrowser.contentWindow, D = () => W().document;
const pane = name => [...D().querySelectorAll("setting-pane")].find(e => e.name === name);
const shown = () => [...D().querySelectorAll("setting-pane")].filter(e => e.checkVisibility()).map(e => e.name).join();
const go = id => D().getElementById(id).shadowRoot.querySelector("button, a").click();
const vfx = await waitFor(() => { const p = pane("paneVivaldifox"); return p && !p.hidden && p.querySelectorAll("setting-control").length > 100 && p; });
check(vfx?.pageHeaderEl?.getAttribute("heading") === "VivaldiFox", "pane title");
const nav = [...D().querySelectorAll("#categories > *")];
const at = id => nav.findIndex(n => n.id === id);
check(at("category-fmk-vivaldifox") > at("category-more-from-mozilla") && nav[at("category-fmk-fixture") - 1]?.localName === "hr" && at("category-fmk-fixture") < at("category-fmk-vivaldifox"), "sidebar: separator, then kits by title", nav.slice(at("category-more-from-mozilla")).map(n => n.id || n.localName));
check(at("category-fmk-broken") < 0, "a pane that throws gets no sidebar entry");
await waitFor(() => !D().hasPendingL10nMutations, 5000);
check(!D().hasPendingL10nMutations, "page translation settles");

// ---- controls
const settle = () => sleep(120);
const control = async name => {
  const c = await waitFor(() => [...vfx.querySelectorAll("setting-control")].find(e => e.id?.startsWith("setting-control-fmk-vivaldifox-vivaldifox-" + name.replace(/\./g, "-") + "-") || e.config?.id?.startsWith("fmk-vivaldifox-vivaldifox-" + name.replace(/\./g, "-") + "-")), 4000);
  if (!c) throw new Error("no control for " + name);
  await c.updateComplete;
  return c;
};
const visible = c => !c.hidden && c.checkVisibility();
const bar = c => { let n = c.nextElementSibling; return n && !n.hidden && n.controlEl?.localName === "moz-message-bar" ? n.controlEl.message : ""; };
const setValue = async (name, v) => {
  const el = (await control(name)).controlEl;
  if (typeof v === "boolean") { if (el.checked !== v && el.pressed !== v) el.click(); } else {
    el.focus(); el.value = v;
    el.dispatchEvent(new (W().Event)("input", { bubbles: true, composed: true })); el.dispatchEvent(new (W().Event)("change", { bubbles: true, composed: true }));
  }
  await settle();
};
await setValue("tabs.trash.enabled", true);
check(P.getBoolPref(V + "tabs.trash.enabled") && await waitFor(() => win.document.getElementById("vfx-trash")), "feature switch starts the feature");
const items = await control("tabs.trash.maxItems");
check(await waitFor(() => visible(items)), "its options appear");
await setValue("tabs.trash.maxItems", "7");
check(P.getIntPref(V + "tabs.trash.maxItems") === 7, "number is saved");
await setValue("tabs.trash.maxItems", "0");
check(P.getIntPref(V + "tabs.trash.maxItems") === 7 && /from 1 to 500/.test(bar(items)), "number out of range is explained and not saved", bar(items));
P.setIntPref(V + "tabs.trash.maxItems", 9); await settle();
check(String(items.controlEl.value) === "9", "control follows a change made elsewhere", items.controlEl.value);
P.setBoolPref(V + "tabs.trash.enabled", false); await settle();
check(!visible(items), "options hide with the feature off");

for (const f of ["nav.progress", "input.gestures", "input.shortcuts", "input.singleKey", "input.chains", "input.rocker", "panels.web", "look.themeSchedule", "look.autohide", "extensions.toggle"]) P.setBoolPref(V + f + ".enabled", true);
await sleep(600);
const custom = await control("nav.progress.customColor");
check(!visible(custom), "dependent option hidden until it applies");
await setValue("nav.progress.color", "custom");
check(P.getStringPref(V + "nav.progress.color") === "custom" && visible(custom), "select is saved and reveals it");
await setValue("nav.progress.customColor", "#00ff00");
check(P.getStringPref(V + "nav.progress.customColor") === "#00ff00", "colour is saved");
await setValue("look.themeSchedule.lightStart", "25:00");
check(P.getStringPref(V + "look.themeSchedule.lightStart") === "07:00" && /07:30/.test(bar(await control("look.themeSchedule.lightStart"))), "bad time refused");
await setValue("look.themeSchedule.lightStart", "8:15");
check(P.getStringPref(V + "look.themeSchedule.lightStart") === "08:15", "time saved as HH:MM");
const theme = (await control("look.themeSchedule.darkTheme")).controlEl;
check(theme.value === "firefox-compact-dark@mozilla.org" && [...theme.options].find(o => o.value === theme.value)?.label === "Dark", "themes are listed by name", [...theme.options].map(o => o.label));
await setValue("input.rocker.rightThenLeft", "newTab");
check(P.getStringPref(V + "input.rocker.rightThenLeft") === "newTab", "command picked by name");

// ---- dialogs
const button = (c, action, index) => [...c.querySelectorAll("moz-button")].filter(b => b.getAttribute("action") === action)[index || 0];
const press = async (c, action, index) => {
  const b = await waitFor(() => button(c, action, index), 3000);
  if (!b) throw new Error("no button " + action);
  b.click();
  const dlg = await waitFor(() => { const d = W().gSubDialog._topDialog?._frame.contentDocument; return d?.documentURI.startsWith("chrome://fmk/") && d.querySelector("[data-field]") && d; });
  if (!dlg) throw new Error("dialog did not open");
  await sleep(250);
  const field = k => dlg.querySelector(`[data-field="${k}"]`);
  return {
    dlg, field,
    error: () => dlg.getElementById("error").textContent,
    fill: (k, v) => { const el = field(k); if (typeof v === "boolean") el.checked = v; else el.value = v; },
    end: async which => { dlg.querySelector("dialog").getButton(which).click(); await sleep(350); },
    open: () => !!W().gSubDialog._topDialog,
  };
};
const gestures = await control("input.gestures.map");
const old = json("input.gestures.map");
let d = await press(gestures, "edit", 0);
await d.end("accept");
check(JSON.stringify(json("input.gestures.map")) === JSON.stringify(old), "saving an entry unchanged changes nothing");
d = await press(gestures, "add");
await d.end("accept");
check(d.open() && /direction/.test(d.error()), "empty gesture refused", d.error());
d.dlg.querySelector('[data-dir="L"]').click();
check(d.dlg.querySelector('[data-dir="L"]').disabled, "same direction can't repeat");
await d.end("accept");
check(d.open() && /already used/.test(d.error()), "duplicate gesture refused", d.error());
d.dlg.querySelector('[data-dir="D"]').click();
d.fill("command", "fullscreen");
await d.end("accept");
check(!d.open() && json("input.gestures.map").LD === "fullscreen" && Object.keys(json("input.gestures.map")).length === Object.keys(old).length + 1, "gesture added");
d = await press(gestures, "add"); d.dlg.querySelector('[data-dir="U"]').click(); await d.end("cancel");
check(!d.open() && Object.keys(json("input.gestures.map")).length === Object.keys(old).length + 1, "cancel changes nothing");
await waitFor(() => button(gestures, "remove", Object.keys(old).length));
button(gestures, "remove", Object.keys(old).length).click(); await settle();
check(!json("input.gestures.map").LD, "gesture removed");

const shortcuts = await control("input.shortcuts.map");
d = await press(shortcuts, "add");
const tabsBefore = win.gBrowser.tabs.length;
EU.synthesizeKey("y", { ctrlKey: true, altKey: true }, win); await settle();
check(d.field("trigger").value === "Ctrl+Alt+Y", "pressed shortcut is recorded", d.field("trigger").value);
EU.synthesizeKey("t", { ctrlKey: true }, win); await settle();
check(d.field("trigger").value === "Ctrl+T" && win.gBrowser.tabs.length === tabsBefore, "a Firefox shortcut is recorded, not run", [d.field("trigger").value, win.gBrowser.tabs.length - tabsBefore]);
d.fill("trigger", "shift+ctrl+u"); d.fill("command", "newTab"); await d.end("accept");
check(json("input.shortcuts.map")["Ctrl+Shift+U"] === "newTab" && json("input.shortcuts.map")["Alt+P"] === "vfx.options", "typed shortcut is normalized and added", json("input.shortcuts.map"));

const hideKey = await control("look.autohide.key");
d = await press(hideKey, "change"); EU.synthesizeKey("KEY_F9", { shiftKey: true }, win); await d.end("accept");
check(P.getStringPref(V + "look.autohide.key") === "Shift+F9", "single shortcut changed", P.getStringPref(V + "look.autohide.key"));
(await waitFor(() => button(hideKey, "clear"))).click(); await settle();
check(P.getStringPref(V + "look.autohide.key") === "", "shortcut cleared");

// An id no feature has registered must survive an edit.
P.setStringPref(V + "input.singleKey.map", JSON.stringify({ 1: "gone.command" })); await settle();
const keys = await control("input.singleKey.map");
d = await press(keys, "edit", 0); await d.end("accept");
check(json("input.singleKey.map")[1] === "gone.command", "unavailable command kept when edited");

P.setStringPref(V + "input.chains.chains", JSON.stringify([{ id: "mine", label: "Mine", steps: ["newTab", { wait: 200 }, { open: "https://example.com/", background: true }, { later: 1 }], extra: 1 }])); await settle();
const chainsBefore = P.getStringPref(V + "input.chains.chains");
const chains = await control("input.chains.chains");
d = await press(chains, "edit", 0); await d.end("accept");
check(P.getStringPref(V + "input.chains.chains") === chainsBefore, "chain unchanged by opening and saving, unknown parts included", json("input.chains.chains"));
d = await press(chains, "add"); d.fill("label", "Mine"); await d.end("accept");
check(d.open() && /already a chain/.test(d.error()), "duplicate chain name refused");
d.fill("label", "Mine!"); await d.end("accept");
check(d.open() && /at least one step/.test(d.error()), "chain without steps refused");
[...d.dlg.querySelectorAll("moz-button")].find(b => b.label === "Add step").click(); await sleep(200);
await d.end("accept");
check(json("input.chains.chains")[1]?.id === "mine-2" && json("input.chains.chains")[1].steps.length === 1, "chain added with its own id", json("input.chains.chains")[1]);

const sites = await control("panels.web.sites");
d = await press(sites, "add"); await d.end("accept");
check(d.open() && /web address/.test(d.error()), "web panel needs an address");
d.fill("url", "example.com"); d.fill("mobile", false); await d.end("accept");
const added = json("panels.web.sites")[1];
check(/^https?:\/\/example\.com\/$/.test(added?.url) && added.mobile === false && !("title" in added), "web panel added", added);

// ---- keyboard only: Enter opens the form, types, saves; Escape cancels
const topDialog = () => W().gSubDialog._topDialog;
const openByKey = async () => {
  button(sites, "add").focus();
  EU.synthesizeKey("KEY_Enter", {}, win);
  await waitFor(() => topDialog()?._frame.contentDocument?.querySelector('[data-field="url"]')); await sleep(300);
};
win.focus();
await openByKey();
EU.sendString("https://keys.example/", win); EU.synthesizeKey("KEY_Enter", {}, win);
check(await waitFor(() => json("panels.web.sites").some(s => s.url === "https://keys.example/") && !topDialog(), 3000), "a form can be filled in and saved from the keyboard");
await openByKey();
EU.synthesizeKey("KEY_Escape", {}, win);
check(await waitFor(() => !topDialog(), 3000) && json("panels.web.sites").length === 3, "Escape cancels a form");

// ---- master switch, search, error bar, action
P.setBoolPref(V + "enabled", false); await settle();
check((await control("tabs.trash.enabled")).controlEl.disabled, "kit off: features are disabled");
P.setBoolPref(V + "enabled", true); await sleep(400);
const search = D().getElementById("searchInput");
search.focus(); search.value = "rocker"; search.dispatchEvent(new (W().InputEvent)("input", { bubbles: true, composed: true })); search.dispatchEvent(new (W().CustomEvent)("MozInputSearch:search", { bubbles: true, composed: true, detail: { query: "rocker" } }));
check(await waitFor(() => (vfx.checkVisibility() && [...vfx.querySelectorAll("moz-toggle")].find(t => t.label === "Rocker gestures")?.checkVisibility() && ![...vfx.querySelectorAll("moz-toggle")].find(t => t.label === "Clock")?.checkVisibility()), 5000), "Settings search finds a kit feature and hides the rest");
search.value = ""; search.dispatchEvent(new (W().CustomEvent)("MozInputSearch:search", { bubbles: true, composed: true, detail: { query: "" } })); await sleep(500);
go("category-fmk-fixture");
check(await waitFor(() => shown() === "paneFixture"), "sidebar entry opens its pane");
P.setBoolPref("fmktest.bool", true);
check(await waitFor(() => [...pane("paneFixture").querySelectorAll("moz-message-bar")].some(b => b.checkVisibility() && b.message === "Fixture error text")), "error bar appears under a setting");
go("category-more-from-mozilla");
check(await waitFor(() => shown() === "paneMoreFromMozilla"), "Firefox's own panes still open");

// ---- the pane that failed uses the kit's own page
check(errors.every(e => /fixture: broken pane/.test(e)), "no unexpected errors logged", errors);
Settings.open(win, "broken");
check(await waitFor(() => win.gBrowser.selectedBrowser.currentURI.spec === FALLBACK), "a broken pane opens the kit's own page");
Services.console.unregisterListener(listener);
resolve(out.join("\n"));
