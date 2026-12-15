#!/usr/bin/env node
// Screenshots for the installer's mod cards, taken in the private test Firefox (a fresh profile per mod).
//
//   node dev/screenshots/capture.mjs [id,id,...]            -> dev/screenshots/out/<id>.png
//   node dev/screenshots/capture.mjs [id,id,...] --install  -> also copies them to mods/<kind>/<id>/screenshot.png
//
// 1280x720 (16:9). Scenes that compare two pictures also give <id>-before.png and <id>-after.png,
// for the installer page's slider. See README.md next to this file.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Marionette } from '../../mods/kits/vivaldifox/test/lib/marionette.mjs';
import { launchFirefox, defaultMode, waitGone, killTree } from '../../tools/incognifox/launch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const FX = process.env.FX_DIR || path.join(REPO, 'mods', 'kits', 'vivaldifox', '.test', 'fx-stable');
const BIN = path.join(FX, process.platform === 'win32' ? 'firefox.exe' : 'firefox');
const OUT = path.join(HERE, 'out');
const PORT = 2834;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
fs.mkdirSync(OUT, { recursive: true });

// The mods, from the installer's own catalog.
const py = process.platform === 'win32' ? 'python' : 'python3';
const catalog = JSON.parse(execFileSync(py, ['-c', 'import sys, json; sys.path.insert(0, sys.argv[1]); import catalog; ' +
  'print(json.dumps({m.id: {"name": m.name, "kind": m.kind, "folder": str(m.folder), "files": m.css_files() if m.kind == "css" else m.scripts, "variants": m.variants} for m in catalog.Catalog().mods.values()}))',
  path.join(REPO, 'tools', 'installer')], { encoding: 'utf8' }));
const fileUrl = (id, f) => pathToFileURL(path.join(catalog[id].folder, f)).href;

// ---------------------------------------------------------------- local pages (no network, no personal data)
const icon = (c) => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' rx='4' fill='${c}'/></svg>`)}">`;
const SITES = {
  notes: ['Field notes', '#3b82f6'], recipes: ['Weeknight recipes', '#ef4444'], trails: ['Trail maps', '#10b981'],
  garden: ['Garden journal', '#f59e0b'], sky: ['Night sky guide', '#8b5cf6'], tide: ['Tide tables', '#06b6d4'],
  books: ['Reading list', '#ec4899'], photos: ['Photo walk', '#84cc16'],
};
const page = (key) => {
  const [title, c] = SITES[key] || ['Page', '#64748b'];
  return `<!doctype html><meta charset=utf-8><title>${title}</title>${icon(c)}<body style="margin:0;font:18px system-ui;background:#f7f7f8;color:#1d1d1f">
<header style="background:${c};color:#fff;padding:56px 72px"><h1 style="margin:0;font-size:44px">${title}</h1><p style="margin:10px 0 0;opacity:.9">A quiet page for screenshots.</p></header>
<main style="padding:40px 72px;line-height:1.7;max-width:760px"><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante venenatis dapibus.</p>
<p><a id="l1" href="/p/${key}/one" style="color:${c};font-weight:600">Read the first chapter</a> · <a id="l2" href="/p/${key}/two" style="color:${c};font-weight:600">Open the gallery</a></p>
<p>Donec ullamcorper nulla non metus auctor fringilla. Vestibulum id ligula porta felis euismod semper.</p></main>`;
};
const server = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  if (q.url.startsWith('/console')) return r.end(page('sky') + `<script>console.log("Hello from the console"); console.warn("Deprecated API in use");
    console.error("Failed to load resource: the server responded with a status of 404"); console.info({ user: "demo", items: 3 });</script>`);
  if (q.url.startsWith('/slow')) { r.write(`<!doctype html><title>Loading report</title>${icon('#64748b')}<body>`); setTimeout(() => r.end(), 120000); return; }
  const key = (q.url.match(/^\/p\/(\w+)/) || [])[1];
  r.end(page(key));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const LOCAL = `http://127.0.0.1:${server.address().port}`;
const P = (key, sub = '') => `${LOCAL}/p/${key}${sub}`;

