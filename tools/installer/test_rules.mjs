// Tests for the page's selection rules and README folding. Run: node --test tools/installer/test_rules.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { Rules, matches } = require('./ui/rules.js');
const { splitReadme, renderMarkdown } = require('./ui/markdown.js');

const mod = (id, more = {}) => ({ id, name: id.toUpperCase(), requires: [], optional: [], conflicts: [], variants: [], defaultVariant: null, settings: [], needsLoader: false, ...more });
const num = (key, def, files = ['a.css']) => ({ key, name: key, type: 'number', min: 0, max: 99, unit: 'px', options: [], default: def, files });
const rules = () => new Rules([
  mod('tabs', { variants: [{ file: 'a.css', label: 'A' }, { file: 'b.css', label: 'B' }], defaultVariant: 'a.css', settings: [num('w', 5), num('all', 1, ['common.css'])] }),
  mod('ring', { needsLoader: true, settings: [num('r', 6, ['ring.uc.js'])] }),
  mod('base', { needsLoader: true }), mod('needs', { requires: ['base'], needsLoader: true }),
  mod('dark', { conflicts: ['light'] }), mod('light', { conflicts: ['dark'] }),
]);
const prof = (more = {}) => ({ mods: [], variants: {}, outdated: [], loaderOutdated: false, edited: [], settings: {}, prefs: {}, found: [], unknown: [],
  needsReapply: false, selection: { mods: null, variants: {}, settings: {} }, ...more });
const inst = { jsSupported: true };
const open = p => { const r = rules(); return { r, p, pending: r.start(p), base: r.baseline(p), ch() { return r.changes(p, this.pending, this.base); } }; };
const saved = (mods, more = {}) => ({ mods, variants: {}, settings: {}, ...more });

test('a fresh profile has nothing to apply', () => {
  const s = open(prof());
  assert.deepEqual([...s.pending.mods], []);
  assert.equal(s.ch().any, false);
});

test('starts from the saved choices when they are what is installed', () => {
  const s = open(prof({ mods: ['base', 'needs'], selection: saved(['needs']) }));
  assert.deepEqual([...s.pending.mods], ['needs']);
  assert.equal(s.ch().any, false);
});

test('saved choices that differ from the profile never undo what is installed', () => {
  const s = open(prof({ mods: ['ring'], selection: saved([]) })); // applied on the command line
  assert.deepEqual([...s.pending.mods], ['ring']);
  assert.equal(s.ch().any, false);
});

test('a mod that left the collection is ignored', () => {
  const s = open(prof({ mods: ['ring', 'lost'], selection: saved(['ring', 'lost']) }));
  assert.deepEqual([...s.pending.mods], ['ring']);
  assert.equal(s.ch().any, false);
});

test('mods installed by hand are on, offered to take over, and nothing to undo', () => {
  const s = open(prof({ found: ['ring'], selection: saved([]) })); // also right after Remove all
  const ch = s.ch();
  assert.deepEqual([[...s.pending.mods], ch.adopt, ch.remove, ch.picked, ch.any], [['ring'], ['ring'], [], 0, true]);
});

test('switching off a hand-installed mod asks for its files to go', () => {
  const s = open(prof({ found: ['ring'] }));
  s.r.toggle(s.pending, 'ring', false);
  const ch = s.ch();
  assert.deepEqual([ch.remove, ch.drop, ch.adopt, ch.picked], [['ring'], ['ring'], [], 1]);
});

test('a needed mod comes along, stays while needed, and says why', () => {
  const s = open(prof());
  s.r.toggle(s.pending, 'needs', true);
  assert.deepEqual(s.ch().add.sort(), ['base', 'needs']);
  assert.equal(s.r.stateOf(s.p, s.pending, s.base, 'base').auto, true);
  s.r.toggle(s.pending, 'base', true);
  assert.deepEqual(s.r.toggle(s.pending, 'base', false).neededBy, ['needs']);
  s.r.toggle(s.pending, 'needs', false);
  assert.equal(s.ch().any, false);
});

test('a conflict switches the other mod off and reports it', () => {
  const s = open(prof({ mods: ['dark'] }));
  assert.deepEqual(s.r.toggle(s.pending, 'light', true).off, ['dark']);
  assert.deepEqual([s.ch().add, s.ch().remove, s.ch().count], [['light'], ['dark'], 2]);
});

