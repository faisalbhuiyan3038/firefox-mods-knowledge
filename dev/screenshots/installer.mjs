#!/usr/bin/env node
// Pictures of the installer page for the README and docs/getting-started/install-mods.md:
//   docs/images/installer-page.png, installer-details.png, installer-review.png, installer-done.png
//
//   node dev/screenshots/installer.mjs [--firefox=<folder>]     (default: the private test copy)
//
// Runs the real page isolated, on a throwaway profile, shown in incognifox (hidden or headless).
// The profile's name is swapped for a typical one, so no temp folder shows.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FX = path.resolve(arg('firefox') || path.join(REPO, 'mods', 'kits', 'vivaldifox', '.test', 'fx-stable'));
const BIN = path.join(FX, process.platform === 'win32' ? 'firefox.exe' : 'firefox');
const IMAGES = path.join(REPO, 'docs', 'images');
fs.mkdirSync(IMAGES, { recursive: true });

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-shots-'));
const prof = path.join(root, 'abcd1234.default-release');
fs.mkdirSync(path.join(prof, 'chrome'), { recursive: true });
fs.writeFileSync(path.join(prof, 'prefs.js'), '// prefs\n');
const home = path.join(root, 'home');

const py = spawn(process.platform === 'win32' ? 'python' : 'python3', [path.join(REPO, 'tools', 'installer', 'firefox_mods.py'), 'ui', '--no-browser'],
  { env: { ...process.env, FIREFOX_MODS_ISOLATED: '1', FIREFOX_MODS_HOME: home, PYTHONUNBUFFERED: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const pageUrl = await new Promise((resolve, reject) => {
  let out = '';
  py.stdout.on('data', (d) => { out += d; const m = /(http:\/\/127\.0\.0\.1:\d+\/#t=\S+)/.exec(out); if (m) resolve(m[1]); });
  setTimeout(() => reject(new Error('installer page did not start')), 30000);
});
const [base, token] = pageUrl.split('/#t=');
const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
await post('/api/installs', { path: FX });
await post('/api/profiles', { path: prof });
// A few mods already on, so the page shows a lived-in profile.
await post('/api/apply', { firefox: FX, profile: prof, mods: ['tab-throbbers', 'compact-tabs', 'page-transitions'], variants: { 'tab-throbbers': 'tab_throbber_blue_fx56.css' } });

const srv = spawn(process.execPath, [path.join(REPO, 'tools', 'incognifox', 'server.mjs')], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, INCOGNIFOX_PROFILE: path.join(root, 'browser'), INCOGNIFOX_BINARY: BIN },
});
let buf = '', nextId = 0; const waiting = new Map();
srv.stdout.setEncoding('utf8');
srv.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
const rpc = (method, params) => new Promise((ok) => { const id = ++nextId; waiting.set(id, ok); srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const tool = async (name, args = {}) => {
  const { result } = await rpc('tools/call', { name, arguments: args });
  const t = result.content.find((c) => c.type === 'text')?.text;
  if (result.isError) throw new Error(`${name}: ${t}`);
  try { return JSON.parse(t); } catch { return t; }
};
const js = (code) => tool('eval_page', { code });
const waitFor = async (code, what, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await js(code).catch(() => false)) return; await sleep(250); }
  throw new Error('timeout: ' + what);
};
const clickWhere = async (code, label) => {
  if (!await js(`const e = (() => { ${code} })(); if (!e) return false; e.setAttribute('data-t', ${JSON.stringify(label)}); return true;`)) throw new Error('not found: ' + label);
  await tool('click', { selector: `[data-t="${label}"]` });
  await sleep(400);
};
const row = (name) => `[...document.querySelectorAll('.item')].find(r => r.querySelector('b').textContent === ${JSON.stringify(name)})`;
const tab = (name) => clickWhere(`return [...document.querySelectorAll('#nav button')].find(b => b.children[1].textContent === ${JSON.stringify(name)})`, 'tab ' + name);
// A typical profile name instead of this machine's temp folder.
const tidy = `document.querySelector('#profile-name').textContent = 'default-release'; return true;`;
const shot = async (name) => {
  await js(tidy);
  await sleep(500);
  const file = await tool('screenshot', { target: 'page' });
  fs.copyFileSync(file, path.join(IMAGES, name));
  console.log('saved docs/images/' + name);
};

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'shots', version: '0' } });
  await tool('navigate', { url: pageUrl });
  await waitFor(`document.querySelectorAll('.item').length > 0 && !document.querySelector('.item .check').hidden`, 'the list');
  // The same look on every machine: dark, and a window wide enough for the three panes.
  await tool('eval_chrome', { code: `Services.prefs.setIntPref('layout.css.prefers-color-scheme.content-override', 0); window.resizeTo(1440, 1000); return true` });
  // 1. The page: a mod's details, with one more switched on and waiting.
  await tab('Tabs');
  await clickWhere(`return ${row('Tab Width')}.querySelector('.check')`, 'tick');
  await clickWhere(`return ${row('Compact Tabs')}.querySelector('.pick')`, 'details');
  await waitFor(`!!document.querySelector('#pane .compare') && !!document.querySelector('#pane .md')`, 'details');
  await sleep(1500);
  await shot('installer-page.png');
  // 2. A mod's settings.
  await js(`document.querySelector('.settings').scrollIntoView({ block: 'center' }); const f = document.querySelector('.settings input'); f.value = 33; f.dispatchEvent(new Event('input')); return true`);
  await sleep(500);
  await shot('installer-details.png');
  // 3. Review: now beside after a restart.
  await clickWhere(`return document.querySelector('#review')`, 'review');
  await waitFor(`!!document.querySelector('.also')`, 'review');
  await sleep(1200);
  await shot('installer-review.png');
  // 4. Done.
  await clickWhere(`return document.querySelector('#apply')`, 'apply');
  await waitFor(`!!document.querySelector('.result')`, 'result');
  await sleep(900);
  await shot('installer-done.png');
} finally {
  await post('/api/quit', {}).catch(() => {});
  srv.stdin.end();
  await sleep(3000);
  srv.kill();
  py.kill();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
