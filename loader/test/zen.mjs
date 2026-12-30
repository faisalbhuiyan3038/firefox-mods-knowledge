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
for (const kit of ["lumen", "vivaldifox", "pip-fix", "smart-window"]) fs.cpSync(path.join(REPO, "mods/kits", kit, "profile/chrome"), chromeDir, { recursive: true });

// ---- a fake AI server: every question gets the answer "Stub reply."
const ai = http.createServer((req, res) => {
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

  // ---- Zen Extension Row (mods/css), with one extension of each kind. Zen puts a button in the address bar when the sidebar gets wide enough for it
  for (const [kind, action] of [["page_action", { show_matches: ["<all_urls>"] }], ["browser_action", { default_area: "navbar" }]]) {
    fs.mkdirSync(path.join(profile, kind));
    fs.writeFileSync(path.join(profile, kind, "manifest.json"), JSON.stringify({ manifest_version: 2, name: kind, version: "1", browser_specific_settings: { gecko: { id: `${kind}@test` } }, [kind]: action }));
  }
  const rowCss = "data:text/css," + encodeURIComponent(fs.readFileSync(path.join(REPO, "mods/css/zen-extension-row/zen-extension-row.css"), "utf8"));
  const row = await zen(`const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"), css = ${JSON.stringify(rowCss)}, U = windowUtils, root = document.documentElement, was = gBrowser.selectedTab;
    const wide = async px => { for (const e of [root, gNavToolbox]) px ? e.style.setProperty("--zen-sidebar-width", px) : e.style.removeProperty("--zen-sidebar-width"); gNavToolbox.style.width = px; dispatchEvent(new Event("resize")); await sleep(1000); };
    const look = () => { const box = s => document.querySelector(s).getBoundingClientRect(), icons = [...document.querySelectorAll("#urlbar :is(.urlbar-addon-page-action, .unified-extensions-item)")];
      return { icons: icons.length, visible: icons.every(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })), below: icons.every(e => e.getBoundingClientRect().top >= box(".urlbar-background").bottom), clear: icons.every(e => e.getBoundingClientRect().bottom <= box("#TabsToolbar").top), height: box("#nav-bar").height }; };
    const width = gNavToolbox.style.width, addons = [];
    for (const kind of ["page_action", "browser_action"]) addons.push(await AddonManager.installTemporaryAddon(new FileUtils.File(PathUtils.join(PathUtils.profileDir, kind))));
    const t = gBrowser.addTab("http://127.0.0.1:${ai.address().port}/", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); gBrowser.selectedTab = t; await sleep(2000); await wide("300px");
    const out = { stock: look() }; U.loadSheetUsingURIString(css, U.USER_SHEET); await sleep(500); out.on = look();
    Services.prefs.setBoolPref("zen.view.use-single-toolbar", false); await sleep(1000); out.multi = look(); U.removeSheetUsingURIString(css, U.USER_SHEET); await sleep(300); out.multiStock = look();
    U.loadSheetUsingURIString(css, U.USER_SHEET); Services.prefs.clearUserPref("zen.view.use-single-toolbar"); await sleep(1000); for (const a of addons) await a.uninstall(); await sleep(500); out.none = look();
    U.removeSheetUsingURIString(css, U.USER_SHEET); gBrowser.selectedTab = was; gBrowser.removeTab(t); await wide(""); gNavToolbox.style.width = width; return out;`);
  check(row.stock.icons === 2 && !row.stock.visible && !row.stock.below, "Zen keeps extension icons hidden in the address bar", row);
  check(row.on.icons === 2 && row.on.visible && row.on.below && row.on.clear, "Zen Extension Row shows them between the address bar and the tabs", row);
  check(row.none.icons === 0 && row.none.height === row.stock.height && JSON.stringify(row.multi) === JSON.stringify(row.multiStock), "and changes nothing without icons or with several toolbars", row);

  const split = await zen(`await turn("lumen", "tab-islands"); const a = add("a"), b = add("b"); await sleep(600); gZenViewSplitter.splitTabs([a, b], "grid"); await sleep(900);
    const group = a.group, t = add("t"); t.openerTab = a; await sleep(600); const r = { split: group?.hasAttribute("split-view-group"), tabs: group?.tabs.length, joined: !!t.group };
    await turn("lumen", "tab-islands", false); return r;`);
  check(split.split && split.tabs === 2 && !split.joined, "tab islands leave a split view alone", split);

  const regroup = await zen(`await turn("lumen", "auto-archive"); const { _test } = ChromeUtils.importESModule("chrome://lumen/content/modules/auto-archive/main.sys.mjs");
    const a = add("x"), b = add("y"); await sleep(600); gBrowser.addTabGroup([a, b], { label: "Solo", color: "green", insertBefore: a }); await sleep(200);
    _test.snooze(window, [a, b], { wakeAt: Date.now() + 100 }); await sleep(1200); const gone = !gBrowser.tabGroups.some(g => g.label === "Solo"); _test.wakeDue(); await sleep(1000);
    const g = gBrowser.tabGroups.find(g => g.label === "Solo"); return { gone, tabs: g?.tabs.length };`);
  check(regroup.gone && regroup.tabs === 2, "an archived tab group is rebuilt", regroup);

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
