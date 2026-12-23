/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * List forms: a setting that holds several entries is shown as rows with Edit
 * and Remove, and an Add button that opens settings/dialog.xhtml.
 *
 * A list form:
 *   noun      "gesture"; used in "Add gesture", "Edit gesture"
 *   empty     text shown when the list has no rows
 *   read      (stored value) => rows (plain objects)
 *   write     (rows, stored value) => value to store
 *   label     (row, env) => string
 *   describe  (row, env) => string (optional)
 *   fields    (env, row|null, other rows) => dialog fields, see dialog.js
 *   check     (values, other rows, env) => { field, message } or null (optional)
 *   accept    (values, row|null, other rows) => row (optional; default: merge)
 *   edit      false: rows can only be added and removed
 *   prepare   async (env) => {} run once before names are needed (optional)
 * env: { win, commands: [{ id, label }], commandLabel(id), addons: Map }
 */

/** "https://www.Example.com/x" -> "example.com", or null. A leading "*." is kept. */
export function siteOf(text) {
  const s = String(text).trim().toLowerCase();
  const wild = s.startsWith("*.") ? "*." : "";
  try {
    const { hostname } = new URL(/^https?:\/\//.test(s) ? s : `https://${s.slice(wild.length)}`);
    return /^[a-z0-9.-]+$/.test(hostname) ? wild + hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

const words = value => String(value).split(/[\s,]+/).filter(Boolean);

/** One site per line. `token` is a word in the same setting that isn't a site. */
export const sitesForm = token => ({
  noun: "site",
  empty: "No sites added",
  read: v => words(v).filter(s => s.toLowerCase() !== token).map(site => ({ site })),
  write: (rows, old) => [...words(old).filter(s => s.toLowerCase() === token), ...rows.map(r => r.site)].join("\n"),
  label: r => r.site,
  fields: () => [{ key: "site", type: "text", label: "Site", placeholder: "example.com", description: "Its subdomains are included." }],
  accept: v => ({ site: siteOf(v.site) }),
  check(v, others) {
    const site = siteOf(v.site);
    if (!site) return { field: "site", message: "Enter a site such as example.com." };
    if (others.some(r => siteOf(r.site) === site)) return { field: "site", message: `${site} is already in the list.` };
    return null;
  },
});

const addonName = (id, env) => env.addons.get(id) || `${id} (not installed)`;
async function loadExtensions(env) {
  const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
  for (const a of await AddonManager.getAddonsByTypes(["extension"])) {
    if (!a.hidden && !a.isSystem) env.addons.set(a.id, a.name);
  }
}

/** Installed extensions, stored by id as a JSON array or one per line. */
export const extensionsForm = asArray => ({
  noun: "extension",
  empty: "No extensions chosen",
  edit: false,
  prepare: loadExtensions,
  read: v => (asArray ? (Array.isArray(v) ? v : []) : words(v)).map(id => ({ id })),
  write: rows => (asArray ? rows.map(r => r.id) : rows.map(r => r.id).join("\n")),
  label: (r, env) => addonName(r.id, env),
  fields: (env, _row, others) => [{
    key: "id", type: "select", label: "Extension",
    options: [...env.addons].filter(([id]) => !others.some(r => r.id === id)).sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
  }],
  check: v => (v.id ? null : { field: "id", message: "Every installed extension is already in the list." }),
});

/** Command choices; one that isn't registered now stays selectable, so editing never drops it. */
export function commandOptions(env, current) {
  const list = env.commands.map(c => ({ value: c.id, label: c.label })).sort((a, b) => a.label.localeCompare(b.label));
  if (current && !list.some(o => o.value === current)) list.unshift({ value: current, label: env.commandLabel(current) });
  return list;
}

const ARROWS = { U: "↑", D: "↓", L: "←", R: "→" };

/**
 * { trigger: command id }. kind: "combo" (Ctrl+Shift+Y), "key" (one key) or
 * "stroke" (mouse gesture made of U/D/L/R).
 */
export function commandMapForm(noun, kind) {
  const show = t => (kind === "stroke" ? [...t].map(c => ARROWS[c] || c).join(" ") : t);
  const same = t => String(t).toLowerCase();
  return {
    noun,
    empty: `No ${noun}s yet`,
    read: v => Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).map(([trigger, command]) => ({ trigger, command })),
    write: rows => Object.fromEntries(rows.map(r => [r.trigger, r.command])),
    label: r => show(r.trigger),
    describe: (r, env) => env.commandLabel(r.command),
    fields: (env, row) => [
      { key: "trigger", type: kind, label: kind === "stroke" ? "Movement" : kind === "key" ? "Key" : "Shortcut" },
      { key: "command", type: "select", label: "Action", options: commandOptions(env, row?.command) },
    ],
    check(v, others, env) {
      if (!v.trigger) return { field: "trigger", message: kind === "stroke" ? "Add at least one direction." : "Press the keys to use." };
      const taken = others.find(r => same(r.trigger) === same(v.trigger));
      return taken ? { field: "trigger", message: `${show(v.trigger)} is already used for “${env.commandLabel(taken.command)}”.` } : null;
    },
  };
}

/** Built-in list forms by `form` name; a kit can add its own (`forms`). */
export const FORMS = {
  sites: item => sitesForm(item.token?.value),
  extensions: item => extensionsForm(item.type === "json"),
  gestures: () => commandMapForm("gesture", "stroke"),
  shortcuts: () => commandMapForm("shortcut", "combo"),
  keys: () => commandMapForm("key", "key"),
};
