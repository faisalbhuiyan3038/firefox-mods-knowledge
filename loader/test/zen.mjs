#!/usr/bin/env node
// Zen Browser suite: the kits in a real Zen, driven through incognifox (tools/incognifox).
//   node loader/test/zen.mjs [folder of a Zen copy]
// Needs a private copy of Zen that holds the loader's hook, by default mods/kits/vivaldifox/.test/zen:
//   Copy-Item "C:\Program Files\Zen Browser" mods\kits\vivaldifox\.test\zen -Recurse
//   python tools/installer/firefox_mods.py hook install --firefox mods/kits/vivaldifox/.test/zen
// Uses a throwaway profile. Checks that features marked `zen: "<reason>"` can't run, that every
// other one starts without an error, and the places where the kits act differently in Zen.
import { spawn } from "node:child_process";
import fs from "node:fs";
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
for (const kit of ["lumen", "vivaldifox", "pip-fix"]) fs.cpSync(path.join(REPO, "mods/kits", kit, "profile/chrome"), chromeDir, { recursive: true });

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

  const split = await zen(`await turn("lumen", "tab-islands"); const a = add("a"), b = add("b"); await sleep(600); gZenViewSplitter.splitTabs([a, b], "grid"); await sleep(900);
    const group = a.group, t = add("t"); t.openerTab = a; await sleep(600); const r = { split: group?.hasAttribute("split-view-group"), tabs: group?.tabs.length, joined: !!t.group };
    await turn("lumen", "tab-islands", false); return r;`);
  check(split.split && split.tabs === 2 && !split.joined, "tab islands leave a split view alone", split);

  const regroup = await zen(`await turn("lumen", "auto-archive"); const { _test } = ChromeUtils.importESModule("chrome://lumen/content/modules/auto-archive/main.sys.mjs");
    const a = add("x"), b = add("y"); await sleep(600); gBrowser.addTabGroup([a, b], { label: "Solo", color: "green", insertBefore: a }); await sleep(200);
    _test.snooze(window, [a, b], { wakeAt: Date.now() + 100 }); await sleep(1200); const gone = !gBrowser.tabGroups.some(g => g.label === "Solo"); _test.wakeDue(); await sleep(1000);
    const g = gBrowser.tabGroups.find(g => g.label === "Solo"); return { gone, tabs: g?.tabs.length };`);
  check(regroup.gone && regroup.tabs === 2, "an archived tab group is rebuilt", regroup);
} catch (e) {
  check(false, "no unexpected error", e.message);
} finally {
  server.stdin.end();
  await new Promise(r => { server.once("exit", r); setTimeout(() => { server.kill(); r(); }, 15000); });
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch (e) { console.log(`left behind: ${profile} (${e.message})`); }
  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
}
