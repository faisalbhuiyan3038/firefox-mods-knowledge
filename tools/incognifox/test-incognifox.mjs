#!/usr/bin/env node
// End-to-end test of incognifox through its MCP server, the way an agent uses it: launch without touching
// the user's screen or focus, automation-detection probe (detect.html), trusted clicks and typing,
// screenshots, the visible-only guard on OS input, idle shutdown, and the reaper when the server dies.
//
//   node tools/incognifox/test-incognifox.mjs [--mode=hidden|headless|offscreen|visible] [--binary=<firefox>]
//                                             [--cloudflare=<url>] [--keep-profile]
//
// Uses a throwaway profile (never your incognifox profile) and, unless --binary or INCOGNIFOX_BINARY says
// otherwise, the private Firefox copy the kit tests use (mods/kits/vivaldifox/.test/fx-stable).
// With INCOGNIFOX_BROWSER=zen it tests Zen, by default the private copy in mods/kits/vivaldifox/.test/zen.
// hidden mode needs your interactive Windows session: run it from a terminal on the desktop, not over SSH.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, windowCounts, hasDesktop } from './launch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  [${String(detail).slice(0, 300)}]` : ''}`); };
const info = (name, detail) => console.log(`INFO ${name}  [${String(detail).slice(0, 300)}]`);

const [copy, exe] = process.env.INCOGNIFOX_BROWSER === 'zen' ? ['zen', 'zen'] : ['fx-stable', 'firefox'];
const privateCopy = path.join(REPO, 'mods', 'kits', 'vivaldifox', '.test', copy, process.platform === 'win32' ? `${exe}.exe` : exe);
const binary = arg('binary') || process.env.INCOGNIFOX_BINARY || (fs.existsSync(privateCopy) ? privateCopy : undefined);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'incognifox-test-'));
const mode = arg('mode');
const env = { ...process.env, INCOGNIFOX_PROFILE: profile, INCOGNIFOX_IDLE_MIN: '0.1' };
if (binary) env.INCOGNIFOX_BINARY = binary;
if (mode) env.INCOGNIFOX_MODE = mode;
delete env.INCOGNIFOX_HEADLESS;

