#!/usr/bin/env node
// End-to-end test of the installer page in a real browser (incognifox: hidden on a Windows desktop,
// headless without one). Isolated: a throwaway data folder and profile, and the Firefox given by
// --firefox (default: the private copy the kit tests use). Never touches a real profile.
//
// The mods on the page are made up (below), so every kind of mod, style and setting is there to test.
//
//   node tools/installer/test-page.mjs [--firefox=<folder>] [--shots=<folder>]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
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

// --- a small collection of mods, next to a copy of the installer and the loader
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-page-repo-'));
const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true }); fs.writeFileSync(path.join(repo, file), text); };
for (const dir of ['tools/installer', 'loader', 'mods/kits/devtools-skins']) fs.cpSync(path.join(REPO, dir), path.join(repo, dir), { recursive: true, filter: (f) => !/[\\/](\.test|test|docs|__pycache__)$/.test(f) });
const mod = (folder, name, { type = 'uc.js', category, rows = [], text = '', settings = [], files }) => {
  put(`mods/${folder}/README.md`, [`# ${name}`, '', `What ${name} does.`, '', '| | |', '|---|---|', `| **Type** | ${type} |`, `| **Category** | ${category} |`, '| **Tested on** | Nothing, it is made up |', ...rows, '', text, '',
    ...(settings.length ? ['## Options', '', '| Setting | Key | Type | Default | Meaning |', '|---|---|---|---|---|', ...settings] : [])].join('\n'));
  for (const [file, content] of Object.entries(files)) put(`mods/${folder}/${file}`, content);
};
mod('css/tab-width', 'Tab Width', { type: 'CSS (`userChrome.css`)', category: 'Tabs', text: 'Pick **one** file: `tab_maxwidth.css` or `tabs_take_full_bar_width.css`.',
  settings: ['| Maximum width | `--uc-tab-width-max` | number 80 to 2000 px | `250` | Widest |'],
  files: { 'tab_maxwidth.css': ':root { --w: var(--uc-tab-width-max, 250px); }', 'tabs_take_full_bar_width.css': ':root { --w: 100vw; }' } });
mod('css/devtools-refined', 'DevTools Refined', { type: 'CSS (`userContent.css`)', category: 'Tools', rows: ['| **Conflicts** | [Halo DevTools](../../kits/devtools-skins/README.md): same parts |'], files: { 'dt.css': '/* */' } });
mod('js/smooth-download-progress', 'Smooth Download Progress', { category: 'Bars and panels', settings: ['| Ring width | `uc.smooth-download-progress.ring-width` | number 1 to 20 | `6` | Thickness |'],
  files: { 'smoothDownloadProgress.uc.js': '// uc.smooth-download-progress.ring-width\n' } });
mod('js/minimal-url', 'Minimal URL', { category: 'Bars and panels', files: { 'minimalURL.uc.js': '// minimal' } });
mod('js/context-menu-slide-down', 'Animate Context Menus', { category: 'Look', files: { 'menus.uc.js': '// menus' } });
mod('js/page-transitions', 'Page Transitions', { category: 'Pages and media', files: { 'pages.uc.js': '// pages' } });
for (let i = 1; i <= 6; i++) mod(`js/filler-${i}`, `Filler ${i}`, { category: 'Tabs', files: { [`filler${i}.uc.js`]: '// filler' } });
// These ids belong to Misc Mods now; here they are mods of their own.
const installer = path.join(repo, 'tools/installer/firefox_mods.py');
fs.writeFileSync(installer, fs.readFileSync(installer, 'utf8').replace(/^MOVED = dict\.fromkeys\([\s\S]*?"misc-mods"\)$/m, 'MOVED = {}'));

