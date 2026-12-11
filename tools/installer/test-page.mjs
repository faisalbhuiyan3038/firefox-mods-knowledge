#!/usr/bin/env node
// End-to-end test of the installer page in a real browser (incognifox: hidden on a Windows desktop,
// headless without one). Isolated: a throwaway data folder and profile, and the Firefox given by
// --firefox (default: the private copy the kit tests use). Never touches a real profile.
//
//   node tools/installer/test-page.mjs [--firefox=<folder>] [--shots=<folder>]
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
const SHOTS = arg('shots');
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  [${String(detail).slice(0, 300)}]` : ''}`); };

// A throwaway profile with some of "your own" CSS that must survive.
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-page-profile-'));
fs.mkdirSync(path.join(prof, 'chrome'));
fs.writeFileSync(path.join(prof, 'prefs.js'), '// prefs\n');
fs.writeFileSync(path.join(prof, 'chrome', 'userChrome.css'), '/* mine */\n#nav-bar { color: red; }\n');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-page-home-'));

// --- the installer page server
const py = spawn(process.platform === 'win32' ? 'python' : 'python3', [path.join(HERE, 'firefox_mods.py'), 'ui', '--no-browser'],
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

// --- incognifox, the browser that shows the page
const srv = spawn(process.execPath, [path.join(REPO, 'tools', 'incognifox', 'server.mjs')], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, INCOGNIFOX_PROFILE: fs.mkdtempSync(path.join(os.tmpdir(), 'fm-page-browser-')), INCOGNIFOX_BINARY: BIN },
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
  while (Date.now() < end) { if (await js(code).catch(() => false)) return true; await sleep(250); }
  throw new Error('timeout: ' + what);
};
// Tag an element found by code with data-t, so the trusted click tool can target it.
const clickWhere = async (code, label) => {
  const found = await js(`const e = (() => { ${code} })(); if (!e) return false; e.setAttribute('data-t', ${JSON.stringify(label)}); return true;`);
  if (!found) throw new Error('not found: ' + label);
  await tool('click', { selector: `[data-t="${label}"]` });
  await sleep(300);
};
const cardOf = (name) => `return [...document.querySelectorAll('.card')].find(c => c.querySelector('h3')?.textContent === ${JSON.stringify(name)})`;
const shot = async (name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = await tool('screenshot', { target: 'page' });
  fs.copyFileSync(file, path.join(SHOTS, name + '.png'));
};
const read = (rel) => { try { return fs.readFileSync(path.join(prof, rel), 'utf8'); } catch { return null; } };

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  await tool('navigate', { url: pageUrl });
  await waitFor(`document.querySelectorAll('.card').length > 0`, 'cards');
  const header = await js(`({ fx: document.querySelector('#install').selectedOptions[0]?.textContent, prof: document.querySelector('#profile').selectedOptions[0]?.textContent, pill: document.querySelector('#pill').textContent, tab: document.querySelector('[role=tab][aria-selected=true]').textContent.trim() })`);
  check('page shows the Firefox and the profile', /Firefox \d/.test(header.fx) && header.prof.startsWith('fm-page-profile-'), JSON.stringify(header));
  check('fresh profile: "No mods yet"', header.pill === 'No mods yet', header.pill);
  check('opens on Features', header.tab.startsWith('Features'), header.tab);
  await shot('1-features');

  // Look tweaks: Tab Width with the "full bar" style.
  await clickWhere(`return document.querySelector('[data-tab=css]')`, 'tab-css');
  await waitFor(`!!(${cardOf('Tab Width').replace('return ', '')})`, 'Tab Width card');
  await js(`const c = (() => { ${cardOf('Tab Width')} })(); const s = c.querySelector('.variant select'); s.value = s.options[[...s.options].findIndex(o => /full/i.test(o.textContent))].value; s.dispatchEvent(new Event('change')); return true;`);
  await clickWhere(`${cardOf('Tab Width')}?.querySelector('.switch')`, 'tw-switch');
  const bar = await js(`({ hidden: document.querySelector('#bar').hidden, text: document.querySelector('#bar-text').textContent })`);
  check('change bar: "1 to add"', !bar.hidden && bar.text === '1 to add', JSON.stringify(bar));
  await shot('2-look-tweaks');
  await clickWhere(`return document.querySelector('#apply')`, 'apply');
  await waitFor(`document.querySelector('#result').open`, 'result dialog');
  const res1 = await js(`document.querySelector('#result-title').textContent`);
  check('Apply: "Done!"', res1 === 'Done!', res1);
  const uc = read('chrome/userChrome.css') || '';
  check('profile: userChrome.css imports the chosen style, above your own rules',
    /firefox-mods\/tab-width\/tabs_take_full_bar_width\.css/.test(uc) && uc.trimEnd().endsWith('#nav-bar { color: red; }'), uc.split('\n').slice(0, 3).join(' | '));
  check('profile: stylesheets pref in user.js', /legacyUserProfileCustomizations\.stylesheets", true/.test(read('user.js') || ''));
  await clickWhere(`return document.querySelector('#result [data-close]')`, 'close-result');

  // Features: Minimal URL. Then the drawer.
  await clickWhere(`return document.querySelector('[data-tab=js]')`, 'tab-js');
  await clickWhere(`${cardOf('Minimal URL')}?.querySelector('.switch')`, 'mu-switch');
  await clickWhere(`${cardOf('Minimal URL')}?.querySelector('.card-foot .link')`, 'mu-more');
  await waitFor(`[...document.querySelectorAll('#drawer-body h3')].some(h => h.textContent === 'Install')`, 'README in the drawer');
  check('Read more: README rendered in the drawer', true);
  await shot('3-drawer');
  await js(`document.querySelector('#drawer').close(); return true`);
  await clickWhere(`return document.querySelector('#apply')`, 'apply2');
  await waitFor(`document.querySelector('#result').open`, 'result dialog 2');
  check('Apply with a uc.js mod: "Done!"', (await js(`document.querySelector('#result-title').textContent`)) === 'Done!',
    await js(`document.querySelector('#result-body').textContent`));
  check('profile: chrome/JS/minimalURL.uc.js and the loader', fs.existsSync(path.join(prof, 'chrome', 'JS', 'minimalURL.uc.js')) && fs.existsSync(path.join(prof, 'chrome', 'fmk', 'boot.sys.mjs')));
  await clickWhere(`return document.querySelector('#result [data-close]')`, 'close-result2');
  const pill2 = await js(`document.querySelector('#pill').textContent`);
  check('pill: "2 mods on"', pill2 === '2 mods on', pill2);

  // Update: an older copy of an installed mod is offered as an update, with nothing to switch.
  const muFile = path.join(prof, 'chrome', 'JS', 'minimalURL.uc.js');
  const muFresh = fs.readFileSync(muFile, 'utf8');
  fs.writeFileSync(muFile, muFresh + '\n// older version\n');
  await js(`setTimeout(() => location.reload(), 0); return true`);
  await sleep(1000);
  await waitFor(`document.querySelectorAll('.card').length > 0 && !document.querySelector('#bar').hidden`, 'update offered');
  const upd = await js(`return ({ text: document.querySelector('#bar-text').textContent, discard: document.querySelector('#discard').hidden,
    banner: [...document.querySelectorAll('#banners .banner')].map(b => b.textContent).find(t => t.startsWith('Updates are ready')) || '' })`);
  check('update: bar says "1 to update", banner names the mod, nothing to undo',
    upd.text === '1 to update' && upd.discard && upd.banner.includes('Minimal URL'), JSON.stringify(upd));
  await clickWhere(`return document.querySelector('#apply')`, 'apply-update');
  await waitFor(`document.querySelector('#result').open`, 'result dialog update');
  check('update: Apply restores the current file and the bar goes away',
    fs.readFileSync(muFile, 'utf8') === muFresh && await js(`document.querySelector('#bar').hidden`));
  await clickWhere(`return document.querySelector('#result [data-close]')`, 'close-result-update');

  // Conflict: DevTools Refined, then Halo DevTools (accept the question).
  await js(`window.confirm = () => (window.__asked = true); return true;`);
  await clickWhere(`return document.querySelector('[data-tab=css]')`, 'tab-css2');
  await clickWhere(`${cardOf('DevTools Refined')}?.querySelector('.switch')`, 'dr-switch');
  await clickWhere(`return document.querySelector('[data-tab=kit]')`, 'tab-kit');
  await clickWhere(`${cardOf('Halo DevTools')}?.querySelector('.switch')`, 'halo-switch');
  const conflict = await js(`return ({ asked: !!window.__asked, halo: (() => { ${cardOf('Halo DevTools')} })().querySelector('input').checked })`);
  check('conflict: asks, then swaps DevTools Refined for Halo', conflict.asked && conflict.halo, JSON.stringify(conflict));
  await shot('4-kits');
  await clickWhere(`return document.querySelector('#discard')`, 'discard');

  // Remove all.
  await clickWhere(`return document.querySelector('#remove-all')`, 'remove-all');
  await waitFor(`document.querySelector('#result').open`, 'result dialog 3');
  check('Remove all: "Firefox is back to normal"', (await js(`document.querySelector('#result-title').textContent`)) === 'Firefox is back to normal');
  check('profile: your own userChrome.css is back as it was', read('chrome/userChrome.css') === '/* mine */\n#nav-bar { color: red; }\n', read('chrome/userChrome.css'));
  check('profile: nothing of ours left', !fs.existsSync(path.join(prof, 'chrome', 'JS', 'minimalURL.uc.js')) && !fs.existsSync(path.join(prof, 'chrome', 'firefox-mods')) && !fs.existsSync(path.join(prof, 'user.js')));
} catch (e) {
  check('no unexpected error', false, e.stack || e);
} finally {
  await post('/api/quit', {}).catch(() => {});
  srv.stdin.end();
  await sleep(3000);
  srv.kill();
  py.kill();
  for (const d of [prof, home]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}