// --- a tiny MCP client ---
const srv = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { stdio: ['pipe', 'pipe', 'inherit'], env });
let buf = '', nextId = 0; const waiting = new Map();
srv.stdout.setEncoding('utf8');
srv.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
const rpc = (method, params) => new Promise((ok) => { const id = ++nextId; waiting.set(id, ok); srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const call = async (name, args = {}) => {
  const { result, error } = await rpc('tools/call', { name, arguments: args });
  if (error) throw new Error(error.message);
  const t = result.content.find((c) => c.type === 'text')?.text;
  let value = t; try { value = JSON.parse(t); } catch {}
  return { error: result.isError ? t : null, value };
};
const ok = async (name, args) => { const r = await call(name, args); if (r.error) throw new Error(`${name}: ${r.error}`); return r.value; };

// The window that has the user's focus (Windows, with a desktop).
const canSeeDesktop = process.platform === 'win32' && hasDesktop();
const foreground = () => (canSeeDesktop ? execFileSync('powershell', ['-NoProfile', '-Command',
  `Add-Type 'using System;using System.Runtime.InteropServices;public static class F{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();}'; [F]::GetForegroundWindow()`],
  { encoding: 'utf8', windowsHide: true }).trim() : 'n/a');

let page;
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  check('initialize', init.result?.serverInfo?.name === 'incognifox');
  const { result: { tools } } = await rpc('tools/list', {});
  check('tools listed', tools.length >= 20, tools.length);

  // 1. Launch: no window on the user's desktop (except visible/offscreen), focus untouched.
  const fgBefore = foreground();
  const st = await ok('browser_status');
  check(`launched (${st.mode})`, !!st.pid && alive(st.pid), JSON.stringify({ mode: st.mode, version: st.version, binary: st.binary }));
  check('navigator.webdriver is false', st.webdriver === false, st.webdriver);
  if (process.platform === 'win32' && (st.mode === 'hidden' || st.mode === 'headless')) {
    const w = windowCounts(st.pid);
    check('no window on the user\'s desktop', w && w.user === 0, JSON.stringify(w));
    if (st.mode === 'hidden') check('window exists on the hidden desktop', w && w.hidden > 0, JSON.stringify(w));
  }
  if (canSeeDesktop && st.mode !== 'visible' && st.mode !== 'offscreen') check('user\'s focus untouched by launch', foreground() === fgBefore);

  // 2. Detection probe, driven like a user.
  page = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(path.join(HERE, 'detect.html'))); }).listen(0, '127.0.0.1');
  await new Promise((r) => page.on('listening', r));
  await ok('navigate', { url: `http://127.0.0.1:${page.address().port}/` });
  await ok('click', { selector: '#probe' });
  await ok('type', { selector: '#field', text: 'hello' });
  await ok('press_key', { key: 'Enter' });
  check('typed text arrived', (await ok('eval_page', { code: 'document.getElementById("field").value' })) === 'hello');
  await sleep(700);
  const probe = JSON.parse(await ok('eval_page', { code: 'document.getElementById("out").textContent' }));
  check('detection probe: nothing flagged', probe.ok, `failed: ${probe.failed.join(', ')}`);
  check('clicks and keys arrived as trusted events', probe.info.clicks > 0 && probe.info.keys > 0 && probe.current.clicksTrusted && probe.current.keysTrusted, JSON.stringify(probe.info));
  info('WebGL renderer', `${probe.info.webgl}${probe.info.softwareGL ? ' (software: detectors may score this as a bot)' : ''}; document.hasFocus() = ${probe.info.hasFocus}`);
  if (canSeeDesktop && st.mode !== 'visible') check('user\'s focus untouched by input', foreground() === fgBefore);

  // 3. Screenshots of the page and of the whole window, without focus.
  for (const target of ['page', 'browser']) {
    const file = await ok('screenshot', { target });
    const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
    check(`screenshot ${target}`, size > 1000, `${file} ${size} bytes`);
  }

  // 4. OS-level input and screen capture are refused unless visible.
  if (st.mode !== 'visible' && process.platform === 'win32') {
    const cap = await call('screen_capture');
    check('screen_capture refused outside visible mode', !!cap.error && /visible mode/.test(cap.error), cap.error);
    const key = await call('press_key', { key: 'a', os: true });
    check('OS key input refused outside visible mode', !!key.error && /visible mode/.test(key.error), key.error);
  }

  // 5. Optional: a Cloudflare-protected page.
  const cf = arg('cloudflare');
  if (cf) {
    await ok('navigate', { url: cf });
    let title = '';
    for (let i = 0; i < 40; i++) {
      title = await ok('eval_page', { code: 'document.title' }).catch(() => '');
      if (title && !/just a moment|attention required|checking your browser|один момент/i.test(title)) break;
      await sleep(1000);
    }
    check(`Cloudflare page loads past the check: ${cf}`, title && !/just a moment|attention required|checking your browser/i.test(title), title);
  }

  // 6. Idle shutdown (INCOGNIFOX_IDLE_MIN=0.1 here: 6 s), then a call starts it again.
  const pid1 = st.pid;
  const idleEnd = Date.now() + 25000;
  while (alive(pid1) && Date.now() < idleEnd) await sleep(1000);
  check('idle browser shut down', !alive(pid1));
  const st2 = await ok('browser_status');
  check('next call starts it again', !!st2.pid && alive(st2.pid) && st2.pid !== pid1, st2.pid);

  // 7. Reaper: kill the server without letting it quit Firefox.
  srv.kill('SIGKILL');
  const reapEnd = Date.now() + 20000;
  while (alive(st2.pid) && Date.now() < reapEnd) await sleep(1000);
  check('reaper closed Firefox after the server died', !alive(st2.pid));
} catch (e) {
  check('no unexpected error', false, e.stack || e);
} finally {
  page?.close();
  if (srv.exitCode === null) { srv.stdin.end(); await sleep(3000); srv.kill(); }
  if (!process.argv.includes('--keep-profile')) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}