// ---------------------------------------------------------------- the browser
let m, pid, prof;
// Kits only start through the loader at launch: `install` puts them in with the installer itself
// (into the throwaway profile and the private Firefox copy), `prefs` switches them on.
async function start({ install = [], prefs = {} } = {}) {
  prof = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-shot-'));
  fs.writeFileSync(path.join(prof, 'prefs.js'), '// prefs\n');
  if (install.length) {
    execFileSync(py, [path.join(REPO, 'tools', 'installer', 'firefox_mods.py'), 'apply', '--profile', prof, '--firefox', FX, '--select', install.join(',')], { stdio: 'ignore' });
  }
  fs.appendFileSync(path.join(prof, 'user.js'), '\n' + Object.entries({ ...prefs,
  }).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n');
  fs.appendFileSync(path.join(prof, 'user.js'), Object.entries({
    'marionette.port': PORT, 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false,
    'termsofuse.bypassNotification': true, 'browser.preonboarding.enabled': false, 'app.update.enabled': false,
    'datareporting.policy.dataSubmissionEnabled': false, 'browser.startup.homepage_override.mstone': 'ignore',
    'ui.systemUsesDarkTheme': 1, 'devtools.theme': 'dark', 'browser.download.autohideButton': false,
    'browser.tabs.warnOnClose': false, 'browser.sessionstore.resume_from_crash': false, 'sidebar.revamp': false,
    'toolkit.legacyUserProfileCustomizations.stylesheets': true, 'ui.prefersReducedMotion': 0,
  }).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  ({ pid } = await launchFirefox({ binary: BIN, mode: process.env.FX_MODE || defaultMode(),
    args: ['--wait-for-browser', '-profile', prof, '-no-remote', '-marionette', '--window-size=1440,900', 'about:blank'],
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } }));
  m = await Marionette.connect(PORT);
  await m.newSession();
  await m.setContext('chrome');
  await sleep(1500);
  // Hide the remote-control stripes and robot in the address bar (shown because Marionette drives the browser;
  // pages never see them), so the pictures look like everyday Firefox.
  await run(`const w = win(); w.resizeTo(1440, 900);
    const s = Cc['@mozilla.org/content/style-sheet-service;1'].getService(Ci.nsIStyleSheetService);
    s.loadAndRegisterSheet(Services.io.newURI('data:text/css,' + encodeURIComponent(
      ':root[remotecontrol] #urlbar-background, :root[remotecontrol] .urlbar-background { background-image: none !important; } #remote-control-box, #remote-control-icon { display: none !important; }')), s.AGENT_SHEET);
    return true;`);
}
async function stop() {
  await m.send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  m.close();
  if (!await waitGone(pid, 15000)) killTree(pid);
  fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

// Chrome-context helpers available to every scene's code.
const PRELUDE = `
const win = () => Services.wm.getMostRecentWindow('navigator:browser');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EU = (() => { const w = win(); if (!w.__shotEU) { const o = { window: w, parent: w, _EU_Ci: Ci, _EU_Cc: Cc }; Services.scriptloader.loadSubScript('chrome://remote/content/external/EventUtils.js', o); w.__shotEU = o; } return w.__shotEU; })();
const rect = sel => { const e = typeof sel === 'string' ? win().document.querySelector(sel) : sel; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const sp = Services.scriptSecurityManager.getSystemPrincipal();
async function setTabs(urls, active = 0) {
  const g = win().gBrowser, made = urls.map(u => g.addTab(u, { triggeringPrincipal: sp }));
  for (const t of [...g.tabs]) if (!made.includes(t)) g.removeTab(t, { animate: false });
  g.selectedTab = made[active];
  const t0 = Date.now(); while (Date.now() - t0 < 10000 && made.some(t => t.hasAttribute('busy') && !t.linkedBrowser.currentURI.spec.includes('/slow'))) await sleep(200);
  await sleep(600); return made.length;
}
async function snap(r, scale = 1) {
  const w = win(), bmp = await w.browsingContext.currentWindowGlobal.drawSnapshot(new w.DOMRect(r.x, r.y, r.w, r.h), scale, '#000');
  const c = w.document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0); return c.toDataURL('image/png');
}
const sheets = (win().__shotSheets ||= []);
function css(url) { const s = Cc['@mozilla.org/content/style-sheet-service;1'].getService(Ci.nsIStyleSheetService); const u = Services.io.newURI(url); s.loadAndRegisterSheet(u, s.USER_SHEET); sheets.push(u); }
function uncss() { const s = Cc['@mozilla.org/content/style-sheet-service;1'].getService(Ci.nsIStyleSheetService); while (sheets.length) s.unregisterSheet(sheets.pop(), s.USER_SHEET); }
// loadSubScript refuses file: URLs, so the repo is mapped to resource://shotrepo/ (trusted, like the loader's chrome://).
function js(url) {
  const res = Services.io.getProtocolHandler('resource').QueryInterface(Ci.nsIResProtocolHandler);
  res.setSubstitution('shotrepo', Services.io.newURI(${JSON.stringify(pathToFileURL(REPO + path.sep).href)}));
  Services.scriptloader.loadSubScript(url.replace(${JSON.stringify(pathToFileURL(REPO + path.sep).href)}, 'resource://shotrepo/'), win());
}
`;
async function run(body, args = []) {
  const r = await m.exec(`const resolve = arguments[arguments.length - 1]; const A = arguments;
${PRELUDE}
(async () => { ${body} })().then(v => resolve({ v }), e => resolve({ err: String(e) + '\\n' + e.stack }));`, args, { async: true, timeout: 120000 });
  if (r?.err) throw new Error(r.err);
  return r?.v;
}

// ---------------------------------------------------------------- composing (a canvas in the browser)
// items: [{ src, label, accent, marker:{x,y} }]; layout: 'column' (wide strips), 'row', or 'grid'.
async function compose(id, items, { title = catalog[id].name, layout = 'column', subtitle = '' } = {}) {
  const data = await run(`
    const [items, title, layout, subtitle] = A;
    const d = win().document, c = d.createElementNS('http://www.w3.org/1999/xhtml', 'canvas'); c.width = 1280; c.height = 720;
    const g = c.getContext('2d'); g.fillStyle = '#18191d'; g.fillRect(0, 0, 1280, 720);
    g.font = '600 26px system-ui'; g.fillStyle = '#8fb0ff'; g.textBaseline = 'top'; g.fillText(title, 40, 32);
    if (subtitle) { g.font = '400 18px system-ui'; g.fillStyle = '#9a9ba3'; g.fillText(subtitle, 40, 68); }
    const imgs = await Promise.all(items.map(it => new Promise(ok => { const i = new d.defaultView.Image(); i.onload = () => ok(i); i.src = it.src; })));
    const top = subtitle ? 110 : 90, area = { x: 40, y: top, w: 1200, h: 720 - top - 30 }, LABEL = 30, GAP = 22;
    const n = items.length, cols = layout === 'grid' ? Math.ceil(Math.sqrt(n * 1.6)) : layout === 'row' ? n : 1, rows = Math.ceil(n / cols);
    const cw = (area.w - GAP * (cols - 1)) / cols, ch = (area.h - GAP * (rows - 1)) / rows - LABEL;
    items.forEach((it, k) => {
      const im = imgs[k], s = Math.min(cw / im.width, ch / im.height, layout === 'column' ? 1 : 3);
      const w = im.width * s, h = im.height * s, col = k % cols, row = Math.floor(k / cols);
      const x = area.x + col * (cw + GAP) + (layout === 'column' ? 0 : (cw - w) / 2), y = area.y + row * (ch + LABEL + GAP);
      g.font = '600 19px system-ui'; g.fillStyle = it.accent ? '#8fb0ff' : '#9a9ba3'; g.fillText(it.label || '', x, y);
      g.save(); g.beginPath(); g.roundRect(x, y + LABEL, w, h, 10); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(im, x, y + LABEL, w, h); g.restore();
      g.strokeStyle = '#2c2d33'; g.lineWidth = 1; g.beginPath(); g.roundRect(x + .5, y + LABEL + .5, w - 1, h - 1, 10); g.stroke();
      if (it.marker) { // a mouse pointer, since snapshots don't include it
        const px = x + it.marker.x * s, py = y + LABEL + it.marker.y * s;
        g.save(); g.translate(px, py); g.scale(1.4, 1.4); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 17); g.lineTo(4.5, 13); g.lineTo(7.5, 20); g.lineTo(10, 19); g.lineTo(7, 12.5); g.lineTo(12.5, 12.5); g.closePath();
        g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.2; g.stroke(); g.restore();
      }
    });
    return c.toDataURL('image/png');`, [items, title, layout, subtitle]);
  save(id, data);
  if (items.length === 2) {
    save(`${id}-before`, items[0].src);
    save(`${id}-after`, items[1].src);
  }
}
// A plain 16:9 crop of the window, saved 1280 px wide (re-rendered at that size, not scaled up).
async function shot(id, r) {
  const data = await run(`const r = A[0]; return snap(r, 1280 / r.w);`, [r]);
  save(id, data);
}
function save(id, dataUrl) {
  fs.writeFileSync(path.join(OUT, `${id}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
}
// Three frames of an animation started by `startCode`, taken at `times` (ms) of region `r`.
async function film(id, r, startCode, times, labels, { scale = 0.6, layout = 'row' } = {}) {
  const frames = await run(`const [r, times, scale] = A; const out = []; const t0 = Date.now();
    ${startCode}
    for (const ms of times) { const wait = ms - (Date.now() - t0); if (wait > 0) await sleep(wait); out.push(await snap(r, scale)); }
    return out;`, [r, times, scale]);
  await compose(id, frames.map((src, i) => ({ src, label: labels[i], accent: i === frames.length - 1 })), { layout });
}

// ---------------------------------------------------------------- scenes
const TABS5 = ['notes', 'recipes', 'trails', 'garden', 'sky'].map((k) => P(k));
const TABS3 = ['notes', 'recipes', 'trails'].map((k) => P(k));
const toolbox = `return rect('#navigator-toolbox');`;
const SCENES = {
  'compact-tabs': async (id) => {
    await run(`await setTabs(A[0], 1); return 1;`, [TABS5]);
    const r = await run(toolbox);
    const region = { x: 0, y: 0, w: 900, h: r.h };
    const tabH = `return Math.round(rect(win().gBrowser.selectedTab).h);`;
    const before = await run(`return snap(A[0], 1.4);`, [region]);
    const h1 = await run(tabH);
    await run(`for (const u of A[0]) css(u); await sleep(500); return 1;`, [catalog[id].files.map((f) => fileUrl(id, f))]);
    const after = await run(`return snap(A[0], 1.4);`, [region]); // the same region, so the slider's halves line up
    const h2 = await run(tabH);
    await compose(id, [{ src: before, label: `Stock Firefox: tabs ${h1} px tall` }, { src: after, label: `With Compact Tabs: ${h2} px, tighter spacing`, accent: true }]);
  },
  'tab-width': async (id) => {
    await run(`await setTabs(A[0], 0); return 1;`, [TABS3]);
    const strip = `return snap({ x: 0, y: rect('#TabsToolbar').y, w: 960, h: rect('#TabsToolbar').h }, 1.25);`;
    const items = [{ src: await run(strip), label: 'Stock Firefox: tabs stop at 225 px' }];
    for (const [f, label] of [['tab_maxwidth.css', 'tab_maxwidth.css: up to 250 px (edit it for more)'], ['tabs_take_full_bar_width.css', 'tabs_take_full_bar_width.css: tabs fill the bar']]) {
      await run(`uncss(); css(A[0]); await sleep(600); return 1;`, [fileUrl(id, f)]);
      items.push({ src: await run(strip), label, accent: true });
    }
    await compose(id, items);
  },
  'tab-throbbers': async (id) => {
    // The page is still loading and receiving data (Firefox's "progress" state), where each style differs;
    // while only connecting, several styles share one image.
    await run(`await setTabs(A[0], 1); const t = win().gBrowser.tabs[1]; t.setAttribute('progress', 'true');
      t.querySelector('.tab-throbber')?.setAttribute('progress', 'true'); await sleep(300); return 1;`, [[P('notes'), `${LOCAL}/slow`, P('trails')]]);
    const region = `const t = win().gBrowser.tabs[1]; const r = rect(t); return snap({ x: r.x, y: r.y, w: 130, h: r.h }, 4);`;
    const items = [{ src: await run(region), label: 'Stock' }];
    const names = catalog[id].variants;
    for (const f of names) {
      await run(`uncss(); css(A[0]); await sleep(900); return 1;`, [fileUrl(id, f)]);
      items.push({ src: await run(region), label: f.replace(/\.css$/, '').replace(/^tab_throbber_/, ''), accent: true });
    }
    await compose(id, items, { layout: 'grid', subtitle: 'A loading tab with each style' });
  },
  'devtools-refined': async (id) => {
    await run(`await setTabs(A[0]); const w = win();
      const { require } = ChromeUtils.importESModule('resource://devtools/shared/loader/Loader.sys.mjs');
      const { gDevTools } = require('devtools/client/framework/devtools');
      const tb = await gDevTools.showToolboxForTab(w.gBrowser.selectedTab, { toolId: 'webconsole' });
      await sleep(1000);
      w.gBrowser.selectedBrowser.reload();   // the page logs on load, so its messages show in the open console
      await sleep(2500); return 1;`, [[`${LOCAL}/console`]]);
    const region = `const f = win().document.querySelector('.devtools-toolbox-bottom-iframe, #devtools-toolbox-bottom-iframe, .devtools-toolbox-browsercontainer-iframe') || win().document.querySelector('browser[src*="devtools"], iframe[src*="devtools"]'); const r = rect(f); return snap({ x: 0, y: r.y, w: 1100, h: Math.min(r.h, 300) }, 1);`;
    const before = await run(region);
    const theme = catalog[id].variants.find((v) => v.includes('dracula'));
    await run(`css(A[0]); css(A[1]); await sleep(1500); return 1;`, [fileUrl(id, theme), fileUrl(id, 'devtools-refined.css')]);
    const after = await run(region);
    await compose(id, [{ src: before, label: 'Stock DevTools' }, { src: after, label: 'DevTools Refined: Dracula theme + animations', accent: true }]);
  },
  'back-forward-button': async (id) => {
    await run(`await setTabs(A[0]); const b = win().gBrowser.selectedBrowser; b.loadURI(Services.io.newURI(A[1]), { triggeringPrincipal: sp }); await sleep(1500); return 1;`, [[P('notes')], P('notes', '/one')]);
    await run(`js(A[0]); await sleep(300); return 1;`, [fileUrl(id, catalog[id].files[0])]);
    const r = await run(`const b = rect('#back-button'), f = rect('#forward-button'); return { x: b.x, y: b.y, w: f.x + f.w - b.x, h: b.h };`);
    await film(id, r, `win().document.getElementById('back-button').dispatchEvent(new (win().MouseEvent)('mousedown', { button: 0, bubbles: true }));`,
      [10, 150, 300], ['Press', '+150 ms', '+300 ms'], { scale: 5 });
  },
  'firefox-lock': async (id) => {
    await run(`await setTabs(A[0]); js(A[1]); await sleep(1200); return 1;`, [[P('notes')], fileUrl(id, catalog[id].files[0])]);
    await shot(id, { x: 0, y: 0, w: 1440, h: 810 });
  },
  'minimal-url': async (id) => {
    const url = 'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details';
    await run(`await setTabs(A[0]); await sleep(2500); return 1;`, [[url]]);
    const strip = `const n = rect('#nav-bar'); return snap({ x: 0, y: n.y, w: 1100, h: n.h }, 1.1);`;
    const before = await run(strip);
    await run(`js(A[0]); const w = win(); w.gURLBar.setURI(); await sleep(500); return 1;`, [fileUrl(id, catalog[id].files[0])]);
    const after = await run(strip);
    await compose(id, [{ src: before, label: 'Stock Firefox' }, { src: after, label: 'With Minimal URL (click the address bar for the full address)', accent: true }]);
  },
  'page-transitions': async (id) => {
    await run(`await setTabs(A[0]); js(A[1]); await sleep(500); return 1;`, [[P('notes')], fileUrl(id, catalog[id].files[0])]);
    const r = await run(`const b = rect(win().gBrowser.selectedBrowser); return { x: 0, y: 0, w: 1440, h: b.y + b.h };`);
    await film(id, r, `win().gBrowser.selectedBrowser.loadURI(Services.io.newURI(${JSON.stringify(P('recipes'))}), { triggeringPrincipal: sp }); await new Promise(res => { const l = { onLocationChange(b) { if (b === win().gBrowser.selectedBrowser) { win().gBrowser.removeTabsProgressListener(l); res(); } } }; win().gBrowser.addTabsProgressListener(l); });`,
      [60, 160, 420], ['New page', '+100 ms', '+360 ms'], { scale: 0.27 });
  },
  'tab-switch-transition': async (id) => {
    await run(`await setTabs(A[0], 0); const g = win().gBrowser; for (const t of [...g.tabs].reverse()) { g.selectedTab = t; await sleep(300); } js(A[1]); await sleep(500); return 1;`, [TABS5, fileUrl(id, catalog[id].files[0])]);
    const r = await run(`const b = rect(win().gBrowser.selectedBrowser); return { x: 0, y: 0, w: 1440, h: b.y + b.h };`);
    await film(id, r, `const g = win().gBrowser; g.selectedTab = g.tabs[3];`, [110, 200, 450], ['Switch to a tab on the right', '+90 ms', '+340 ms'], { scale: 0.27 });
  },
  'smooth-download-progress': async (id) => {
    await run(`await setTabs(A[0]); return 1;`, [[P('notes')]]);
    const set = `const d = win().document, b = d.getElementById('downloads-button'); b.setAttribute('progress', 'true');
      d.getElementById('downloads-indicator-progress-inner').style.setProperty('--download-progress-pcent', '62%'); await sleep(700);
      const r = rect(b); return snap({ x: r.x - 6, y: r.y - 4, w: r.w + 12, h: r.h + 8 }, 6);`;
    const before = await run(set);
    await run(`js(A[0]); await sleep(1200); return 1;`, [fileUrl(id, catalog[id].files[0])]);
    const after = await run(set);
    await compose(id, [{ src: before, label: 'Stock Firefox, 62%' }, { src: after, label: 'With Smooth Download Progress, 62%', accent: true }], { layout: 'row' });
  },
  'status-panel-under-cursor': async (id) => {
    await run(`await setTabs(A[0]); return 1;`, [[P('trails')]]);
    // Hover the first link in the page, as a user's pointer would.
    const hover = `const w = win(), b = w.gBrowser.selectedBrowser, br = rect(b);
      const pos = await new Promise(res => { const mm = b.messageManager, n = 'shot:' + Math.random(); const l = msg => { mm.removeMessageListener(n, l); res(msg.data); }; mm.addMessageListener(n, l);
        mm.loadFrameScript('data:,' + encodeURIComponent('const r = content.document.getElementById("l1").getBoundingClientRect(); sendAsyncMessage(' + JSON.stringify(n) + ', { x: r.left + r.width / 2, y: r.top + r.height / 2 })'), false); });
      const x = br.x + pos.x, y = br.y + pos.y;
      EU.synthesizeMouseAtPoint(x - 30, y + 30, { type: 'mousemove' }, w); await sleep(150);
      EU.synthesizeMouseAtPoint(x, y, { type: 'mousemove' }, w); await sleep(900);
      return { img: await snap({ x: 0, y: br.y, w: 1440, h: br.h }, 0.55), mx: x * 0.55, my: (y - br.y) * 0.55 };`;
    const before = await run(hover);
    // The script waits for DOMContentLoaded (the loader runs it then); injected later, it needs that event again.
    await run(`js(A[0]); win().dispatchEvent(new (win().Event)('DOMContentLoaded')); await sleep(400);
      EU.synthesizeMouseAtPoint(10, 10, { type: 'mousemove' }, win()); await sleep(400); return 1;`, [fileUrl(id, catalog[id].files[0])]);
    const after = await run(hover);
    await compose(id, [{ src: before.img, label: 'Stock Firefox: bottom corner', marker: { x: before.mx, y: before.my } },
      { src: after.img, label: 'With Status Panel Under Cursor', accent: true, marker: { x: after.mx, y: after.my } }], { layout: 'row', subtitle: 'Hovering a link' });
  },
  lumen: Object.assign(async (id) => {
    await run(`await setTabs(A[0], 1); await sleep(2500); return 1;`, [TABS5]);
    await shot(id, { x: 0, y: 0, w: 1440, h: 810 });
  }, { start: { install: ['lumen'], prefs: { 'lumen.enabled': true, 'lumen.theme.enabled': true, 'lumen.theme.concept': 'prism' } } }),
  // No picture: nothing visible in a still (agent-author-sheets, scroll-in-browser-margins), or a native menu
  // that page snapshots can't show (context-menu-slide-down). Kits have their own pictures.
};

// ---------------------------------------------------------------- main
const args = process.argv.slice(2);
const install = args.includes('--install');
const wanted = (args.find((a) => !a.startsWith('--')) || Object.keys(SCENES).join(',')).split(',');
let failed = 0;
for (const id of wanted) {
  if (!SCENES[id]) { log(`skip ${id}: no scene`); continue; }
  log(id);
  await start(SCENES[id].start);
  try {
    await SCENES[id](id);
    const file = path.join(OUT, `${id}.png`);
    log(`  -> ${path.relative(REPO, file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
    if (install) {
      const kindDir = { css: 'css', js: 'js', kit: 'kits' }[catalog[id].kind];
      fs.copyFileSync(file, path.join(REPO, 'mods', kindDir, id, 'screenshot.png'));
      for (const half of ['before', 'after']) {
        const f = path.join(OUT, `${id}-${half}.png`);
        if (fs.existsSync(f)) fs.copyFileSync(f, path.join(REPO, 'mods', kindDir, id, `${half}.png`));
      }
    }
  } catch (e) {
    failed++;
    log(`  FAILED ${e.message.split('\n')[0]}`);
  } finally {
    await stop();
  }
}
server.close();
process.exit(failed ? 1 : 0);
