// The idle address bar shows the domain button and the page title; focusing it shows the real address.
// A named host, so Firefox's URL formatting (de-emphasised path) is active too.
const tab = await openTab(web("<title>Readable Title</title>x").replace("127.0.0.1", "vfx.localhost") + "&p=a/b");
gBrowser.selectedTab = tab;
const urlbar = $("#urlbar");
gBrowser.selectedBrowser.focus();
await waitFor(() => urlbar.getAttribute("vfx-addrtitle") === "full" && urlbar.getAttribute("pageproxystate") === "valid", "overlay active");
const ov = $("#vfx-addrtitle");
assert(win.getComputedStyle(ov).display === "flex", "overlay drawn while idle");
assert($(".vfx-addrtitle-title").textContent === "Readable Title", "title shown: " + $(".vfx-addrtitle-title").textContent);
const host = new URL(gBrowser.currentURI.spec).hostname;
assert($(".vfx-addrtitle-domain").textContent === host && $(".vfx-addrtitle-domain").dataset.origin, "domain button: " + $(".vfx-addrtitle-domain").textContent);
assert(win.gURLBar.value.length > 0, "the real address is still in the field");
// Hidden with opacity: `color` alone leaves the formatter's de-emphasised parts painted.
assert(win.getComputedStyle(win.gURLBar.inputField).opacity === "0", "address text not drawn under the overlay");
// A real click on the title still reaches the field.
hover($(".vfx-addrtitle-title"));
const tr = rect($(".vfx-addrtitle-title"));
EU.synthesizeMouseAtPoint(tr.left + tr.width / 2, tr.top + tr.height / 2, {}, win);
await waitFor(() => win.getComputedStyle(ov).display === "none" && urlbar.hasAttribute("focused"), "click shows the real address");
assert(win.getComputedStyle(win.gURLBar.inputField).opacity === "1", "address drawn while editing");
gBrowser.selectedBrowser.focus();
await waitFor(() => win.getComputedStyle(ov).display === "flex", "blur brings the overlay back");
// Clicking the domain goes to the site's front page.
const sub = await openTab(web("<title>Deep</title>deep") + "&path=x");
gBrowser.selectedTab = sub;
gBrowser.selectedBrowser.focus();
await waitFor(() => $(".vfx-addrtitle-title").textContent === "Deep", "title follows the tab");
$(".vfx-addrtitle-domain").click();
await waitFor(() => gBrowser.currentURI.spec === new URL(gBrowser.currentURI.spec).origin + "/", "domain button opened the origin");
return "domain button + centred title while idle; real address on focus; domain click opens the origin";
