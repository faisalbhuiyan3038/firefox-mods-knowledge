if (VivaldiFox.status().some(s => s.running)) return "skipped in all-on mode";
// The pane in Firefox Settings (its controls and forms: loader/test/settings.js).
VivaldiFox.openOptions(win);
const s = await waitFor(() => gBrowser.tabs.find(x => x.linkedBrowser.currentURI.spec === "about:preferences#vivaldifox"), "settings pane tab");
const pane = await waitFor(() => [...s.linkedBrowser.contentDocument.querySelectorAll("setting-pane")].find(p => p.name === "paneVivaldifox" && p.checkVisibility()), "settings pane");
await waitFor(() => { const labels = new Set([...pane.querySelectorAll("moz-toggle")].map(t => t.label)); return VivaldiFox.FEATURES.every(f => labels.has(f.title)); }, "every feature in the pane");
// The kit's own page, used when the pane can't be added.
const t = await openTab(VivaldiFox.optionsURL);
// Closed only now: Settings may have taken over the window's only tab.
gBrowser.removeTab(s, { animate: false });
const d = () => t.linkedBrowser.contentDocument;
await waitFor(() => d()?.querySelectorAll(".feature").length === VivaldiFox.FEATURES.length, "every feature listed");
assert($("#vfx-menu-options"), "Tools menu entry present");
const box = d().querySelector('input[data-feature="tabs.trash"]');
assert(!box.checked, "features default to off");
box.click();
await waitFor(() => Services.prefs.getBoolPref("vivaldifox.tabs.trash.enabled") && $("#vfx-trash"), "toggle writes the pref and the feature starts live");
await waitFor(() => d().querySelector('.feature[data-id="tabs.trash"]')?.getAttribute("data-running") === "true", "page shows it running");
// options: int, enum, json (with validation)
const num = d().querySelector("#opt-tabs-trash-maxItems"); num.value = "7"; num.dispatchEvent(new (d().defaultView.Event)("change", { bubbles: true }));
assert(Services.prefs.getIntPref("vivaldifox.tabs.trash.maxItems") === 7, "int option written");
const ta = d().querySelector("#opt-input-gestures-map");
ta.value = "{ not json"; ta.dispatchEvent(new (d().defaultView.Event)("change", { bubbles: true }));
assert(!Services.prefs.prefHasUserValue("vivaldifox.input.gestures.map") && ta.classList.contains("bad"), "invalid JSON rejected, not saved");
ta.value = '{"L":"forward"}'; ta.dispatchEvent(new (d().defaultView.Event)("change", { bubbles: true }));
assert(VivaldiFox.opt("input.gestures", "map").L === "forward", "valid JSON saved");
assert(d().querySelectorAll("#commands div").length > 40, "command reference listed");
d().querySelector("#all-off").click();
await waitFor(() => !VivaldiFox.status().some(s => s.running) && !$("#vfx-trash"), "Turn all off stops everything");
Services.prefs.clearUserPref("vivaldifox.tabs.trash.maxItems"); Services.prefs.clearUserPref("vivaldifox.input.gestures.map");
return VivaldiFox.FEATURES.length + " features listed; toggles and options write prefs live; bad JSON rejected";
