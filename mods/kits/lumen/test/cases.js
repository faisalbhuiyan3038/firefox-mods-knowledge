// Lumen regression cases, run in the browser window's chrome context (async body).
// Drives real input paths: text-input-processor keys with auto-repeat, synthesized
// mouse events with modifiers (both go through Firefox's normal event dispatch into
// web content). Usage: eval this file in chrome (incognifox eval_chrome, or the
// VivaldiFox harness `aeval`, which passes `resolve` as the last argument).
const sleep = ms => new Promise(r => setTimeout(r, ms));
const P = Services.scriptSecurityManager.getSystemPrincipal();
const { Lumen } = ChromeUtils.importESModule("chrome://lumen/content/boot.sys.mjs");
const results = [];
const check = (name, ok, info = "") => results.push(`${ok ? "PASS" : "FAIL"} ${name}${info ? " — " + info : ""}`);
const enable = (...ids) => ids.forEach(id => Services.prefs.setBoolPref(`lumen.${id}.enabled`, true));
const tip = () => { const t = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor); t.beginInputTransactionForTests(window); return t; };
const click = async (x, y, { mods = 0, hold = 0, button = 0 } = {}) => {
  const o = { isAsyncEnabled: true };
  window.synthesizeMouseEvent("mousemove", x, y, { button: 0, buttons: 0, modifiers: mods }, o);
  window.synthesizeMouseEvent("mousedown", x, y, { button, buttons: button ? 4 : 1, clickCount: 1, modifiers: mods }, o);
  if (hold) await sleep(hold);
  window.synthesizeMouseEvent("mouseup", x, y, { button, buttons: 0, clickCount: 1, modifiers: mods }, o);
};
const inPage = (browser, code) => new Promise(res => {
  const mm = browser.messageManager, name = "lumen:test:" + Math.random().toString(36).slice(2);
  const l = m => { mm.removeMessageListener(name, l); res(m.data); };
  mm.addMessageListener(name, l);
  mm.loadFrameScript("data:," + encodeURIComponent(`sendAsyncMessage(${JSON.stringify(name)}, (() => { ${code} })())`), false);
  setTimeout(() => res("timeout"), 3000);
});
const linkPoint = async browser => {
  const p = await inPage(browser, `content.scrollTo(0,0);const a=[...content.document.querySelectorAll('#mw-content-text a[href*="/wiki/"]')].find(a=>{const r=a.getBoundingClientRect();return r.top>120&&r.top<400&&r.width>30});if(!a)return null;const r=a.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,href:a.href}`);
  const b = browser.getBoundingClientRect();
  return p && { x: b.left + p.x, y: b.top + p.y, href: p.href };
};
const until = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(100); } return !!fn(); };
const peekTab = () => [...gBrowser.tabs].find(t => t.hasAttribute("lumen-peek"));

enable("theme", "fonts", "motion", "throbber", "peek", "overview", "reading-ring", "key-hints", "undo-toast", "focus-session");
await sleep(1000);
check("all enabled modules running", Lumen.status().every(s => !s.enabled || s.running), Lumen.status().filter(s => s.enabled && !s.running).map(s => s.id).join(","));

// Theme: Firefox's body gradient must be gone or no tint is visible.
check("theme: body is transparent", getComputedStyle(document.body).backgroundImage === "none" && getComputedStyle(document.body).backgroundColor === "rgba(0, 0, 0, 0)");

const wiki = gBrowser.addTab("https://en.wikipedia.org/wiki/Firefox", { triggeringPrincipal: P });
gBrowser.selectedTab = wiki;
await sleep(4000);

// Reading ring: centred on the 16px favicon, not on the wider icon stack.
await inPage(wiki.linkedBrowser, "const d=content.document.scrollingElement;content.scrollTo(0,(d.scrollHeight-content.innerHeight)/2);return 1");
await until(() => wiki.hasAttribute("lumen-read"));
await sleep(300); // let the ring transition settle
{
  const icon = wiki.querySelector(".tab-icon-image").getBoundingClientRect();
  const stack = wiki.querySelector(".tab-icon-stack");
  const cs = getComputedStyle(stack, "::before");
  const s = stack.getBoundingClientRect();
  const ringCx = s.left + parseFloat(cs.insetInlineStart) + parseFloat(cs.width) / 2;
  const ringCy = s.top + s.height / 2;
  const dx = Math.abs(ringCx - (icon.left + icon.width / 2)), dy = Math.abs(ringCy - (icon.top + icon.height / 2));
  check("reading-ring: centred on favicon", wiki.hasAttribute("lumen-read") && dx <= 0.5 && dy <= 0.5, `dx=${dx.toFixed(2)} dy=${dy.toFixed(2)}`);
}

