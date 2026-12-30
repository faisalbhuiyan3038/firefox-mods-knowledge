#!/usr/bin/env node
// Test harness CLI. Drives a private copy of Firefox through Marionette.
//
//   node test/fx.mjs start [stable|nightly|zen] [--keep] [--no-mod]
//   node test/fx.mjs eval  "<chrome-context JS function body>"   (or @file.js)
//   node test/fx.mjs aeval "<async body; call resolve(v)>"       (or @file.js)
//   node test/fx.mjs shot  out.png
//   node test/fx.mjs stop
//
// `start` creates a clean profile under .test/profile-<channel>, installs the
// mod into it and into the Firefox copy, then launches with Marionette on.
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marionette } from "./lib/marionette.mjs";
import { launchFirefox, defaultMode, checkMode, startReaper, harnessLease } from "../../../../tools/incognifox/launch.mjs";

// How the test Firefox runs (see tools/incognifox/launch.mjs): hidden on a Windows desktop (never shown,
// can't take focus), headless without one (SSH, CI). FX_MODE=visible|offscreen to watch it.
const MODE = checkMode(process.env.FX_MODE || (process.env.MOZ_HEADLESS === "1" ? "headless" : defaultMode()));
// A test browser nobody has driven for this long is closed (crashed runs, forgotten `start`).
const IDLE_MIN = Number(process.env.FX_IDLE_MIN ?? 15);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const T = path.join(ROOT, ".test");
const STATE = path.join(T, "state.json");
const PORT = 7830; // 2753-2852 is often reserved by Hyper-V on Windows

const [cmd, ...rest] = process.argv.slice(2);

function installMod(appDir, profile) {
  fs.copyFileSync(path.join(ROOT, "..", "..", "..", "loader", "config.js"), path.join(appDir, "config.js"));
  fs.mkdirSync(path.join(appDir, "defaults", "pref"), { recursive: true });
  fs.copyFileSync(path.join(ROOT, "..", "..", "..", "loader", "config-prefs.js"), path.join(appDir, "defaults", "pref", "config-prefs.js"));
  const dst = path.join(profile, "chrome");
  fs.rmSync(path.join(dst, "pipplus"), { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "profile", "chrome"), dst, { recursive: true });
  fs.rmSync(path.join(dst, "fmk"), { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "..", "..", "..", "loader", "fmk"), path.join(dst, "fmk"), { recursive: true });
}

async function session() {
  const m = await Marionette.connect(PORT);
  await m.newSession();
  await m.setContext("chrome");
  return m;
}

const body = a => (a.startsWith("@") ? fs.readFileSync(a.slice(1), "utf8") : a);

if (cmd === "start") {
  const channel = rest.find(a => !a.startsWith("--")) || "stable";
  const appDir = path.join(T, `fx-${channel}`);
  const profile = path.join(T, `profile-${channel}`);
  if (!rest.includes("--keep")) fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, "user.js"), [
    `user_pref("marionette.port", ${PORT});`,
    `user_pref("browser.shell.checkDefaultBrowser", false);`,
    `user_pref("browser.aboutwelcome.enabled", false);`,
    `user_pref("datareporting.policy.dataSubmissionEnabled", false);`,
    `user_pref("browser.startup.homepage_override.mstone", "ignore");`,
    `user_pref("startup.homepage_welcome_url", "");`,
    `user_pref("browser.tabs.warnOnClose", false);`,
    `user_pref("browser.warnOnQuit", false);`,
    `user_pref("devtools.chrome.enabled", true);`,
    `user_pref("browser.sessionstore.resume_from_crash", false);`,
    `user_pref("app.update.enabled", false);`,
    `user_pref("termsofuse.bypassNotification", true);`,
    `user_pref("browser.preonboarding.enabled", false);`,
    `user_pref("zen.welcome-screen.seen", true);`,
    `user_pref("media.autoplay.default", 0);`,
    `user_pref("media.autoplay.blocking_policy", 0);`,
    `user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);`,
    ...rest.filter(a => a.startsWith("--pref=")).map(a => {
      const [k, v] = a.slice(7).split("=");
      return `user_pref("${k}", ${v});`;
    }),
  ].join("\n"));
  if (!rest.includes("--no-mod")) installMod(appDir, profile);
  const out = fs.openSync(path.join(T, `firefox-${channel}.log`), "w");
  // --wait-for-browser keeps the launched process alive as long as Firefox, so stop and the reaper can find it.
  // (In hidden mode Firefox's output can't be redirected, so the log stays empty.)
  const { pid } = await launchFirefox({
    binary: path.join(appDir, channel === "zen" ? "zen.exe" : "firefox.exe"), mode: MODE, stdio: ["ignore", out, out],
    args: ["--wait-for-browser", "-profile", profile, "-no-remote", "-marionette", "-purgecaches", "about:blank"],
    env: { ...process.env, MOZ_CRASHREPORTER_DISABLE: "1", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
  });
  fs.writeFileSync(STATE, JSON.stringify({ pid, mode: MODE, channel, profile, appDir }));
  if (IDLE_MIN > 0) startReaper({ browserPid: pid, lease: harnessLease(PORT), idleMinutes: IDLE_MIN });
  const m = await session();
  const info = await m.exec(`return {v: Services.appinfo.version, build: Services.appinfo.appBuildID, mod: Services.prefs.getPrefType("pipplus.enabled") != 0};`);
  console.log(JSON.stringify(info));
  m.close();
} else if (cmd === "eval" || cmd === "aeval") {
  const m = await session();
  try {
    const v = await m.exec(body(rest[0]), rest.slice(1).map(a => { try { return JSON.parse(a); } catch { return a; } }), { async: cmd === "aeval" });
    console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
  } catch (e) {
    console.error("ERR", e.stack);
    process.exitCode = 1;
  }
  m.close();
} else if (cmd === "ceval") {
  // Run a script (body or @file) in the selected tab's top-level page.
  const m = await Marionette.connect(PORT);
  await m.newSession();
  await m.setContext("content");
  try {
    await m.send("WebDriver:SetTimeouts", { script: 30000 });
    const r = await m.send("WebDriver:ExecuteScript", { script: body(rest[0]), args: [], newSandbox: false });
    console.log(JSON.stringify(r?.value));
  } catch (e) {
    console.error("ERR", e.message);
    process.exitCode = 1;
  }
  m.close();
} else if (cmd === "shot") {
  const m = await session();
  fs.writeFileSync(rest[0], await m.screenshot());
  console.log("saved", rest[0]);
  m.close();
} else if (cmd === "sync") {
  // Re-copy mod files into the running test profile (needs restart to apply JS).
  const s = JSON.parse(fs.readFileSync(STATE, "utf8"));
  installMod(s.appDir, s.profile);
  console.log("synced");
} else if (cmd === "stop") {
  try {
    const m = await Marionette.connect(PORT, "127.0.0.1", 2);
    await m.newSession();
    await m.send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => {});
    m.close();
  } catch {}
  try {
    const s = JSON.parse(fs.readFileSync(STATE, "utf8"));
    await new Promise(r => setTimeout(r, 1500));
    try { execSync(`taskkill /PID ${s.pid} /T /F`, { stdio: "ignore" }); } catch {}
  } catch {}
  console.log("stopped");
} else {
  console.log("usage: fx.mjs start|eval|aeval|shot|sync|stop");
}
