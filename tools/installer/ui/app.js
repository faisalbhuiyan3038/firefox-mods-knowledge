(function () {
  'use strict';

  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
  history.replaceState(null, '', location.pathname); // keep the token out of the address bar
  sessionStorage.setItem('fm-token', token || sessionStorage.getItem('fm-token') || '');
  const TOKEN = token || sessionStorage.getItem('fm-token');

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

  const S = {
    state: null, mods: [], byId: {},
    installKey: null, profilePath: null, prof: null, profError: null,
    pending: null, baseline: null,
    tab: 'js', query: '', onlyOn: false,
  };

  // ------------------------------------------------------------ API
  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Token': TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // ------------------------------------------------------------ model
  const install = () => S.state && S.state.installs.find(i => i.key === S.installKey);
  const profile = () => S.state && S.state.profiles.find(p => p.path === S.profilePath);
  const ready = () => !!(install() && S.prof && !S.profError);

  function closure(ids) {
    const out = new Set();
    const stack = [...ids];
    while (stack.length) {
      const id = stack.pop();
      if (out.has(id) || !S.byId[id]) continue;
      out.add(id);
      stack.push(...S.byId[id].requires);
    }
    return out;
  }

  function neededBy(id, picked) {
    return [...picked].filter(p => p !== id && closure([p]).has(id));
  }

  // A uc.js mod or kit can't run where Firefox's program folder can't take the loader (Snap, Flatpak).
  function blocked(mod) {
    const inst = install();
    return mod.needsLoader && inst && !inst.jsSupported;
  }

  // Card thumbnails: screenshots are wide, so each card gets a copy shrunk in halving steps
  // (every step averages neighbouring pixels), which keeps thin text and lines from turning jagged.
  // A picture left out of the download comes from GitHub (the server redirects there): crossorigin
  // keeps the canvas readable for that copy too, so it can still be swapped for the sharpened one.
  const sharp = new Map();
  function thumb(src, alt) {
    const img = el('img', { class: 'thumb', crossorigin: 'anonymous', src: sharp.get(src) || src, alt, loading: 'lazy', decoding: 'async' });
    if (!sharp.has(src)) img.addEventListener('load', () => shrink(img, src), { once: true });
    return img;
  }
  async function shrink(img, src) {
    const box = img.getBoundingClientRect();
    if (!box.width || sharp.has(src)) return;
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.max(box.width * dpr / img.naturalWidth, box.height * dpr / img.naturalHeight) * 1.5;
    if (scale >= 0.6) return;
    let from = img, w = img.naturalWidth, h = img.naturalHeight;
    const tw = Math.round(w * scale), th = Math.round(h * scale);
    const step = (nw, nh) => {
      const c = Object.assign(document.createElement('canvas'), { width: nw, height: nh });
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(from, 0, 0, nw, nh);
      from = c; w = nw; h = nh;
    };
    while (w / 2 >= tw) step(Math.round(w / 2), Math.round(h / 2));
    step(tw, th);
    const blob = await new Promise(r => from.toBlob(r, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    sharp.set(src, url);
    document.querySelectorAll('img.thumb').forEach(i => { if (i.getAttribute('src') === src) i.src = url; });
  }

  // Start from what was picked here last time, else from what the profile has now (by hand included).
  function startSelection(prof) {
    const sel = prof.selection || {};
    const live = [...prof.mods, ...prof.found];
    return {
      mods: new Set((sel.mods != null ? sel.mods : live).filter(id => S.byId[id])),
      variants: { ...(sel.variants || {}), ...(prof.variants || {}) },
    };
  }

  function baselineFor(prof) {
    return { effective: new Set([...prof.mods, ...prof.found]), variants: { ...(prof.variants || {}) } };
  }

  function sameSet(a, b) { return a.size === b.size && [...a].every(x => b.has(x)); }

  function variantOf(mod, variants) {
    return mod.variants.length ? (variants[mod.id] || mod.defaultVariant) : null;
  }

  function changes() {
    if (!ready() || !S.pending) return { add: [], remove: [], changed: [], update: [], any: false };
    const now = closure(S.pending.mods);
    const before = S.baseline.effective;
    const add = [...now].filter(id => !before.has(id));
    const remove = [...before].filter(id => !now.has(id) && S.byId[id]);
    const changed = [...now].filter(id => before.has(id) && S.byId[id].variants.length &&
      variantOf(S.byId[id], S.pending.variants) !== variantOf(S.byId[id], S.baseline.variants));
    // Mods installed by hand are taken over (updated) by the next Apply.
    const adopt = S.prof.found.length > 0 && S.prof.found.some(id => now.has(id));
    const reapply = S.prof.needsReapply && [...now].some(id => S.byId[id].needsLoader);
    // Applied mods whose files this copy of the collection has newer versions of; Apply copies them again.
    const update = (S.prof.outdated || []).filter(id => now.has(id) && S.byId[id] && !changed.includes(id));
    const loaderUpdate = !!S.prof.loaderOutdated && [...now].some(id => S.byId[id].needsLoader);
    return { add, remove, changed, update, loaderUpdate, adopt, reapply,
      any: !!(add.length || remove.length || changed.length || update.length || loaderUpdate || adopt || reapply) };
  }

  // ------------------------------------------------------------ actions
  function toggle(id, on) {
    const mod = S.byId[id];
    if (on) {
      const clash = (mod.conflicts || []).filter(c => closure(S.pending.mods).has(c));
      if (clash.length) {
        const names = clash.map(c => S.byId[c] ? S.byId[c].name : c).join(' and ');
        if (!confirm(`${mod.name} and ${names} change the same parts of Firefox, so only one can be on.\n\nTurn off ${names} and turn on ${mod.name}?`)) {
          render();
          return;
        }
        clash.forEach(c => S.pending.mods.delete(c));
      }
      S.pending.mods.add(id);
    } else {
      S.pending.mods.delete(id);
    }
    render();
  }

  function needsAdmin() {
    const inst = install();
    const loader = [...closure(S.pending.mods)].some(id => S.byId[id].needsLoader);
    return loader && inst && !inst.writable && !(S.prof.hook && S.prof.hook.installed);
  }

  async function apply() {
    const inst = install();
    if (!ready()) return;
    showBusy(needsAdmin()
      ? 'Applying… Your computer will ask for permission once: the loader that runs Features and Kits goes into Firefox\'s program folder.'
      : 'Applying…');
    try {
      const res = await api('/api/apply', {
        firefox: inst.location, profile: S.profilePath,
        mods: [...S.pending.mods], variants: S.pending.variants,
      });
      await loadProfile();
      const nothing = !closure(S.pending.mods).size;
      showResult(nothing ? 'All mods removed' : 'Done!', restartText(res.running, nothing), res.log);
    } catch (e) {
      await loadProfile().catch(() => {});
      showResult('That didn\'t work', [el('p', { text: e.message })], '', true);
    } finally {
      hideBusy();
    }
  }

  async function removeAll() {
    const inst = install();
    if (!ready()) return;
    if (!confirm('Remove every mod this page installed in this profile?\n\nYour own userChrome.css rules, other scripts and your settings are not touched.')) return;
    showBusy('Removing mods…');
    try {
      const res = await api('/api/remove', { firefox: inst.location, profile: S.profilePath });
      await loadProfile();
      showResult('Firefox is back to normal', restartText(res.running, true), res.log);
    } catch (e) {
      showResult('That didn\'t work', [el('p', { text: e.message })], '', true);
    } finally {
      hideBusy();
    }
  }

  function restartText(running, removed) {
    const what = removed ? 'Firefox goes back to normal' : 'your mods show up';
    return [
      el('p', {}, running
        ? el('span', {}, el('b', { text: 'Restart Firefox' }), ` (close every Firefox window, then open it again) and ${what}.`)
        : `Open Firefox and ${what}.`),
      removed ? null : el('p', { class: 'muted', text: 'Some mods have settings: open a mod\'s Read more to see them.' }),
    ];
  }

  // ------------------------------------------------------------ rendering
  function render() {
    renderPickers();
    renderBanners();
    renderCounts();
    const view = $('#view');
    view.replaceChildren();
    $('#toolbar').hidden = S.tab === 'more';
    if (S.tab === 'more') view.append(moreView());
    else if (!ready()) view.append(notReadyView());
    else view.append(modsView());
    renderBar();
  }

  function renderPickers() {
    const st = S.state;
    const installs = (st && st.installs) || [];
    const sel = $('#install');
    sel.replaceChildren(...installs.map(i => el('option', { value: i.key, selected: i.key === S.installKey },
      `${i.label} ${i.version} — ${i.location}`)));
    sel.disabled = installs.length < 2;
    $('#install-box').classList.toggle('empty', !installs.length);

    const inst = install();
    const profs = (st && st.profiles) || [];
    const psel = $('#profile');
    psel.replaceChildren(...profs.map(p => el('option', { value: p.path, selected: p.path === S.profilePath },
      `${p.name}${inst && inst.ownProfile && inst.ownProfile === p.path ? ' (this Firefox\'s own)' : ''}${p.inUse ? ' · open now' : ''}`)));
    psel.disabled = profs.length < 2;
    $('#profile-box').classList.toggle('empty', !profs.length);
    $('#profile-hint').textContent = S.profilePath ? S.profilePath : '';

    const pill = $('#pill');
    pill.className = 'pill';
    if (!ready()) { pill.textContent = S.profError ? 'Problem' : ''; if (S.profError) pill.classList.add('bad'); return; }
    if (S.prof.needsReapply) { pill.textContent = 'Loader missing'; pill.classList.add('warn'); return; }
    const n = S.prof.mods.length + S.prof.found.length;
    pill.textContent = n ? (n === 1 ? '1 mod on' : `${n} mods on`) : 'No mods yet';
    if (n) pill.classList.add('ok');
  }

  function banner(kind, ...content) { return el('div', { class: `banner ${kind}` }, ...content); }

  function renderBanners() {
    const box = $('#banners');
    box.replaceChildren();
    const inst = install();
    if (!inst || !ready()) return;
    const p = S.prof;
    if (!inst.jsSupported) {
      box.append(banner('info', el('div', {}, el('b', { text: `This Firefox is a ${inst.sandboxed} package. ` }),
        'Look tweaks work. Features and Kits need the loader in Firefox\'s program folder, which a ' + inst.sandboxed +
        ' package doesn\'t allow: use the Firefox from mozilla.org or your distribution\'s regular package for those.')));
    }
    if (p.needsReapply) {
      box.append(banner('warn',
        el('div', {}, el('b', { text: 'The loader that runs your Features and Kits is missing from this Firefox. ' }),
          'A Firefox update or reinstall can remove it. Press Re-apply to put it back.'),
        el('button', { class: 'primary', onclick: apply, text: 'Re-apply' })));
    }
    if (p.otherFirefox) {
      box.append(banner('info', el('div', {}, el('b', { text: 'This profile was set up with another Firefox: ' }), p.firefox,
        '. Applying here puts the loader into the Firefox chosen above.')));
    }
    const ch = changes();
    if (ch.update.length || ch.loaderUpdate) {
      box.append(banner('info',
        el('div', {}, el('b', { text: 'Updates are ready: ' }),
          [...ch.update.map(id => S.byId[id].name), ...(ch.loaderUpdate ? ['the loader'] : [])].join(', ') + '. ',
          'Press Update to install them. Your settings are kept.'),
        el('button', { class: 'primary', onclick: apply, text: 'Update' })));
    }
    if (p.found.length) {
      box.append(banner('info', el('div', {}, el('b', { text: 'Found mods from this collection that were installed by hand: ' }),
        p.found.map(id => S.byId[id].name).join(', ') + '. ',
        'They\'re switched on below. Apply takes them over, updating them to this version.')));
    }
    if (p.unknown.length) {
      box.append(banner('subtle', `Other scripts in your profile are left alone: ${p.unknown.join(', ')}.`));
    }
    if (p.inUse) {
      box.append(banner('subtle', 'Firefox is open with this profile. That\'s fine: apply your changes, then restart Firefox.'));
    }
  }

  function renderCounts() {
    const on = S.pending ? closure(S.pending.mods) : new Set();
    for (const kind of ['js', 'kit', 'css']) {
      const n = [...on].filter(id => S.byId[id] && S.byId[id].kind === kind).length;
      document.querySelector(`[data-count="${kind}"]`).textContent = n || '';
    }
    for (const b of document.querySelectorAll('[role="tab"]')) b.setAttribute('aria-selected', b.dataset.tab === S.tab);
  }

  function renderBar() {
    const ch = changes();
    const bar = $('#bar');
    bar.hidden = !ch.any;
    document.body.classList.toggle('has-bar', ch.any);
    if (!ch.any) return;
    const names = ids => ids.map(id => S.byId[id].name);
    const parts = [];
    if (ch.add.length) parts.push(`${ch.add.length} to add`);
    if (ch.remove.length) parts.push(`${ch.remove.length} to remove`);
    if (ch.changed.length) parts.push(`${ch.changed.length} changed`);
    if (ch.update.length) parts.push(`${ch.update.length} to update`);
    else if (ch.loaderUpdate) parts.push('loader to update');
    const onlyReapply = (ch.reapply || ch.adopt) && !ch.add.length && !ch.remove.length && !ch.changed.length &&
      !ch.update.length && !ch.loaderUpdate;
    if (onlyReapply) parts.splice(0, parts.length, ch.reapply ? 'Re-apply your mods' : 'Take over the mods installed by hand');
    // Only updates pending: nothing to discard, the selection is already what's installed.
    $('#discard').hidden = onlyReapply || !(ch.add.length || ch.remove.length || ch.changed.length);
    const t = $('#bar-text');
    t.textContent = parts.join(' · ');
    t.title = [...(ch.add.length ? ['Add: ' + names(ch.add).join(', ')] : []),
      ...(ch.remove.length ? ['Remove: ' + names(ch.remove).join(', ')] : []),
      ...(ch.update.length ? ['Update: ' + names(ch.update).join(', ')] : [])].join('\n');
  }

  function matches(mod, q) {
    if (!q) return true;
    const hay = `${mod.name} ${mod.id} ${mod.description}`.toLowerCase();
    return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
  }

  const TAB_NOTES = {
    js: 'New features for Firefox\'s window. They run on the repo\'s loader, which the page installs once with them.',
    kit: 'Bigger packages that rework a whole area of Firefox. Each has its own settings page or about:config switches.',
    css: 'Small visual changes. They\'re plain stylesheets, the safest kind of mod.',
  };

  function modsView() {
    const frag = document.createDocumentFragment();
    const on = closure(S.pending.mods);
    const q = S.query.trim();
    let list;
    if (q) {
      list = S.mods.filter(m => matches(m, q));
      frag.append(el('p', { class: 'muted section-note', text: list.length ? `${list.length} found` : 'Nothing matches that search.' }));
    } else {
      list = S.mods.filter(m => m.kind === S.tab);
      frag.append(el('p', { class: 'muted section-note', text: TAB_NOTES[S.tab] }));
    }
    if (S.onlyOn) list = list.filter(m => on.has(m.id));
    const grid = el('div', { class: 'grid' });
    list.forEach(m => grid.append(card(m, on)));
    frag.append(grid);
    if (!list.length && S.onlyOn) frag.append(el('p', { class: 'empty', text: 'Nothing is switched on here yet.' }));
    return frag;
  }

  function hue(id) {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  function placeholder(mod) {
    const initials = mod.name.split(/[\s\-/]+/).filter(w => /^[a-z0-9]/i.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    return el('div', { class: 'thumb ph', style: `--h:${hue(mod.id)}` }, el('span', { text: initials }));
  }

  function card(mod, on) {
    const picked = S.pending.mods.has(mod.id);
    const auto = !picked && on.has(mod.id);
    const needers = auto ? neededBy(mod.id, S.pending.mods) : [];
    const live = S.baseline.effective.has(mod.id);
    const willAdd = on.has(mod.id) && !live;
    const willRemove = !on.has(mod.id) && live;
    const isBlocked = blocked(mod) && !on.has(mod.id);

    const sw = el('label', { class: 'switch', title: auto ? `Needed by ${needers.map(n => S.byId[n].name).join(', ')}` : isBlocked ? 'Not possible in this Firefox' : '' },
      el('input', {
        type: 'checkbox', role: 'switch', checked: on.has(mod.id), disabled: auto || isBlocked,
        'aria-label': `${mod.name} ${on.has(mod.id) ? 'on' : 'off'}`,
        onchange: e => toggle(mod.id, e.target.checked),
      }), el('span', { class: 'track' }));

    const badges = el('div', { class: 'badges' });
    if (willAdd) badges.append(el('span', { class: 'badge add', text: 'Will be added' }));
    if (willRemove) badges.append(el('span', { class: 'badge remove', text: 'Will be removed' }));
    if (!willAdd && !willRemove && live) badges.append(el('span', { class: 'badge live', text: S.prof.found.includes(mod.id) ? 'Installed by hand' : 'Installed' }));
    if (auto) badges.append(el('span', { class: 'badge', text: `Needed by ${needers.map(n => S.byId[n].name).join(', ')}` }));
    if (picked && mod.requires.length) badges.append(el('span', { class: 'badge', text: `Also adds ${mod.requires.map(r => S.byId[r] ? S.byId[r].name : r).join(', ')}` }));
    if (mod.conflicts.length) badges.append(el('span', { class: 'badge warn', text: `Not with ${mod.conflicts.map(r => S.byId[r] ? S.byId[r].name : r).join(', ')}` }));
    if (isBlocked) badges.append(el('span', { class: 'badge warn', text: 'Needs a Firefox that isn\'t Snap or Flatpak' }));

    let variantPicker = null;
    if (mod.variants.length) {
      const current = variantOf(mod, S.pending.variants);
      variantPicker = el('label', { class: 'variant', onclick: e => e.stopPropagation() },
        el('span', { text: 'Style' }),
        el('select', { onchange: e => { S.pending.variants[mod.id] = e.target.value; render(); } },
          ...mod.variants.map(v => el('option', { value: v.file, selected: v.file === current }, v.label))));
    }

    const open = () => openDrawer(mod.id);
    return el('article', { class: `card${on.has(mod.id) ? ' on' : ''}` },
      el('button', { class: 'thumb-btn', onclick: open, 'aria-label': `About ${mod.name}` },
        mod.screenshot ? thumb('/file/' + mod.screenshot, '') : placeholder(mod)),
      el('div', { class: 'card-body' },
        el('div', { class: 'card-head' },
          el('h3', {}, el('button', { class: 'title-btn', onclick: open, text: mod.name })),
          sw),
        el('p', { class: 'desc', text: mod.description }),
        variantPicker,
        badges,
        el('div', { class: 'card-foot' },
          el('button', { class: 'link', onclick: open, text: 'Read more' }),
          mod.tested ? el('span', { class: 'muted tested', title: mod.tested, text: testedShort(mod.tested) }) : null)));
  }

  function testedShort(t) {
    const m = /Firefox\s+([\d.]+)/.exec(t);
    return m ? `Tested on ${m[1].split('.').slice(0, 2).join('.')}` : '';
  }

  function notReadyView() {
    const st = S.state;
    if (st && !st.installs.length) {
      return el('div', { class: 'empty-state' },
        el('h2', { text: 'We couldn\'t find Firefox' }),
        el('p', { text: 'If Firefox is installed somewhere unusual, or you use a portable copy, show us where it is.' }),
        el('button', { class: 'primary', onclick: () => openAdd('install'), text: 'Add a Firefox folder' }));
    }
    if (st && !st.profiles.length) {
      return el('div', { class: 'empty-state' },
        el('h2', { text: 'We couldn\'t find a Firefox profile' }),
        el('p', { text: 'Start Firefox once so it creates one, then reload this page. Or show us the profile folder: in Firefox, open about:support and copy the path under Profile Folder.' }),
        el('button', { class: 'primary', onclick: () => openAdd('profile'), text: 'Add a profile folder' }));
    }
    return el('div', { class: 'empty-state' },
      el('h2', { text: S.profError ? 'There\'s a problem with this profile' : 'Loading…' }),
      S.profError ? el('p', { text: S.profError }) : null);
  }

  function moreView() {
    const frag = document.createDocumentFragment();
    if (ready()) {
      frag.append(el('section', { class: 'panel' },
        el('h2', { text: 'Your own files' }),
        el('p', {}, 'This page only changes what it put into the profile. Your own rules in ',
          el('code', { text: 'userChrome.css' }), ' and ', el('code', { text: 'userContent.css' }),
          ' (outside the marked firefox-mods block at the top), and your own scripts in ', el('code', { text: 'chrome/JS' }),
          ', stay as they are. The profile\'s chrome folder is ', el('code', { text: S.prof.chrome }), '.')));
    }
    frag.append(el('section', { class: 'panel' },
      el('h2', { text: 'For tinkerers' }),
      el('p', {}, 'Preference snippets (', el('code', { text: 'user.js' }), ') for desktop and Android, and fixes for Firefox-based browsers such as Floorp, aren\'t installed from here. Each page explains how: ',
        el('a', { href: `${S.state ? S.state.repoUrl : ''}/tree/main/config`, target: '_blank', rel: 'noopener', text: 'config' }), ' · ',
        el('a', { href: `${S.state ? S.state.repoUrl : ''}/tree/main/forks`, target: '_blank', rel: 'noopener', text: 'forks' }), ' · ',
        el('a', { href: `${S.state ? S.state.repoUrl : ''}/tree/main/docs`, target: '_blank', rel: 'noopener', text: 'tips and fixes' }), '.')));
    if (S.state) {
      const inst = install();
      frag.append(el('section', { class: 'panel' },
        el('h2', { text: 'Where things are' }),
        el('p', {}, 'Your picks are saved in ', el('code', { text: S.state.dataDir }), '.'),
        inst ? el('p', {}, 'This Firefox: ', el('code', { text: inst.location }), ` (${inst.label} ${inst.version})`) : null,
        S.prof && S.prof.hook && S.prof.hook.file ? el('p', {}, 'The loader\'s hook: ', el('code', { text: S.prof.hook.file }),
          S.prof.hook.installed ? ' (in place)' : ' (not installed)') : null));
    }
    return frag;
  }

  // ------------------------------------------------------------ drawer
  async function openDrawer(id) {
    const mod = S.byId[id];
    const dlg = $('#drawer');
    $('#drawer-title').textContent = mod.name;
    const actions = $('#drawer-actions');
    actions.replaceChildren();
    const extra = $('#drawer-extra');
    extra.replaceChildren();
    if (ready()) {
      const on = closure(S.pending.mods);
      const auto = !S.pending.mods.has(id) && on.has(id);
      const isBlocked = blocked(mod) && !on.has(id);
      actions.append(el('label', { class: 'switch big', title: auto ? 'Needed by another mod you picked' : '' },
        el('input', { type: 'checkbox', role: 'switch', checked: on.has(id), disabled: auto || isBlocked,
          'aria-label': `${mod.name} on or off`,
          onchange: e => { toggle(id, e.target.checked); openDrawer(id); } }),
        el('span', { class: 'track' })));
      const opt = mod.optional.filter(o => S.byId[o] && !on.has(o));
      if (opt.length && on.has(id)) {
        extra.append(el('div', { class: 'banner info' },
          el('div', {}, el('b', { text: 'Works even better with: ' }), opt.map(o => S.byId[o].name).join(', ')),
          el('button', { class: 'ghost', text: 'Add', onclick: () => { opt.forEach(o => S.pending.mods.add(o)); render(); openDrawer(id); } })));
      }
      if (mod.needs) extra.append(el('p', { class: 'muted needs' }, el('b', { text: 'Needs: ' }), mod.needs));
      extra.append(el('p', { class: 'muted needs' },
        'The ', el('b', { text: 'Install' }), ' steps below are for doing it by hand. You can skip them: the switch above does all of it.'));
    }
    const body = $('#drawer-body');
    body.innerHTML = '<p class="muted">Loading…</p>';
    if (!dlg.open) dlg.showModal();
    try {
      const data = await api('/api/readme?path=' + encodeURIComponent(mod.readme));
      const base = mod.readme.replace(/README\.md$/, '');
      const md = data.markdown.replace(/^\s*# .*\n/, '');
      body.innerHTML = window.renderMarkdown(md, { base, repoUrl: S.state.repoUrl, modIds: new Set(Object.keys(S.byId)) });
      body.scrollTop = 0;
    } catch (e) {
      body.textContent = e.message;
    }
  }

  $('#drawer-body').addEventListener('click', e => {
    const a = e.target.closest('a[data-mod]');
    if (a) { e.preventDefault(); openDrawer(a.dataset.mod); }
  });
  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
    });
  }

  // ------------------------------------------------------------ add a folder
  let addKind = 'install';
  function openAdd(kind) {
    addKind = kind;
    const p = S.state ? S.state.platform : 'windows';
    if (kind === 'install') {
      $('#add-title').textContent = 'Add a Firefox folder';
      $('#add-text').textContent = 'Use this for a portable Firefox or one installed somewhere unusual. Paste the folder that holds Firefox, or the path of the program itself.';
      $('#add-examples').textContent = {
        windows: 'Examples: C:\\Program Files\\Mozilla Firefox · D:\\FirefoxPortable\\App\\Firefox64 · …\\firefox.exe',
        mac: 'Examples: /Applications/Firefox.app · ~/Applications/Firefox Nightly.app',
        linux: 'Examples: /usr/lib/firefox · /opt/firefox · ~/firefox',
      }[p];
    } else {
      $('#add-title').textContent = 'Add a profile folder';
      $('#add-text').textContent = 'In the Firefox you want to mod, open about:support and copy the path shown under Profile Folder.';
      $('#add-examples').textContent = {
        windows: 'Usually C:\\Users\\you\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\xxxxxxxx.default-release',
        mac: 'Usually ~/Library/Application Support/Firefox/Profiles/xxxxxxxx.default-release',
        linux: 'Usually ~/.mozilla/firefox/xxxxxxxx.default-release',
      }[p];
    }
    $('#add-error').hidden = true;
    $('#add-path').value = '';
    $('#add-dialog').showModal();
    $('#add-path').focus();
  }

  $('#add-form').addEventListener('submit', async e => {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    const err = $('#add-error');
    try {
      if (addKind === 'install') {
        const res = await api('/api/installs', { path: $('#add-path').value });
        $('#add-dialog').close();
        await reload();
        const added = S.state.installs.find(i => i.location === res.location);
        if (added) await selectInstall(added.key);
      } else {
        const res = await api('/api/profiles', { path: $('#add-path').value });
        $('#add-dialog').close();
        await reload();
        await selectProfile(res.path);
      }
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  });

  // ------------------------------------------------------------ busy / result
  function showBusy(text) { $('#busy-text').textContent = text; $('#busy').hidden = false; }
  function hideBusy() { $('#busy').hidden = true; }
  function showResult(title, body, log, isError) {
    $('#result-title').textContent = title;
    $('#result').classList.toggle('error', !!isError);
    $('#result-body').replaceChildren(...[].concat(body).filter(Boolean));
    $('#result-log').textContent = (log || '').trim();
    $('#result-log-box').hidden = !log;
    $('#result').showModal();
  }

  // ------------------------------------------------------------ load
  async function loadProfile() {
    const inst = install();
    S.prof = null; S.profError = null; S.pending = null; S.baseline = null;
    if (inst && S.profilePath) {
      try {
        S.prof = await api(`/api/profile?firefox=${encodeURIComponent(inst.location)}&profile=${encodeURIComponent(S.profilePath)}`);
        S.pending = startSelection(S.prof);
        S.baseline = baselineFor(S.prof);
      } catch (e) {
        S.profError = e.message;
      }
    }
    render();
  }

  async function selectProfile(path) {
    S.profilePath = path;
    if (S.installKey) localStorage.setItem('fm-profile:' + S.installKey, path);
    await loadProfile();
  }

  async function selectInstall(key) {
    S.installKey = key;
    localStorage.setItem('fm-install', key || '');
    const inst = install();
    const saved = key && localStorage.getItem('fm-profile:' + key);
    const profs = S.state.profiles;
    const pick = (saved && profs.find(p => p.path === saved)) || (inst && profs.find(p => p.path === inst.profile)) || profs[0];
    await selectProfile(pick ? pick.path : null);
  }

  async function reload() {
    S.state = await api('/api/state');
  }

  async function init() {
    if (!TOKEN) {
      $('#view').replaceChildren(el('div', { class: 'empty-state' },
        el('h2', { text: 'Open this page from the terminal window' }),
        el('p', { text: 'This address is missing its key. Use the address printed in the terminal, or run the install command again.' })));
      return;
    }
    try {
      const mods = await api('/api/mods');
      S.mods = mods.mods;
      S.byId = Object.fromEntries(S.mods.map(m => [m.id, m]));
      S.mods.sort((a, b) => a.name.localeCompare(b.name));
      await reload();
      $('#repo-link').href = S.state.repoUrl;
      $('#ref').textContent = S.state.ref ? `version ${S.state.ref}` : '';
      const savedKey = localStorage.getItem('fm-install');
      const key = S.state.installs.some(i => i.key === savedKey) ? savedKey : (S.state.installs[0] || {}).key;
      await selectInstall(key || null);
    } catch (e) {
      $('#view').replaceChildren(el('div', { class: 'empty-state' },
        el('h2', { text: 'The page lost its connection' }),
        el('p', { text: 'The terminal window that runs this page was probably closed. Run the install command again.' }),
        el('p', { class: 'muted', text: e.message })));
    }
  }

  // ------------------------------------------------------------ wiring
  $('#install').addEventListener('change', e => selectInstall(e.target.value));
  $('#profile').addEventListener('change', e => selectProfile(e.target.value));
  $('#add-install').addEventListener('click', () => openAdd('install'));
  $('#add-profile').addEventListener('click', () => openAdd('profile'));
  $('#apply').addEventListener('click', apply);
  $('#discard').addEventListener('click', () => loadProfile());
  $('#remove-all').addEventListener('click', removeAll);
  $('#search').addEventListener('input', e => { S.query = e.target.value; render(); });
  $('#only-on').addEventListener('change', e => { S.onlyOn = e.target.checked; render(); });
  for (const b of document.querySelectorAll('[role="tab"]')) {
    b.addEventListener('click', () => { S.tab = b.dataset.tab; S.query = ''; $('#search').value = ''; render(); window.scrollTo(0, 0); });
  }
  $('#quit').addEventListener('click', async () => {
    if (changes().any && !confirm('You have changes you haven\'t applied. Close anyway?')) return;
    try { await api('/api/quit', {}); } catch (e) { /* already gone */ }
    document.body.replaceChildren(el('div', { class: 'empty-state closed' },
      el('h2', { text: 'All done. You can close this tab.' }),
      el('p', { class: 'muted', text: 'To change your mods later, run the same command again (or use the Firefox Mods shortcut).' })));
  });
  window.addEventListener('beforeunload', e => { if (changes().any) { e.preventDefault(); e.returnValue = ''; } });

  // Keep the local server alive while the page is open; tell it when the page goes away.
  const ping = () => api('/api/ping', {}).catch(() => {});
  ping();
  setInterval(ping, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  window.addEventListener('pagehide', () => navigator.sendBeacon('/api/bye?t=' + encodeURIComponent(TOKEN), ''));

  init();
})();