// Overview: Ctrl+Shift+Space as Windows delivers it (key " ", code "Space").
gBrowser.selectedBrowser.focus();
{
  const t = tip();
  const mods = ["Control", "Shift"].map(k => new KeyboardEvent("", { key: k, code: k + "Left" }));
  mods.forEach(m => t.keydown(m));
  const sp = new KeyboardEvent("", { key: " ", code: "Space", keyCode: 32 });
  t.keydown(sp); t.keyup(sp);
  mods.reverse().forEach(m => t.keyup(m));
  await sleep(500);
  check("overview: Ctrl+Shift+Space opens it", !!document.getElementById("lumen-overview"));
  const e = new KeyboardEvent("", { key: "Escape", code: "Escape", keyCode: 27 });
  const t2 = tip(); t2.keydown(e); t2.keyup(e);
  await sleep(400);
  check("overview: Esc closes it", !document.getElementById("lumen-overview"));
  // Hidden tabs (another workspace's) appear only with "All tabs" (Alt+A).
  const hid = gBrowser.addTab("about:blank", { triggeringPrincipal: P });
  gBrowser.hideTab(hid);
  window.lumenOverview();
  await sleep(400);
  const count = () => document.querySelectorAll("#lumen-overview .lumen-ov-card").length;
  const n1 = count();
  const t3 = tip(), alt = new KeyboardEvent("", { key: "Alt", code: "AltLeft" }), ka = new KeyboardEvent("", { key: "a", code: "KeyA", keyCode: 65 });
  t3.keydown(alt); t3.keydown(ka); t3.keyup(ka); t3.keyup(alt);
  await sleep(300);
  check("overview: Alt+A shows hidden tabs too", count() === n1 + 1, `${n1} → ${count()}`);
  t3.keydown(alt); t3.keydown(ka); t3.keyup(ka); t3.keyup(alt); // back off for the rest of the run
  window.lumenOverview();
  await sleep(400);
  gBrowser.removeTab(hid);
}

// Key hints: hold Ctrl with Windows-style auto-repeat.
{
  const t = tip(), C = o => new KeyboardEvent("", { key: "Control", code: "ControlLeft", ...o });
  t.keydown(C()); await sleep(500);
  const t0 = Date.now(); while (Date.now() - t0 < 450) { t.keydown(C({ repeat: true })); await sleep(33); }
  const kh = document.getElementById("lumen-keyhints");
  const badges = kh ? [...kh.querySelectorAll(".lumen-kh-badge")].map(b => b.getBoundingClientRect()) : [];
  const overlap = badges.some((a, i) => badges.some((b, j) => i < j && Math.abs(a.top - b.top) < 4 && a.left < b.right && b.left < a.right));
  const offscreen = badges.some(b => b.left < 0 || b.right > window.innerWidth);
  check("key-hints: shown while Ctrl is held (auto-repeat)", !!kh && badges.length > 0, `${badges.length} badges`);
  check("key-hints: badges don't overlap or leave the window", !overlap && !offscreen);
  t.keyup(C()); await sleep(80);
  check("key-hints: hidden on release", !document.getElementById("lumen-keyhints"));
}

