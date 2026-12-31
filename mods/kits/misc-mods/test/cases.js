// Body of the "live" suite (run.mjs): every mod on and off, with no restart.
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
await sleep(500);
const kit = Health.kits.get("miscmods"), $ = id => doc.getElementById(id), css = (el, ...names) => names.map(n => win.getComputedStyle(el)[n]);
const sp = Services.scriptSecurityManager.getSystemPrincipal();
const open = async (path, more) => { const t = gBrowser.addTab(SITE + path, { triggeringPrincipal: sp, ...more }); await waitFor(() => t.linkedBrowser.contentTitle === path); return t; };
const opt = (id, key, v) => { P[typeof v === "string" ? "setStringPref" : typeof v === "boolean" ? "setBoolPref" : "setIntPref"](`miscmods.${id}.${key}`, v); return sleep(150); };
const turn = async (id, on) => { P.setBoolPref(`miscmods.${id}.enabled`, on); await sleep(150); };

const status = kit.status();
same(status.map(s => s.id).filter(id => id === "zen-extension-row"), [], "the Zen-only mod isn't listed in Firefox");
check(status.length === 14 && status.every(s => !s.enabled && !s.running && !s.blocked), "all 14 mods start switched off", status);

// Everything a mod could leave behind in a window. NOISE: what Firefox itself changes while pages load.
const NOISE = new Set(["disabled", "remote", "hidden", "type", "previoustype"]);
const { BrowserUIUtils } = ChromeUtils.importESModule("resource:///modules/BrowserUIUtils.sys.mjs");
const stockTrim = BrowserUIUtils.trimURL;
const traces = w => {
  const d = w.document, parts = [d.documentElement, d.getElementById("statuspanel"), d.getElementById("back-button"), d.getElementById("forward-button"), d.getElementById("contentAreaContextMenu"), d.getElementById("downloads-button"), d.getElementById("downloads-indicator-progress-inner"), w.gBrowser.selectedBrowser];
  return {
    attrs: parts.map(e => e && [...e.attributes].filter(a => a.value && !NOISE.has(a.name)).map(a => `${a.name}=${a.value}`).sort().join("|")),
    children: d.documentElement.childElementCount + "," + (d.getElementById("downloads-indicator-progress-inner")?.parentElement.childElementCount ?? 0),
    listeners: [w, d, w.gBrowser.tabContainer, ...parts.slice(1)].map(t => t && Services.els.getListenerInfoFor(t).length),
    trim: BrowserUIUtils.trimURL === stockTrim,
  };
};
const w2 = win.OpenBrowserWindow();
await waitFor(() => w2.gBrowserInit?.delayedStartupFinished);
win.focus();
const page = await open("/start");
gBrowser.selectedTab = page;
await sleep(800);
// Firefox adds a few listeners of its own to every window some seconds after it starts. Not a mod's: wait for them.
await waitFor(() => [win, w2].every(w => Services.els.getListenerInfoFor(w).some(l => l.type === "SSTabRestored")), 30000);

/** What differs from before, as short strings. */
const leftovers = before => [win, w2].flatMap((w, i) => Object.entries(traces(w)).flatMap(([k, v]) => [v].flat().flatMap((x, j) => {
  const was = [before[i][k]].flat()[j];
  if (JSON.stringify(x) === JSON.stringify(was) || (k === "listeners" && x < was)) return [];
  const [a, b] = [was, x].map(t => String(t).split("|"));
  return `window ${i + 1}, ${k} ${j}: ${a.filter(e => !b.includes(e))} -> ${b.filter(e => !a.includes(e))}`;
})));

/** Switch a mod on, run its checks, switch it off: both windows must be as before. */
async function mod(id, checks) {
  const before = [win, w2].map(traces);
  await turn(id, true);
  const s = kit.status().find(s => s.id === id);
  check(s.running && !s.error, `${id}: starts right away`, s);
  try { await checks(); } catch (e) { check(false, `${id}: no unexpected error`, String(e) + e.stack); }
  await turn(id, false);
  await sleep(600);
  same(leftovers(before), [], `${id}: leaves nothing behind`);
}

