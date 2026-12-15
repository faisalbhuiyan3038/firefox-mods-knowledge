#!/usr/bin/env node
// Do the mods' settings do what their READMEs say? Applies the mods with changed settings to a
// throwaway profile, starts the private test Firefox with it and measures; then puts the defaults
// back in the same profile (Firefox remembers old prefs, so that's a case of its own) and measures again.
//
//   node tools/installer/test-settings.mjs [--firefox=<folder>]     (default: the private copy the kit tests use)
//
// Writes the loader's hook into that Firefox folder and takes it out again: never give it your everyday Firefox.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marionette } from '../../mods/kits/vivaldifox/test/lib/marionette.mjs';
import { launchFirefox, defaultMode, waitGone, killTree } from '../incognifox/launch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const FX = path.resolve(arg('firefox') || path.join(REPO, 'mods', 'kits', 'vivaldifox', '.test', 'fx-stable'));
const BIN = path.join(FX, process.platform === 'win32' ? 'firefox.exe' : 'firefox');
const PORT = 2836;
let failed = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  [${JSON.stringify(got)}${ok ? '' : ', expected ' + JSON.stringify(want)}]`); };

// [key, changed value, default]
const SETTINGS = [
  ['--uc-compact-tabs-height', 37, 29], ['--uc-tab-width-max', 400, 250],
  ['--uc-devtools-refined-font', 'Fira Code', 'JetBrains Mono'], ['--uc-devtools-refined-duration-fast', 50, 200], ['--uc-devtools-refined-duration-normal', 70, 300],
  ['--uc-devtools-refined-space-xs', 1, 3], ['--uc-devtools-refined-space-sm', 2, 6], ['--uc-devtools-refined-radius-sm', 9, 4], ['--uc-devtools-refined-radius-md', 11, 6],
  ['uc.firefox-lock.max-tries', 2, 5], ['uc.firefox-lock.lockout-seconds', 7, 30],
  ['uc.scroll-in-browser-margins.left', 30, 4], ['uc.scroll-in-browser-margins.right', 31, 4], ['uc.scroll-in-browser-margins.bottom', 32, 4], ['uc.scroll-in-browser-margins.top', 33, 1],
  ['uc.smooth-download-progress.ring-radius', 10, 12], ['uc.smooth-download-progress.ring-width', 16, 6], ['uc.smooth-download-progress.inner-radius', 6, 2],
  ['uc.smooth-download-progress.scale', 80, 100], ['uc.smooth-download-progress.offset-x', -3, 0], ['uc.smooth-download-progress.offset-y', 4, 0],
  ['uc.status-panel-under-cursor.offset', 25, 0], ['uc.page-transitions.style', 'connected', 'entrance'], ['uc.tab-switch-transition.style', 'connected', 'slide'],
];
const declared = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c',
  'import sys, json; sys.path.insert(0, sys.argv[1]); import catalog; print(json.dumps({k: s.default for k, s in catalog.Catalog().settings().items()}))', HERE], { encoding: 'utf8' }));
check('every setting in the collection is tested here, with its default', Object.fromEntries(SETTINGS.map(([k, , d]) => [k, d]).sort()), Object.fromEntries(Object.entries(declared).sort()));

const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-settings-'));
fs.writeFileSync(path.join(prof, 'prefs.js'), '// prefs\n');
const MODS = 'compact-tabs,tab-width:tab_maxwidth.css,devtools-refined,firefox-lock,scroll-in-browser-margins,smooth-download-progress,status-panel-under-cursor,page-transitions,tab-switch-transition';
const tool = (...args) => execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-B', path.join(HERE, 'firefox_mods.py'), ...args, '--profile', prof, '--firefox', FX],
  { encoding: 'utf8', env: { ...process.env, FIREFOX_MODS_ISOLATED: '1' } });

const MEASURE = `
const w = Services.wm.getMostRecentWindow('navigator:browser'), d = w.document, root = w.getComputedStyle(d.documentElement);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await sleep(100); } throw new Error('timeout: ' + what); };
const out = {};
// The lock first: it blocks everything else. Wrong passwords until it locks out.
const input = await until(() => d.getElementById('ff-lock-input'), 'lock');
const say = () => d.getElementById('ff-lock-msg').textContent;
out.tries = 0;
while (!/wait/.test(say()) && out.tries < 10) { input.value = 'nope'; d.getElementById('ff-lock-btn').click(); out.tries++; const was = say(); await sleep(300); }
out.lockout = say().match(/(\\d+)s/)[1];
new w.BroadcastChannel('firefox_lock_ram_sync').postMessage({ type: 'UNLOCK_ALL' });
await until(() => !d.getElementById('ff-lock-overlay'), 'unlock');
out.tabHeight = root.getPropertyValue('--tab-min-height').trim();
const g = w.gBrowser;
out.tabWidth = w.getComputedStyle(g.selectedTab).maxWidth;
// Strips around the page: how far out does the wheel still work?
const r = g.selectedBrowser.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
const works = (x, y) => { const e = new w.WheelEvent('wheel', { clientX: x, clientY: y, deltaY: 1, bubbles: true, cancelable: true }); d.documentElement.dispatchEvent(e); return e.defaultPrevented; };
const reach = at => { let n = 0; while (n < 60 && works(...at(n + 1))) n++; return n; };
// From the first whole pixel outside: pointer positions are whole, the page's edges aren't at 125% or 150% display scale.
out.strips = [reach(n => [Math.ceil(r.left) - n, my]), reach(n => [Math.floor(r.right) + n, my]), reach(n => [mx, Math.floor(r.bottom) + n]), reach(n => [mx, Math.ceil(r.top) - n])];
// The ring: is there ink at these distances from the centre (in the canvas' own units)?
const c = await until(() => d.getElementById('download-progress-canvas'), 'ring');
const px = c.getContext('2d').getImageData(0, 0, 40, 40).data;
out.ink = [4, 7, 12, 17, 19].map(n => px[(20 * 40 + 20 + n) * 4 + 3] > 0);
out.ring = [c.style.transform, c.style.left, c.style.top];
// The status panel sits above the pointer by the offset.
const panel = d.getElementById('statuspanel');
panel.hidden = false;
d.dispatchEvent(new w.MouseEvent('mousemove', { clientX: 500, clientY: 400, bubbles: true }));
await sleep(300);
out.panel = Math.round(400 - panel.getBoundingClientRect().height - parseFloat(panel.style.top));
panel.hidden = true;
out.styles = ['uc.page-transitions.style', 'uc.tab-switch-transition.style'].map(p => Services.prefs.getStringPref(p));
// DevTools, and a web page, which must not see any of it.
const { require } = ChromeUtils.importESModule('resource://devtools/shared/loader/Loader.sys.mjs');
const { gDevTools } = require('devtools/client/framework/devtools');
const box = await gDevTools.showToolboxForTab(g.selectedTab, { toolId: 'webconsole' });
await sleep(800);
const dt = box.win.getComputedStyle(box.win.document.documentElement), v = n => dt.getPropertyValue(n).trim();
out.devtools = [v('--theme-monospace-font-family').split(',')[0].replace(/["']/g, ''), v('--theme-duration-fast'), v('--theme-duration-normal'), v('--theme-space-xs'), v('--theme-space-sm'), v('--theme-radius-sm'), v('--theme-radius-md')];
await box.destroy();
const page = g.addTab('SITE', { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
g.selectedTab = page;
await until(() => page.linkedBrowser.contentTitle === 'ready', 'web page');
out.page = await new Promise(done => { const mm = page.linkedBrowser.messageManager; mm.addMessageListener('fm:css', m => done(m.data));
  mm.loadFrameScript('data:,' + encodeURIComponent("sendAsyncMessage('fm:css', content.document.body.dataset.seen)"), false); });
return out;`;
// A web page that looks for a value on itself, and in the empty frames any site can make.
const site = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><body><iframe id=a></iframe><iframe id=b srcdoc="<p>x"></iframe><script>onload = () => {
    const see = d => d.defaultView.getComputedStyle(d.documentElement).getPropertyValue('--uc-devtools-refined-font');
    document.body.dataset.seen = [document, a.contentDocument, b.contentDocument].map(see).join('');
    document.title = 'ready'; };</script>`);
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));

async function measure() {
  const userJs = path.join(prof, 'user.js'), mine = fs.readFileSync(userJs, 'utf8');
  fs.writeFileSync(userJs, mine + '\n' + Object.entries({
    'marionette.port': PORT, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'termsofuse.bypassNotification': true,
    'browser.preonboarding.enabled': false, 'app.update.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false, 'browser.download.autohideButton': false,
    'browser.startup.homepage_override.mstone': 'ignore', 'browser.sessionstore.resume_from_crash': false, 'uc.firefox-lock.password-hash': 'salt$nothing',
  }).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n');
  const { pid } = await launchFirefox({ binary: BIN, mode: process.env.FX_MODE || defaultMode(),
    args: ['--wait-for-browser', '-profile', prof, '-no-remote', '-marionette', 'about:blank'], env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });
  const m = await Marionette.connect(PORT);
  try {
    await m.newSession();
    await m.setContext('chrome');
    const res = await m.exec(`const resolve = arguments[arguments.length - 1]; (async () => { ${MEASURE.replace('SITE', `http://127.0.0.1:${site.address().port}/`)} })().then(v => resolve({ v }), e => resolve({ err: String(e) + '\\n' + e.stack }));`, [], { async: true, timeout: 90000 });
    if (res.err) throw new Error(res.err);
    return res.v;
  } finally {
    await m.send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
    m.close();
    if (!await waitGone(pid, 15000)) killTree(pid);
    fs.writeFileSync(userJs, mine);
  }
}

try {
  tool('apply', '--select', MODS, ...SETTINGS.flatMap(([k, v]) => ['--set', `${k.replace(/^--/, '')}=${v}`]));
  tool('apply', '--select', MODS); // again, as an update would: the values must stay
  const a = await measure();
  check('compact-tabs: height', a.tabHeight, '37px');
  check('tab-width: maximum', a.tabWidth, '400px');
  check('devtools-refined: all seven', a.devtools, ['Fira Code', '50ms', '70ms', '1px', '2px', '9px', '11px']);
  check('web pages can\'t read the values', a.page, '');
  check('firefox-lock: tries and lockout', [a.tries, a.lockout], [2, '7']);
  check('scroll-in-browser-margins: left, right, bottom, top', a.strips, [30, 31, 32, 33]);
  check('smooth-download-progress: radius, width and hole', a.ink, [false, true, true, true, false]);
  check('smooth-download-progress: scale and offsets', a.ring, ['scale(0.8)', '-3px', '4px']);
  check('status-panel-under-cursor: distance', a.panel, 25);
  check('transitions: styles', a.styles, ['connected', 'connected']);

  tool('apply', '--select', MODS, ...SETTINGS.flatMap(([k, , d]) => ['--set', `${k.replace(/^--/, '')}=${d}`]));
  const b = await measure();
  check('back to the defaults, in the same profile', { ...b }, { tries: 5, lockout: '30', tabHeight: '29px', tabWidth: '250px', strips: [4, 4, 4, 1],
    ink: [false, false, true, false, false], ring: ['scale(1)', '0px', '0px'], panel: 0, styles: ['entrance', 'slide'],
    devtools: ['JetBrains Mono', '200ms', '300ms', '3px', '6px', '4px', '6px'], page: '' });
} catch (e) {
  failed++;
  console.log('FAIL no unexpected error  ' + (e.stack || e));
} finally {
  tool('remove');
  fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