// Peek: Alt+click a link (real event path into the page), then promote without reload.
{
  const pt = await linkPoint(wiki.linkedBrowser);
  await click(pt.x, pt.y, { mods: Event.ALT_MASK });
  await sleep(3000);
  const pk = peekTab();
  check("peek: Alt+click opens a peek", !!pk && pk.linkedBrowser.currentURI.spec === pt.href, pk?.linkedBrowser.currentURI.spec);
  check("peek: page behind did not navigate", wiki.linkedBrowser.currentURI.spec.endsWith("/Firefox"));
  if (pk) {
    await inPage(pk.linkedBrowser, "content.wrappedJSObject.__lumenMark=42;content.scrollTo(0,400);return 1");
    await sleep(200);
    document.querySelector(".lumen-peek-open").click();
    await sleep(600);
    const st = await inPage(pk.linkedBrowser, "return {v:content.wrappedJSObject.__lumenMark,y:content.scrollY}");
    check("peek: promoted without reload", st?.v === 42 && st?.y === 400, JSON.stringify(st));
    check("peek: promoted tab is a normal, visible tab", gBrowser.selectedTab === pk && getComputedStyle(pk).display !== "none" && !pk.hasAttribute("lumen-peek"));
  }
  // Long-press: the release must not close the peek.
  gBrowser.selectedTab = wiki; await sleep(500);
  const pt2 = await linkPoint(wiki.linkedBrowser);
  await click(pt2.x, pt2.y, { hold: 700 });
  await sleep(2500);
  check("peek: long-press opens and stays open after release", !!peekTab());
  {
    const panel = gBrowser.getPanel(peekTab().linkedBrowser).getBoundingClientRect();
    const rail = document.querySelector(".lumen-peek-rail")?.getBoundingClientRect();
    check("peek: button rail sits right of the card", !!rail && rail.width > 0 && rail.left >= panel.right, `rail ${rail?.left} card right ${panel.right}`);
    // Scroll on the backdrop → island; the real page behind is selected again.
    document.getElementById("tabbrowser-tabpanels").dispatchEvent(new WheelEvent("wheel", { deltaY: 3, bubbles: true }));
    await sleep(800);
    const island = document.querySelector(".lumen-peek-island");
    check("peek: scroll on the backdrop minimizes to the island", !!peekTab() && gBrowser.selectedTab === wiki && island?.classList.contains("visible") && document.getElementById("tabbrowser-tabbox").hasAttribute("lumen-peek-home") && getComputedStyle(island).opacity !== "0");
    island?.click();
    await sleep(900);
    check("peek: clicking the island restores the card", gBrowser.selectedTab === peekTab() && document.getElementById("tabbrowser-tabbox").hasAttribute("lumen-peeking") && !island.classList.contains("visible"));
  }
  const e = new KeyboardEvent("", { key: "Escape", code: "Escape", keyCode: 27 });
  const t = tip(); t.keydown(e); t.keyup(e);
  await sleep(500);
  check("peek: Esc closes and removes the peek tab", !peekTab() && gBrowser.selectedTab === wiki);

  // Middle-button hold peeks and does not also open a background tab.
  const n = gBrowser.tabs.length;
  const pt3 = await linkPoint(wiki.linkedBrowser);
  await click(pt3.x, pt3.y, { button: 1, hold: 650 });
  await sleep(2500);
  check("peek: middle-button hold opens a peek, no extra tab", !!peekTab() && gBrowser.tabs.length === n + 1, `tabs ${n} → ${gBrowser.tabs.length}`);
  {
    const ctrlW = new KeyboardEvent("", { key: "w", code: "KeyW", keyCode: 87 }), ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft" });
    const t2 = tip(); t2.keydown(ctrl); t2.keydown(ctrlW); t2.keyup(ctrlW); t2.keyup(ctrl);
    await sleep(600);
    check("peek: Ctrl+W closes the peek, not the page behind", !peekTab() && wiki.isConnected && gBrowser.selectedTab === wiki);
  }

  // Auto-open ("pin" rule): in a pinned tab a plain click on a link to another site peeks.
  gBrowser.pinTab(wiki);
  await sleep(400);
  await inPage(wiki.linkedBrowser, `const a=content.document.createElement("a");a.id="lumen-ext";a.href="https://example.com/";a.textContent="external";a.style.cssText="position:fixed;top:200px;left:200px;z-index:99999;font-size:24px;background:#ff0";content.document.body.append(a);return 1`);
  const ext = await inPage(wiki.linkedBrowser, `const r=content.document.getElementById("lumen-ext").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}`);
  const wb = wiki.linkedBrowser.getBoundingClientRect();
  await click(wb.left + ext.x, wb.top + ext.y);
  await sleep(2500);
  check("peek: auto-open from a pinned tab", peekTab()?.linkedBrowser.currentURI.spec === "https://example.com/" && wiki.linkedBrowser.currentURI.spec.endsWith("/Firefox"), peekTab()?.linkedBrowser.currentURI.spec);
  { const t3 = tip(); t3.keydown(e); t3.keyup(e); }
  await sleep(500);
  gBrowser.unpinTab(wiki);
  await inPage(wiki.linkedBrowser, `content.document.getElementById("lumen-ext")?.remove();return 1`);
}