const tab = () => page, stock = { max: css(page, "maxWidth") };
await mod("tab-width", async () => {
  same(css(page, "maxWidth"), ["250px"], "tab-width: maximum");
  await opt("tab-width", "max", 400); same(css(page, "maxWidth"), ["400px"], "tab-width: the maximum follows its setting");
  await opt("tab-width", "style", "full"); check(parseFloat(css(page, "maxWidth")) >= win.innerWidth - 0.01, "tab-width: fills the bar", [css(page, "maxWidth"), win.innerWidth]); // both are fractions on a scaled display
});
same(css(page, "maxWidth")[0], stock.max[0], "tab-width: stock width is back");

page.setAttribute("busy", "true"); page.setAttribute("progress", "true");
const throbber = page.querySelector(".tab-throbber"), look = () => [css(throbber, "maskImage", "backgroundImage"), win.getComputedStyle(throbber, "::before").backgroundImage].flat().join();
const stockThrobber = look();
await mod("tab-throbbers", async () => {
  const seen = [];
  for (const style of ["chrome_tab_throbber", "tab_throbber_blue", "tab_throbber_blue_fx56", "tab_throbber_green", "tab_throbber_grey_classic", "tab_throbber_orange_ubuntu"]) {
    await opt("tab-throbbers", "style", style);
    seen.push(look().match(/miscmods\/content\/mods\/tab-throbbers\/image\/([\w@-]+)/)?.[1]);
  }
  check(seen.every(Boolean) && new Set(seen).size >= 5, "tab-throbbers: each style draws its own picture", seen);
  const image = await win.fetch("chrome://miscmods/content/mods/tab-throbbers/image/tabthrobber_loading-alt.png"); check(image.ok, "tab-throbbers: pictures load");
});
same(look(), stockThrobber, "tab-throbbers: stock animation is back");
page.removeAttribute("busy"); page.removeAttribute("progress");

const frames = b => b.getAnimations().flatMap(a => a.effect.getKeyframes().slice(0, 1).map(k => k.transform));
await mod("tab-switch-transition", async () => {
  const b = await open("/right"); gBrowser.selectedTab = b; same(frames(b.linkedBrowser), ["translate(0px, 48px)"], "tab-switch-transition: a new tab rises in");
  gBrowser.selectedTab = page; same(frames(page.linkedBrowser), ["translate(-48px)"], "tab-switch-transition: from the left");
  await opt("tab-switch-transition", "style", "connected"); await sleep(400);
  gBrowser.selectedTab = b; check(await waitFor(() => doc.querySelector(".tab-switch-transition-old"), 1000), "tab-switch-transition: connected shows the old page too");
  await sleep(600); gBrowser.selectedTab = page; gBrowser.removeTab(b); await sleep(600);
});
await mod("page-transitions", async () => {
  const go = async act => { act(); return waitFor(() => frames(page.linkedBrowser)[0], 3000); }, load = p => () => page.linkedBrowser.loadURI(Services.io.newURI(SITE + p), { triggeringPrincipal: sp });
  same(await go(load("/two")), "translate(0px, 48px)", "page-transitions: a new page rises in"); await sleep(900);
  same(await go(() => gBrowser.goBack()), "translate(-48px)", "page-transitions: Back from the left"); await sleep(900);
  same(await go(() => gBrowser.goForward()), "translate(48px)", "page-transitions: Forward from the right"); await sleep(900);
  await opt("page-transitions", "style", "connected"); load("/three")(); check(await waitFor(() => doc.querySelector(".page-transition-old"), 3000), "page-transitions: connected shows the old page too"); await sleep(900);
});

