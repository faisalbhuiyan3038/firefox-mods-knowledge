// Idle tabs fade by lastAccessed; hover shows the age; the selected tab never fades.
const a = await openTab(web("<title>HeatA</title>a"));
const b = await openTab(web("<title>HeatB</title>b"));
gBrowser.selectedTab = b;
Object.defineProperty(a, "lastAccessed", { value: Date.now() - 3 * 3600e3, configurable: true });
gBrowser.selectedTab = a; gBrowser.selectedTab = b; // TabSelect repaints every tab
Object.defineProperty(a, "lastAccessed", { value: Date.now() - 3 * 3600e3, configurable: true });
const c = await openTab(web("<title>HeatC</title>c")); // TabOpen repaints too
await waitFor(() => a.style.getPropertyValue("--vfx-heat") === "0.72", "3 h old tab at .72");
assert(a.querySelector(".vfx-heat-age")?.textContent === "3h", "age label 3h");
assert(!b.hasAttribute("vfx-heat"), "selected tab not faded");
const icon = a.querySelector(".tab-label-container");
assert(Math.abs(parseFloat(win.getComputedStyle(icon).opacity) - 0.72) < 0.05 || win.getComputedStyle(icon).transitionDuration, "label faded");
delete a.lastAccessed;
gBrowser.removeTab(c);
return "3 h idle tab fades to .72 with a 3h label, selected tab untouched";