// Tint: a colourful favicon/theme-color gives a clamped OKLCH tint; Prism picks it by default.
Services.prefs.setStringPref("lumen.theme.concept", "prism");
await sleep(1200);
{
  const sp = gBrowser.addTab("https://open.spotify.com/", { triggeringPrincipal: P });
  gBrowser.selectedTab = sp;
  let site = "";
  for (let i = 0; i < 30 && !site; i++) { await sleep(500); site = document.documentElement.style.getPropertyValue("--lumen-site"); }
  const m = /^oklch\(([\d.]+) ([\d.]+)/.exec(site);
  check("tint: site colour applied and clamped", !!m && +m[1] >= 0.46 && +m[1] <= 0.62 && +m[2] <= 0.17, site || "none");
  gBrowser.removeTab(sp);
}

// Settings: page background and the canvas token (sticky headers) are the same colour.
{
  const st = gBrowser.addTab("about:preferences", { triggeringPrincipal: P });
  gBrowser.selectedTab = st;
  await sleep(2500);
  const r = await inPage(st.linkedBrowser, "const cs=content.getComputedStyle(content.document.body);const probe=content.document.createElement('div');probe.style.background='var(--background-color-canvas)';content.document.body.append(probe);const c=content.getComputedStyle(probe).backgroundColor;probe.remove();return {body:cs.backgroundColor,canvas:c,img:cs.backgroundImage}");
  check("settings: body and canvas token match (no slab)", r?.body === r?.canvas && r?.img === "none", JSON.stringify(r));
  gBrowser.removeTab(st);
  gBrowser.selectedTab = wiki;
}

// Context menu quick actions: shown on links, native duplicates tucked away while open.
{
  const menu = document.getElementById("contentAreaContextMenu");
  window.focus();
  wiki.linkedBrowser.focus();
  await sleep(500);
  const pt = await linkPoint(wiki.linkedBrowser);
  await sleep(200);
  const o = { isAsyncEnabled: true };
  window.synthesizeMouseEvent("mousedown", pt.x, pt.y, { button: 2, buttons: 2, clickCount: 1 }, o);
  window.synthesizeMouseEvent("mouseup", pt.x, pt.y, { button: 2, buttons: 0, clickCount: 1 }, o);
  // Windows opens context menus on a separate contextmenu event, not on the button press.
  window.synthesizeMouseEvent("contextmenu", pt.x, pt.y, { button: 2, buttons: 0 }, o);
  await until(() => menu.state === "open");
  if (menu.state === "open" && !gContextMenu?.onLink) check("context: menu opened on a link", false, "opened, but not over a link (page layout moved)");
  else if (menu.state === "open") {
    const tiles = [...document.querySelectorAll("#lumen-ctx-actions > menuitem")].filter(e => !e.hidden).map(e => e.getAttribute("label"));
    const dupes = ["context-openlinkinsplitview", "context-bookmarklink"].filter(id => !document.getElementById(id).hidden);
    check("context: Prism tiles on a link", tiles.join() === "Peek,Split,Copy,Save", tiles.join());
    check("context: native duplicates hidden while open", dupes.length === 0, dupes.join());
    menu.hidePopup();
    await sleep(300);
    check("context: native entries restored after closing", !document.getElementById("context-openlinkinsplitview").hidden || !gContextMenu);
  } else {
    check("context: menu opened for the test", false, "synthesized right-click did not open the menu");
  }
}

// Expand on hover: the page must not move when the sidebar expands.
Services.prefs.setStringPref("lumen.theme.layout", "left");
await sleep(1500);
Services.prefs.setStringPref("sidebar.visibility", "expand-on-hover");
await sleep(1000);
{
  const sc = document.getElementById("sidebar-container"), tb = document.getElementById("tabbrowser-tabbox");
  const r = sc.getBoundingClientRect(), x0 = tb.getBoundingClientRect().x;
  window.synthesizeMouseEvent("mousemove", r.left + 20, r.top + 200, { button: 0, buttons: 0 }, { isAsyncEnabled: true });
  const xs = new Set();
  for (let i = 0; i < 10; i++) { await sleep(50); xs.add(Math.round(tb.getBoundingClientRect().x)); }
  const expanded = sc.hasAttribute("sidebar-launcher-expanded");
  window.synthesizeMouseEvent("mousemove", window.innerWidth - 100, 400, { button: 0, buttons: 0 }, { isAsyncEnabled: true });
  await sleep(500);
  check("expand-on-hover: sidebar expands, page stays put", expanded && xs.size === 1 && [...xs][0] === Math.round(x0), `x0=${Math.round(x0)} during=${[...xs]}`);
}
// Auto-hide wins: hover-expand is parked while the sidebar auto-hides, restored after.
enable("autohide");
await sleep(800);
check("autohide: parks expand-on-hover", Services.prefs.getStringPref("sidebar.visibility") === "always-show");
Services.prefs.setBoolPref("lumen.autohide.enabled", false);
await sleep(800);
check("autohide: restores expand-on-hover when off", Services.prefs.getStringPref("sidebar.visibility") === "expand-on-hover");
Services.prefs.setStringPref("sidebar.visibility", "hide-on-close");
Services.prefs.setStringPref("lumen.theme.layout", "top");
Services.prefs.setStringPref("lumen.theme.concept", "islands");
await sleep(1000);

// Selected tab label must stay readable on its pill, in both looks and both schemes.
{
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const bad = [];
  for (const concept of ["islands", "prism"]) for (const scheme of ["light", "dark"]) {
    Services.prefs.setStringPref("lumen.theme.concept", concept);
    Services.prefs.setStringPref("lumen.theme.scheme", scheme);
    await sleep(1200);
    const t = gBrowser.selectedTab;
    const fg = getComputedStyle(t.querySelector(".tab-label")).color;
    const bgc = getComputedStyle(t.querySelector(".tab-background")).backgroundColor;
    const a = Number((bgc.match(/[\d.]+/g) || [])[3] ?? 1);
    // Only judge opaque-ish pills; translucent ones sit on the frame (covered by the frame check).
    if (a >= 0.5 && ratio(fg, bgc) < 4.5) bad.push(`${concept}/${scheme} ${fg} on ${bgc} = ${ratio(fg, bgc).toFixed(2)}`);
  }
  Services.prefs.setStringPref("lumen.theme.scheme", "auto");
  Services.prefs.setStringPref("lumen.theme.concept", "islands");
  await sleep(1000);
  check("theme: selected tab label contrast ≥ 4.5 (both looks, both schemes)", !bad.length, bad.join("; "));
}

// Bookmarks bar: when shown it carries the nav-bar's gap above the page and lines up with its insets.
{
  const pt = document.getElementById("PersonalToolbar"), nav = document.getElementById("nav-bar");
  setToolbarVisibility(pt, true, false);
  const bad = [];
  for (const concept of ["islands", "prism"]) {
    Services.prefs.setStringPref("lumen.theme.concept", concept);
    await sleep(800);
    const p = getComputedStyle(pt), n = getComputedStyle(nav);
    const gap = document.getElementById("tabbrowser-tabbox").getBoundingClientRect().top - pt.getBoundingClientRect().bottom;
    if (p.paddingBottom !== n.paddingTop || p.paddingLeft !== n.paddingLeft || n.paddingBottom !== "2px" || gap < 0)
      bad.push(`${concept}: pt pad-b ${p.paddingBottom} vs nav pad-t ${n.paddingTop}, pad-l ${p.paddingLeft} vs ${n.paddingLeft}, nav pad-b ${n.paddingBottom}, gap ${gap}`);
  }
  setToolbarVisibility(pt, false, false);
  await sleep(500);
  if (getComputedStyle(nav).paddingBottom === "2px") bad.push("nav-bar keeps 2px bottom padding after the bar is hidden");
  Services.prefs.setStringPref("lumen.theme.concept", "islands");
  await sleep(800);
  check("theme: bookmarks bar spacing matches the nav-bar row", !bad.length, bad.join("; "));
}

// Lazy media: below-fold media waits for a scroll; probes parked off-page (hCaptcha's challenge
// iframe sits at top:-9999px on claude.ai) and iframes load immediately.
{
  enable("lazy-media");
  await sleep(500);
  const file = PathUtils.join(PathUtils.tempDir, "lumen-lazy-media.html");
  await IOUtils.writeUTF8(file, `<!doctype html><body style="margin:0"><div style="height:3000px"></div>
<video id="v" src="clip.webm" poster="poster.png" style="width:200px;height:100px"></video><img id="i" src="below.png" width="10" height="10">
<iframe id="f" src="data:text/html,probe" style="position:absolute;top:-9999px;visibility:hidden"></iframe>
<img id="p" src="probe.png" style="position:absolute;top:-9999px;width:10px;height:10px"></body>`);
  const tab = gBrowser.addTab(PathUtils.toFileURI(file), { triggeringPrincipal: P });
  gBrowser.selectedTab = tab;
  await sleep(2000);
  const state = () => inPage(tab.linkedBrowser, `const d=content.document,a=id=>d.getElementById(id).getAttribute("src");return {v:a("v"),i:a("i"),f:a("f"),p:a("p")}`);
  const before = await state();
  check("lazy-media: below-fold video and image deferred", before.v === "data:," && before.i.startsWith("data:image/gif"), JSON.stringify(before));
  check("lazy-media: off-page iframe and probe image untouched", before.f === "data:text/html,probe" && before.p === "probe.png", JSON.stringify(before));
  await inPage(tab.linkedBrowser, "content.scrollTo(0, 99999); return 1");
  await sleep(800);
  const after = await state();
  check("lazy-media: restored once scrolled into view", after.v.endsWith("clip.webm") && after.i.endsWith("below.png"), JSON.stringify(after));
  gBrowser.removeTab(tab);
  Services.prefs.setBoolPref("lumen.lazy-media.enabled", false);
}

// Focus session: the sites option is a multi-line list.
check("focus-session: sites option is multiline", Lumen.MODULES.find(m => m.id === "focus-session").options.sites.multiline === true && Lumen.opt("focus-session", "sites").includes("\n"));

// Undo close: a closed tab group comes back as the same group; a closed window comes back.
{
  enable("undo-toast");
  await sleep(400);
  const labels = () => [...(gBrowser.tabGroups || [])].map(g => g.label);
  const a = gBrowser.addTab("about:robots", { triggeringPrincipal: P }), b = gBrowser.addTab("about:mozilla", { triggeringPrincipal: P });
  await sleep(400);
  const g = gBrowser.addTabGroup([a, b], { label: "UndoGroup", color: "green" });
  await sleep(300);
  gBrowser.removeTabGroup(g, { animate: false });
  await sleep(700);
  const t = [...document.querySelectorAll(".lumen-toast")].at(-1);
  check("undo-toast: group close announced", !!t && t.textContent.includes("UndoGroup") && t.textContent.includes("2 tabs"), t?.textContent);
  check("undo-toast: countdown bar", !!t?.querySelector(".lumen-toast-bar"));
  t?.querySelector(".lumen-toast-action")?.click();
  await sleep(800);
  check("undo-toast: Undo brings the group back", labels().includes("UndoGroup"), JSON.stringify(labels()));
  for (const grp of [...(gBrowser.tabGroups || [])].filter(x => x.label === "UndoGroup")) gBrowser.removeTabGroup(grp, { animate: false });
  await sleep(500);
  const w2 = OpenBrowserWindow();
  await new Promise(r => w2.addEventListener("load", r, { once: true }));
  await sleep(1500);
  w2.gBrowser.addTab("about:robots", { triggeringPrincipal: P });
  await sleep(800);
  w2.close();
  await sleep(1200);
  const wt = [...document.querySelectorAll(".lumen-toast")].at(-1);
  check("undo-toast: window close announced here", !!wt && wt.textContent.includes("Closed window"), wt?.textContent);
  wt?.querySelector(".lumen-toast-action")?.click();
  await sleep(2000);
  const wins = [...Services.wm.getEnumerator("navigator:browser")];
  check("undo-toast: Undo reopens the window", wins.length === 2, String(wins.length));
  for (const w of wins) if (w !== window) w.close();
  Services.prefs.setBoolPref("lumen.undo-toast.enabled", false);
}

// Auto-archive: snoozing closes the tab into the Snoozed list; a due snooze wakes in the background.
{
  enable("auto-archive");
  await sleep(600);
  const AA = ChromeUtils.importESModule("chrome://lumen/content/modules/auto-archive/main.sys.mjs");
  check("auto-archive: Snooze menu in the tab menu", !!document.getElementById("lumen-snooze-menu"));
  const tab = gBrowser.addTab("about:robots", { triggeringPrincipal: P });
  await sleep(800);
  AA._test.snooze(window, [tab], { wakeAt: Date.now() - 1000 });
  await sleep(500);
  const entry = AA._test.archive().find(a => a.url === "about:robots" && a.wakeAt);
  check("auto-archive: snoozed tab closed and stored", !!entry && !gBrowser.tabs.includes(tab));
  const panel = document.getElementById("lumen-archive-panel");
  panel.openPopup(document.getElementById("nav-bar"), "after_end");
  await sleep(500);
  check("auto-archive: Snoozed section in the panel", [...panel.querySelectorAll(".lumen-ar-head")].some(e => e.textContent === "Snoozed"));
  panel.hidePopup();
  const n = gBrowser.tabs.length, sel = gBrowser.selectedTab;
  AA._test.wakeDue();
  await sleep(800);
  check("auto-archive: due snooze wakes in the background", gBrowser.tabs.length === n + 1 && gBrowser.selectedTab === sel && !AA._test.archive().includes(entry));
  gBrowser.removeTab(gBrowser.tabs.at(-1));
  Services.prefs.setBoolPref("lumen.auto-archive.enabled", false);
}

// Motion: leaving a tab that is no longer visible (its group folded, or hidden) still slides
// the page in, from the right side, without an error in Mod doctor.
{
  const { Health } = ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs");
  const errors = () => Health.errors.filter(e => e.tag === "lumen:motion").map(e => e.message);
  Services.prefs.setIntPref("ui.prefersReducedMotion", 0);
  const home = gBrowser.selectedTab;
  for (const layout of ["top", "left"]) {
    Services.prefs.setStringPref("lumen.theme.layout", layout);
    await sleep(1200);
    const add = () => gBrowser.addTab("about:blank", { triggeringPrincipal: P });
    const [before, folded, hidden, after] = [add(), add(), add(), add()];
    const group = gBrowser.addTabGroup([folded], { label: "MotionGroup", insertBefore: hidden });
    const axis = layout === "top" ? "translateX" : "translateY";
    // The first keyframe's offset: positive when the new tab comes after the old one.
    const slide = () => {
      const from = gBrowser.getPanel(gBrowser.selectedBrowser).getAnimations().map(a => a.effect.getKeyframes()[0].transform).find(f => f?.includes(axis));
      return Math.sign(parseFloat(from?.split("(")[1]));
    };
    const n = errors().length, got = [];
    for (const [leave, conceal] of [[folded, () => { group.collapsed = true; }], [hidden, () => gBrowser.hideTab(hidden)]]) {
      for (const [to, want] of [[after, 1], [before, -1]]) {
        group.collapsed = false;
        gBrowser.showTab(hidden);
        gBrowser.selectedTab = leave;
        await sleep(400);
        if (leave === folded) conceal();
        else gBrowser.tabContainer.addEventListener("TabSelect", conceal, { once: true, capture: true });
        gBrowser.selectedTab = to;
        if (slide() !== want) got.push(`${leave === folded ? "folded" : "hidden"} → ${want > 0 ? "after" : "before"}: ${slide()}`);
        await sleep(400);
      }
    }
    check(`motion: slides when leaving a tab that is folded away or hidden (${layout})`, !got.length && errors().length === n, [...got, ...errors().slice(n)].join("; "));
    gBrowser.selectedTab = home;
    for (const t of [before, folded, hidden, after]) gBrowser.removeTab(t, { animate: false });
    await sleep(300);
  }
  Services.prefs.clearUserPref("ui.prefersReducedMotion");
}

// Now playing: in a full toolbar the pill narrows and the address bar makes room; nothing overlaps or moves.
{
  Services.prefs.setIntPref("media.autoplay.default", 0);
  Services.prefs.setIntPref("media.autoplay.blocking_policy", 0);
  const rate = 8000, len = rate * 30, wav = new Uint8Array(44 + len), dv = new DataView(wav.buffer);
  const str = (at, s) => [...s].forEach((c, i) => dv.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF"); dv.setUint32(4, 36 + len, true); str(8, "WAVEfmt "); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate, true);
  dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); str(36, "data"); dv.setUint32(40, len, true);
  for (let i = 0; i < len; i++) wav[44 + i] = 128 + 20 * Math.sin(i / 3);
  await IOUtils.write(PathUtils.join(PathUtils.tempDir, "lumen-now-playing.wav"), wav);
  const page = PathUtils.join(PathUtils.tempDir, "lumen-now-playing.html");
  await IOUtils.writeUTF8(page, `<!doctype html><title>Song</title><audio src="lumen-now-playing.wav" loop></audio>`);

  const NP = "lumen-now-playing", nav = document.getElementById("nav-bar"), target = document.getElementById("nav-bar-customization-target");
  const pill = () => document.getElementById(NP);
  const shown = e => { const cs = getComputedStyle(e); return cs.display !== "none" && ["static", "relative"].includes(cs.position) && e.getBoundingClientRect().width > 0; };
  // Everything in the toolbar row, plus the pill's own parts, must sit side by side.
  const overlaps = () => {
    const bad = [];
    const row = els => {
      const r = els.filter(shown).map(e => [e.id || e.className, e.getBoundingClientRect()]).sort((a, b) => a[1].left - b[1].left);
      for (let i = 1; i < r.length; i++) if (r[i][1].left < r[i - 1][1].right - 1) bad.push(`${r[i - 1][0]}/${r[i][0]} ${Math.round(r[i - 1][1].right - r[i][1].left)}px`);
    };
    row([...nav.children].filter(e => e !== target).concat([...target.children]));
    if (pill()?.parentNode === target && !pill().hidden) {
      row([...pill().children]);
      const last = [...pill().children].filter(shown).at(-1), out = last.getBoundingClientRect().right - pill().getBoundingClientRect().right;
      if (out > 1) bad.push(`pill content sticks out ${Math.round(out)}px`);
    }
    return bad;
  };
  const reachable = () => pill().parentNode === target && pill().querySelector('[data-act="toggle"]').getBoundingClientRect().width >= 16;
  const spilled = () => document.getElementById("widget-overflow-list").children.length;
  const fillers = [];
  // Fill the toolbar until it is full: "fits" (nothing in the » menu) or "spills" (one button in it).
  const fill = async (pillLast, spill) => {
    while (!spilled() && fillers.length < 60) {
      const id = `lumen-test-filler-${fillers.length}`;
      CustomizableUI.createWidget({ id, label: id, defaultArea: CustomizableUI.AREA_NAVBAR, onCreated: n => { n.style.listStyleImage = `url("chrome://lumen/content/icons/copy.svg")`; } });
      fillers.push(id);
      if (fillers.length === 1 && pill()) CustomizableUI.moveWidgetWithinArea(NP);
      await sleep(60);
    }
    if (pillLast) CustomizableUI.moveWidgetWithinArea(NP);
    while (!spill && spilled() && fillers.length) { CustomizableUI.destroyWidget(fillers.pop()); await sleep(100); }
    await sleep(400);
  };
  const unfill = async () => { while (fillers.length) CustomizableUI.destroyWidget(fillers.pop()); await sleep(500); };
  const home = gBrowser.selectedTab;
  const play = async () => {
    const tab = gBrowser.addTab(PathUtils.toFileURI(page), { triggeringPrincipal: P });
    gBrowser.selectedTab = tab;
    await until(() => !tab.hasAttribute("busy") && tab.label === "Song");
    await inPage(tab.linkedBrowser, `content.document.querySelector("audio").play();return 1`);
    return tab;
  };
  // A long title and previous/next handlers: the widest the pill gets.
  const widen = tab => inPage(tab.linkedBrowser, `content.eval('navigator.mediaSession.metadata = new MediaMetadata({ title: "A considerably longer song title than before", artist: "Somebody" }); for (const k of ["previoustrack", "nexttrack"]) navigator.mediaSession.setActionHandler(k, () => {})');return 1`);
  const stop = async tab => { gBrowser.selectedTab = home; gBrowser.removeTab(tab, { animate: false }); await sleep(400); };

  enable("now-playing");
  for (const [name, themed, concept] of [["Islands", true, "islands"], ["Prism", true, "prism"], ["no theme", false, "islands"]]) {
    Services.prefs.setBoolPref("lumen.theme.enabled", themed);
    Services.prefs.setStringPref("lumen.theme.concept", concept);
    if (themed) Services.prefs.setStringPref("lumen.theme.layout", "left");
    else Services.prefs.setBoolPref("sidebar.verticalTabs", true);
    await sleep(1500);
    for (const [where, pillLast, spill] of [["pill in the middle", false, false], ["pill last", true, false], ["pill last, menu in use", true, true]].slice(0, name === "Islands" ? 3 : 1)) {
      await fill(pillLast, spill);
      const idle = overlaps(), before = spilled();
      const tab = await play();
      const active = await until(() => pill() && !pill().hidden, 8000);
      await sleep(400);
      const playing = overlaps(), ok = active && reachable();
      await widen(tab);
      await sleep(500);
      const long = overlaps(), okLong = reachable();
      const info = `idle [${idle}] playing [${playing}] long title [${long}], pill ${Math.round(pill().getBoundingClientRect().width)}px in ${pill().parentNode.id}`;
      check(`now-playing: full toolbar, no overlap (${name}, ${where})`, active && !idle.length && !playing.length && !long.length, info);
      check(`now-playing: pill stays reachable (${name}, ${where})`, ok && okLong, info);
      await stop(tab);
      check(`now-playing: toolbar unchanged once the music stops (${name}, ${where})`, pill().hidden && spilled() === before && !overlaps().length, `in the menu ${before} → ${spilled()}, overlaps [${overlaps()}]`);
      await unfill();
    }
  }

  // Switching to vertical tabs while the pill is showing.
  Services.prefs.setBoolPref("lumen.theme.enabled", true);
  Services.prefs.setStringPref("lumen.theme.layout", "top");
  await sleep(1500);
  await fill(false, false);
  const tab = await play();
  await until(() => !pill().hidden, 8000);
  Services.prefs.setStringPref("lumen.theme.layout", "left");
  await sleep(2000);
  check("now-playing: no overlap after switching to vertical tabs", !pill().hidden && !overlaps().length && reachable(), `[${overlaps()}] pill in ${pill().parentNode.id}`);
  // Narrow windows, where Firefox itself shortens the address bar: only the icon and play/pause are left.
  await widen(tab);
  const size = [window.outerWidth, window.outerHeight];
  for (const width of [740, 500]) { // Firefox stops at its own minimum, about 660px
    window.resizeTo(width, size[1]);
    await sleep(900);
    check(`now-playing: no overlap in a ${width === 740 ? "narrow window" : "window at its narrowest"}`, window.innerWidth < 770 && !overlaps().length && reachable() && Math.round(pill().getBoundingClientRect().width) === 68, `window ${Math.round(window.innerWidth)}px, pill ${Math.round(pill().getBoundingClientRect().width)}px [${overlaps()}]`);
  }
  window.resizeTo(...size);
  await sleep(600);
  await stop(tab);
  await unfill();
  Services.prefs.setBoolPref("lumen.now-playing.enabled", false);
  Services.prefs.setStringPref("lumen.theme.layout", "top");
  for (const p of ["media.autoplay.default", "media.autoplay.blocking_policy"]) Services.prefs.clearUserPref(p);
  await sleep(1000);
}
// Settings: the kit's pane in Firefox Settings lists every module and starts one live.
{
  Lumen.openOptions(window);
  const pane = () => [...(gBrowser.selectedBrowser.contentDocument?.querySelectorAll("setting-pane") || [])].find(p => p.name === "paneLumen" && p.checkVisibility());
  const toggles = () => [...(pane()?.querySelectorAll("moz-toggle") || [])];
  const listed = await until(() => Lumen.status().every(s => toggles().some(t => t.id.includes(`-lumen-${s.id}-enabled-`))), 10000);
  check("settings: pane lists every module", listed, gBrowser.currentURI.spec);
  Services.prefs.setBoolPref("lumen.now-playing.enabled", false);
  await sleep(300);
  toggles().find(t => t.id.includes("-lumen-now-playing-enabled-"))?.click();
  check("settings: a switch starts its module", await until(() => Lumen.status().find(s => s.id === "now-playing").running));
  Services.prefs.clearUserPref("lumen.now-playing.enabled");
  gBrowser.removeCurrentTab();
}

resolve(results.join("\n"));