await mod("back-forward-button", async () => {
  const b = $("back-button"), was = b.hasAttribute("disabled"); b.removeAttribute("disabled");
  b.dispatchEvent(new win.MouseEvent("mousedown", { button: 0, bubbles: true }));
  same(css(b.querySelector(".toolbarbutton-icon"), "animationName"), ["fmk-nav-squeeze"], "back-forward-button: the arrow moves");
  b.dispatchEvent(new win.MouseEvent("mouseup", { button: 0, bubbles: true })); // before Firefox opens the button's menu
  await sleep(700); check(!b.classList.contains("fmk-nav-press"), "back-forward-button: and comes to rest"); if (was) b.setAttribute("disabled", "true");
});
win.PlacesCommandHook.showPlacesOrganizer("History");
const library = await waitFor(() => { const w = Services.wm.getMostRecentWindow("Places:Organizer"); return w?.document.readyState === "complete" && w; });
await mod("context-menu-slide-down", async () => {
  const has = w => w.document.documentElement.hasAttribute("animate-menupopups");
  check(has(win) && has(w2) && has(library), "context-menu-slide-down: every window, also the Library");
  const m = $("contentAreaContextMenu"), send = (t, y) => m.dispatchEvent(Object.assign(new win.MouseEvent(t, { bubbles: true, clientY: y, button: 2 })));
  send("contextmenu", win.innerHeight - 20); same(m.style.getPropertyValue("--animate-origin"), "bottom", "context-menu-slide-down: up when low in the window");
  send("contextmenu", 10); same(m.style.getPropertyValue("--animate-origin"), "", "context-menu-slide-down: down otherwise");
  const own = doc.createXULElement("menupopup"); $("mainPopupSet").append(own);
  own.dispatchEvent(new win.Event("popupshowing", { bubbles: true })); const [name] = css(own, "transitionDuration"); same([own.getAttribute("animate"), name.includes("0.333s")], ["open", true], "context-menu-slide-down: the menu slides");
  own.dispatchEvent(new win.Event("popuphidden", { bubbles: true })); check(!own.hasAttribute("animate"), "context-menu-slide-down: and is ready for the next time"); own.remove();
});
check(!library.document.documentElement.hasAttribute("animate-menupopups"), "context-menu-slide-down: gone from the Library");
library.close();

const url = () => win.gURLBar.inputField.value;
const long = await open("/a/long/address"); gBrowser.selectedTab = long; await sleep(300);
const full = url();
await mod("minimal-url", async () => { same(url(), new URL(SITE).host, "minimal-url: only the site's name"); same(["https://www.a.com/x", "https://wwwa.com/", "about:config"].map(u => BrowserUIUtils.trimURL(u)), ["a.com", "wwwa.com", "about:config"], "minimal-url: www. and other addresses"); });
same(url(), full, "minimal-url: the full address is back");
gBrowser.selectedTab = page; gBrowser.removeTab(long); await sleep(300);

await mod("scroll-in-browser-margins", async () => {
  const b = page.linkedBrowser, r = b.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
  const turnAt = (x, y, dy = 0) => { const e = new win.WheelEvent("wheel", { clientX: x, clientY: y, deltaY: dy, bubbles: true, cancelable: true }); doc.documentElement.dispatchEvent(e); return e.defaultPrevented; };
  const reach = at => { let n = 0; while (n < 60 && turnAt(...at(n + 1))) n++; return n; };
  // From the first whole pixel outside: the page's edges aren't whole at 125% or 150% display scale.
  const strips = () => [reach(n => [Math.ceil(r.left) - n, my]), reach(n => [Math.floor(r.right) + n, my]), reach(n => [mx, Math.floor(r.bottom) + n]), reach(n => [mx, Math.ceil(r.top) - n])];
  same(strips(), [4, 4, 4, 1], "scroll-in-browser-margins: strips");
  for (const [k, v] of [["left", 30], ["right", 31], ["bottom", 32], ["top", 33]]) await opt("scroll-in-browser-margins", k, v);
  same(strips(), [30, 31, 32, 33], "scroll-in-browser-margins: strips follow their settings");
  const read = () => new Promise(done => { const mm = b.messageManager, got = m => { mm.removeMessageListener("t:y", got); done(m.data); }; mm.addMessageListener("t:y", got); mm.loadFrameScript("data:,sendAsyncMessage('t:y',content.scrollY)", false); });
  const y0 = await read(); turnAt(mx, Math.floor(r.bottom) + 2, 300); check(await waitFor(async () => Math.abs(await read() - y0 - 300) < 2, 4000), "scroll-in-browser-margins: the page scrolls by what the wheel says", [y0, await read()]);
});

