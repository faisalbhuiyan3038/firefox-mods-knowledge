#!/usr/bin/env node
// Misc Mods in a private Firefox copy, through the repo's harness (mods/kits/vivaldifox/test/fx.mjs).
//   node mods/kits/misc-mods/test/run.mjs [stable|nightly] [live|start]
// First time per channel: node mods/kits/vivaldifox/test/fx.mjs setup <channel>
//
// live:  every mod starts off; each is switched on, measured, given other options, switched off, and must
//        leave nothing behind. No restart in between (cases.js).
// start: Firefox Lock covers the window before its first paint, and unlocks (lock.js).
// Zen: loader/test/zen.mjs.
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const channel = process.argv[2] || "stable", only = process.argv[3];
const fx = path.join(here, "..", "..", "vivaldifox", "test", "fx.mjs");
const PRELUDE = `
const resolve = arguments[arguments.length - 1], out = [];
const check = (ok, what, detail) => out.push((ok ? "PASS " : "FAIL ") + what + (ok || detail === undefined ? "" : " — " + JSON.stringify(detail)));
const same = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, { got, want });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 8000) => { for (const end = Date.now() + ms; ; await sleep(50)) { let v; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return null; } };
const P = Services.prefs, win = Services.wm.getMostRecentWindow("navigator:browser"), doc = win.document, { gBrowser } = win;
const { Health } = ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs");
`;
// A long page, in a process of its own like any website.
// /heavy: every effect Lighter Pages can remove, and wheel handlers on the whole page and on one element.
const HEAVY = `<style>@keyframes spin { to { rotate: 360deg } }</style>
<div id="box" style="width:200px; height:200px; backdrop-filter:blur(9px); animation:spin 60s infinite; transition:opacity 60s; background:linear-gradient(red, blue) fixed; will-change:transform; box-shadow:0 0 9px red; text-shadow:0 0 9px red; filter:blur(1px); mix-blend-mode:multiply; background-blend-mode:multiply">box</div>
<script>
  const hits = document.documentElement.dataset, count = name => () => { hits[name] = Number(hits[name] || 0) + 1; };
  addEventListener("wheel", count("page"), { passive: false });
  for (const root of [window, document, document.documentElement, document.body]) root.addEventListener("wheel", count("page"), { passive: false });
  document.getElementById("box").addEventListener("wheel", count("box"), { passive: false });
  addEventListener("click", count("click"));
</script>`;
const site = http.createServer((q, r) => r.setHeader("content-type", "text/html").end(`<!doctype html><title>${q.url}</title><body style="height:5000px">${q.url === "/heavy" ? HEAVY : q.url}`));
await new Promise(r => site.listen(0, "127.0.0.1", r));

const run = (env, ...args) => new Promise((ok, no) => {
  execFile(process.execPath, [fx, ...args], { encoding: "utf8", env: { ...process.env, FX_TIMEOUT: "120000", FX_KIT: path.join(here, ".."), ...env } },
    (e, stdout, stderr) => (e ? no(new Error(stderr || e.message)) : ok(stdout)));
});
let ok = true;
async function suite(name, file, startArgs, env = {}) {
  if (only && only !== name) return;
  const body = path.join(os.tmpdir(), `miscmods-${name}.js`);
  fs.writeFileSync(body, `${PRELUDE}const SITE = "http://127.0.0.1:${site.address().port}";\n(async () => {\n${fs.readFileSync(path.join(here, file), "utf8")}\n})().then(() => resolve(out.join("\\n")), e => resolve([...out, "FAIL harness — " + e + "\\n" + e.stack].join("\\n")));`);
  try {
    await run(env, "start", channel, ...startArgs);
    const res = (await run(env, "aeval", `@${body}`)).trim();
    console.log(`# ${name}\n${res}`);
    ok = ok && !/^FAIL/m.test(res) && /^PASS/m.test(res);
  } finally {
    await run(env, "stop").catch(() => {});
    fs.rmSync(body, { force: true });
  }
}

const chrome = fs.mkdtempSync(path.join(os.tmpdir(), "miscmods-"));
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(chrome, file)), { recursive: true }); fs.writeFileSync(path.join(chrome, file), text); };
put("resources/userChrome.ag.css", ":root { --test-agent: on; }");
put("resources/userChrome.au.css", ":root { --test-author: on; }");
await suite("live", "cases.js", ["--pref=browser.download.autohideButton=false", "--pref=ui.prefersReducedMotion=0", '--pref=devtools.theme="dark"'], { FX_CHROME: chrome });
// Notes, for every paint until the window is ready, whether the lock was there.
fs.rmSync(path.join(chrome, "resources"), { recursive: true });
put("JS/paint.uc.js", `addEventListener("MozAfterPaint", function seen() {
  Services.prefs.setStringPref("miscmodstest.paints", Services.prefs.getStringPref("miscmodstest.paints", "") + (document.getElementById("ff-lock-overlay")?.checkVisibility() ? "L" : "-"));
  if (gBrowserInit?.delayedStartupFinished) removeEventListener("MozAfterPaint", seen);
});`);
await suite("start", "lock.js", ["--pref=miscmods.firefox-lock.enabled=true", "--pref=miscmods.firefox-lock.max-tries=2", "--pref=miscmods.firefox-lock.lockout-seconds=2"], { FX_CHROME: chrome });
fs.rmSync(chrome, { recursive: true, force: true });
site.close();
site.closeAllConnections();
process.exitCode = ok ? 0 : 1;