test('style changes count, and going back does not', () => {
  const s = open(prof({ mods: ['tabs'], variants: { tabs: 'a.css' } }));
  s.r.setVariant(s.pending, 'tabs', 'b.css');
  assert.deepEqual([s.ch().styles, s.ch().picked], [['tabs'], 1]);
  s.r.setVariant(s.pending, 'tabs', 'a.css');
  assert.equal(s.ch().any, false);
});

test('only settings the chosen style uses are offered', () => {
  const { r } = open(prof());
  assert.deepEqual(r.settingsOf('tabs', {}).map(s => s.key), ['w', 'all']);
  assert.deepEqual(r.settingsOf('tabs', { tabs: 'b.css' }).map(s => s.key), ['all']);
});

test('a setting: touched, back, and reset to the default', () => {
  const s = open(prof({ mods: ['tabs'], settings: { w: 9 } }));
  assert.equal(s.r.valueOf('w', s.pending), 9);
  s.r.setSetting(s.pending, s.base, 'w', 5); // the default is spelled out, because Firefox remembers old prefs
  assert.equal(s.pending.settings.w, 5);
  assert.deepEqual(s.ch().settings, [{ id: 'tabs', key: 'w', from: 9, to: 5 }]);
  s.r.setSetting(s.pending, s.base, 'w', 9);
  s.r.setSetting(s.pending, s.base, 'all', 2);
  s.r.setSetting(s.pending, s.base, 'all', 1);
  assert.equal('all' in s.pending.settings, false, 'never touched, so it stays free');
  assert.equal(s.ch().any, false);
});

test('a value set in about:config shows, and is no change', () => {
  const s = open(prof({ mods: ['ring'], prefs: { r: 8 } }));
  assert.equal(s.r.valueOf('r', s.pending), 8);
  assert.equal(s.ch().any, false);
  s.r.setSetting(s.pending, s.base, 'r', 6);
  assert.deepEqual([s.pending.settings.r, s.ch().count], [6, 1]);
});

test('settings of a mod that is off are remembered but are no change', () => {
  const s = open(prof({ selection: saved([], { settings: { w: 7 } }) }));
  assert.equal(s.ch().any, false);
  s.r.toggle(s.pending, 'tabs', true);
  assert.deepEqual([s.r.valueOf('w', s.pending), s.ch().count], [7, 1]);
});

test('updates wait for Apply, but are nothing to undo or warn about', () => {
  const s = open(prof({ mods: ['ring', 'tabs'], outdated: ['ring'], loaderOutdated: true }));
  const ch = s.ch();
  assert.deepEqual([ch.updates, ch.loaderUpdate, ch.count, ch.picked, ch.any], [['ring'], true, 2, 0, true]);
  s.r.toggle(s.pending, 'ring', false);
  assert.deepEqual([s.ch().updates, s.ch().loaderUpdate], [[], false]);
});

test('files the user edited are no reason to apply, but Apply says it moves them', () => {
  const s = open(prof({ mods: ['tabs', 'ring'], edited: ['tabs'] }));
  assert.deepEqual([s.ch().any, s.ch().edited], [false, ['tabs']]);
});

test('a missing loader asks to re-apply, unless only CSS mods are on', () => {
  const s = open(prof({ mods: ['ring', 'tabs'], needsReapply: true }));
  assert.deepEqual([s.ch().reapply, s.ch().any, s.ch().count], [true, true, 0]);
  assert.deepEqual(['ring', 'tabs'].map(id => s.r.stateOf(s.p, s.pending, s.base, id).st), ['asleep', 'on']);
  s.r.toggle(s.pending, 'ring', false);
  assert.equal(s.ch().reapply, false);
});

test('script mods are blocked in Snap and Flatpak, but can still be switched off', () => {
  const { r, pending } = open(prof());
  const snap = { jsSupported: false };
  assert.deepEqual([r.blocked(snap, pending, 'ring'), r.blocked(snap, pending, 'tabs'), r.blocked(inst, pending, 'ring')], [true, false, false]);
  pending.mods.add('ring');
  assert.equal(r.blocked(snap, pending, 'ring'), false);
});