const ringInk = () => { const px = $("download-progress-canvas").getContext("2d").getImageData(0, 0, 40, 40).data; return [4, 7, 12, 17, 19].map(n => px[(20 * 40 + 20 + n) * 4 + 3] > 0); };
await waitFor(() => $("downloads-indicator-progress-inner"));
await mod("smooth-download-progress", async () => {
  check(await waitFor(() => $("download-progress-canvas"), 3000), "smooth-download-progress: the ring is there");
  same([ringInk(), css($("downloads-indicator-progress-inner"), "display")], [[false, false, true, false, false], ["none"]], "smooth-download-progress: default shape, in place of Firefox's");
  const button = $("downloads-button"), inner = $("downloads-indicator-progress-inner"), had = inner.style.cssText;
  const alpha = () => { const px = $("download-progress-canvas").getContext("2d").getImageData(0, 0, 40, 40).data; return px[(20 * 40 + 20 - 12) * 4 + 3]; }; // 9 o'clock: inked at 75% and more
  const empty = alpha(); button.setAttribute("progress", "true"); inner.style.setProperty("--download-progress-pcent", "90%"); await sleep(500); check(alpha() > 200 && empty < 60, "smooth-download-progress: fills with the download", [empty, alpha()]);
  button.removeAttribute("progress"); await sleep(500); check(alpha() < 60, "smooth-download-progress: and empties"); inner.style.removeProperty("--download-progress-pcent");
  for (const [k, v] of [["ring-radius", 10], ["ring-width", 16], ["inner-radius", 6], ["scale", 80], ["offset-x", -3], ["offset-y", 4]]) await opt("smooth-download-progress", k, v);
  const c = await waitFor(() => $("download-progress-canvas"));
  same([ringInk(), c.style.transform, c.style.left, c.style.top], [[false, true, true, true, false], "scale(0.8)", "-3px", "4px"], "smooth-download-progress: shape and place follow their settings");
  same(doc.querySelectorAll("#download-progress-canvas").length, 1, "smooth-download-progress: one ring");
});
check(css($("downloads-indicator-progress-inner"), "display")[0] !== "none", "smooth-download-progress: Firefox's own is back");

// Runs `code` (an async function body) in a tab's page and returns what it returns.
const inPage = (tab, code) => new Promise(done => {
  const mm = tab.linkedBrowser.messageManager, got = m => { mm.removeMessageListener("t:in", got); done(m.data); };
  mm.addMessageListener("t:in", got);
  mm.loadFrameScript("data:," + encodeURIComponent(`(async () => { ${code} })().then(v => sendAsyncMessage("t:in", v), e => sendAsyncMessage("t:in", "error: " + e));`), false);
});
const heavy = await open("/heavy"), other = gBrowser.addTab(SITE.replace("127.0.0.1", "localhost") + "/heavy", { triggeringPrincipal: sp });
await waitFor(() => other.linkedBrowser.contentTitle === "/heavy");
const firefoxPage = gBrowser.addTab("about:license", { triggeringPrincipal: sp });
gBrowser.selectedTab = firefoxPage; await sleep(1000); // Firefox gives its download button a style on a tab switch: before the comparison
gBrowser.selectedTab = heavy; await sleep(300);
const EFFECTS = {
  backdrop: { backdropFilter: "none" }, animations: { animationDuration: "0.00001s", animationIterationCount: "1" }, transitions: { transitionDuration: "0s" },
  "fixed-backgrounds": { backgroundAttachment: "scroll" }, layers: { willChange: "auto" },
  shadows: { boxShadow: "none", textShadow: "none" }, filters: { filter: "none" }, blending: { mixBlendMode: "normal", backgroundBlendMode: "normal" },
};
/** The effects that are gone from a tab's page. */
const gone = async tab => {
  const seen = await inPage(tab, `const s = content.getComputedStyle(content.document.getElementById("box")); return Object.fromEntries(${JSON.stringify(Object.values(EFFECTS).flatMap(Object.keys))}.map(k => [k, s[k]]));`);
  return Object.keys(EFFECTS).filter(id => Object.entries(EFFECTS[id]).every(([k, v]) => seen[k] === v));
};
const BALANCED = ["backdrop", "animations", "transitions", "fixed-backgrounds", "layers"];
const turnWheel = tab => inPage(tab, `const h = content.document.documentElement.dataset; for (const k of ["page", "box", "click"]) delete h[k];
  const box = content.document.getElementById("box"); box.dispatchEvent(new content.WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 1 })); box.click(); return [h.page | 0, h.box | 0, h.click | 0];`);
