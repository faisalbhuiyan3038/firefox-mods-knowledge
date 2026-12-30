#!/usr/bin/env node
// Loader tests in a private Firefox copy, through the repo's Marionette harness
// (mods/kits/vivaldifox/test/fx.mjs, which installs loader/fmk like a real install).
//   node loader/test/run.mjs [stable|nightly]
// First time per channel: node mods/kits/vivaldifox/test/fx.mjs setup <channel>
//
// 1. fixtures: loader/test/chrome/JS/*.uc.js|uc.mjs|sys.mjs check headers, load order,
//    isolation, UC_API and that kits still boot.
// 2. real mods: every mods/js script loads without an injection failure.
// 3. hand-off: with an fx-autoconfig utils/ folder present, the loader runs it
//    and leaves chrome/JS alone.
// 4. settings: kit panes in Firefox Settings (settings.js), then all four kits
//    side by side (settings-kits.js).
// 5. misc: the Misc Mods page, with switches for CSS mods and scripts (misc.js).
//   node loader/test/run.mjs stable settings    runs one suite
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
const channel = process.argv[2] || "stable";
const only = process.argv[3];
const fx = path.join(repo, "mods", "kits", "vivaldifox", "test", "fx.mjs");

const run = (env, ...args) => execFileSync(process.execPath, [fx, ...args], { encoding: "utf8", env: { ...process.env, FX_TIMEOUT: "60000", ...env } });

// Shared helpers for every case body (chrome context, async; last argument resolves).
const PRELUDE = `
const resolve = arguments[arguments.length - 1];
const out = [];
const check = (ok, what, detail) => out.push((ok ? "PASS " : "FAIL ") + what + (detail === undefined ? "" : " — " + JSON.stringify(detail)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { let v; try { v = fn(); } catch {} if (v) return v; if (Date.now() - t > ms) return null; await sleep(50); } };
const log = () => Services.prefs.getStringPref("fmktest.log", "").split("|").filter(Boolean);
const { Loader } = ChromeUtils.importESModule("chrome://fmk/content/boot.sys.mjs");
let UC = null;
try { UC = ChromeUtils.importESModule("chrome://userchromejs/content/uc_api.sys.mjs"); } catch {}
`;

const FIXTURES = `
const win = Services.wm.getMostRecentWindow("navigator:browser");
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
const w2 = win.OpenBrowserWindow();
await waitFor(() => w2.gBrowserInit?.delayedStartupFinished);
win.PlacesCommandHook.showPlacesOrganizer("History");
const lib = await waitFor(() => { const w = Services.wm.getMostRecentWindow("Places:Organizer"); return w?.document.readyState === "complete" && w; });
await sleep(300);
const l = log();
const count = p => l.filter(e => e === p || e.startsWith(p + ":")).length;
check(Loader.kits.length > 0 && Loader.kits.every(k => !k.error), "kits boot next to scripts", Loader.kits);
check(!Loader.fxAutoconfig, "own runner active (no fx-autoconfig)");
check(l.filter(e => e.startsWith("main:")).length === 2, "default @include: both browser windows, nothing else", l.filter(e => e.startsWith("main:")));
check(count("noheader") === 2, "script without a header runs like @include main");
const all = l.filter(e => e.startsWith("all:"));
check(all.filter(e => e === "all:browser.xhtml").length === 2 && all.includes("all:places.xhtml"), "@include * reaches every chrome window", all);
const ex = l.filter(e => e.startsWith("exclude:"));
check(ex.includes("exclude:places.xhtml") && !ex.includes("exclude:browser.xhtml"), "@exclude main", ex);
check(count("once") === 1, "@onlyonce runs once");
check(!l.includes("disabled"), "userChromeJS.scriptsDisabled skips a script");
const first = l.slice(0, l.indexOf("late") + 1);
check(first.indexOf("early") >= 0 && first.indexOf("early") < first.findIndex(e => e.startsWith("main:")) && first.findIndex(e => e.startsWith("main:")) < first.indexOf("late"), "@loadOrder 5 < 10 (default) < 20", first);
const t = UC.Scripts.getScriptData("throws.uc.js");
check(t?.injectionFailed && /fixture failure/.test(t.error), "throwing script isolated and reported", t?.error);
check(count("main") === 2 && count("late") === 2, "scripts after the throwing one still run");
check(l.filter(e => e.startsWith("api:")).join() === "api:true,disabled.uc.js,Main only,function", "UC_API global (Windows, Prefs, Scripts, Runtime)", l.filter(e => e.startsWith("api:")));
check(l.filter(e => e.startsWith("module:")).join() === "module:object,true", ".uc.mjs runs in the window and imports chrome://userchromejs", l.filter(e => e.startsWith("module:")));
check(count("background") === 1 && l.includes("bgmod:undefined"), ".sys.mjs and @backgroundmodule run once, outside windows", l.filter(e => /^(background|bgmod)/.test(e)));
const data = UC.Scripts.getScriptData();
check(data.length === 13 && data.find(s => s.filename === "disabled.uc.js").isEnabled === false, "Scripts.getScriptData lists every script", data.length);
const toggled = UC.Scripts.toggleScript("main.uc.js");
check(toggled.isEnabled === false && Services.prefs.getStringPref("userChromeJS.scriptsDisabled").split(",").includes("main.uc.js"), "Scripts.toggleScript disables");
UC.Scripts.toggleScript("main.uc.js");
check(UC.Scripts.getScriptData("main.uc.js").isEnabled, "Scripts.toggleScript enables again");
const p = UC.Prefs.get("fmktest.pref");
let heard = null;
p.addListener(x => { heard = x.value; });
UC.Prefs.set("fmktest.pref", 7);
check(p.exists() && p.value === 7 && p.type === "number" && heard === 7, "Prefs.get/set/addListener");
lib.close(); w2.close();
resolve(out.join("\\n"));
`;

