#!/usr/bin/env node
// Run Lumen's regression cases in a private Firefox copy through the repo's
// Marionette harness (mods/kits/vivaldifox/test/fx.mjs).
//   node mods/kits/lumen/test/run.mjs [stable|nightly] [cases file]
// First time per channel: node mods/kits/vivaldifox/test/fx.mjs setup <channel>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const channel = process.argv[2] || "stable";
const fx = path.resolve(here, "../../vivaldifox/test/fx.mjs");
const cases = fs.readFileSync(process.argv[3] || path.join(here, "cases.js"), "utf8");

// The harness installs Lumen into the profile and the shared loader into the Firefox copy
// (FX_KIT), so it registers at startup like a real install. Registering at runtime is not
// enough: content processes started earlier never see chrome://lumen (verified on 163).
// It runs an async script whose last argument is the callback.
const body = `const resolve = arguments[arguments.length - 1];
(async () => {
  ChromeUtils.importESModule("chrome://lumen/content/boot.sys.mjs");
${cases}
})().catch(e => resolve("FAIL harness — " + e + "\\n" + e.stack));`;
const file = path.join(os.tmpdir(), `lumen-cases-${channel}.js`);
fs.writeFileSync(file, body);

const run = (...args) => execFileSync(process.execPath, [fx, ...args], { encoding: "utf8", env: { ...process.env, FX_TIMEOUT: "120000", FX_KIT: path.resolve(here, "..") } });
try {
  console.log(run("start", channel).trim());
  const out = run("aeval", `@${file}`);
  console.log(out.trim());
  process.exitCode = /^FAIL/m.test(out) ? 1 : 0;
} finally {
  try { run("stop"); } catch {}
}