const reload = async tab => { await inPage(tab, "content.document.title = 'old';"); await waitFor(() => tab.linkedBrowser.contentTitle === "old"); gBrowser.reloadTab(tab); await waitFor(() => tab.linkedBrowser.contentTitle === "/heavy"); await sleep(200); };
same(await gone(heavy), [], "lighter-pages: the test page has every effect");
same(await turnWheel(heavy), [5, 1, 1], "lighter-pages: and its wheel handlers");
$("contentAreaContextMenu").dispatchEvent(new win.Event("popupshowing")); // Firefox marks the menu the first time it opens
await mod("lighter-pages", async () => {
  const id = "lighter-pages", pref = key => P.getStringPref(`miscmods.${id}.${key}`), menu = $("contentAreaContextMenu");
  const item = () => { menu.dispatchEvent(new win.Event("popupshowing")); return $("miscmods-lighten-site"); };
  const click = async () => { item().doCommand(); await sleep(300); };
  same([await gone(heavy), item().hasAttribute("checked")], [[], false], "lighter-pages: no site is changed until you add it");
  await click();
  same([pref("sites"), await gone(heavy), item().getAttribute("checked")], ["127.0.0.1", BALANCED, "true"], "lighter-pages: the menu item lightens the open page, without a reload");
  same(await gone(other), [], "lighter-pages: other sites stay as they are");
  const fired = await inPage(heavy, `const d = content.document, el = d.body.appendChild(d.createElement("p"));
    const end = new Promise(r => { el.addEventListener("animationend", () => r(true)); content.setTimeout(() => r(false), 3000); });
    el.style.animation = "spin 60s infinite"; const heard = await end; el.remove(); return heard;`);
  same(fired, true, "lighter-pages: pages still hear that an animation ended");
  for (const key of BALANCED) await opt(id, key, false);
  same(await gone(heavy), [], "lighter-pages: every effect can stay");
  for (const key of Object.keys(EFFECTS)) { await opt(id, key, true); same(await gone(heavy), [key], `lighter-pages: ${key} by itself`); await opt(id, key, false); }
  for (const key of Object.keys(EFFECTS)) await opt(id, key, true);
  same(await gone(heavy), Object.keys(EFFECTS), "lighter-pages: all of them together");
  await click();
  same([pref("sites"), await gone(heavy)], ["", []], "lighter-pages: the menu item puts the site back");

  await opt(id, "sites", 'x"){}*{color:red}\n*.LOCALHOST\nexample.com');
  same([await gone(heavy), (await gone(other)).length], [[], 8], "lighter-pages: a broken entry is skipped, the others work");
  await opt(id, "everywhere", true);
  same([(await gone(heavy)).length, (await gone(other)).length], [8, 8], "lighter-pages: every site");
  await click();
  same([pref("exclude"), await gone(heavy), (await gone(other)).length, item().hasAttribute("checked")], ["127.0.0.1", [], 8, false], "lighter-pages: every site but the ones left alone");
  await click();
  same([pref("exclude"), (await gone(heavy)).length], ["", 8], "lighter-pages: and back");
  gBrowser.selectedTab = firefoxPage; await sleep(300);
  check(item().hidden, "lighter-pages: no menu item on Firefox's own pages"); gBrowser.selectedTab = heavy; await sleep(300);

  await opt(id, "exclude", "localhost"); await opt(id, "wheel", true); await sleep(300); await reload(heavy); await reload(other);
  same([await turnWheel(heavy), await turnWheel(other)], [[0, 1, 1], [5, 1, 1]], "lighter-pages: page-wide wheel handlers are ignored, an element's own isn't, nor are other sites'");
  for (const key of ["everywhere", "wheel", "sites", "exclude", ...Object.keys(EFFECTS)]) P.clearUserPref(`miscmods.${id}.${key}`);
  await sleep(300);
});
same(await gone(heavy), [], "lighter-pages: the page is as before");
await reload(heavy); same(await turnWheel(heavy), [5, 1, 1], "lighter-pages: wheel handlers work again after a reload");
gBrowser.selectedTab = page; for (const t of [heavy, other, firefoxPage]) gBrowser.removeTab(t); await sleep(600);