const REAL = `
const win = Services.wm.getMostRecentWindow("navigator:browser");
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
await sleep(1500);
for (const s of UC.Scripts.getScriptData()) check(!s.injectionFailed && (s.isRunning || !s.isEnabled), "mods/js: " + s.filename, s.error || undefined);
resolve(out.join("\\n"));
`;

const HANDOFF = `
await sleep(500);
check(Loader.fxAutoconfig, "fx-autoconfig utils/ detected");
check(Services.prefs.getBoolPref("fmktest.fxac", false), "its boot.sys.mjs was imported");
check(log().length === 0, "chrome/JS left to fx-autoconfig (nothing ran twice)", log());
resolve(out.join("\\n"));
`;

function suite(name, env, body, startArgs = []) {
  if (only && only !== name) return true;
  const file = path.join(os.tmpdir(), `fmk-loader-${name}.js`);
  fs.writeFileSync(file, `${PRELUDE}\n(async () => {\n${body}\n})().catch(e => resolve("FAIL harness — " + e + "\\n" + e.stack));`);
  try {
    run(env, "start", channel, ...startArgs);
    const res = run(env, "aeval", `@${file}`).trim();
    console.log(`# ${name}\n${res}`);
    return !/^FAIL/m.test(res);
  } finally {
    try { run(env, "stop"); } catch {}
  }
}

// mods/js scripts, flattened into one JS folder, plus one of the sheets agent-author-sheets
// reads. userChrome.au.css is left out on purpose: a fresh install has no sheets, and a
// missing one must not make its script fail.
const realChrome = fs.mkdtempSync(path.join(os.tmpdir(), "fmk-chrome-"));
fs.mkdirSync(path.join(realChrome, "JS"));
fs.mkdirSync(path.join(realChrome, "resources"));
fs.writeFileSync(path.join(realChrome, "resources", "userChrome.ag.css"), "/* test */");
for (const mod of fs.readdirSync(path.join(repo, "mods", "js"))) {
  for (const f of fs.readdirSync(path.join(repo, "mods", "js", mod))) {
    if (/\.(uc\.js|uc\.mjs|sys\.mjs)$/.test(f)) fs.copyFileSync(path.join(repo, "mods", "js", mod, f), path.join(realChrome, "JS", f));
  }
}
const fixtures = path.join(here, "chrome");

let ok = true;
ok = suite("fixtures", { FX_CHROME: fixtures }, FIXTURES, ["--pref=userChromeJS.scriptsDisabled=\"disabled.uc.js\""]) && ok;
ok = suite("real-mods", { FX_CHROME: realChrome }, REAL) && ok;
ok = suite("handoff", { FX_CHROME: fixtures, FX_KIT: path.join(here, "fake-fxac") }, HANDOFF) && ok;
ok = suite("settings", {}, fs.readFileSync(path.join(here, "settings.js"), "utf8")) && ok;
// VivaldiFox comes from fx.mjs; the other kits are merged into the same profile.
const allKits = fs.mkdtempSync(path.join(os.tmpdir(), "fmk-kits-"));
for (const dir of ["lumen/profile/chrome/lumen", "pip-fix/profile/chrome/pipplus", "devtools-skins/chrome/halo"]) {
  fs.cpSync(path.join(repo, "mods", "kits", dir), path.join(allKits, path.basename(dir)), { recursive: true });
}
ok = suite("settings-kits", { FX_CHROME: allKits }, fs.readFileSync(path.join(here, "settings-kits.js"), "utf8")) && ok;
// What the installer leaves in chrome/ for one CSS mod and one script, plus two scripts of the user's own.
const misc = fs.mkdtempSync(path.join(os.tmpdir(), "fmk-misc-"));
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(misc, file)), { recursive: true }); fs.writeFileSync(path.join(misc, file), text); };
put("userChrome.css", '@import url("firefox-mods/test-style/a.css") not -moz-pref("fmk.misc.test-style.off");');
put("firefox-mods/test-style/a.css", ":root { --fmktest-style: on; }");
put("firefox-mods/installed.json", JSON.stringify({ misc: [
  { id: "test-style", name: "Test Style", description: "A style", scripts: [] },
  { id: "test-script", name: "Test Script", description: "From the README", scripts: ["test.uc.js"] },
] }));
for (const name of ["test", "own", "off"]) put(`JS/${name}.uc.js`, `// ==UserScript==\n// @name  ${name[0].toUpperCase() + name.slice(1)} Script\n// ==/UserScript==\n`);
ok = suite("misc", { FX_CHROME: misc }, fs.readFileSync(path.join(here, "misc.js"), "utf8"), [
  "--pref=toolkit.legacyUserProfileCustomizations.stylesheets=true", "--pref=fmk.misc.gone.off=true", '--pref=userChromeJS.scriptsDisabled="off.uc.js,gone.uc.js"']) && ok;
fs.rmSync(misc, { recursive: true, force: true });
fs.rmSync(allKits, { recursive: true, force: true });
fs.rmSync(realChrome, { recursive: true, force: true });
process.exitCode = ok ? 0 : 1;
