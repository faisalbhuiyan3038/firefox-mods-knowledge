// What's on, what it brings along, and what Apply would change. No page code in here, so
// test_rules.mjs can run it in Node.
//
// "prof" is what /api/profile says about a profile. A selection ("pending") is what you chose:
//   { mods: Set, variants: { [mod]: file }, settings: { [key]: value you set here }, prefs }
// prefs are the mods' values found in about:config; they count until you set something here.
(function (root) {
  'use strict';

  function matches(text, query) {
    const hay = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).every(w => hay.includes(w));
  }
  const minus = (a, b) => [...a].filter(x => !b.has(x));

  class Rules {
    constructor(mods) {
      this.mods = mods;
      this.byId = Object.fromEntries(mods.map(m => [m.id, m]));
      this.settings = Object.fromEntries(mods.flatMap(m => m.settings.map(s => [s.key, s])));
    }

    known(ids) { return (ids || []).filter(id => this.byId[id]); }

    /** The ids plus everything they need. */
    closure(ids) {
      const out = new Set(), todo = [...ids];
      while (todo.length) {
        const id = todo.pop();
        if (out.has(id) || !this.byId[id]) continue;
        out.add(id);
        todo.push(...this.byId[id].requires);
      }
      return out;
    }

    /** Picked mods that (directly or not) need this one. */
    neededBy(id, picked) { return [...picked].filter(p => p !== id && this.closure([p]).has(id)); }

    variantOf(id, variants) {
      const mod = this.byId[id];
      return mod.variants.length ? (variants[id] || mod.defaultVariant) : null;
    }

    /** The settings that do something with the chosen style. */
    settingsOf(id, variants) {
      const mod = this.byId[id], current = this.variantOf(id, variants), styles = mod.variants.map(v => v.file);
      return mod.settings.filter(s => s.files.some(f => !styles.includes(f) || f === current));
    }
    valueOf(key, set) {
      if (key in set.settings) return set.settings[key];
      return key in set.prefs ? set.prefs[key] : this.settings[key].default;
    }
    knownSettings(values) { return Object.fromEntries(Object.entries(values || {}).filter(([k]) => this.settings[k])); }

    // ---- where a selection starts

    /** What was chosen here before, when that is what the profile has; else what the profile has
     *  (it may have been changed from the command line). Mods installed by hand are on. */
    start(prof) {
      const sel = prof.selection || {}, live = this.known(prof.mods), saved = this.known(sel.mods), all = this.closure(saved);
      const same = sel.mods != null && all.size === live.length && live.every(id => all.has(id));
      return {
        mods: new Set([...(same ? saved : live), ...this.known(prof.found)]),
        variants: { ...sel.variants, ...prof.variants },
        settings: this.knownSettings({ ...sel.settings, ...prof.settings }), prefs: prof.prefs || {},
      };
    }

    /** What the profile has now. */
    baseline(prof) {
      return { mods: new Set(this.known([...prof.mods, ...prof.found])), variants: { ...prof.variants },
        settings: this.knownSettings(prof.settings), prefs: prof.prefs || {} };
    }

    // ---- changing it

    /** Returns { off: mods switched off because they conflict, neededBy: mods that keep this one on }. */
    toggle(pending, id, on) {
      const picked = pending.mods;
      if (!on) {
        picked.delete(id);
        return { off: [], neededBy: this.neededBy(id, picked) };
      }
      const now = this.closure(picked);
      const off = this.byId[id].conflicts.filter(c => now.has(c));
      off.forEach(c => picked.delete(c));
      picked.add(id);
      return { off, neededBy: [] };
    }
    allOff(pending) { pending.mods.clear(); }
    setVariant(pending, id, file) { pending.variants[id] = file; }

    /** A value set here is kept even when it's the default: Firefox remembers the old pref otherwise.
     *  Putting back a value that was never set here leaves the setting free again. */
    setSetting(pending, base, key, value) {
      pending.settings[key] = value;
      if (!(key in base.settings) && value === this.valueOf(key, base)) delete pending.settings[key];
    }

    /** Can't be switched on: this Firefox's program folder can't take the loader (Snap, Flatpak). */
    blocked(inst, pending, id) {
      return !inst.jsSupported && this.byId[id].needsLoader && !this.closure(pending.mods).has(id);
    }
    /** Apply has to write the loader into a folder that belongs to the system. */
    needsPermission(inst, prof, pending) {
      return !inst.writable && !(prof.hook && prof.hook.installed) && [...this.closure(pending.mods)].some(id => this.byId[id].needsLoader);
    }

    // ---- what Apply would do

    changes(prof, pending, base) {
      const now = this.closure(pending.mods), before = base.mods, found = new Set(this.known(prof.found));
      const add = minus(now, before), remove = minus(before, now), both = [...now].filter(id => before.has(id));
      const styles = both.filter(id => this.variantOf(id, pending.variants) !== this.variantOf(id, base.variants));
      const settings = both.flatMap(id => this.settingsOf(id, pending.variants)
        .map(s => ({ id, key: s.key, from: this.valueOf(s.key, base), to: this.valueOf(s.key, pending) })).filter(s => s.from !== s.to));
      const loader = [...now].some(id => this.byId[id].needsLoader);
      const reapply = !!prof.needsReapply && loader;
      // These happen with the next Apply by themselves, so there's nothing to undo.
      const updates = this.known(prof.outdated).filter(id => now.has(id));
      const loaderUpdate = !!prof.loaderOutdated && loader;
      const adopt = [...found].filter(id => now.has(id)), drop = [...found].filter(id => !now.has(id));
      const edited = this.known(prof.edited);
      const picked = add.length + remove.length + styles.length + settings.length;
      const count = picked + (reapply ? 0 : updates.length + adopt.length + (loaderUpdate ? 1 : 0));
      return { add, remove, styles, settings, updates, loaderUpdate, adopt, drop, edited, reapply, picked, count,
        mods: now.size, any: count > 0 || reapply };
    }

    /** One mod. st: on, new, gone, off, or asleep (on, but the loader that runs it is missing). */
    stateOf(prof, pending, base, id) {
      const on = this.closure(pending.mods).has(id), was = base.mods.has(id), picked = pending.mods.has(id), auto = on && !picked;
      const asleep = !!prof.needsReapply && this.byId[id].needsLoader;
      return { on, auto, needers: auto ? this.neededBy(id, pending.mods) : [],
        st: on ? (was ? (asleep ? 'asleep' : 'on') : 'new') : (was ? 'gone' : 'off'),
        styleChanged: on && was && this.variantOf(id, pending.variants) !== this.variantOf(id, base.variants) };
    }

    /** Rows for "Now" beside "After a restart". */
    review(prof, pending, base) {
      const now = this.closure(pending.mods), name = id => this.byId[id].name;
      return [...[...base.mods].sort((a, b) => name(a).localeCompare(name(b))).map(id => ({ id, st: now.has(id) ? 'on' : 'gone' })),
        ...minus(now, base.mods).map(id => ({ id, st: 'new' }))];
    }
  }

  const api = { Rules, matches };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModRules = api;
})(typeof window === 'undefined' ? globalThis : window);