const panel = $("statuspanel"); panel.hidden = true;
const corner = css(panel, "position", "zIndex");
await mod("status-panel-under-cursor", async () => {
  const at = async () => { panel.hidden = false; doc.dispatchEvent(new win.MouseEvent("mousemove", { clientX: 500, clientY: 400, bubbles: true })); await sleep(250); return Math.round(400 - panel.getBoundingClientRect().height - parseFloat(panel.style.top)); };
  same(await at(), 0, "status-panel-under-cursor: at the pointer"); await opt("status-panel-under-cursor", "offset", 25); same(await at(), 25, "status-panel-under-cursor: the distance follows its setting"); panel.hidden = true;
});
same(css(panel, "position", "zIndex"), corner, "status-panel-under-cursor: back in its corner");

const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
const { gDevTools } = require("devtools/client/framework/devtools");
const box = await gDevTools.showToolboxForTab(page, { toolId: "webconsole" });
await sleep(1200);
const dt = (...names) => { const s = box.win.getComputedStyle(box.win.document.documentElement); return names.map(n => s.getPropertyValue(n).trim()); };
const LAYER = ["--theme-monospace-font-family", "--theme-duration-fast", "--theme-duration-normal", "--theme-space-xs", "--theme-space-sm", "--theme-radius-sm", "--theme-radius-md"];
const font = () => dt(LAYER[0])[0].split(",")[0].replace(/["']/g, ""), colours = () => dt("--theme-body-background", "--theme-highlight-blue", "--theme-highlight-green", "--theme-highlight-purple", "--theme-highlight-red").join();
const stockDt = [colours(), dt(...LAYER)];
const pageSees = () => new Promise(done => { const mm = page.linkedBrowser.messageManager, got = m => { mm.removeMessageListener("t:v", got); done(m.data); }; mm.addMessageListener("t:v", got); mm.loadFrameScript("data:," + encodeURIComponent("sendAsyncMessage('t:v', content.getComputedStyle(content.document.documentElement).getPropertyValue('--uc-devtools-refined-font'))"), false); });
await mod("devtools-refined", async () => {
  same([font(), ...dt(...LAYER.slice(1))], ["JetBrains Mono", "200ms", "300ms", "3px", "6px", "4px", "6px"], "devtools-refined: an open toolbox gets the defaults");
  same(await pageSees(), "", "devtools-refined: web pages can't read the values");
  for (const [k, v] of [["font", "Fira Code"], ["duration-fast", 50], ["duration-normal", 70], ["space-xs", 1], ["space-sm", 2], ["radius-sm", 9], ["radius-md", 11]]) await opt("devtools-refined", k, v);
  same([font(), ...dt(...LAYER.slice(1))], ["Fira Code", "50ms", "70ms", "1px", "2px", "9px", "11px"], "devtools-refined: all seven settings");
  await opt("devtools-refined", "font", 'x"; } * { color: red'); same(font(), "JetBrains Mono", "devtools-refined: a font name can't smuggle in CSS");
  const seen = new Set();
  for (const theme of ["ayu", "cyberpunk2077", "dracula", "lws", "one-monokai", "one-monokai-lightweight", "onedark-pro", "onedark-pro-lightweight", "synthwave"]) { await opt("devtools-refined", "theme", theme); const c = colours(); check(c !== stockDt[0], `devtools-refined: ${theme} colours the toolbox`); seen.add(c); }
  check(seen.size >= 7, "devtools-refined: the themes differ", seen.size);
  await opt("devtools-refined", "animations", false); same(dt(LAYER[1]), [stockDt[1][1]], "devtools-refined: colours without the animations");
});
same([colours(), dt(...LAYER)], stockDt, "devtools-refined: the open toolbox is stock again");
await box.destroy();

const own = w => ["--test-agent", "--test-author"].map(n => w.getComputedStyle(w.document.documentElement).getPropertyValue(n).trim());
await mod("agent-author-sheets", async () => same([win, w2].map(own), [["on", "on"], ["on", "on"]], "agent-author-sheets: both sheets load"));
same(own(win), ["", ""], "agent-author-sheets: both are gone");

// The lock last (lock.js has the rest).
P.setStringPref("uc.firefox-lock.password-hash", "salt$nothing");
await mod("firefox-lock", async () => check($("ff-lock-overlay") && w2.document.getElementById("ff-lock-overlay"), "firefox-lock: locks both windows"));

// All at once, then the main switch: a window opened meanwhile gets them too.
const ids = status.map(s => s.id).filter(id => id !== "firefox-lock"), before = [win, w2].map(traces);
for (const id of ids) P.setBoolPref(`miscmods.${id}.enabled`, true);
await sleep(800);
same(kit.status().filter(s => ids.includes(s.id) && !s.running).map(s => s.id), [], "all of them run together");
const w3 = win.OpenBrowserWindow(); await waitFor(() => w3.gBrowserInit?.delayedStartupFinished); await sleep(800);
check(w3.document.documentElement.hasAttribute("animate-menupopups") && w3.getComputedStyle(w3.gBrowser.selectedTab).maxWidth !== stock.max[0], "a new window gets them too"); w3.close();
P.setBoolPref("miscmods.enabled", false); await sleep(1000);
same(leftovers(before), [], "the main switch turns everything off, with nothing left behind");
w2.close();

// The page in Settings.
P.clearUserPref("miscmods.enabled"); for (const id of ids) P.clearUserPref(`miscmods.${id}.enabled`);
kit.openOptions(win);
const pane = await waitFor(() => { const p = [...gBrowser.selectedBrowser.contentDocument.querySelectorAll("setting-pane")].find(e => e.name === "paneMiscmods"); return p?.checkVisibility() && p.querySelectorAll("moz-toggle").length >= 15 && p; });
check(pane?.pageHeaderEl?.getAttribute("heading") === "Misc Mods", "its page opens in Settings");
const toggle = [...pane.querySelectorAll("moz-toggle")].find(t => t.label === "Tab Width");
check(toggle && !toggle.pressed, "with the switches off"); toggle.click(); await sleep(400);
check(toggle.pressed && parseFloat(css(page, "maxWidth")) >= win.innerWidth - 0.01, "a click switches a mod on, with its earlier settings", css(page, "maxWidth")); toggle.click(); await sleep(400);
same(css(page, "maxWidth"), stock.max, "and off");
same(Health.errors.map(e => e.message), [], "no errors reported");
