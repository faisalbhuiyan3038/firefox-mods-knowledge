// The page: draws what /api/state, /api/mods and /api/profile say, and sends the choices back.
// What a switch brings along or changes is worked out in rules.js.
(function () {
  'use strict';

  const { Rules, matches } = window.ModRules;

  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
  history.replaceState(null, '', location.pathname); // keep the token out of the address bar
  if (token) sessionStorage.setItem('fm-token', token);
  const TOKEN = token || sessionStorage.getItem('fm-token') || '';

  // ------------------------------------------------------------ small tools
  const $ = sel => document.querySelector(sel);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  };
  const button = (text, onclick, cls = 'btn', attrs = {}) => el('button', { type: 'button', class: cls, onclick, ...attrs }, text);
  const mono = t => el('span', { class: 'path', text: t });
  // Only touch what differs, so nothing loses focus, scroll position or a running animation.
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const setAttr = (n, k, v) => { if (v == null || v === false) n.removeAttribute(k); else if (n.getAttribute(k) !== String(v)) n.setAttribute(k, v); };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
  const remember = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* private window */ } };
  const recall = key => { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } };

  /** Make `box` hold one row per item, reusing the rows it already has. */
  function sync(box, items, create, update) {
    const rows = box._rows || (box._rows = new Map());
    const keep = new Set(items.map(i => i.key));
    for (const [key, row] of rows) if (!keep.has(key)) { row.remove(); rows.delete(key); }
    let last = null;
    for (const item of items) {
      let row = rows.get(item.key);
      if (!row) rows.set(item.key, row = create(item));
      update(row, item);
      const next = last ? last.nextSibling : box._start ? box._start.nextSibling : box.firstChild;
      if (next !== row) box.insertBefore(row, next);
      last = row;
    }
  }

  const ICONS = {
    all: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', on: 'M5 12.5l4.5 4.5L19 7.5',
    'Tabs': 'M3 8h6l1-3h6l1 3h4v11H3z',
    'Look': 'M12 3a9 9 0 1 0 0 18c2 0 2-1.5 1.5-2.5s0-2.5 1.5-2.5h3a3 3 0 0 0 3-3c0-5-4-10-9-10zM8 11h.01M12 8h.01M16 10h.01',
    'Pages and media': 'M6 3h8l5 5v13H6zM14 3v5h5', 'Bars and panels': 'M3 7h18v10H3zM7 12h6',
    'Kits': 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
    'Tools': 'M14 4a5 5 0 0 0-4.5 7L4 16.5V20h3.5L13 14.5A5 5 0 0 0 20 10l-3 1.5L14.5 9 16 6a5 5 0 0 0-2-2z',
    options: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5h4v4h-4zM7 15h4v4H7z',
    x: 'M6 6l12 12M18 6 6 18', alert: 'M12 6v8M12 18h.01',
  };
  const COLORS = { all: 'var(--ink)', 'Tabs': 'var(--c-tabs)', 'Look': 'var(--c-look)', 'Pages and media': 'var(--c-page)',
    'Bars and panels': 'var(--c-bars)', 'Kits': 'var(--c-kits)', 'Tools': 'var(--c-tool)' };
  function icon(name, size = 20) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name] || ICONS.Tools);
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    if (COLORS[name]) svg.style.color = COLORS[name]; // else the colour of what it's in
    svg.append(path);
    return svg;
  }

  // ------------------------------------------------------------ state
  const S = {
    state: null, rules: null, categories: [],
    key: null, path: null,          // the chosen Firefox (its key) and profile (its folder)
    prof: null, error: '', loading: 0, // what /api/profile said, or why it couldn't
    pending: null, base: null,
    tab: 'Tabs', query: '', sel: '',   // sel: 'mod:<id>' or 'option:<id>'
    view: 'item',                   // item, review, result or add
    adding: 'installs',             // what the add pane adds: installs or profiles
    note: '', result: null, busy: false, dismissed: new Set(), closed: false,
  };
  const install = () => S.state && S.state.installs.find(i => i.key === S.key);
  const profile = () => S.state && S.state.profiles.find(p => p.path === S.path);
  const ready = () => !!(install() && S.prof && S.pending);
  const nameOf = id => S.rules.byId[id].name;
  const names = ids => list(ids.map(nameOf));
  const NOTHING = { any: false, count: 0, picked: 0, updates: [], adopt: [], edited: [], settings: [], mods: 0, reapply: false };
  const changes = () => ready() ? S.rules.changes(S.prof, S.pending, S.base) : NOTHING;
  const stateOf = id => S.rules.stateOf(S.prof, S.pending, S.base, id);
  const shortVersion = v => (v || '').split('.').slice(0, 2).join('.');

  // ------------------------------------------------------------ API
  async function api(path, body) {
    let res;
    try {
      res = await fetch(path, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Token': TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw Object.assign(new Error(e.message), { offline: true });
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function fullPage(title, ...text) {
    S.closed = true;
    document.body.replaceChildren(el('div', { class: 'full' }, el('h1', { text: title }), ...text.map(t => el('p', { class: 'muted', text: t }))));
  }
  const lost = () => fullPage('The page lost its connection', 'The terminal window that runs this page was probably closed. Run the install command again. Changes you had applied are safe.');

  // ------------------------------------------------------------ changing things
  /** Change the choices: fn gets the pending selection and may return a note for the footer. */
  function edit(fn) {
    if (S.busy || !ready()) return;
    S.note = fn(S.pending) || '';
    if (S.view === 'result') S.view = 'item';
    render();
  }
  function toggle(id, on) {
    edit(p => {
      const r = S.rules.toggle(p, id, on);
      if (r.neededBy.length) return `${nameOf(id)} stays on because ${names(r.neededBy)} ${r.neededBy.length > 1 ? 'need' : 'needs'} it.`;
      if (r.off.length) return `${names(r.off)} switched off, because ${r.off.length > 1 ? 'they change' : 'it changes'} the same parts of Firefox as ${nameOf(id)}.`;
      return '';
    });
  }

  function show(view) {
    S.view = view;
    $('#body').dataset.show = view === 'item' ? 'list' : 'detail';
    render();
  }
  function select(key) {
    S.sel = key;
    S.view = 'item';
    $('#body').dataset.show = 'detail';
    render();
  }
  function add(kind) { S.adding = kind; show('add'); }

  function ask(title, text, yes) {
    const dlg = $('#ask');
    setText($('#ask-title'), title);
    setText($('#ask-text'), text);
    setText($('#ask-yes'), yes);
    return new Promise(done => {
      const finish = ok => { dlg.removeEventListener('close', no); $('#ask-yes').onclick = null; if (dlg.open) dlg.close(); done(ok); };
      const no = () => finish(false);
      dlg.addEventListener('close', no);
      $('#ask-yes').onclick = () => finish(true);
      dlg.showModal();
    });
  }

  async function run(path, body, done) {
    if (S.busy) return;
    S.busy = true;
    S.note = '';
    render();
    try {
      const res = await api(path, body);
      await loadProfile();
      S.result = { ok: true, log: (res.log || '').trim(), running: res.running, ...done };
    } catch (e) {
      if (e.offline) { lost(); return; }
      // Part of it may be done (the mods are in, the loader isn't), so look again but keep the choices.
      const wanted = S.pending;
      try { await loadProfile(); } catch (e2) { lost(); return; }
      if (S.pending) S.pending = { ...wanted, prefs: S.pending.prefs };
      S.result = { ok: false, title: 'That didn’t work', text: e.message, log: '', again: path === '/api/apply' ? apply : removeAll };
    }
    S.busy = false;
    show('result');
    $('#detail').focus({ preventScroll: true });
  }

  function apply() {
    const ch = changes();
    if (!ready() || !ch.any || S.busy) return;
    run('/api/apply', {
      firefox: install().location, profile: S.path, mods: [...S.pending.mods], variants: S.pending.variants,
      settings: S.pending.settings, drop: ch.drop,
    }, ch.mods ? { title: 'Your mods are in' } : { title: 'All mods are off', removed: true });
  }

  async function removeAll() {
    if (!ready() || S.busy) return;
    if (!await ask('Remove every mod from this profile?', 'Everything this page installed goes. Your own CSS, scripts and settings are not touched, and neither are mods you installed by hand.', 'Remove all mods')) return;
    run('/api/remove', { firefox: install().location, profile: S.path }, { title: 'This profile is back to normal', removed: true });
  }

  // ------------------------------------------------------------ what the list shows
  const OPTIONS = [
    { id: 'files', name: 'Your own files', sub: 'What this page leaves alone', when: ready },
    { id: 'more', name: 'Preferences and forks', sub: 'user.js snippets, Floorp, tips and fixes', when: () => true },
    { id: 'update', name: 'After a Firefox update', sub: 'If your mods stop working', when: () => true },
    { id: 'where', name: 'Where things are', sub: 'Folders and versions on this computer', when: () => true },
    { id: 'remove', name: 'Remove all mods', sub: 'Put this profile back to normal', when: ready },
  ];
  const modItem = m => ({ key: `mod:${m.id}`, type: 'mod', mod: m, name: m.name, sub: m.description });
  const optionItem = o => ({ key: `option:${o.id}`, type: 'option', name: o.name, sub: o.sub });
  const options = () => OPTIONS.filter(o => o.when());

  function itemsFor(tab) {
    const mods = S.rules.mods;
    if (tab === 'options') return options().map(optionItem);
    if (tab === 'all') return mods.map(modItem);
    if (tab === 'on') {
      if (!ready()) return [];
      const now = S.rules.closure(S.pending.mods);
      return mods.filter(m => now.has(m.id) || S.base.mods.has(m.id)).map(modItem);
    }
    return mods.filter(m => m.category === tab).map(modItem);
  }
  function items() {
    const q = S.query.trim();
    if (!q) return itemsFor(S.tab);
    return [
      ...S.rules.mods.filter(m => matches(`${m.name} ${m.id} ${m.description} ${m.category} ${m.settings.map(s => s.name).join(' ')}`, q)).map(modItem),
      ...options().filter(o => matches(`${o.name} ${o.sub}`, q)).map(optionItem),
    ];
  }

  const BLOCKED = () => `Not possible in a ${(install() || {}).sandboxed} Firefox`;
  /** The short status next to a mod's name, and its colour. */
  function tagOf(id) {
    if (!ready()) return { text: '', tone: '', sub: '' };
    const st = stateOf(id), ch = changes(), sub = st.auto ? `Needed by ${names(st.needers)}` : '';
    if (S.rules.blocked(install(), S.pending, id)) return { text: '', tone: '', sub: BLOCKED() };
    if (st.st === 'new') return { text: 'Will be added', tone: 'add', sub };
    if (st.st === 'gone') return { text: 'Will be removed', tone: 'rem' };
    if (st.styleChanged) return { text: 'Style changed', tone: 'acc' };
    if (ch.settings.some(s => s.id === id)) return { text: 'Settings changed', tone: 'acc' };
    if (ch.updates.includes(id)) return { text: 'Updated', tone: 'acc', sub };
    if (ch.adopt.includes(id)) return { text: 'Installed by hand', tone: '', sub };
    if (st.on && ch.edited.includes(id)) return { text: 'Edited by you', tone: '', sub };
    if (st.st === 'asleep') return { text: '', tone: '', sub: 'Waiting for its loader' };
    return { text: '', tone: '', sub };
  }

  // ------------------------------------------------------------ drawing: header, notice, categories
  function menu(id, fill) {
    const btn = $(`#${id}-menu .picker`), pop = $(`#${id}-list`);
    const close = focus => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focus) btn.focus(); };
    btn.addEventListener('click', () => {
      if (!pop.hidden) return close();
      closeMenus();
      pop.replaceChildren(...fill(close));
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      const first = pop.querySelector('button');
      if (first) first.focus({ focusVisible: false });
    });
    return close;
  }
  function option({ name, sub, info, current, onclick, forget }) {
    return el('div', { class: 'opt' }, el('button', { type: 'button', 'aria-pressed': String(!!current), onclick },
      el('span', { class: 'mark' }, current ? icon('on', 18) : null),
      el('span', {}, el('b', { text: name }), el('small', { text: sub })), el('small', { text: info || '' })),
    forget && el('button', { type: 'button', class: 'x', 'aria-label': `Forget ${sub}`, title: 'Forget this folder', onclick: forget }, icon('x', 16)));
  }
  const installName = i => `${i.label}${i.version === '?' ? '' : ' ' + shortVersion(i.version)}`;
  const profileInfo = p => [install() && install().ownProfile === p.path && 'This Firefox’s own', p.inUse && 'open now'].filter(Boolean).join(', ');
  const modsInfo = () => {
    if (S.error) return 'Problem';
    if (!S.prof) return S.loading ? 'Loading…' : '';
    if (S.prof.needsReapply) return 'Loader missing';
    return S.base.mods.size ? `${plural(S.base.mods.size, 'mod')} on` : 'No mods yet';
  };

  const menus = [
    menu('install', close => [
      ...S.state.installs.map(i => option({ name: installName(i), sub: i.location, info: i.sandboxed ? `${i.sandboxed} package` : '', current: i.key === S.key,
        onclick: () => { close(true); if (i.key !== S.key) switchTo(i.key); },
        forget: i.removable && (() => { close(true); forget('installs', i.location); }) })),
      button('Add a Firefox folder', () => { close(); add('installs'); }, 'btn quiet'),
    ]),
    menu('profile', close => [
      el('p', { class: 'muted small', text: 'Each profile has its own mods.' }),
      ...S.state.profiles.filter(fits).map(p => option({ name: p.name, sub: p.path, info: profileInfo(p), current: p.path === S.path,
        onclick: () => { close(true); if (p.path !== S.path) switchTo(S.key, p.path); },
        forget: p.removable && (() => { close(true); forget('profiles', p.path); }) })),
      button('Add a profile folder', () => { close(); add('profiles'); }, 'btn quiet'),
    ]),
  ];
  const closeMenus = () => menus.forEach(c => c());
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) closeMenus(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.picker[aria-expanded="true"]');
    if (open) { closeMenus(); open.focus(); }
  });

  function renderTop() {
    const i = install(), p = profile();
    setText($('#install-name'), i ? installName(i) : 'No Firefox found');
    setText($('#install-info'), i ? (i.sandboxed ? `${i.sandboxed} package` : 'Your Firefox') : 'Add a folder');
    setText($('#profile-name'), p ? p.name : 'No profile found');
    setText($('#profile-info'), p ? modsInfo() : 'Add a folder');
  }

  /** One bar at most: the thing that matters most right now. */
  function noticeFor() {
    if (!ready()) return null;
    const i = install(), ch = changes(), dismiss = id => () => { S.dismissed.add(id + S.path); render(); };
    const hidden = id => S.dismissed.has(id + S.path);
    if (ch.reapply) {
      return { id: 'reapply', head: 'The loader that runs some of your mods is missing from this Firefox.',
        text: 'A Firefox update or reinstall can remove it. Your mods are remembered.', act: 'Re-apply', go: apply };
    }
    if (ch.updates.length || ch.loaderUpdate) {
      const what = [...ch.updates.map(nameOf), ...(ch.loaderUpdate ? ['the loader'] : [])];
      return { id: 'updates', head: what.length === 1 ? `${what[0][0].toUpperCase()}${what[0].slice(1)} has a new version.` : 'New versions are ready.',
        text: what.length === 1 ? 'Apply to install it. Your settings are kept.' : `Apply to install them: ${list(what)}. Your settings are kept.`, act: 'Apply', go: apply };
    }
    if (ch.adopt.length && !hidden('found')) {
      return { id: 'found', head: `${names(ch.adopt)} ${ch.adopt.length === 1 ? 'was' : 'were'} installed by hand.`,
        text: `Apply takes ${ch.adopt.length === 1 ? 'it' : 'them'} over with this version and keeps a copy of any file that differs.`, act: 'OK', go: dismiss('found') };
    }
    if (!i.jsSupported && !hidden('sandbox')) {
      return { id: 'sandbox', head: `This Firefox is a ${i.sandboxed} package.`,
        text: 'CSS mods work. Script mods and kits need a loader in Firefox’s program folder, which this package doesn’t allow. Use the Firefox from mozilla.org or your distribution for those.', act: 'OK', go: dismiss('sandbox') };
    }
    if (S.prof.otherFirefox && !hidden('other')) {
      return { id: 'other', head: 'This profile was set up with another Firefox.', text: `That one is ${S.prof.firefox}. Applying here puts the loader into the Firefox chosen above.`, act: 'OK', go: dismiss('other') };
    }
    return null;
  }
  function renderNotice() {
    const box = $('#notice'), n = noticeFor(), sig = n ? `${n.id}|${n.head}|${n.text}` : '';
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.replaceChildren(...(n ? [el('div', { class: 'notice' }, el('p', {}, el('b', { text: n.head }), ' ', n.text), button(n.act, n.go))] : []));
    }
    const b = box.querySelector('button');
    if (b) b.disabled = S.busy;
  }

  function renderNav() {
    const tab = (id, name, n) => ({ key: id, name, n: String(n) });
    const all = [tab('all', 'All mods', S.rules.mods.length), tab('on', 'Switched on', ready() ? S.rules.closure(S.pending.mods).size : 0), { key: 'line1' },
      ...S.categories.map(c => tab(c, c, S.rules.mods.filter(m => m.category === c).length)), { key: 'line2' }, tab('options', 'Options', '')];
    sync($('#nav'), all, t => t.name
      ? el('button', { type: 'button', onclick: () => openTab(t.key) }, el('span', { class: `nav-icon ${t.key === 'on' ? 'lit' : ''}` }, icon(t.key)), el('span', { text: t.name }), el('span'))
      : el('hr'),
    (row, t) => {
      if (!t.name) return;
      setText(row.lastChild, t.n);
      setAttr(row, 'aria-current', String(!S.query.trim() && S.tab === t.key));
    });
  }
  function openTab(id) {
    S.tab = id;
    S.query = '';
    $('#search').value = '';
    remember('fm-tab', id);
    const first = itemsFor(id)[0];
    if (first && S.view !== 'review' && S.view !== 'add') { S.sel = first.key; S.view = 'item'; }
    $('#body').dataset.show = 'list';
    $('#items').scrollTop = 0;
    render();
  }

  // ------------------------------------------------------------ drawing: the list
  function createItem(it) {
    const row = el('div', { class: 'item' });
    if (it.type === 'mod') {
      const box = el('input', { type: 'checkbox', 'aria-label': it.name, onchange: () => { toggle(it.mod.id, box.checked); render(); } });
      row._box = box;
      row._check = el('label', { class: 'check' }, box, icon('on', 16));
      row.append(row._check);
    }
    row._tag = el('span', { class: 'tag' });
    row._sub = el('small');
    row._pick = el('button', { type: 'button', class: 'pick', onclick: () => select(it.key) },
      icon(it.type === 'mod' ? it.mod.category : 'options'),
      el('span', { class: 'text' }, el('span', { class: 'line' }, el('b', { text: it.name, title: it.name }), row._tag), row._sub));
    row.append(row._pick);
    return row;
  }
  function updateItem(row, it) {
    setAttr(row._pick, 'aria-pressed', String(S.view === 'item' && S.sel === it.key));
    let tag = { text: '', tone: '', sub: '' };
    if (it.type === 'mod') {
      tag = tagOf(it.mod.id);
      const st = ready() ? stateOf(it.mod.id) : { on: false, auto: false };
      row._check.hidden = !ready();
      row._box.checked = st.on;
      row._box.disabled = ready() && S.rules.blocked(install(), S.pending, it.mod.id);
      row._check.classList.toggle('auto', st.auto);
    }
    setText(row._tag, tag.text);
    setAttr(row._tag, 'data-tone', tag.tone);
    setText(row._sub, tag.sub || it.sub);
  }

  function renderList() {
    const box = $('#items'), all = items(), q = S.query.trim();
    box._start = $('#glide');
    sync(box, all, createItem, updateItem);
    setText($('#list-title'), q ? (all.length === 1 ? '1 match' : `${all.length} matches`) : { all: 'All mods', on: 'Switched on', options: 'Options' }[S.tab] || S.tab);
    $('#empty').hidden = all.length > 0;
    setText($('#empty'), q ? 'Nothing matches. Try another word.' : S.tab === 'on' ? 'Nothing is switched on yet. Pick a category to look around.' : 'Nothing here.');
    const note = !q && S.tab === 'Kits' ? 'Bigger packages that rework a whole area of Firefox, with settings of their own.' : '';
    $('#list-note').hidden = !note;
    setText($('#list-note'), note);
    $('#all-off').hidden = q || !['on', 'all'].includes(S.tab) || !ready() || !S.pending.mods.size;

    const at = all.findIndex(i => S.view === 'item' && i.key === S.sel), glide = $('#glide');
    glide.style.opacity = at < 0 ? 0 : 1;
    if (at >= 0) glide.style.transform = `translateY(${box._rows.get(all[at].key).offsetTop}px)`;
  }

  // ------------------------------------------------------------ drawing: the right side
  // A pane is built once. Its `live` functions then keep it current, so typing or tabbing in it survives a change.
  let live = [], results = 0;
  const lively = fn => { live.push(fn); fn(); };
  const lead = t => el('p', { class: 'lead', text: t });

  function renderPane() {
    const key = { item: `${S.key}|${S.path}|${S.sel}|${ready()}`, result: `result|${S.result && (S.result.n || (S.result.n = ++results))}`,
      add: `add|${S.adding}|${S.key}|${S.error}`, review: `review|${S.path}` }[S.view];
    const pane = $('#pane');
    if (pane.dataset.key !== key) {
      pane.dataset.key = key;
      live = [];
      const at = S.sel.indexOf(':'), type = S.sel.slice(0, at), id = S.sel.slice(at + 1);
      const build = { review: reviewPane, result: resultPane, add: addPane }[S.view] || { mod: modPane, option: optionPane }[type] || (() => [el('p', { class: 'muted', text: 'Pick something from the list.' })]);
      pane.replaceChildren(el('div', { class: 'enter' }, ...build(id).filter(Boolean)));
      $('#detail').scrollTop = 0;
    } else live.forEach(fn => fn());
  }

  function switchFor(id) {
    const box = el('input', { type: 'checkbox', role: 'switch', 'aria-label': nameOf(id), onchange: () => { toggle(id, box.checked); render(); } });
    lively(() => {
      if (!ready()) return;
      box.checked = stateOf(id).on;
      box.disabled = S.rules.blocked(install(), S.pending, id);
    });
    return el('label', { class: 'switch' }, box);
  }

  // Screenshots are 1280 px wide. Shrinking one a lot in a single step skips pixels and breaks thin text,
  // so a much smaller copy is made in halving steps (every step averages neighbouring pixels).
  async function soften(img) {
    const width = img.getBoundingClientRect().width * (window.devicePixelRatio || 1);
    if (!width || width / img.naturalWidth >= 0.5 || img.src.startsWith('blob:')) return;
    let from = img, w = img.naturalWidth, h = img.naturalHeight;
    const step = (nw, nh) => {
      const c = Object.assign(document.createElement('canvas'), { width: nw, height: nh });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(from, 0, 0, nw, nh);
      from = c; w = nw; h = nh;
    };
    const scale = width * 1.4 / w, tw = Math.round(w * scale), th = Math.round(h * scale);
    while (w / 2 >= tw) step(Math.round(w / 2), Math.round(h / 2));
    if (w > tw) step(tw, th);
    const blob = await new Promise(r => from.toBlob(r, 'image/png'));
    if (blob) { img.src = URL.createObjectURL(blob); img.addEventListener('load', () => URL.revokeObjectURL(img.src), { once: true }); }
  }
  // The installer's download leaves pictures out, and the server redirects to GitHub's copy:
  // crossorigin keeps that one readable for soften(), too.
  function picture(src, alt) {
    const img = el('img', { class: 'pic', crossorigin: 'anonymous', src: `/file/${src}`, alt, decoding: 'async' });
    img.addEventListener('load', () => soften(img).catch(() => {}), { once: true });
    return img;
  }

  function comparison(mod) {
    const before = el('img', { src: `/file/${mod.compare.before}`, alt: `Firefox without ${mod.name}` });
    const after = el('img', { src: `/file/${mod.compare.after}`, alt: `Firefox with ${mod.name}` });
    const slider = el('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': `Slide to compare Firefox without and with ${mod.name}` });
    const box = el('figure', { class: 'compare glides', style: 'margin: 0' },
      el('div', { class: 'frame' }, before, el('div', { class: 'after' }, after), el('span', { class: 'edge' })), slider,
      el('div', { class: 'ends', 'aria-hidden': 'true' }, el('span', { text: 'Without' }), el('span', { text: `With ${mod.name}` })));
    const at = v => box.style.setProperty('--at', `${v}%`);
    at(100);
    before.addEventListener('load', () => {
      box.classList.toggle('tall', before.naturalWidth / before.naturalHeight < 2);
      setTimeout(() => at(slider.value), 150); // sweep in once, from "without" to the middle
    });
    slider.addEventListener('input', () => { box.classList.remove('glides'); at(slider.value); });
    return box;
  }

  const readmes = new Map();
  /** A mod's README, with the by-hand and maintainer sections folded. */
  function readme(mod) {
    const box = el('div', {}, el('p', { class: 'muted', text: 'Loading…' }));
    const base = mod.readme.replace(/README\.md$/, '');
    const draw = md => {
      const html = text => {
        const d = el('div', { class: 'md' });
        // renderMarkdown escapes the README's own HTML.
        d.innerHTML = window.renderMarkdown(text, { base, repoUrl: S.state.repoUrl, modIds: new Set(Object.keys(S.rules.byId)) });
        return d;
      };
      const { main, rest } = window.splitReadme(md, (mod.screenshot || '').replace(base, ''));
      box.replaceChildren(html(main));
      if (rest.trim()) {
        box.append(el('details', { class: 'fold' }, el('summary', { text: 'Show the full README' }),
          el('p', { class: 'muted', text: 'Any install steps here are for doing it by hand. The switch above does all of it, the loader included.' }), html(rest)));
      }
    };
    if (readmes.has(mod.readme)) draw(readmes.get(mod.readme));
    else {
      api(`/api/readme?path=${encodeURIComponent(mod.readme)}`).then(d => { readmes.set(mod.readme, d.markdown); draw(d.markdown); })
        .catch(e => box.replaceChildren(el('p', { class: 'error', text: `Couldn’t load the README. ${e.message}` })));
    }
    return box;
  }
  $('#pane').addEventListener('click', e => {
    const a = e.target.closest('a[data-mod]');
    if (a) { e.preventDefault(); select(`mod:${a.dataset.mod}`); }
  });

  /** What you typed as a proper value, or null. The server checks again. */
  function parsed(setting, text) {
    if (setting.type === 'number') {
      const n = Number(text.trim().replace(',', '.'));
      return text.trim() && Number.isInteger(n) && n >= setting.min && n <= setting.max ? n : null;
    }
    const t = text.trim();
    return /^[A-Za-z0-9][A-Za-z0-9 _-]{0,59}$/.test(t) ? t : null;
  }
  function settingRow(mod, s) {
    const id = `set-${s.key.replace(/[^a-z0-9]+/gi, '-')}`, err = el('p', { class: 'error', role: 'alert' });
    const set = v => edit(p => S.rules.setSetting(p, S.base, s.key, v));
    let start; // the value before typing: "99" passes through a valid 9 on its way to being refused
    const field = s.type === 'choice'
      ? el('select', { id, onchange: () => set(field.value) }, ...s.options.map(o => el('option', { value: o, text: o[0].toUpperCase() + o.slice(1) })))
      : el('input', { id, class: 'field', type: s.type, min: s.min, max: s.max, step: s.type === 'number' ? 1 : null, spellcheck: 'false', autocomplete: 'off',
        onfocus: () => { start = S.rules.valueOf(s.key, S.pending); },
        // While typing, so that Apply is ready before it's pressed.
        oninput: () => { const v = parsed(s, field.value); if (v != null) { setText(err, ''); set(v); } },
        onchange: () => {
          if (parsed(s, field.value) != null) return;
          setText(err, s.type === 'number' ? `Use a whole number from ${s.min} to ${s.max}.` : 'Use letters, digits, spaces, - and _ only.');
          set(start);
          field.value = start;
        } });
    const reset = button('Default', () => { setText(err, ''); set(s.default); field.value = s.default; }, 'btn quiet', { 'aria-label': `${s.name}: back to the default, ${s.default}` });
    const row = el('div', { class: 'setting' }, el('label', { for: id }, s.name, el('small', { text: s.help })),
      el('div', { class: 'control' }, field, el('span', { class: 'unit', text: s.unit }), reset), err);
    lively(() => {
      if (!ready()) return;
      const v = S.rules.valueOf(s.key, S.pending), on = stateOf(mod.id).on;
      if (document.activeElement !== field) field.value = v;
      field.disabled = !on || S.busy;
      reset.disabled = !on || S.busy || v === s.default;
      row.hidden = !S.rules.settingsOf(mod.id, S.pending.variants).includes(s);
    });
    return row;
  }
  function settingsFor(mod) {
    if (!mod.settings.length || !ready()) return null;
    const note = el('p', { class: 'muted small' }), box = el('section', { class: 'settings' }, el('h3', { text: 'Settings' }), note, ...mod.settings.map(s => settingRow(mod, s)));
    lively(() => {
      if (!ready()) return;
      box.hidden = !S.rules.settingsOf(mod.id, S.pending.variants).length;
      setText(note, !stateOf(mod.id).on ? 'Switch the mod on to change these.'
        : mod.kind === 'js' && mod.settings.some(s => s.key in S.pending.settings) ? 'What you set here is set again each time Firefox starts, so change it here and not in about:config.'
          : 'Changes take effect after Apply and a restart. Updates keep them.');
    });
    return box;
  }

  function modPane(id) {
    const mod = S.rules.byId[id];
    if (!mod) return [el('p', { class: 'muted', text: 'This mod isn’t in the collection any more.' })];
    const fact = (name, ...value) => [el('dt', { text: name }), el('dd', {}, ...value)];
    const link = other => button(nameOf(other), () => select(`mod:${other}`), 'link');
    const tag = el('p', { class: 'tag' });
    lively(() => { const t = tagOf(id); setText(tag, [t.text, t.sub].filter(Boolean).join('. ')); setAttr(tag, 'data-tone', t.tone); tag.hidden = !tag.textContent; });

    const facts = el('dl', { class: 'facts' });
    if (mod.variants.length && ready()) {
      const pick = el('select', { 'aria-label': 'Style', onchange: () => edit(p => S.rules.setVariant(p, id, pick.value)) },
        ...mod.variants.map(v => el('option', { value: v.file, text: v.label })));
      lively(() => { if (ready()) pick.value = S.rules.variantOf(id, S.pending.variants); });
      facts.append(...fact('Style', pick));
    }
    const known = ids => S.rules.known(ids);
    if (known(mod.requires).length) facts.append(...fact('Needs', ...known(mod.requires).map(link), el('span', { class: 'muted', text: 'added for you' })));
    if (known(mod.conflicts).length) facts.append(...fact('Not with', ...known(mod.conflicts).map(link)));
    if (known(mod.optional).length && ready()) {
      const [dt, dd] = fact('Better with');
      const extra = el('span');
      dd.append(extra, ' ', button('Add', () => edit(p => {
        const on = S.rules.closure(p.mods);
        known(mod.optional).filter(o => !on.has(o)).forEach(o => S.rules.toggle(p, o, true));
      }), 'link'));
      lively(() => {
        if (!ready()) return;
        const on = S.rules.closure(S.pending.mods), missing = known(mod.optional).filter(o => !on.has(o));
        dt.hidden = dd.hidden = !on.has(id) || !missing.length;
        setText(extra, names(missing));
      });
      facts.append(dt, dd);
    }
    if (mod.kind === 'kit') facts.append(...fact('Settings', 'It has its own. Its README, below, says where they are.'));
    facts.append(...fact('Checked on', mod.tested || 'Not recorded yet'), ...fact('Type', { css: 'CSS, the safest kind of mod', js: 'Script, run by the loader', kit: 'Kit, run by the loader' }[mod.kind]));
    if (mod.author) facts.append(...fact('By', mod.authorUrl ? el('a', { href: mod.authorUrl, target: '_blank', rel: 'noopener', text: mod.author }) : mod.author));

    return [el('div', { class: 'head' }, el('h2', { text: mod.name }), ready() ? switchFor(id) : null), tag, lead(mod.description),
      mod.compare ? comparison(mod) : mod.screenshot ? picture(mod.screenshot, `Firefox with ${mod.name}`) : null, facts, settingsFor(mod), readme(mod)];
  }

  function optionPane(id) {
    const inst = install(), o = OPTIONS.find(x => x.id === id);
    if (!o || !o.when()) return [el('p', { class: 'muted', text: 'Pick something from the list.' })];
    const head = el('h2', { text: o.name });
    if (id === 'files') {
      const p = S.prof;
      return [head, lead('This page changes only what it put into the profile. Your own rules in userChrome.css and userContent.css, outside the marked block at the top, and your own scripts stay as they are.'),
        el('p', {}, mono(p.chrome)),
        el('h3', { text: 'Your own scripts' }), p.unknown.length ? el('div', { class: 'md' }, el('ul', {}, ...p.unknown.map(u => el('li', {}, mono(u))))) : el('p', { class: 'muted', text: 'None found.' }),
        el('h3', { text: 'Mods you edited' }), el('p', { class: 'muted', text: p.edited.length ? `You changed the files of ${names(S.rules.known(p.edited))}. The next Apply puts the originals back, and moves your version into the firefox-mods-backup folder in the folder above.`
          : 'If you edit a mod’s files, Apply moves your version into the firefox-mods-backup folder in the folder above before it puts the originals back.' })];
    }
    if (id === 'more') {
      const link = (path, text) => el('a', { href: `${S.state.repoUrl}/tree/main/${path}`, target: '_blank', rel: 'noopener', text });
      return [head, lead('These aren’t installed from here. Each page explains how to use it.'),
        el('div', { class: 'md' }, el('ul', {}, el('li', {}, link('config', 'Preference snippets'), ': user.js files for desktop and Android'),
          el('li', {}, link('forks', 'Firefox-based browsers'), ': fixes for Floorp'), el('li', {}, link('docs', 'Tips and fixes'), ': how userChrome.css works, and what to do when it doesn’t')))];
    }
    if (id === 'update') {
      const raw = S.state.repoUrl.replace('https://github.com/', 'https://raw.githubusercontent.com/') + '/main/install.';
      const win = S.state.platform === 'windows', cmd = win ? `irm ${raw}ps1 | iex` : `curl -fsSL ${raw}sh | sh`;
      const copy = button('Copy', async () => {
        try { await navigator.clipboard.writeText(cmd); setText(copy, 'Copied'); } catch (e) { setText(copy, 'Select and copy it'); }
        setTimeout(() => setText(copy, 'Copy'), 1800);
      }, 'btn quiet');
      return [head, lead(`Your mods live in your profile, so updates keep them. An update or reinstall can remove the loader that runs script mods and kits. If they stop, open Firefox Mods from your ${{ windows: 'Start menu', mac: 'Desktop', linux: 'applications menu' }[S.state.platform]}, or paste this line into ${win ? 'PowerShell' : 'Terminal'} again, and press Re-apply.`),
        el('div', { class: 'command' }, el('code', { text: cmd }), copy)];
    }
    if (id === 'where') {
      const hook = S.prof && S.prof.hook;
      return [head, el('dl', { class: 'facts' }, el('dt', { text: 'Your choices' }), el('dd', {}, mono(S.state.dataDir)),
        ...(inst ? [el('dt', { text: 'This Firefox' }), el('dd', {}, mono(inst.location), el('div', { text: `${inst.label} ${inst.version}` }))] : []),
        ...(S.path ? [el('dt', { text: 'This profile' }), el('dd', {}, mono(S.path))] : []),
        ...(hook && hook.file ? [el('dt', { text: 'The loader' }), el('dd', {}, mono(hook.file), el('div', { text: hook.installed ? 'In place' : 'Not installed' }))] : []))];
    }
    return [head, lead('This takes out every mod this page installed in this profile, right away. Your own CSS, scripts and settings are not touched.'), button('Remove all mods…', removeAll, 'btn danger')];
  }

  function reviewPane() {
    const title = (text, sub) => el('div', {}, el('h2', { text }), sub);
    const now = el('p', { class: 'muted' }), next = el('p', { class: 'muted' }), rows = el('div'), none = el('p', { class: 'muted', text: 'No mods on either side. Tick one in the list and it appears here.' });
    const also = el('div'), tail = el('div');
    const cell = (cls, id) => el('div', { class: `cell ${cls}` }, icon(S.rules.byId[id].category, 18), el('b', { text: nameOf(id), title: nameOf(id) }));
    const style = (id, file) => (S.rules.byId[id].variants.find(v => v.file === file) || {}).label || file;
    lively(() => {
      if (!ready()) return;
      const r = S.rules.review(S.prof, S.pending, S.base), ch = changes();
      setText(now, plural(r.filter(x => x.st !== 'new').length, 'mod'));
      setText(next, plural(r.filter(x => x.st !== 'gone').length, 'mod'));
      none.hidden = r.length > 0;
      sync(rows, r.map(x => ({ key: x.id, ...x })), x => {
        const row = el('div', { class: 'two flow' }, cell('now', x.id), el('div', { class: 'wire', 'aria-hidden': 'true' }, el('i')), cell('next', x.id));
        row._act = el('span');
        row.lastChild.append(row._act);
        return row;
      }, (row, x) => {
        if (row.dataset.st === x.st) return;
        const held = row.contains(document.activeElement);
        row.dataset.st = x.st;
        row._act.replaceChildren(x.st === 'gone' ? button('Keep', () => toggle(x.id, true), 'btn quiet', { 'aria-label': `Keep ${nameOf(x.id)}` })
          : el('button', { type: 'button', class: 'x', 'aria-label': `Turn off ${nameOf(x.id)}`, onclick: () => toggle(x.id, false) }, icon('x', 16)));
        if (held) row._act.firstChild.focus();
      });
      const line = (key, name, value, from) => ({ key: `${key}|${from == null ? '' : from}|${value}`, name, value, from });
      const extra = [
        ...ch.styles.map(id => line(`s${id}`, `${nameOf(id)} style`, style(id, S.rules.variantOf(id, S.pending.variants)), style(id, S.rules.variantOf(id, S.base.variants)))),
        ...ch.settings.map(c => { const s = S.rules.settings[c.key], show = v => `${v}${s.unit ? ' ' + s.unit : ''}`; return line(c.key, `${nameOf(c.id)}: ${s.name}`, show(c.to), show(c.from)); }),
        ...ch.updates.map(id => line(`u${id}`, nameOf(id), 'the new version')),
        ...(ch.loaderUpdate ? [line('loader', 'The loader', 'the new version')] : []),
        ...ch.adopt.map(id => line(`a${id}`, nameOf(id), 'taken over, with this version')),
      ];
      also.hidden = !extra.length;
      if (!also.firstChild) { also.append(el('h3', { text: 'Also changing' })); also._start = also.firstChild; }
      sync(also, extra, x => el('p', { class: 'also' }, el('b', { text: x.name }), el('span', {}, x.from != null ? el('span', { class: 'muted', text: `${x.from} → ` }) : null, x.value)), () => {});
      const admin = S.rules.needsPermission(install(), S.prof, S.pending), sig = `${ch.edited}|${ch.drop}|${admin}`;
      if (tail.dataset.sig !== sig) {
        tail.dataset.sig = sig;
        tail.replaceChildren(...[
          ch.edited.length ? el('div', { class: 'warn' }, el('p', { text: `You edited the files of ${names(ch.edited)}. Applying puts the originals back and moves your version into the firefox-mods-backup folder.` }), button('Where that is', () => select('option:files'), 'link')) : null,
          ch.drop.length ? el('p', { class: 'muted', style: 'margin-top: 18px', text: `${names(ch.drop)} ${ch.drop.length === 1 ? 'was' : 'were'} installed by hand. The files move into the firefox-mods-backup folder.` }) : null,
          admin ? el('p', { class: 'muted', style: 'margin-top: 18px', text: 'Your computer will ask for permission, because the loader goes into Firefox’s program folder. It asks only once.' }) : null].filter(Boolean));
      }
    });
    return [el('div', { class: 'two', style: 'align-items: end; margin-bottom: 14px' }, title('Now', now), el('span'), title('After a restart', next)), none, rows, also, tail];
  }

  function resultPane() {
    const r = S.result;
    const restart = r.running ? 'Restart Firefox to see the difference: close every Firefox window, then open it again.' : 'Open Firefox to see the difference.';
    return [el('div', { class: `result${r.ok ? '' : ' failed'}` }, el('span', { class: 'badge' }, icon(r.ok ? 'on' : 'alert', 26)), el('h2', { class: 'big', text: r.title }),
      lead(r.ok ? restart : `${r.text}\n\nYour choices are still here.`),
      el('div', { class: 'actions' }, r.ok ? null : button('Try again', r.again, 'btn go'), button(r.ok ? 'Got it' : 'Back to the mods', () => show('item'), r.ok ? 'btn go' : 'btn')),
      r.log ? el('details', {}, el('summary', { text: 'Show details' }), el('pre', { text: r.log })) : null)];
  }

  function addPane() {
    const st = S.state, firefox = S.adding === 'installs', has = firefox ? st.installs.length : st.profiles.length;
    const usual = {
      installs: { windows: 'Usually C:\\Program Files\\Mozilla Firefox. For Zen, C:\\Program Files\\Zen Browser. For a portable Firefox, the folder that holds firefox.exe, such as D:\\FirefoxPortable\\App\\Firefox64.',
        mac: 'Usually /Applications/Firefox.app, or ~/Applications/Firefox Nightly.app.', linux: 'Usually /usr/lib/firefox or /opt/firefox.' },
      profiles: { windows: 'Usually C:\\Users\\you\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\xxxxxxxx.default-release',
        mac: 'Usually ~/Library/Application Support/Firefox/Profiles/xxxxxxxx.default-release', linux: 'Usually ~/.mozilla/firefox/xxxxxxxx.default-release' },
    }[S.adding][st.platform];
    const what = firefox ? 'Firefox' : 'a Firefox profile';
    const title = S.error ? 'There’s a problem with this profile' : has ? (firefox ? 'Add a Firefox folder' : 'Add a profile folder') : `We couldn’t find ${what}`;
    const how = firefox ? 'Use this for a portable Firefox, or one installed somewhere unusual.' : 'In the Firefox you want to mod, open about:support and copy the path shown under Profile Folder.';
    const text = S.error ? `${S.error}\n\nPick another one at the top, or add a folder.` : has ? how
      : firefox ? 'If it’s installed somewhere unusual, or you use a portable copy, show us where it is. You can read about the mods without it.' : `Start Firefox once so it creates one, then reload this page. Or show us the folder. ${how}`;
    const field = el('input', { class: 'field', id: 'add-path', type: 'text', placeholder: 'Paste a folder path', spellcheck: 'false', autocomplete: 'off', required: true });
    const err = el('p', { class: 'error', role: 'alert' }), kind = S.adding;
    const form = el('form', { class: 'form', onsubmit: async e => {
      e.preventDefault();
      setText(err, '');
      try {
        const res = await api(`/api/${kind}`, { path: field.value });
        S.state = await api('/api/state');
        if (kind === 'installs') {
          const added = S.state.installs.find(i => i.location === res.location);
          await switchTo(added ? added.key : S.key);
        } else await switchTo(S.key || (S.state.installs[0] || {}).key, res.path);
      } catch (ex) { if (ex.offline) lost(); else setText(err, ex.message); }
    } }, el('label', { for: 'add-path', text: firefox ? 'Firefox folder, or the program itself' : 'Profile folder' }), field, err, el('p', { class: 'muted small', text: usual }),
    el('div', { class: 'actions' }, el('button', { class: 'btn go', text: 'Add folder' }), ready() ? button('Cancel', () => show('item'), 'btn quiet') : null));
    const intro = lead(text);
    intro.style.whiteSpace = 'pre-line';
    return [el('h2', { class: 'big', text: title }), intro, form];
  }

  // ------------------------------------------------------------ drawing: footer
  function renderFoot() {
    const ch = changes(), just = ch.reapply && !ch.picked;
    $('#foot').dataset.busy = S.busy;
    setText($('#foot-text'), S.busy ? (ready() && S.rules.needsPermission(install(), S.prof, S.pending) ? 'Applying. Your computer will ask for permission, because the loader goes into Firefox’s program folder.' : 'Applying…')
      : S.note || (S.loading ? 'Loading…' : !ready() ? (install() ? 'Add a profile folder to switch mods on.' : 'Add a Firefox folder to switch mods on.') : just ? 'Your mods are waiting for their loader.'
        : ch.count ? `${plural(ch.count, 'change')} waiting. ${S.prof.inUse ? 'Firefox is open, which is fine: restart it afterwards.' : 'Nothing changes until you apply.'}` : 'Firefox matches your choices.'));
    const review = $('#review');
    review.hidden = !ready() || S.busy || (!ch.any && S.view !== 'review');
    setAttr(review, 'aria-pressed', String(S.view === 'review'));
    setText(review, S.view === 'review' ? 'Close review' : 'Review');
    $('#undo').hidden = S.busy || !ch.picked;
    const go = $('#apply');
    go.disabled = S.busy || !ch.any;
    setText(go, S.busy ? 'Applying…' : just ? 'Re-apply' : ch.reapply ? `Re-apply with ${plural(ch.picked, 'change')}` : ch.any ? `Apply ${plural(ch.count, 'change')}` : 'Nothing to apply');
  }

  function render() {
    if (S.closed || !S.rules || !S.state) return;
    if (!ready() && S.view === 'review') S.view = 'item';
    renderTop();
    renderNotice();
    renderNav();
    renderList();
    renderPane();
    renderFoot();
  }

  // ------------------------------------------------------------ loading
  /** Start over from what's saved and what the profile has. Also how Undo works. */
  function resetChoices() {
    S.pending = S.prof ? S.rules.start(S.prof) : null;
    S.base = S.prof ? S.rules.baseline(S.prof) : null;
    S.note = '';
  }
  let asked = 0;
  /** Read the chosen profile. An answer that comes after another profile was chosen is dropped. */
  async function loadProfile() {
    const mine = ++asked, inst = install();
    let prof = null, error = '';
    if (inst && S.path) {
      S.loading = mine;
      try {
        prof = await api(`/api/profile?firefox=${encodeURIComponent(inst.location)}&profile=${encodeURIComponent(S.path)}`);
      } catch (e) {
        if (e.offline) throw e;
        error = e.message;
      }
    }
    if (mine !== asked) return false;
    S.loading = 0;
    S.prof = prof;
    S.error = error;
    resetChoices();
    return true;
  }
  /** Profiles in Zen's own folder are for Zen, those in Firefox's for Firefox; ones added by hand fit both. */
  const fits = p => p.zen === undefined || !install() || p.zen === install().zen;
  /** The mods on offer: with Zen chosen the ones made to work there, else all but those only for Zen. */
  function offerMods() {
    const zen = !!(install() && install().zen);
    if (S.rules && S.zen === zen) return;
    const first = !S.rules;
    S.zen = zen;
    S.rules = new Rules(S.mods.filter(m => zen ? m.zen : !m.zenOnly));
    S.categories = S.allCategories.filter(c => S.rules.mods.some(m => m.category === c));
    if (first) return;
    S.tab = S.categories[0];
    S.sel = (itemsFor(S.tab)[0] || {}).key || '';
  }
  /** Choose a Firefox and a profile: the one given, else the one used with it last, else its own. */
  function choose(key, path) {
    S.key = key || null;
    offerMods();
    const inst = install(), has = p => p && S.state.profiles.some(x => x.path === p && fits(x));
    S.path = [path, recall('fm-profile:' + key), inst && inst.profile, (S.state.profiles.find(fits) || {}).path].find(has) || null;
    if (key) remember('fm-install', key);
    if (key && path) remember('fm-profile:' + key, path);
  }
  async function open() {
    S.prof = S.pending = S.base = null;
    S.error = '';
    if (S.view !== 'add') S.view = 'item';
    const loaded = loadProfile();
    render();
    if (!await loaded) return;
    if (!ready()) S.adding = install() ? 'profiles' : 'installs';
    show(ready() ? 'item' : 'add');
  }
  async function switchTo(key, path) {
    if (S.busy) return;
    if (changes().picked && !await ask('Leave these changes?', 'You have changes waiting for this profile. They are lost if you switch now.', 'Switch anyway')) { show('item'); return; }
    choose(key, path);
    try { await open(); } catch (e) { lost(); }
  }
  async function forget(kind, path) {
    if (S.busy) return;
    try {
      await api('/api/forget', { kind, path });
      S.state = await api('/api/state');
      if (install() && profile()) { render(); return; }
      choose(install() ? S.key : (S.state.installs[0] || {}).key);
      await open();
    } catch (e) { if (e.offline) lost(); else { S.note = e.message; render(); } }
  }

  async function init() {
    if (!TOKEN) return fullPage('Open this page from the terminal window', 'This address is missing its key. Use the address printed in the terminal, or run the install command again.');
    try {
      const mods = await api('/api/mods');
      S.mods = mods.mods.sort((a, b) => a.name.localeCompare(b.name));
      S.allCategories = mods.categories;
      S.state = await api('/api/state');
      offerMods();
      $('#repo-link').href = S.state.repoUrl;
      setText($('#ref'), S.state.ref ? `Version ${S.state.ref}` : '');
      const tab = recall('fm-tab'), last = recall('fm-install');
      S.tab = tab === 'on' || !itemsFor(tab).length ? S.categories[0] : tab;
      S.sel = (itemsFor(S.tab)[0] || {}).key || '';
      choose(S.state.installs.some(i => i.key === last) ? last : (S.state.installs[0] || {}).key);
      await open();
    } catch (e) {
      return e.offline ? lost() : fullPage('The page couldn’t load', e.message, 'Run the install command again.');
    }

    // Keep the server alive while the page is open, and notice when it's gone.
    let missed = 0;
    const ping = () => { if (!S.closed) api('/api/ping', {}).then(() => { missed = 0; }, e => { if (e.offline && ++missed >= 2 && !S.closed) lost(); }); };
    ping();
    setInterval(ping, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
    window.addEventListener('pagehide', () => navigator.sendBeacon(`/api/bye?t=${encodeURIComponent(TOKEN)}`, ''));
    window.addEventListener('beforeunload', e => { if (!S.closed && changes().picked) { e.preventDefault(); e.returnValue = ''; } });
  }

  $('#search').addEventListener('input', e => { S.query = e.target.value; $('#body').dataset.show = 'list'; $('#items').scrollTop = 0; render(); });
  $('#all-off').addEventListener('click', () => edit(p => S.rules.allOff(p)));
  $('#review').addEventListener('click', () => show(S.view === 'review' ? 'item' : 'review'));
  $('#undo').addEventListener('click', () => { resetChoices(); S.note = 'Put back the way it was.'; render(); });
  $('#apply').addEventListener('click', apply);
  $('#back').addEventListener('click', () => { if (S.view !== 'item') show('item'); else { $('#body').dataset.show = 'list'; render(); } });
  $('#ask-no').addEventListener('click', () => $('#ask').close());
  $('#ask').addEventListener('click', e => { if (e.target === $('#ask')) $('#ask').close(); });
  $('#quit').addEventListener('click', async () => {
    if (changes().picked && !await ask('Close without applying?', 'You have changes waiting. They are lost if you close now.', 'Close anyway')) return;
    S.closed = true;
    try { await api('/api/quit', {}); } catch (e) { /* already gone */ }
    fullPage('All done. You can close this tab.', 'To change your mods later, open Firefox Mods again or run the same command.');
  });

  init();
})();
