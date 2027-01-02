#!/usr/bin/env node
// Zen Browser suite: the kits in a real Zen, driven through incognifox (tools/incognifox).
//   node loader/test/zen.mjs [folder of a Zen copy]
// Needs a private copy of Zen that holds the loader's hook, by default mods/kits/vivaldifox/.test/zen:
//   Copy-Item "C:\Program Files\Zen Browser" mods\kits\vivaldifox\.test\zen -Recurse
//   python tools/installer/firefox_mods.py hook install --firefox mods/kits/vivaldifox/.test/zen
// Uses a throwaway profile. Checks that features marked `zen: "<reason>"` can't run, that every
// other one starts without an error, and the places where the kits act differently in Zen.
// Smart Window talks to a fake AI server in this file, so it needs no account and sends nothing out.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const app = path.resolve(process.argv[2] || path.join(REPO, "mods/kits/vivaldifox/.test/zen"));
const mac = app.endsWith(".app");
const binary = path.join(app, mac ? "Contents/MacOS/zen" : process.platform === "win32" ? "zen.exe" : "zen");
if (!fs.existsSync(binary)) { console.error(`No Zen in ${app}. See the top of this file.`); process.exit(1); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fmk-zen-"));
const chromeDir = path.join(profile, "chrome");
fs.cpSync(path.join(REPO, "loader/fmk"), path.join(chromeDir, "fmk"), { recursive: true });
for (const kit of ["lumen", "vivaldifox", "pip-fix", "smart-window", "misc-mods"]) fs.cpSync(path.join(REPO, "mods/kits", kit, "profile/chrome"), chromeDir, { recursive: true });

// ---- a fake AI server: every question gets the answer "Stub reply."
const ai = http.createServer((req, res) => {
  // A page for Lighter Pages: a blurred box, and a wheel handler on the whole page.
  if (req.url === "/heavy") return res.setHeader("content-type", "text/html").end(`<!doctype html><title>heavy</title><div id="box" style="backdrop-filter:blur(9px)">box</div><script>addEventListener("wheel", () => { document.documentElement.dataset.wheel = "heard"; }, { passive: false });</script>`);
  // A page that plays a very quiet tone, for Zen's media player.
  if (req.url.startsWith("/tone")) {
    if (req.url === "/tone") return res.setHeader("content-type", "text/html").end(`<!doctype html><title>h-tone</title><audio src="/tone.wav" loop autoplay></audio>`);
    const wav = Buffer.alloc(44 + 160000);
    wav.write("RIFF", 0); wav.writeUInt32LE(36 + 160000, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(160000, 40);
    for (let i = 0; i < 80000; i++) wav.writeInt16LE(Math.sin(i / 8) * 300, 44 + i * 2);
    return res.setHeader("content-type", "audio/wav").end(wav);
  }
  let body = "";
  req.on("data", d => body += d).on("end", () => {
    let stream = false;
    try { stream = JSON.parse(body).stream; } catch {}
    const choice = part => JSON.stringify({ id: "x", object: stream ? "chat.completion.chunk" : "chat.completion", choices: [{ index: 0, ...part }] });
    if (!stream) return res.setHeader("content-type", "application/json").end(choice({ message: { role: "assistant", content: "Stub reply." }, finish_reason: "stop" }));
    res.setHeader("content-type", "text/event-stream");
    res.end([choice({ delta: { role: "assistant", content: "Stub reply." }, finish_reason: null }), choice({ delta: {}, finish_reason: "stop" }), "[DONE]"].map(d => `data: ${d}\n\n`).join(""));
  });
});
await new Promise(r => ai.listen(0, "127.0.0.1", r));
const aiUrl = `http://127.0.0.1:${ai.address().port}/v1`;
const AI_PREFS = {
  "browser.smartwindow.endpoint": aiUrl, "browser.smartwindow.customEndpoint": aiUrl, "browser.smartwindow.searchQuery.endpointURL": aiUrl, "browser.smartwindow.apiKey": "stub", "browser.smartwindow.model": "stub",
  "browser.smartwindow.firstrun.modelChoice": "0", "browser.smartwindow.firstrun.hasCompleted": true, "browser.smartwindow.tos.consentTime": Math.floor(Date.now() / 1000),
  "browser.smartwindow.auth.impl": "guest", "browser.smartwindow.auth.guest.token": "stub",
  "browser.smartwindow.memories.generateFromConversation": false, "browser.smartwindow.memories.generateFromHistory": false,
};

let failed = 0;
const check = (ok, name, detail) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : " — " + JSON.stringify(detail).slice(0, 500)}`); };

// ---- incognifox over MCP
const server = spawn(process.execPath, [path.join(REPO, "tools/incognifox/server.mjs")],
  { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, INCOGNIFOX_BROWSER: "zen", INCOGNIFOX_BINARY: binary, INCOGNIFOX_PROFILE: profile } });
const waiting = new Map();
let buffer = "", lastId = 0;
server.stdout.setEncoding("utf8");
server.stdout.on("data", d => {
  buffer += d;
  for (let i; (i = buffer.indexOf("\n")) >= 0;) { const m = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); waiting.get(m.id)?.(m); }
});
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = ++lastId, timer = setTimeout(() => reject(new Error(`no answer to ${method} in 60 s`)), 60000);
  waiting.set(id, m => { clearTimeout(timer); resolve(m); });
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
});
/** Run code in Zen's window (chrome privileges); `return` a JSON value. */
const zen = async code => {
  const { result, error } = await rpc("tools/call", { name: "eval_chrome", arguments: { code: PRELUDE + code, max_chars: 20000 } });
  const text = result?.content.find(c => c.type === "text")?.text;
  if (error || result.isError) throw new Error(error?.message || text);
  try { return JSON.parse(text); } catch { return text; }
};
const PRELUDE = `
  const { Health } = ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs");
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pref = (kit, id) => Health.kits.get(kit).PREF + id + ".enabled";
  const turn = async (kit, id, on = true) => { on ? Services.prefs.setBoolPref(pref(kit, id), true) : Services.prefs.clearUserPref(pref(kit, id)); await sleep(400); };
  const add = path => gBrowser.addTab("data:text/html,<title>" + path + "</title>", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  const bar = () => { const n = document.getElementById("nav-bar"), r = n.getBoundingClientRect(); return { parent: n.parentElement.id || n.parentElement.localName, below: r.top >= document.getElementById("zen-main-app-wrapper").getBoundingClientRect().bottom - 1 }; };
`;

try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "zen-suite", version: "0" } });
  check((await zen(`return Services.appinfo.name`)) === "Zen", "runs in Zen");

  const states = await zen(`const out = []; for (const [kit, api] of Health.kits) for (const s of api.status?.() || []) out.push([kit, s.id, s.blocked]); return out;`);
  const blocked = states.filter(s => s[2]), open = states.filter(s => !s[2]);
  check(blocked.length > 0, "some features are marked as unavailable");
  const running = await zen(`const list = ${JSON.stringify(blocked)}, out = []; for (const [k, id] of list) Services.prefs.setBoolPref(pref(k, id), true);
    await sleep(1000); for (const [k, id] of list) { if (Health.kits.get(k).isRunning(id)) out.push(id); Services.prefs.clearUserPref(pref(k, id)); } return out;`);
  check(!running.length, `${blocked.length} unavailable features stay off with their pref on`, running);

  const bad = [];
  for (const [kit, id] of open) {
    const r = await zen(`const n = Health.errors.length; await turn("${kit}", "${id}"); const s = Health.kits.get("${kit}").status().find(s => s.id === "${id}");
      await turn("${kit}", "${id}", false); return { running: s.running, error: s.error, late: Health.errors.slice(n).map(e => e.message) };`);
    if (!r.running || r.error || r.late.length) bad.push({ id, ...r });
  }
  check(!bad.length, `${open.length} other features start and stop without errors`, bad);

  const pane = await zen(`Health.kits.get("vivaldifox").openOptions(window); await sleep(4000);
    const b = [...Services.wm.getEnumerator("navigator:browser")].map(w => w.gBrowser.selectedBrowser).find(b => b.currentURI.spec.startsWith("about:preferences"));
    const all = []; const walk = n => { for (const c of n.querySelectorAll("*")) { all.push(c); if (c.shadowRoot) walk(c.shadowRoot); } }; walk(b.contentDocument);
    return all.filter(e => e.localName === "moz-toggle" && e.disabled && e.checkVisibility()).map(e => e.description);`);
  check(pane.length === blocked.filter(b => b[0] === "vivaldifox").length && pane.every(t => t.startsWith("Not available in Zen: ")), "Settings shows them disabled, with the reason", pane);

  const native = await zen(`const g = n => Services.prefs.getBoolPref(n), out = [];
    for (const [k, id, p] of [["lumen", "throbber", "zen.theme.hide-tab-throbber"], ["vivaldifox", "startpage", "zen.urlbar.replace-newtab"], ["vivaldifox", "look.themeSchedule", "zen.theme.disable-lightweight"]]) {
      const before = g(p); await turn(k, id); const on = g(p); await turn(k, id, false); out.push(before && !on && g(p)); } return out;`);
  check(native.every(Boolean), "Zen's own prefs change with the feature and come back", native);

  const bars = await zen(`const s = n => Services.prefs.setBoolPref("zen.view.use-single-toolbar", n), out = [bar()]; await turn("vivaldifox", "nav.bottom"); out.push(bar());
    s(false); await sleep(1000); out.push(bar()); await turn("vivaldifox", "nav.bottom", false); out.push(bar()); s(true); await sleep(1000); out.push(bar());
    Services.prefs.clearUserPref("zen.view.use-single-toolbar"); return out;`);
  check(bars[1].below && bars[2].below, "the address bar goes below the page and stays there when Zen's layout changes", bars);
  check(bars[3].parent === "zen-appcontent-navbar-container" && bars[4].parent === bars[0].parent, "and goes back to where Zen wants it", bars);

  // ---- Lighter Pages (Misc Mods): two sites, the menu item, every site, the wheel
  const lighter = await zen(`const P = Services.prefs, menu = document.getElementById("contentAreaContextMenu"), was = gBrowser.selectedTab, id = "miscmods.lighter-pages.", out = {};
    const open = async host => { const t = gBrowser.addTab("http://" + host + ":${ai.address().port}/heavy", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); for (let i = 0; i < 100 && (t.linkedBrowser.contentTitle !== "heavy" || t.linkedBrowser.webProgress.isLoadingDocument); i++) await sleep(50); return t; };
    const page = t => new Promise(done => { const mm = t.linkedBrowser.messageManager, got = m => { mm.removeMessageListener("t:z", got); done(m.data); }; mm.addMessageListener("t:z", got);
      mm.loadFrameScript("data:," + encodeURIComponent('{ const d = content.document, b = d.getElementById("box"); b.dispatchEvent(new content.WheelEvent("wheel", { bubbles: true })); sendAsyncMessage("t:z", content.getComputedStyle(b).backdropFilter + " " + (d.documentElement.dataset.wheel || "ignored")); }'), false); });
    const item = () => { menu.dispatchEvent(new Event("popupshowing")); return document.getElementById("miscmods-lighten-site"); }, click = async () => { item().doCommand(); await sleep(400); };
    let a = await open("127.0.0.1"), b = await open("localhost"); gBrowser.selectedTab = a; await sleep(500);
    const both = async () => [await page(a), await page(b)];
    await turn("miscmods", "lighter-pages"); out.start = await both();
    await click(); out.one = await both(); out.checked = item().getAttribute("checked");
    P.setBoolPref(id + "everywhere", true); await sleep(400); out.all = await both(); await click(); out.except = await both();
    P.setBoolPref(id + "wheel", true); await sleep(400); gBrowser.removeTab(b); b = await open("localhost"); out.wheel = await both();
    for (const k of ["everywhere", "sites", "exclude", "wheel"]) P.clearUserPref(id + k); await turn("miscmods", "lighter-pages", false);
    out.off = await both(); out.item = !!document.getElementById("miscmods-lighten-site"); gBrowser.selectedTab = was; gBrowser.removeTab(a); gBrowser.removeTab(b); await sleep(500); return out;`);
  const HEAVY = "blur(9px) heard", LIGHT = "none heard";
  check(JSON.stringify([lighter.start, lighter.one, lighter.checked]) === JSON.stringify([[HEAVY, HEAVY], [LIGHT, HEAVY], "true"]), "Lighter Pages: the menu item lightens one site", lighter);
  check(JSON.stringify([lighter.all, lighter.except]) === JSON.stringify([[LIGHT, LIGHT], [HEAVY, LIGHT]]), "Lighter Pages: every site, but the ones left alone", lighter);
  check(JSON.stringify(lighter.wheel) === JSON.stringify([HEAVY, "none ignored"]), "Lighter Pages: the page's wheel handler is ignored", lighter);
  check(lighter.off[0] === HEAVY && lighter.off[1].startsWith("blur") && !lighter.item, "Lighter Pages: switched off, everything is back", lighter);

  // ---- Zen Extension Row (Misc Mods), with one extension of each kind. Zen puts a button in the address bar when the sidebar gets wide enough for it
  for (const [kind, action] of [["page_action", { show_matches: ["<all_urls>"] }], ["browser_action", { default_area: "navbar" }]]) {
    fs.mkdirSync(path.join(profile, kind));
    fs.writeFileSync(path.join(profile, kind, "manifest.json"), JSON.stringify({ manifest_version: 2, name: kind, version: "1", browser_specific_settings: { gecko: { id: `${kind}@test` } }, [kind]: action }));
  }
  const row = await zen(`const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"), row = on => turn("miscmods", "zen-extension-row", on), root = document.documentElement, was = gBrowser.selectedTab;
    const wide = async px => { for (const e of [root, gNavToolbox]) px ? e.style.setProperty("--zen-sidebar-width", px) : e.style.removeProperty("--zen-sidebar-width"); gNavToolbox.style.width = px; dispatchEvent(new Event("resize")); await sleep(1000); };
    const look = () => { const box = s => document.querySelector(s).getBoundingClientRect(), icons = [...document.querySelectorAll("#urlbar :is(.urlbar-addon-page-action, .unified-extensions-item)")];
      return { icons: icons.length, visible: icons.every(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })), below: icons.every(e => e.getBoundingClientRect().top >= box(".urlbar-background").bottom), clear: icons.every(e => e.getBoundingClientRect().bottom <= box("#TabsToolbar").top), height: box("#nav-bar").height }; };
    const width = gNavToolbox.style.width, addons = [];
    for (const kind of ["page_action", "browser_action"]) addons.push(await AddonManager.installTemporaryAddon(new FileUtils.File(PathUtils.join(PathUtils.profileDir, kind))));
    const t = gBrowser.addTab("http://127.0.0.1:${ai.address().port}/", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); gBrowser.selectedTab = t; await sleep(2000); await wide("300px");
    const out = { stock: look() }; await row(true); await sleep(500); out.on = look();
    const page = code => { t.linkedBrowser.messageManager.loadFrameScript("data:," + encodeURIComponent(code), false); }, filled = async on => { for (let i = 0; i < 100 && root.hasAttribute("inDOMFullscreen") !== on; i++) await sleep(50); await sleep(700); return root.hasAttribute("inDOMFullscreen"); };
    const seen = () => [...document.querySelectorAll("#urlbar :is(.urlbar-addon-page-action, .unified-extensions-item)")].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length;
    Services.prefs.setBoolPref("full-screen-api.allow-trusted-requests-only", false); page("content.document.documentElement.requestFullscreen()"); out.full = [await filled(true), seen()];
    page("content.document.exitFullscreen()"); out.left = [await filled(false), seen()]; Services.prefs.clearUserPref("full-screen-api.allow-trusted-requests-only");
    Services.prefs.setBoolPref("zen.view.use-single-toolbar", false); await sleep(1000); out.multi = look(); await row(false); await sleep(300); out.multiStock = look();
    await row(true); Services.prefs.clearUserPref("zen.view.use-single-toolbar"); await sleep(1000); for (const a of addons) await a.uninstall(); await sleep(500); out.none = look();
    await row(false); gBrowser.selectedTab = was; gBrowser.removeTab(t); await wide(""); gNavToolbox.style.width = width; return out;`);
  check(row.stock.icons === 2 && !row.stock.visible && !row.stock.below, "Zen keeps extension icons hidden in the address bar", row);
  check(row.on.icons === 2 && row.on.visible && row.on.below && row.on.clear, "Zen Extension Row shows them between the address bar and the tabs", row);
  check(String(row.full) === "true,0" && String(row.left) === "false,2", "a page in fullscreen hides them, and they come back after it", row);
  check(row.none.icons === 0 && row.none.height === row.stock.height && JSON.stringify(row.multi) === JSON.stringify(row.multiStock), "and changes nothing without icons or with several toolbars", row);

  const split = await zen(`await turn("lumen", "tab-islands"); const a = add("a"), b = add("b"); await sleep(600); gZenViewSplitter.splitTabs([a, b], "grid"); await sleep(900);
    const group = a.group, t = add("t"); t.openerTab = a; await sleep(600); const r = { split: group?.hasAttribute("split-view-group"), tabs: group?.tabs.length, joined: !!t.group };
    await turn("lumen", "tab-islands", false); return r;`);
  check(split.split && split.tabs === 2 && !split.joined, "tab islands leave a split view alone", split);

  // ---- Smart Window
  const SMART = `
    const { AIWindow } = ChromeUtils.importESModule("moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs");
    const { AIWindowUI } = ChromeUtils.importESModule("moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs");
    const { BrowserWindowTracker } = ChromeUtils.importESModule("resource:///modules/BrowserWindowTracker.sys.mjs");
    const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) { try { const v = await f(); if (v) return v; } catch {} } return null; };
    const smart = async (on, w = window) => { if (AIWindow.isAIWindowActive(w) !== on) AIWindow.toggleAIWindow(w, on); await sleep(600); };
    const open = async aiWindow => { const w = await BrowserWindowTracker.promiseOpenWindow({ aiWindow, openerWindow: window }); await until(() => w.gBrowserInit?.delayedStartupFinished); await sleep(1200); return w; };
    const page = tab => tab.linkedBrowser.currentURI?.spec;
    const CHAT = AIWindow.newTabURL;
  `;
  const smart = code => zen(SMART + code);

  await zen(`for (const [k, v] of Object.entries(${JSON.stringify(AI_PREFS)})) Services.prefs[{ string: "setStringPref", number: "setIntPref", boolean: "setBoolPref" }[typeof v]](k, v); return 1;`);
  const tab = await smart(`await until(() => gBrowserInit.delayedStartupFinished && gZenWorkspaces._hasInitializedTabsStrip); await sleep(1000); await smart(false); const button = document.getElementById("ai-window-toggle").checkVisibility();
    gURLBar.view.close(); gURLBar.blur(); await sleep(300); BrowserCommands.openTab(); await until(() => gURLBar.hasAttribute("zen-floating-urlbar"), 3000);
    const plain = { floating: gURLBar.hasAttribute("zen-floating-urlbar"), chat: page(gBrowser.selectedTab) === CHAT }; gURLBar.handleRevert?.(); gURLBar.view?.close(); gURLBar.blur();
    await smart(true); BrowserCommands.openTab(); await until(() => page(gBrowser.selectedTab) === CHAT); await sleep(300);
    const t = gBrowser.selectedTab, clear = () => t.linkedBrowser.getAttribute("transparent"), chat = { page: page(t) === CHAT, floating: gURLBar.hasAttribute("zen-floating-urlbar"), clear: clear() };
    t.linkedBrowser.loadURI(Services.io.newURI("about:robots"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); await until(() => page(t) === "about:robots"); await sleep(300);
    const left = clear(); gBrowser.removeTab(t); return { button, plain, chat, left };`);
  check(tab.button, "Smart Window's switcher is visible");
  check(tab.plain.floating && !tab.plain.chat && tab.chat.page && !tab.chat.floating, "New Tab opens the chat page in a Smart Window and Zen's address bar elsewhere", tab);
  check(tab.chat.clear === "true" && tab.left === null, "chat pages are transparent, and only those", tab);

  const side = await smart(`await smart(true); gBrowser.selectedTab = add("side"); await sleep(700); if (!AIWindowUI.isSidebarOpen(window)) AIWindowUI.toggleSidebar(window); await sleep(900);
    const box = document.getElementById("ai-window-box").getBoundingClientRect(), web = gBrowser.selectedBrowser.getBoundingClientRect(); AIWindowUI.closeSidebar(window); await sleep(700);
    return { box: [box.left, box.right], web: [web.left, web.right], width: innerWidth, open: AIWindowUI.isSidebarOpen(window) };`);
  check(side.box[1] - side.box[0] > 200 && side.box[1] <= side.width && (side.box[0] >= side.web[1] || side.box[1] <= side.web[0]) && !side.open, "the assistant opens beside the page and closes", side);

  const types = await smart(`await smart(true); const a = await open(false), b = await open(undefined), out = [AIWindow.isAIWindowActive(a), AIWindow.isAIWindowActive(b)]; a.close(); b.close();
    await smart(false); const c = await open(true); out.push(AIWindow.isAIWindowActive(c)); c.close(); return out;`);
  check(String(types) === "false,true,true", "a new window is Smart or not as asked", types);

  const chat = await smart(`await smart(true); window.focus(); BrowserCommands.openTab(); const id = await until(() => gBrowser.selectedTab.id);
    const at = w => w.gBrowser.tabs.find(t => t.id === id), chat = w => at(w)?.linkedBrowser.contentDocument?.querySelector("ai-window")?.conversation, read = w => { const c = chat(w); return c && [c.id, c.messages.length].join(); };
    await until(() => chat(window)); at(window).linkedBrowser.contentDocument.querySelector("ai-window").submitChatMessage({ text: "hi", submitType: "menu", contextPageUrl: null });
    if (!await until(() => /Stub reply/.test(chat(window).messages.at(-1).content?.body))) return ["no reply"]; await sleep(500); const out = [read(window)];
    const go = async w => { w.focus(); w.gBrowser.selectedTab = at(w); await until(() => chat(w)?.messages.length, 4000); await sleep(400); out.push(read(w) ?? null); };
    const other = await open(true); await go(other); await go(window); await go(other); other.close(); await until(() => other.closed); await sleep(500); await go(window); return out;`);
  check(chat.length === 5 && chat.every(c => c === chat[0]), "a chat keeps its messages when it moves between windows and its window closes", chat);

  const group = await smart(`await smart(true); const a = add("g1"), b = add("g2"); await sleep(500); const g = gBrowser.addTabGroup([a, b], { label: "Smart" }); await sleep(300); const n = g?.tabs.length; g?.ungroupTabs(); await sleep(300);
    return [n, !!a.group, !!b.group, a.isConnected];`);
  check(String(group) === "2,false,false,true", "tabs can be grouped without giving a position, and ungrouped", group);

  const restart = async on => {
    await smart(`Services.prefs.setBoolPref("browser.smartwindow.isDefaultWindow", ${on}); await smart(${!on}); return 1;`);
    const { result } = await rpc("tools/call", { name: "browser_restart", arguments: {} });
    if (result?.isError) throw new Error(result.content[0]?.text);
    return smart(`await until(() => gBrowserInit.delayedStartupFinished); const on = await until(() => AIWindow.isAIWindowActive(window), 5000); return !!on;`);
  };
  check(await restart(false), "a Smart Window comes back after a restart");
  check(await restart(true), "\"Use Smart Window by default\" makes the first window Smart");

  const off = await smart(`Services.prefs.clearUserPref("browser.smartwindow.isDefaultWindow"); await smart(true); const root = document.documentElement, P = Services.prefs, prefs = () => ["browser.smartwindow.enabled", "browser.ml.enable", "browser.preferences.aiControls"].map(n => P.getBoolPref(n, false));
    const before = prefs(); P.setBoolPref("zensmartwindow.enabled", false); await sleep(1000); BrowserCommands.openTab(); await sleep(800);
    const r = { before, after: prefs(), smart: root.hasAttribute("ai-window"), floating: gURLBar.hasAttribute("zen-floating-urlbar"), clear: document.querySelectorAll("browser[type=content][transparent]:not([zen-empty-tab] *)").length, own: Object.hasOwn(gBrowser, "addTabGroup"), button: document.getElementById("ai-window-toggle")?.checkVisibility() ?? false };
    P.clearUserPref("zensmartwindow.enabled"); await sleep(1000); r.again = prefs(); r.errors = Health.errors.map(e => e.message); return r;`);
  check(off.before.every(Boolean) && !off.after.some(Boolean) && !off.smart && off.floating && !off.own && !off.button, "switching the kit off gives stock Zen back", off);
  check(off.again.every(Boolean) && !off.errors.length, "and on again, with no errors reported", off);

  // ---- Zen Horizontal Tabs (Misc Mods): one Space with Essentials, pinned tabs, a folder and tabs, and a second Space. Last, because a restart with such a session sometimes gets no answer for a minute
  const HTABS = `
    const root = document.documentElement, P = Services.prefs, $ = s => document.querySelector(s), box = e => (typeof e === "string" ? $(e) : e).getBoundingClientRect();
    const htabs = async on => { await turn("miscmods", "zen-horizontal-tabs", on); await sleep(300); }, put = async v => { P.setStringPref("miscmods.zen-horizontal-tabs.position", v); await sleep(500); };
    const strip = () => $("zen-workspace[active] arrowscrollbox"), named = n => gZenWorkspaces.allStoredTabs.find(t => t.label === n), shown = e => e.checkVisibility({ visibilityProperty: true }) && box(e).width > 0;
    const layout = () => ["#navigator-toolbox", "#zen-sidebar-top-buttons", "#TabsToolbar", "#nav-bar", "#urlbar", "#zen-essentials", "#zen-tabbox-wrapper", "#zen-sidebar-foot-buttons", "zen-workspace[active]", ".titlebar-buttonbox-container"].map(s => { const e = s.startsWith(".") ? gZenVerticalTabsManager.actualWindowButtons : $(s), r = box(e); return [s, e.parentElement.id, ...[r.x, r.y, r.width, r.height].map(Math.round)].join(); })
      .concat([gBrowser.tabContainer, gBrowser.tabContainer.arrowScrollbox, strip()].map(e => e.getAttribute("orient")), [...root.attributes].map(a => a.name).filter(n => n.startsWith("uc-") || n === "zen-single-toolbar" || n === "zen-sidebar-expanded").sort().join());
    const at = (e, x, y) => { const r = box(e), clientX = r.left + r.width * x, clientY = r.top + r.height * y; return { clientX, clientY, screenX: clientX + mozInnerScreenX, screenY: clientY + mozInnerScreenY }; };
    const dragger = () => { const dt = new DataTransfer(); return (el, type, p) => { dt.dropEffect = "move"; el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, ...p })); }; };
    const media = $("#zen-media-controls-toolbar"), cards = () => [...media.querySelectorAll(".zen-media-card")].filter(shown), within = (e, o) => { const a = box(e), b = box(o); return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1; };
    const pointer = async (x, y) => { for (const d of [1, 0]) window.synthesizeMouseEvent("mousemove", x - d, y, {}, {}); await sleep(600); }, away = () => pointer(innerWidth / 2, innerHeight - 100);
  `;
  const htabs = code => zen(HTABS + code);
  await smart(`await smart(false); return 1;`);
  const first = await htabs(`await gZenWorkspaces.promiseInitialized; const [t, u] = ["h-a", "h-b"].map(add); for (let i = 0; i < 60 && !named("h-b"); i++) await sleep(50); await htabs(true); const fire = dragger() /* quick: Zen drops a drag that has no real mouse behind it after a second */, area = $(".zen-essentials-container:not([hidden])"), out = [area.children.length];
    fire(t, "dragstart", at(t, 0.5, 0.5)); await sleep(40); fire(u, "dragover", at(u, 0.3, 0.5)); await sleep(40); for (const x of [0.4, 0.6]) { const p = at(area, x, 0.5); fire(document.elementFromPoint(p.clientX, p.clientY), "dragover", p); await sleep(60); }
    const hint = $("zen-essentials-promo"); out.push(!!hint && within(hint, gNavToolbox) && box(hint).width <= 40); if (hint) { for (const x of [0.4, 0.6]) { fire(hint, "dragover", at(hint, x, 0.5)); await sleep(40); } fire(hint, "drop", at(hint, 0.5, 0.5)); } await sleep(40); fire(t, "dragend", at(t, 0.5, 0.5)); await sleep(700); out.push(t.hasAttribute("zen-essential"));
    gZenPinnedTabManager.removeEssentials(t, true); await sleep(300); await htabs(false); for (const x of [t, u]) gBrowser.removeTab(x, { animate: false }); await sleep(300); return out;`);
  check(String(first) === "0,true,true", "Zen Horizontal Tabs: a tab can be dragged to become the first Essential", first);
  const made = await htabs(`await gZenWorkspaces.promiseInitialized; for (const t of [...gBrowser.tabs]) if (!t.selected && !t.hasAttribute("zen-empty-tab")) gBrowser.removeTab(t, { animate: false }); await sleep(500); const first = gZenWorkspaces.activeWorkspace, e = [1, 2].map(i => add("h-ess" + i)), p = add("h-pin"), f = [1, 2].map(i => add("h-fold" + i)), t = [1, 2, 3].map(i => add("h-tab" + i)); await sleep(600); gBrowser.moveTabsAfter(t.slice(1), t[0]);
    gBrowser.pinTab(p); gZenPinnedTabManager.addToEssentials(e); gZenFolders.createFolder(f, { label: "Work", renameFolder: false }); await sleep(600); await gZenWorkspaces.createAndSaveWorkspace("Second", undefined, false); await sleep(600);
    add("h-other"); await sleep(400); await gZenWorkspaces.changeWorkspaceWithID(first); await sleep(700); gBrowser.selectedTab = named("h-tab2"); await sleep(400); return gZenWorkspaces.getWorkspaces().length;`);
  check(made === 2, "a scene with two Spaces", made);

  const modes = await htabs(`const out = [];
    for (const prefs of [{}, { "zen.view.use-single-toolbar": false }, { "zen.view.use-single-toolbar": false, "zen.view.sidebar-expanded": false }, { "zen.tabs.vertical.right-side": true }]) {
      for (const [k, v] of Object.entries(prefs)) P.setBoolPref(k, v); await sleep(700); const before = layout(); await htabs(true); const on = layout(); await htabs(false); await sleep(300); const after = layout();
      out.push({ changed: before[0] !== on[0], diff: after.filter((x, i) => x !== before[i]).concat(before.filter((x, i) => x !== after[i])) }); for (const k of Object.keys(prefs)) P.clearUserPref(k); await sleep(700); } return out;`);
  check(modes.every(m => m.changed && !m.diff.length), "Zen Horizontal Tabs: switching it off restores every sidebar layout", modes);

  const bar = await htabs(`const look = () => { const tabs = [...strip().querySelectorAll(".tabbrowser-tab")].filter(shown), icons = [...document.querySelectorAll("#zen-essentials .tabbrowser-tab")].filter(shown), all = icons.concat(tabs), inRow = l => l.every((t, i) => !i || box(t).left >= box(l[i - 1]).right - 1), b = box("#navigator-toolbox"), title = n => shown(named(n).querySelector(".tab-label-container"));
      return { row: all.every(t => box(t).top >= b.top - 1 && box(t).bottom <= b.bottom + 1), order: inRow(icons) && inRow(tabs) && box(icons.at(-1)).right <= box(strip()).left, n: all.length, wide: Math.abs(b.width - innerWidth) < 1, room: box(strip()).width / innerWidth, button: shown($("#ai-window-toggle")), nav: box("#nav-bar").top, bar: b.top, page: box("#zen-tabbox-wrapper").top, icons: ["h-ess1", "h-pin"].map(title), titles: ["h-fold1", "h-tab1"].map(title), buttons: gZenVerticalTabsManager.actualWindowButtons.parentElement.id }; };
    await htabs(true); const above = look(); await put("below"); const below = look(); await put("above"); return { above, below };`);
  check([bar.above, bar.below].every(b => b.row && b.order && b.wide && b.n >= 8), "the tabs share one row across the window", bar);
  check([bar.above, bar.below].every(b => b.button && b.room > 0.5), "a button beside the tabs leaves them their room", bar);
  check(bar.above.bar < bar.above.nav && bar.above.nav < bar.above.page && bar.below.nav < bar.below.bar && bar.below.bar < bar.below.page, "above or below the address bar, as chosen", bar);
  check(bar.above.buttons === "TabsToolbar" && bar.below.buttons === "nav-bar", "the window buttons are in the top row", bar);
  check(String(bar.above.icons) === "false,false" && String(bar.above.titles) === "true,true", "Essentials and pinned tabs show only their icon", bar);

  const fold = await htabs(`const f = named("h-fold1").group, see = () => ["h-fold1", "h-fold2"].map(n => shown(named(n))).join(), out = []; f.collapsed = true; await sleep(700); out.push(see(), shown(f.labelElement)); f.collapsed = false; await sleep(700); out.push(see());
    gBrowser.selectedTab = named("h-fold2"); f.collapsed = true; await sleep(700); out.push(see()); f.collapsed = false; gBrowser.selectedTab = named("h-tab2"); await sleep(700); out.push(see()); return out;`);
  check(String(fold) === "false,false,true,true,true,false,true,true,true", "a folder folds up, keeping its selected tab, and opens again", fold);

  const groups = await htabs(`const [a, b, c, d] = ["a", "b", "c", "d"].map(n => add("h-group" + n)); await sleep(500); gZenViewSplitter.splitTabs([a, b], "grid"); await sleep(700); const g = gBrowser.addTabGroup([c, d], { label: "h-group" }); await sleep(500);
    const strips = box("#navigator-toolbox"), row = l => l.every((t, i) => shown(t) && box(t).top >= strips.top - 1 && box(t).bottom <= strips.bottom + 1 && (!i || box(t).left >= box(l[i - 1]).right - 1)), out = [row([a, b]), box(a.group).width < 300, row([c, d])];
    g.collapsed = true; await sleep(600); out.push(shown(c), shown(d)); g.collapsed = false; gBrowser.selectedTab = named("h-tab2"); for (const t of [a, b, c, d]) gBrowser.removeTab(t, { animate: false }); await sleep(500); return out;`);
  check(String(groups) === "true,true,true,false,false", "split views and tab groups are part of the row, and groups fold up", groups);

  const space = await htabs(`const first = gZenWorkspaces.activeWorkspace, other = gZenWorkspaces.getWorkspaces().find(w => w.uuid !== first).uuid, see = () => { const w = box("#zen-tabs-wrapper"); return ["h-tab1", "h-other"].map(n => { const r = box(named(n)); return r.left >= w.left - 1 && r.right <= w.right + 1; }).join(); }, out = [see()];
    await gZenWorkspaces.changeWorkspaceWithID(other); await sleep(900); out.push(see()); await gZenWorkspaces.createAndSaveWorkspace("Third", undefined, false); await sleep(900); out.push(strip().getAttribute("orient"));
    await gZenWorkspaces.removeWorkspace(gZenWorkspaces.activeWorkspace); await sleep(700); await gZenWorkspaces.changeWorkspaceWithID(first); await sleep(900); out.push(see()); return out;`);
  check(String(space) === "true,false,false,true,horizontal,true,false", "switching Spaces shows that Space's tabs, and a new Space is a row too", space);

  const full = await htabs(`const more = Array.from({ length: 25 }, (_, i) => add("h-many" + i)); await sleep(800); const s = strip(), inside = t => box(t).left >= box(s).left - 1 && box(t).right <= box(s).right + 1, out = { least: Math.min(...more.map(t => box(t).width)), over: s.scrollbox.scrollWidth > s.scrollbox.clientWidth };
    gBrowser.selectedTab = more.at(-1); await sleep(900); out.last = inside(more.at(-1)); gBrowser.selectedTab = named("h-tab1"); await sleep(900); out.first = inside(named("h-tab1")); const r = box(s), left = s.scrollbox.scrollLeft; for (let i = 0; i < 6; i++) { windowUtils.sendWheelEvent(r.left + r.width / 2, r.top + r.height / 2, 0, 3, 0, 1, 0, 0, 3, 0); await sleep(150); } await sleep(400); out.wheel = s.scrollbox.scrollLeft - left; gBrowser.selectedTab = named("h-tab2"); for (const t of more) gBrowser.removeTab(t, { animate: false }); await sleep(500); return out;`);
  check(full.least >= 70 && full.over && full.last && full.first, "many tabs shrink, then scroll to the selected one", full);
  check(full.wheel > 100, "and the mouse wheel scrolls them", full);

  const drops = await htabs(`const drag = async (tab, over, x) => { const fire = dragger();
      fire(tab, "dragstart", at(tab, 0.5, 0.5)); await sleep(100); for (const q of [0.5, x, x]) { fire(over, "dragover", at(over, q, 0.5)); await sleep(80); }
      const edge = box(over)[x < 0.5 ? "left" : "right"], i = gZenPinnedTabManager._dragIndicator, r = i && box(i), line = !!r && r.height > r.width && Math.abs(r.left - edge) < 3; fire(over, "drop", at(over, x, 0.5)); await sleep(100); fire(tab, "dragend", at(over, x, 0.5)); await sleep(500); return line; };
    const t = n => named("h-" + n), order = () => gBrowser.tabs.map(t => t.label).filter(l => l.startsWith("h-tab")).map(l => l.slice(5)).join(""), out = {};
    out.after = [await drag(t("tab1"), t("tab3"), 0.8), order()]; out.before = [await drag(t("tab1"), t("tab3"), 0.2), order()];
    out.folder = [await drag(t("tab1"), t("fold2"), 0.2), t("tab1").group === t("fold1").group, t("tab1").elementIndex < t("fold2").elementIndex]; out.out = [await drag(t("tab1"), t("tab2"), 0.2), !t("tab1").pinned && !t("tab1").group, order()]; return out;`);
  check(String(drops.after) === "true,231" && String(drops.before) === "true,213", "a dragged tab lands left or right of another, where the line shows", drops);
  check(String(drops.folder) === "true,true,true" && String(drops.out) === "true,true,123", "and can be dragged into a folder and out again", drops);

  const aims = await htabs(`const out = {}, label = named("h-fold1").group.labelContainerElement, tab = named("h-tab1"), fire = dragger(); fire(tab, "dragstart", at(tab, 0.5, 0.5)); await sleep(60);
    for (const x of [0.4, 0.5, 0.6]) { fire(named("h-fold1").group.labelElement, "dragover", at(label, x, 0.5)); await sleep(60); } const mark = $("#zen-dragover-background"); out.folder = !!mark && within(mark, label) && box(mark).width > 30;
    for (const x of [0.4, 0.6]) { fire(named("h-ess2"), "dragover", at(named("h-ess2"), x, 0.5)); await sleep(60); } const gap = $("#zen-essentials [zen-drag-placeholder]"); out.gap = !!gap && box(gap).width === 40 && within(gap, gNavToolbox); fire(tab, "dragend", at(tab, 0.5, 0.5)); await sleep(500);
    out.left = gap?.isConnected || mark?.isConnected || false; out.order = gBrowser.tabs.map(t => t.label).filter(l => l.startsWith("h-tab")).map(l => l.slice(5)).join(""); return out;`);
  check(aims.folder && aims.gap && !aims.left && aims.order === "123", "dragging over a folder marks only that folder, and Essentials make room for a tab", aims);

  // Zen shows its player while another tab than the playing one is selected
  const player = await htabs(`const out = {}, was = gBrowser.selectedTab, width = [outerWidth, outerHeight]; P.setIntPref("media.autoplay.default", 0); P.setIntPref("media.autoplay.blocking_policy", 0); await away();
    const play = async () => { const t = gBrowser.addTab("http://127.0.0.1:${ai.address().port}/tone", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }), n = cards().length; gBrowser.selectedTab = t; for (let i = 0; i < 100 && !t.hasAttribute("soundplaying"); i++) await sleep(50); await sleep(300); const own = cards().length; gBrowser.selectedTab = was; for (let i = 0; i < 60 && cards().length === n; i++) await sleep(50); await sleep(900); return [t, own]; };
    const free = () => { const m = box(media), b = gZenVerticalTabsManager.actualWindowButtons, w = box(b), front = cards().at(-1), buttons = [...front.querySelectorAll(".zen-media-controls-hbox toolbarbutton")].filter(shown); return { tabs: box(strip()).right <= m.left + 1, window: !gNavToolbox.contains(b) || m.right <= w.left + 1 || m.left >= w.right - 1, bar: cards().every(c => within(c, gNavToolbox)), buttons: buttons.length > 0 && buttons.every(e => within(e, media)) }; };
    const hovered = async () => { const r = box(media); await pointer(r.right - 15, r.top + 15); const all = cards(), c = all.at(-1), b = box(c), top = c.contains(document.elementFromPoint(b.left + 20, b.bottom - 8)), title = c.querySelector(".zen-media-info-container"); const r2 = { inside: all.every(c => within(c, root)), open: b.height > 60 && shown(title) && box(title).top > box(c.querySelector(".zen-media-mute-button")).top, top, mute: !!document.elementFromPoint(r.right - 15, r.top + 15).closest(".zen-media-mute-button") }; await away(); return r2; };
    const [a, own] = await play(); out.own = own; out.one = free(); out.oneOpen = await hovered(); const [b] = await play(); out.two = free(); out.twoOpen = await hovered(); await put("below"); out.below = free(); out.belowOpen = await hovered(); await put("above");
    resizeTo(520, width[1]); await sleep(700); await away(); out.narrow = { ...free(), room: box(media).width < 50 }; out.narrowOpen = await hovered(); resizeTo(...width); await sleep(700); out.sub = [a, b].every(t => { const l = t.querySelector(".tab-label-container"); return [...l.children].every(e => e.offsetParent === l); });
    await htabs(false); out.off = [getComputedStyle(media).flexDirection, box(media).width > 100 && box(media).top > innerHeight / 2]; await htabs(true); for (const t of [a, b]) gBrowser.removeTab(t, { animate: false }); await sleep(900); out.gone = !shown(media); for (const n of ["default", "blocking_policy"]) P.clearUserPref("media.autoplay." + n); return out;`);
  const good = (...parts) => parts.every(p => Object.values(player[p]).every(Boolean));
  check(player.own === 0 && good("one", "two", "below"), "the media player fits in the bar, clear of the tabs and the window buttons", player);
  check(good("oneOpen", "twoOpen", "belowOpen"), "and opens downwards, over the page, with the pointer on it", player);
  check(good("narrow", "narrowOpen"), "in a small window it leaves the tabs their room, and opens without moving the button under the pointer", player);
  check(player.sub && player.gone && String(player.off) === "column-reverse,true", "a tab's second line stays inside it, and without the mod the player is Zen's own", player);

  const note = await htabs(`const { default: make } = ChromeUtils.importESModule("chrome://browser/content/zen-components/ZenSidebarNotification.mjs", { global: "current" }), out = [], row = () => [box(gNavToolbox).height, box(strip()).width].map(Math.round).join();
    for (const old of document.querySelectorAll("zen-sidebar-notification")) old.remove(); await sleep(900); for (const position of ["above", "below"]) { await put(position); const before = row(), n = make({ headingL10nId: "zen-sidebar-notification-updated-heading", links: [{ url: "about:blank", l10nId: "zen-sidebar-notification-updated", icon: "", action() {} }] }); await sleep(1300);
      const b = box(n), close = n.shadowRoot.querySelector(".zen-sidebar-notification-close-button"); out.push([before === row(), within(n, root) && b.width > 150, n.contains(document.elementFromPoint(b.left + b.width / 2, b.bottom - 8)) && within(close, n)].join()); close.click(); await sleep(900); out.push(!n.isConnected); } await put("above"); return out;`);
  check(String(note) === "true,true,true,true,true,true,true,true", "Zen's notifications hang below the bar and can be closed", note);

  const compact = await htabs(`const m = gZenCompactModeManager, move = async y => { for (const x of [499, 500]) window.synthesizeMouseEvent("mousemove", x, y, {}, {}); await sleep(700); }, nav = "#zen-appcontent-navbar-wrapper", out = [];
    const see = () => [box("#navigator-toolbox").height > 30, box(nav).height > 30, box("#navigator-toolbox").bottom <= box(nav).top + 1].map(Number).join("");
    for (const [tabs, address] of [[true, false], [true, true], [false, true]]) { P.setBoolPref("zen.view.compact.hide-tabbar", tabs); P.setBoolPref("zen.view.compact.hide-toolbar", address); await move(400); m.preference = true; await sleep(700); const r = [see()]; await move(2); r.push(see()); await move(400); r.push(see()); m.preference = false; await sleep(700); out.push(r.join()); }
    for (const n of ["tabbar", "toolbar"]) P.clearUserPref("zen.view.compact.hide-" + n); return out;`);
  check(compact[0] === "010,110,010", "Compact Mode hides the tabs and shows them at the top edge", compact);
  check(compact[1] === "000,111,000", "with the address bar hidden too, both come and go together", compact);
  check(/^101,1.1,101$/.test(compact[2]), "and the tabs stay when only the address bar hides", compact);

  const library = await htabs(`const m = gZenCompactModeManager, lib = $("zen-library"), toast = $("#zen-toast-container"), out = [], toggle = async () => { document.getElementById("cmd_zenToggleLibrary").doCommand(); await sleep(1500); };
    const see = () => { const r = box(lib), c = getComputedStyle(lib), b = getComputedStyle(gNavToolbox); return { open: lib.hasAttribute("open") && r.left === 0 && r.width > 300, solid: /^rgb\\(/.test(c.backgroundColor), top: [0.1, 0.5, 0.9].every(y => lib.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height * y))), bar: b.opacity === "1" && b.transform === "none", toasts: new DOMMatrix(getComputedStyle(toast).transform).e === 0 }; };
    for (const [position, compact] of [["above", false], ["below", false], ["above", true]]) { await put(position); m.preference = compact; await sleep(700); await toggle(); const r = see(); await toggle();
      r.closed = !lib.hasAttribute("open") && ![gNavToolbox, toast, $("#zen-appcontent-wrapper")].some(e => e.style.transform || e.style.opacity); out.push(r); }
    m.preference = false; await put("above"); await sleep(700); return out;`);
  check(library.every(l => Object.values(l).every(Boolean)), "Zen's Library opens as a solid panel over the page, with the tabs still showing", library);
  const copies = await htabs(`const toggle = async () => { document.getElementById("cmd_zenToggleLibrary").doCommand(); await sleep(1200); };
    const list = async () => { await toggle(); $('.zen-library-tab[data-section="spaces"]').click(); await sleep(800); const s = $(".zen-library-space-tabs"), o = box(s), r = [...s.querySelectorAll(".tabbrowser-tab, .tab-group-label-container, .pinned-tabs-container-separator")].map(e => { const b = box(e); return [b.left - o.left, b.top - o.top, b.width, b.height].map(Math.round).join(); }); $('.zen-library-tab[data-section="history"]').click(); await toggle(); return r; };
    const on = await list(); await htabs(false); const off = await list(); await htabs(true); return { on, off };`);
  check(copies.on.length > 5 && copies.on.join(" ") === copies.off.join(" "), "and lists a Space's tabs as it does without the mod", copies);

  const custom = await htabs(`const on = () => root.hasAttribute("uc-zen-htabs") + gBrowser.tabContainer.getAttribute("orient"), wait = e => new Promise(r => gNavToolbox.addEventListener(e, r, { once: true })), out = [on()];
    let p = wait("customizationready"); gCustomizeMode.enter(); await p; await sleep(300); out.push(on()); p = wait("aftercustomization"); gCustomizeMode.exit(); await p; await sleep(700); out.push(on());
    const w = openDialog("chrome://browser/content/browser.xhtml", "_blank", "chrome,dialog=no,toolbar=no,location=yes,width=500,height=400", "about:blank"); await sleep(2500); out.push(w.document.documentElement.hasAttribute("uc-zen-htabs")); w.close(); return out;`);
  check(String(custom) === "truehorizontal,falsevertical,truehorizontal,false", "customizing the toolbars shows Zen's own layout, and popups are left alone", custom);

  const opened = await htabs(`const { BrowserWindowTracker } = ChromeUtils.importESModule("resource:///modules/BrowserWindowTracker.sys.mjs"), out = [];
    for (const isPrivate of [true, false]) { const w = await BrowserWindowTracker.promiseOpenWindow({ private: isPrivate, openerWindow: window }); await w.gZenStartup.promiseInitialized; await sleep(700); out.push(w.document.documentElement.getAttribute("uc-zen-htabs"), Math.abs(box(w.gNavToolbox).width - w.innerWidth) < 1, root.hasAttribute("uc-zen-htabs")); w.close(); await sleep(300); } return out;`);
  check(String(opened) === "above,true,true,above,true,true", "new and private windows get the bar, and the first one keeps it", opened);

  const gone = await htabs(`await htabs(false); P.clearUserPref("miscmods.zen-horizontal-tabs.position"); const first = gZenWorkspaces.activeWorkspace; await named("h-fold1").group.delete(); for (const t of [...gZenWorkspaces.allStoredTabs]) if (/^h-(?!tab2)/.test(t.label)) gBrowser.removeTab(t, { animate: false }); await sleep(500);
    for (const w of gZenWorkspaces.getWorkspaces().filter(w => w.uuid !== first)) await gZenWorkspaces.removeWorkspace(w.uuid); await sleep(700); return [gZenWorkspaces.getWorkspaces().length, Health.errors.map(e => e.message)];`);
  check(gone[0] === 1 && !gone[1].length, "all without an error", gone);
} catch (e) {
  check(false, "no unexpected error", e.message);
} finally {
  server.stdin.end();
  ai.close(); ai.closeAllConnections();
  await new Promise(r => { server.once("exit", r); setTimeout(() => { server.kill(); r(); }, 15000); });
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch (e) { console.log(`left behind: ${profile} (${e.message})`); }
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
}
