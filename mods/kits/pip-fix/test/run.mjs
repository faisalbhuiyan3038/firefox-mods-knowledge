#!/usr/bin/env node
// Full test run on one channel:  node test/run.mjs [stable|nightly|zen]
// zen needs .test/fx-zen, a copy of the Zen Browser folder.
// Needs test/serve.mjs running (node test/serve.mjs) and .test/fx-<channel>.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const channel = process.argv[2] || "stable";
const fx = (...a) => execFileSync("node", [path.join(ROOT, "test/fx.mjs"), ...a], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
const json = s => JSON.parse(s.slice(s.indexOf("{")));
if (!fs.existsSync(path.join(ROOT, "test/fixture/clip.webm"))) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=120", "-f", "lavfi", "-i", "sine=frequency=440:duration=120",
    "-c:v", "libvpx-vp9", "-b:v", "300k", "-deadline", "realtime", "-cpu-used", "8", "-c:a", "libopus", "-shortest", path.join(ROOT, "test/fixture/clip.webm")]);
}
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(detail)}`);
};

try { fx("stop"); } catch {}
const start = json(fx("start", channel));
console.log(`Firefox ${start.v} (${channel}), mod loaded: ${start.mod}`);
check("mod loads via autoconfig", start.mod);

const fixtures = [
  ["playerjs.html", "playerjs.html", "dom"],
  ["track-hidden.html", "track-hidden.html", "track"],
  ["canvas-srt.html", "canvas-srt.html", "file"],
  ["iframe.html", "playerjs.html", "dom"],
];
for (const [page, frame, mode] of fixtures) {
  const o = json(fx("aeval", "@test/steps/open-pip.js", `http://localhost:8811/${page}`, frame));
  check(`${page}: PiP opens with PiP Plus`, o.ok && o.pipplus && o.info?.ready, o);
  const s = json(fx("aeval", "@test/steps/wait-sub.js", "false"));
  check(`${page}: subtitle shown in PiP`, /^Line \d+: the /.test(s.text || ""), s);
  const r = json(fx("eval", 'const c = Services.wm.getMostRecentWindow("Toolkit:PictureInPicture").document.__pipplus; return c.ask("report").then(r => ({ mode: r.bridge?.mode }));'));
  check(`${page}: source = ${mode}`, r.mode === mode, r);
}

json(fx("aeval", "@test/steps/open-pip.js", "http://localhost:8811/playerjs.html", "playerjs.html"));
for (const suite of ["features", "quiet"]) {
  const f = json(fx("aeval", `@test/steps/${suite}.js`));
  if (f.error) { check(`${suite} suite ran`, false, f); continue; }
  for (let i = 0; i < f.pass; i++) results.push({ ok: true });
  for (const x of f.failures) check(`${suite}: ${x.name}`, false, x.detail);
  console.log(`${suite}: ${f.pass}/${f.total} passed`);
}
try { fx("stop"); } catch {}
const failed = results.filter(r => !r.ok).length;
console.log(`\n${channel}: ${results.length - failed}/${results.length} checks passed`);
process.exitCode = failed ? 1 : 0;