// --- the installer page server
const py = spawn(process.platform === 'win32' ? 'python' : 'python3', [installer, 'ui', '--no-browser'],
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
const row = (name) => `[...document.querySelectorAll('.item')].find(r => r.querySelector('b').textContent === ${JSON.stringify(name)})`;
const tab = (name) => clickWhere(`return [...document.querySelectorAll('#nav button')].find(b => b.children[1].textContent === ${JSON.stringify(name)})`, 'tab ' + name);
const tick = (name) => clickWhere(`return ${row(name)}?.querySelector('.check')`, 'tick ' + name);
const openMod = async (name) => {
  await clickWhere(`return ${row(name)}?.querySelector('.pick')`, 'open ' + name);
  await waitFor(`document.querySelector('#pane h2')?.textContent === ${JSON.stringify(name)} && !!document.querySelector('#pane .md')`, name + ' details');
};
const button = (sel, label = sel) => clickWhere(`return document.querySelector(${JSON.stringify(sel)})`, label);
const foot = () => js(`({ text: document.querySelector('#foot-text').textContent, apply: document.querySelector('#apply').textContent, off: document.querySelector('#apply').disabled, undo: !document.querySelector('#undo').hidden })`);
const tag = (name) => js(`${row(name)}?.querySelector('.tag').textContent`);
const notice = () => js(`document.querySelector('#notice').textContent`);
const result = async (what) => {
  await waitFor(`!!document.querySelector('.result') && document.querySelector('#foot').dataset.busy === 'false'`, 'result: ' + what);
  return js(`({ title: document.querySelector('.result h2').textContent, failed: document.querySelector('.result').classList.contains('failed'), text: document.querySelector('.result').textContent })`);
};
const applyNow = async (what) => { await button('#apply', 'apply ' + what); return result(what); };
const gotIt = () => clickWhere(`return document.querySelector('.result .actions .btn:last-child')`, 'got it');
const reloadPage = async () => {
  await js(`setTimeout(() => location.reload(), 0); return true`);
  await sleep(1000);
  await waitFor(`document.querySelectorAll('.item').length > 0 && !document.querySelector('.item .check')?.hidden && document.querySelector('#foot-text').textContent !== 'Loading…'`, 'page after reload');
};
/** Type into a field the way a person does, then leave the focus there. */
const fill = async (sel, text) => {
  await js(`const f = document.querySelector(${JSON.stringify(sel)}); f.focus(); f.select(); return true`);
  await tool('type', { selector: sel, text, clear: true });
};
const shot = async (name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await sleep(1300); // animations
  const file = await tool('screenshot', { target: 'page' });
  fs.copyFileSync(file, path.join(SHOTS, name + '.png'));
};
const read = (rel) => { try { return fs.readFileSync(path.join(prof, rel), 'utf8'); } catch { return null; } };
const MINE = '/* mine */\n#nav-bar { color: red; }\n';

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  await tool('navigate', { url: pageUrl });
  await waitFor(`document.querySelectorAll('.item').length > 0 && !document.querySelector('.item .check').hidden`, 'the list');
  const top = await js(`({ fx: document.querySelector('#install-name').textContent, prof: document.querySelector('#profile-name').textContent, info: document.querySelector('#profile-info').textContent, hash: location.hash })`);
  check('page shows the Firefox and the profile', /^Firefox.* \d/.test(top.fx) && top.prof.startsWith('fm-page-profile-'), JSON.stringify(top));
  check('fresh profile: no mods, nothing to apply, the key is out of the address', top.info === 'No mods yet' && (await foot()).off && top.hash === '', JSON.stringify(top));

  // CSS: Tab Width, with the other style, then a setting of the first style.
  await tab('Tabs');
  await tick('Tab Width');
  await sleep(400);
  const colours = await js(`const c = ${row('Tab Width')}.querySelector('.check'); return [getComputedStyle(c.querySelector('svg')).color, getComputedStyle(c, '::before').backgroundColor]`);
  check('the tick stands out from its box', colours[0] !== colours[1], colours.join(' on '));
  await openMod('Tab Width');
  const before = await js(`const s = document.querySelector('#pane .facts select'); window.__pane = document.querySelector('#pane .enter');
    s.value = [...s.options].find(o => /full/i.test(o.textContent)).value; s.dispatchEvent(new Event('change'));
    return ({ hidden: document.querySelector('.settings').hidden, same: window.__pane === document.querySelector('#pane .enter') })`);
  check('a setting the chosen style doesn\'t use is hidden', before.hidden && before.same, JSON.stringify(before));
  check('footer counts the change', (await foot()).apply === 'Apply 1 change', JSON.stringify(await foot()));
  await shot('1-details');
  let res = await applyNow('css');
  check('Apply: "Your mods are in"', res.title === 'Your mods are in', JSON.stringify(res));
  const uc = read('chrome/userChrome.css') || '';
  check('profile: userChrome.css imports the chosen style, above your own rules',
    /firefox-mods\/tab-width\/tabs_take_full_bar_width\.css/.test(uc) && uc.trimEnd().endsWith('#nav-bar { color: red; }'), uc.split('\n').slice(0, 3).join(' | '));
  check('profile: stylesheets pref in user.js', /legacyUserProfileCustomizations\.stylesheets", true/.test(read('user.js') || ''));
  await shot('2-result');
  await gotIt();

  // Script mod with settings. Apply must be ready while the field still has the focus.
  await tab('Bars and panels');
  await tick('Smooth Download Progress');
  await openMod('Smooth Download Progress');
  const width = '#set-uc-smooth-download-progress-ring-width';
  await fill(width, '99');
  await js(`document.querySelector(${JSON.stringify(width)}).blur(); return true`);
  const refused = await js(`({ v: document.querySelector(${JSON.stringify(width)}).value, err: document.querySelector('.setting .error:not(:empty)')?.textContent })`);
  check('a value out of range is refused and put back', refused.v === '6' && /from 1 to 20/.test(refused.err), JSON.stringify(refused));
  await fill(width, '9');
  await shot('3-settings');
  res = await applyNow('script and setting');
  check('Apply with a script mod, straight from the field', res.title === 'Your mods are in', JSON.stringify(res));
  check('profile: the setting is in user.js, the script and the loader are in place',
    /user_pref\("uc\.smooth-download-progress\.ring-width", 9\);/.test(read('user.js') || '') && fs.existsSync(path.join(prof, 'chrome/JS/smoothDownloadProgress.uc.js')) && fs.existsSync(path.join(prof, 'chrome/fmk/boot.sys.mjs')), read('user.js'));
  await gotIt();
  await reloadPage();
  await tab('Switched on');
  await openMod('Smooth Download Progress');
  check('the setting is remembered, and there is nothing to apply', (await js(`document.querySelector(${JSON.stringify(width)}).value`)) === '9' && (await foot()).off);
  await js(`[...document.querySelectorAll('.setting')].find(r => r.querySelector('input').id === ${JSON.stringify(width.slice(1))}).querySelector('button').click(); return true`);
  check('Default is a change of its own', (await foot()).apply === 'Apply 1 change' && await tag('Smooth Download Progress') === 'Settings changed');
  await button('#review');
  await waitFor(`!!document.querySelector('.also')`, 'review');
  const also = await js(`document.querySelector('.also').textContent`);
  check('review names the setting, from and to', /Ring width/.test(also) && /9.*→.*6/.test(also), also);
  await button('#undo');
  check('undo: nothing to apply', (await foot()).off);

  // Update: an older copy, on record as installed by us. An edit of the user's is something else.
  const script = path.join(prof, 'chrome/JS/smoothDownloadProgress.uc.js'), fresh = fs.readFileSync(script, 'utf8');
  const stateFile = path.join(prof, 'chrome/firefox-mods/installed.json'), installed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const old = fresh + '\n// older version\n';
  fs.writeFileSync(script, old);
  await reloadPage();
  await tab('Switched on');
  check('an edited mod is marked, not offered as an update', (await tag('Smooth Download Progress')) === 'Edited by you' && (await foot()).off, JSON.stringify(await foot()));
  installed.hashes['JS/smoothDownloadProgress.uc.js'] = createHash('sha256').update(old).digest('hex');
  fs.writeFileSync(stateFile, JSON.stringify(installed));
  await reloadPage();
  const upd = { ...(await foot()), notice: await notice() };
  check('update: the notice names the mod, and there is nothing to undo', /Smooth Download Progress has a new version/.test(upd.notice) && upd.apply === 'Apply 1 change' && !upd.undo, JSON.stringify(upd));
  await shot('4-update');
  await applyNow('update');
  check('update: Apply restores the current file', fs.readFileSync(script, 'utf8') === fresh && !fs.existsSync(path.join(prof, 'chrome/firefox-mods-backup')));
  await gotIt();

  // Conflict: no question, the footer says it, Undo reverses it.
  await tab('Tools');
  await tick('DevTools Refined');
  await tab('Kits');
  await tick('Halo DevTools');
  let f = await foot();
  check('conflict: swaps, and says so', /DevTools Refined switched off/.test(f.text) && f.apply === 'Apply 1 change', JSON.stringify(f));
  await button('#review');
  await waitFor(`document.querySelectorAll('.flow').length === 3`, 'review rows');
  await shot('5-review');
  await button('#review', 'close review');
  await button('#undo');
  check('undo', (await foot()).off && /Put back/.test((await foot()).text));

  // Keyboard: switching with Space keeps the focus, the rows and the scroll position.
  await tab('All mods');
  const kept = await js(`const i = document.querySelectorAll('.item input')[9]; i.focus(); const list = document.querySelector('#items'); window.__row = i; window.__top = list.scrollTop; return i.getAttribute('aria-label')`);
  await tool('press_key', { key: 'Space' });
  const focus = await js(`({ same: document.activeElement === window.__row, on: window.__row.checked, top: document.querySelector('#items').scrollTop === window.__top })`);
  check('keyboard: Space switches and the focus stays', focus.same && focus.on && focus.top, kept + JSON.stringify(focus));
  await button('#undo');

  // A refused permission prompt, or any failure, keeps the choices.
  await tab('Look');
  await tick('Animate Context Menus');
  await js(`const real = window.fetch; window.fetch = (u, o) => { if (u !== '/api/apply') return real(u, o); window.fetch = real;
    return Promise.resolve(new Response(JSON.stringify({ error: 'Admin permission was refused.' }), { status: 400 })); }; return true`);
  res = await applyNow('refused');
  f = await foot();
  check('failure: says why, keeps the choices, offers another try', res.failed && /refused/.test(res.text) && f.apply === 'Apply 1 change', JSON.stringify([res, f]));
  await shot('6-failed');
  await gotIt();
  await button('#undo');

  // Installed by hand: shown as on; switching it off moves the file to the backup folder.
  fs.writeFileSync(path.join(prof, 'chrome/JS/minimalURL.uc.js'), '// by hand');
  await reloadPage();
  check('by hand: the notice names it', /Minimal URL was installed by hand/.test(await notice()), await notice());
  await tab('Bars and panels');
  await tick('Minimal URL');
  await applyNow('drop');
  const backups = fs.readdirSync(path.join(prof, 'chrome/firefox-mods-backup'), { recursive: true }).map(String);
  check('by hand: off means gone, with a copy kept', !fs.existsSync(path.join(prof, 'chrome/JS/minimalURL.uc.js')) && backups.some((b) => b.endsWith('minimalURL.uc.js')), backups.join(', '));
  await gotIt();
  fs.rmSync(path.join(prof, 'chrome/firefox-mods-backup'), { recursive: true });

  // Search covers options and setting names.
  await fill('#search', 'ring width');
  check('search finds a mod by its setting', (await js(`[...document.querySelectorAll('.item b')].map(b => b.textContent).join()`)) === 'Smooth Download Progress');
  await fill('#search', 'update');
  check('search covers options', await js(`!!${row('After a Firefox update')}`));
  await shot('7-search');

  // Two quick switches of profile: the slow first answer must not land under the second profile.
  const other = path.join(home, 'other.default');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'prefs.js'), '// prefs\n');
  await post('/api/profiles', { path: other });
  await reloadPage();
  await js(`const real = window.fetch; window.fetch = async (u, o) => { const r = real(u, o); if (String(u).startsWith('/api/profile?') && u.includes('fm-page-profile')) await new Promise(ok => setTimeout(ok, 1500)); return r; }; return true`);
  const pickProfile = async (start) => {
    await button('#profile-menu .picker', 'profiles');
    await clickWhere(`return [...document.querySelectorAll('#profile-list .opt')].find(o => o.querySelector('b').textContent.startsWith(${JSON.stringify(start)}))?.querySelector('button')`, 'profile ' + start);
  };
  await pickProfile('other');
  await waitFor(`document.querySelector('#profile-info').textContent === 'No mods yet'`, 'the other profile');
  await pickProfile('fm-page-profile');
  await pickProfile('other');
  await sleep(2200);
  const late = await js(`({ name: document.querySelector('#profile-name').textContent, info: document.querySelector('#profile-info').textContent })`);
  check('a late answer for another profile is dropped', late.name === 'other.default' && late.info === 'No mods yet', JSON.stringify(late));
  await button('#profile-menu .picker', 'profiles');
  await shot('8-profiles');
  await clickWhere(`return [...document.querySelectorAll('#profile-list .opt')].find(o => o.querySelector('b').textContent === 'other.default').querySelector('.x')`, 'forget');
  await waitFor(`document.querySelector('#profile-name').textContent.startsWith('fm-page-profile')`, 'back on the first profile');
  check('forget: the folder leaves the list and stays on disk', fs.existsSync(path.join(other, 'prefs.js')));
  await waitFor(`document.querySelector('#foot-text').textContent !== 'Loading…'`, 'profile loaded');

  // Remove all asks first.
  await tab('Options');
  await clickWhere(`return ${row('Remove all mods')}.querySelector('.pick')`, 'remove option');
  await clickWhere(`return document.querySelector('#pane .btn.danger')`, 'remove');
  await waitFor(`document.querySelector('#ask').open`, 'question');
  await shot('9-question');
  await button('#ask-yes');
  res = await result('removed');
  check('Remove all: "This profile is back to normal"', res.title === 'This profile is back to normal', JSON.stringify(res));
  check('profile: your own userChrome.css is back as it was', read('chrome/userChrome.css') === MINE, read('chrome/userChrome.css'));
  check('profile: nothing of ours left', !fs.existsSync(script) && !fs.existsSync(path.join(prof, 'chrome', 'firefox-mods')) && !fs.existsSync(path.join(prof, 'user.js')), read('user.js'));
  await gotIt();

  // Light, and a narrow window, where the list and the details take turns.
  if (SHOTS) {
    const scheme = (n) => tool('eval_chrome', { code: `Services.prefs.setIntPref('layout.css.prefers-color-scheme.content-override', ${n}); return true` });
    await tab('Pages and media');
    await openMod('Page Transitions');
    await scheme(1);
    await shot('10-light');
    await scheme(0);
    await shot('11-dark');
    await tool('eval_chrome', { code: 'window.resizeTo(520, 900); return true' });
    await sleep(600);
    await shot('12-narrow-details');
    await button('#back');
    await shot('13-narrow-list');
  }
  check('no errors on the page', (await js(`document.querySelectorAll('.error:not(:empty)').length`)) === 0);

  // Close this page: no warning afterwards, the server stops.
  await tab('Tabs');
  await tick('Tab Width');
  await button('#quit');
  await waitFor(`document.querySelector('#ask').open`, 'question before closing');
  await button('#ask-yes', 'close anyway');
  await waitFor(`!!document.querySelector('.full')`, 'closed');
  check('after closing, leaving the page asks nothing', await js(`const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return !e.defaultPrevented`));
} catch (e) {
  check('no unexpected error', false, e.stack || e);
} finally {
  await post('/api/quit', {}).catch(() => {});
  srv.stdin.end();
  await sleep(3000);
  srv.kill();
  py.kill();
  for (const d of [prof, home, repo]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}