test('permission is needed only for the first mod on the loader', () => {
  const { r, pending } = open(prof());
  const p = { hook: { installed: false } }, locked = { writable: false };
  r.toggle(pending, 'tabs', true);
  assert.equal(r.needsPermission(locked, p, pending), false);
  r.toggle(pending, 'ring', true);
  assert.equal(r.needsPermission(locked, p, pending), true);
  assert.equal(r.needsPermission(locked, { hook: { installed: true } }, pending), false);
  assert.equal(r.needsPermission({ writable: true }, p, pending), false);
});

test('review lists now beside next', () => {
  const s = open(prof({ mods: ['tabs', 'dark'] }));
  s.r.toggle(s.pending, 'light', true);
  assert.deepEqual(s.r.review(s.p, s.pending, s.base), [{ id: 'dark', st: 'gone' }, { id: 'tabs', st: 'on' }, { id: 'light', st: 'new' }]);
});

test('all off', () => {
  const s = open(prof({ mods: ['tabs', 'dark'] }));
  s.r.allOff(s.pending);
  assert.deepEqual([s.ch().remove, s.ch().mods], [['tabs', 'dark'], 0]);
});

test('search needs every word', () => {
  assert.equal(matches('Tab Width wider tabs', 'WIDE tab'), true);
  assert.equal(matches('Tab Width', 'tab ring'), false);
});

// ---- README folding
test('the README loses what the page already shows and folds the by-hand parts', () => {
  const { main, rest } = splitReadme('# X\n\nDoes x,\nand y.\n\n| | |\n|---|---|\n| **Type** | CSS |\n\n![X](docs/shot.png)\n![More](docs/more.png)\n\n- **One** thing\n\n' +
    '## Contents\n\n- [Install](#install)\n\n## Install\n\nsteps\n\n## Features\n\nnice\n\n## How it\'s built\n\ninside\n\n## Known issues\n\nnone\n\n## Credits and licences\n\nme\n', 'docs/shot.png');
  assert.match(main, /more\.png[\s\S]*\*\*One\*\* thing[\s\S]*## Features[\s\S]*## Known issues/);
  assert.doesNotMatch(main, /Does x|Type|shot\.png|steps|inside|Contents|Credits/);
  assert.match(rest, /## Contents[\s\S]*## Install[\s\S]*steps[\s\S]*## How it's built[\s\S]*## Credits/);
});

test('a table of files above the first heading stays a table; the facts table goes', () => {
  const { main } = splitReadme('# X\n\nD.\n\n| | |\n|---|---|\n| **Type** | CSS |\n\n| File | What it does |\n|---|---|\n| `a.css` | a |\n\n## Install\n\nx\n');
  assert.equal(main.trim(), '| File | What it does |\n|---|---|\n| `a.css` | a |');
});

test('the settings table becomes fields, so it is folded; the rest of Options stays', () => {
  const table = '| Setting | Key | Type | Default | Meaning |\n|---|---|---|---|---|\n| W | `uc.x.w` | number 1 to 2 | `1` | w |\n\nThe [installer page](a.md) shows these.\n';
  const only = splitReadme(`# X\n\nD.\n\n## Options\n\n${table}\n## Known issues\n\nnone\n`);
  assert.doesNotMatch(only.main, /Options|Setting|installer page/);
  assert.match(only.rest, /uc\.x\.w/);
  const more = splitReadme(`# X\n\nD.\n\n## Options\n\n${table}\n| Value | Effect |\n|---|---|\n| a | b |\n`);
  assert.match(more.main, /## Options\s+\| Value \| Effect \|/);
});

test('links between mods work across kinds, and README HTML stays text', () => {
  const html = renderMarkdown('[Halo](../../kits/halo/README.md) <script>x</script>', { base: 'mods/css/x/', modIds: new Set(['halo']) });
  assert.match(html, /data-mod="halo"/);
  assert.doesNotMatch(html, /<script>/);
});

test('every README in this repo still says something after folding', () => {
  const root = new URL('../../mods/', import.meta.url);
  for (const kind of fs.readdirSync(root)) for (const id of fs.readdirSync(new URL(`${kind}/`, root))) {
    const { main, rest } = splitReadme(fs.readFileSync(new URL(`${kind}/${id}/README.md`, root), 'utf8'));
    assert.match(rest, /## Install/, id);
    assert.doesNotMatch(main, /^## (Install|Testing|Changes)/m, id);
  }
});
