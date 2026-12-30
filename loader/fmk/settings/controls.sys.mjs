/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Turns a kit's setting descriptions into Firefox Settings controls.
 *
 * group  { id, label?, description?, items }
 * item   one setting:
 *   pref, type, default, values   as in prefs.sys.mjs; an int may have values too
 *   label, description
 *   form          how to edit it, when the type alone doesn't say (table below)
 *   valueLabels   { value: "What the user reads" } for enums
 *   valueNotes    { value: "Small print" } for form "cards"
 *   min, max, unit   for ints
 *   check         (text) => error message or "" for strings
 *   placeholder   for strings
 *   toggle        show a bool as a switch; `items` are nested below it
 *   error         () => text: shows an error bar under the setting
 *   visible, disabled   () => bool, re-evaluated when `watch` prefs change
 *   watch         [pref names]
 *   get, set      how to read and store the value, when the pref doesn't hold it as it is
 * or a button: { action, label, description, button, confirm: { title, text }, run }
 *
 * form: color, namedColor (`named`: [[value, label]], `custom`: first custom colour),
 * cards, time, shortcut, command, theme, image, folder, or a list form from
 * forms.sys.mjs (sites, extensions, gestures, shortcuts, keys) or the kit.
 */
import { readPref, writePref } from "chrome://fmk/content/prefs.sys.mjs";
import { Health } from "chrome://fmk/content/health.sys.mjs";
import { FORMS, commandOptions } from "chrome://fmk/content/settings/forms.sys.mjs";

const DIALOG = "chrome://fmk/content/settings/dialog.xhtml";
const EDIT = "chrome://global/skin/icons/edit-outline.svg";
const REMOVE = "chrome://global/skin/icons/delete.svg";
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

const upper = s => s[0].toUpperCase() + s.slice(1);
const option = (value, label, extra) => ({ key: value || "(empty)", value, controlAttrs: { label, ...extra } });

export function buildGroups(win, pane) {
  const b = new Builder(win, pane);
  return pane.groups().filter(g => g.items.length).map(g => {
    const id = `fmk-${pane.id}-${g.id}`.replace(/[^\w-]/g, "-");
    win.SettingGroupManager.registerGroup(id, {
      headingLevel: 2,
      controlAttrs: { ...(g.label && { label: g.label }), ...(g.description && { description: g.description }) },
      items: g.items.flatMap(item => b.item(item)),
    });
    return id;
  });
}

class Builder {
  constructor(win, pane) {
    this.win = win;
    this.pane = pane;
    this.count = 0;
  }

  /** What forms need to show names instead of ids. */
  env() {
    const commands = this.pane.commands?.(this.win.browsingContext.topChromeWindow) || [];
    const names = new Map(commands.map(c => [c.id, c.label]));
    return { win: this.win, commands, commandLabel: id => names.get(id) || `${id} (not available now)`, addons: (this.addons ||= new Map()) };
  }

  /** Register one Firefox Setting; returns its id. `s.refresh` re-renders the control. */
  setting(item, s) {
    const id = `fmk-${this.pane.id}-${String(item.pref || item.action).replace(/[^\w-]/g, "-")}-${this.count++}`;
    const names = [item.pref, ...(item.watch || []), ...(s.watch || [])].filter(Boolean);
    const { win } = this;
    const safe = fn => fn && ((...a) => { try { return fn(...a); } catch (e) { Health.report(this.pane.id, e, "settings"); return undefined; } });
    win.Preferences.addSetting({
      id,
      get: s.get || (() => ""),
      set: v => { safe(s.set)?.(v); },
      visible: () => (item.visible?.() ?? true) && (s.visible?.() ?? true),
      disabled: () => !!item.disabled?.() || (!!item.pref && Services.prefs.prefIsLocked(item.pref)),
      ...(s.config && { getControlConfig: s.config }),
      ...(s.click && { onUserClick: e => safe(s.click)(e.target.getAttribute("action"), e.target.getAttribute("value")) }),
      setup: emit => {
        s.refresh = emit;
        const obs = { observe: () => {
          emit();
          // Features start and stop just after their pref changes.
          if (s.late) win.setTimeout(emit, 300);
        } };
        for (const n of names) Services.prefs.addObserver(n, obs);
        return () => { for (const n of names) Services.prefs.removeObserver(n, obs); };
      },
    });
    return id;
  }

  read(item) { return item.get ? item.get() : readPref(item.pref, item); }
  write(item, v) { item.set ? item.set(v) : writePref(item.pref, item, v); }

  attrs(item, extra) {
    return { label: item.label + (item.unit ? ` (${item.unit})` : ""), ...(item.description && { description: item.description }), ...extra };
  }

  item(item) {
    if (item.action) return this.action(item);
    if (item.form && !this[`form_${item.form}`]) {
      const make = this.pane.forms?.[item.form] || FORMS[item.form];
      if (!make) throw new Error(`${item.pref}: unknown form "${item.form}"`);
      return this.list(item, make(item));
    }
    return item.form ? this[`form_${item.form}`](item) : this[`type_${item.type}`](item);
  }

  /** A control bound straight to the pref. */
  bound(item, control, { get = v => v, attrs, options, items } = {}) {
    const id = this.setting(item, { get: () => get(this.read(item)), set: v => this.write(item, v) });
    return { id, control, controlAttrs: this.attrs(item, attrs), ...(options && { options }), ...(items && { items }) };
  }

  /** A text-like control whose input is checked; a rejected value is explained and not saved. */
  checked(item, control, { parse, attrs }) {
    let error = "";
    const bar = {};
    const main = {
      get: () => String(this.read(item)),
      set: raw => {
        const r = parse(String(raw).trim());
        error = r.error || "";
        if (!error) this.write(item, r.value);
        main.refresh();
        bar.refresh();
      },
    };
    const id = this.setting(item, main);
    return [
      { id, control, controlAttrs: this.attrs(item, attrs) },
      this.errorBar(item, () => error && `${error} The setting was not changed.`, bar),
    ];
  }

  errorBar(item, text, s = {}) {
    Object.assign(s, {
      late: true,
      visible: () => !!text(),
      config: c => ({ ...c, controlAttrs: { type: "error", message: text() || "" } }),
    });
    return { id: this.setting(item, s), control: "moz-message-bar" };
  }

  type_bool(item) {
    const out = [this.bound(item, item.toggle ? "moz-toggle" : "moz-checkbox", { items: item.items?.flatMap(i => this.item(i)) })];
    if (item.error) out.push(this.errorBar(item, item.error));
    return out;
  }

  type_enum(item) {
    return [this.bound(item, "moz-select", { options: item.values.map(v => option(v, item.valueLabels?.[v] || upper(v))) })];
  }

  type_int(item) {
    if (item.values) return [this.bound(item, "moz-select", { get: String, options: item.values.map(v => option(String(v), item.valueLabels?.[v] || String(v))) })];
    const { min, max } = item;
    const range = min !== undefined && max !== undefined ? ` from ${min} to ${max}` : min !== undefined ? `, ${min} or more` : "";
    return this.checked(item, "moz-input-number", {
      parse: s => (/^-?\d+$/.test(s) && !(Number(s) < min) && !(Number(s) > max) ? { value: Number(s) } : { error: `Enter a whole number${range}.` }),
    });
  }

  type_string(item) {
    return this.checked(item, "moz-input-text", {
      attrs: item.placeholder && { placeholder: item.placeholder },
      parse: s => { const error = item.check?.(s); return error ? { error } : { value: s }; },
    });
  }

  type_json(item) {
    throw new Error(`${item.pref}: a json setting needs a form`);
  }

  form_time(item) {
    return this.checked(item, "moz-input-text", {
      attrs: { placeholder: "07:30" },
      parse: s => (TIME.test(s) ? { value: s.padStart(5, "0") } : { error: "Enter a time such as 07:30 or 19:00." }),
    });
  }

  form_cards(item) {
    return [this.bound(item, "moz-visual-picker", {
      options: item.values.map(v => option(v, item.valueLabels?.[v] || upper(v), item.valueNotes?.[v] && { description: item.valueNotes[v] })),
    })];
  }

  /** The picker only takes #rrggbb; the pref may hold any CSS colour. */
  hex(color) {
    const c = this.win.InspectorUtils.colorToRGBA(String(color).trim());
    return c ? "#" + [c.r, c.g, c.b].map(n => Math.round(n).toString(16).padStart(2, "0")).join("") : "#000000";
  }

  form_color(item) {
    return [this.bound(item, "moz-input-color", { get: v => this.hex(v) })];
  }

  form_namedColor(item) {
    const known = () => { const v = String(this.read(item)).trim().toLowerCase(); return item.named.some(([n]) => n === v) ? v : null; };
    const pick = this.setting(item, {
      get: () => known() ?? "custom",
      set: v => this.write(item, v === "custom" ? item.custom : v),
    });
    const color = { ...item, label: "Custom colour", description: "", visible: () => (item.visible?.() ?? true) && known() === null };
    return [
      { id: pick, control: "moz-select", controlAttrs: this.attrs(item), options: [...item.named, ["custom", "Custom…"]].map(([v, l]) => option(v, l)) },
      ...this.form_color(color),
    ];
  }

  /** moz-select whose choices are looked up each time it renders. */
  lookup(item, choices, s = {}) {
    Object.assign(s, {
      get: () => this.read(item),
      set: v => this.write(item, v),
      config: c => ({ ...c, options: choices(this.read(item)).map(o => option(o.value, o.label)) }),
    });
    return { id: this.setting(item, s), control: "moz-select", controlAttrs: this.attrs(item) };
  }

  form_command(item) {
    return [this.lookup(item, v => commandOptions(this.env(), v), { watch: [this.pane.prefRoot], late: true })];
  }

  form_theme(item) {
    let themes = [];
    const s = {};
    const control = this.lookup(item, v => (themes.some(t => t.value === v) ? themes : [{ value: v, label: themes.length ? `${v} (not installed)` : v }, ...themes]), s);
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    AddonManager.getAddonsByTypes(["theme"]).then(list => {
      themes = list.map(a => ({ value: a.id, label: a.name })).sort((a, b) => a.label.localeCompare(b.label));
      s.refresh();
    }, e => Health.report(this.pane.id, e, "themes"));
    return [control];
  }

  button(action, label, { icon, value, what } = {}) {
    return {
      key: action, control: "moz-button", ...(icon && { iconSrc: icon }),
      controlAttrs: { slot: "actions", action, ...(value !== undefined && { value }), ...(icon ? { title: label, "aria-label": `${label}: ${what}` } : { label }) },
    };
  }

  /** "Label / current value / buttons" row, for values that aren't typed in place. */
  valueRow(item, show, buttons, click) {
    const id = this.setting(item, {
      config: c => ({
        ...c,
        controlAttrs: this.attrs(item, { description: [show(this.read(item)), item.description].filter(Boolean).join(" · ") }),
        options: [...buttons, ...(this.read(item) ? [this.button("clear", "Clear")] : [])],
      }),
      click: action => (action === "clear" ? this.write(item, "") : click(action)),
    });
    return [{ id, control: "moz-box-item" }];
  }

  form_shortcut(item) {
    return this.valueRow(item, v => v || "No shortcut", [this.button("change", "Change…")], () => this.dialog({
      title: item.label,
      fields: [{ key: "combo", type: "combo", label: "Shortcut" }],
      values: { combo: this.read(item) },
      check: v => (v.combo ? null : { field: "combo", message: "Press the keys to use." }),
      accept: v => this.write(item, v.combo),
    }));
  }

  form_image(item) {
    return this.valueRow(item, v => v || "No image", [this.button("browse", "Choose file…"), this.button("address", "Enter address…")], action => (action === "browse"
      ? this.pick(item, "modeOpen")
      : this.dialog({
        title: item.label,
        fields: [{ key: "address", type: "text", label: "Address or file path", placeholder: "https://example.com/picture.jpg" }],
        values: { address: this.read(item) },
        check: v => (v.address.trim() ? null : { field: "address", message: "Enter an address." }),
        accept: v => this.write(item, v.address.trim()),
      })));
  }

  form_folder(item) {
    return this.valueRow(item, v => v || item.placeholder || "Not set", [this.button("browse", "Choose folder…")], () => this.pick(item, "modeGetFolder"));
  }

  pick(item, mode) {
    const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
    fp.init(this.win.browsingContext, item.label, Ci.nsIFilePicker[mode]);
    if (mode === "modeOpen") fp.appendFilters(Ci.nsIFilePicker.filterImages);
    fp.open(r => { if (r === Ci.nsIFilePicker.returnOK) this.write(item, fp.file.path); });
  }

  list(item, form) {
    const out = [];
    if (item.token) {
      // A keyword stored among the entries, shown as its own checkbox.
      const words = () => String(this.read(item)).split(/[\s,]+/).filter(Boolean);
      const has = () => words().some(w => w.toLowerCase() === item.token.value);
      const id = this.setting(item, {
        get: has,
        set: on => { if (on !== has()) this.write(item, on ? [item.token.value, ...words()].join("\n") : words().filter(w => w.toLowerCase() !== item.token.value).join("\n")); },
      });
      out.push({ id, control: "moz-checkbox", controlAttrs: { label: item.token.label } });
    }
    const rows = () => form.read(this.read(item));
    const save = list => this.write(item, form.write(list, this.read(item)));
    const edit = index => {
      const all = rows(), row = index === null ? null : all[index];
      const others = all.filter((_r, i) => i !== index);
      const env = this.env();
      this.dialog({
        title: `${row ? "Edit" : "Add"} ${form.noun}`,
        fields: form.fields(env, row, others),
        values: row || {},
        check: v => form.check?.(v, others, env) || null,
        accept: v => {
          const next = form.accept ? form.accept(v, row, others) : { ...row, ...v };
          save(row ? all.map((r, i) => (i === index ? next : r)) : [...all, next]);
        },
      });
    };
    const s = {
      watch: [this.pane.prefRoot], late: true,
      config: c => {
        const env = this.env();
        const list = rows();
        return {
          ...c,
          options: [
            { key: "header", control: "moz-box-item", controlAttrs: { slot: "header", ...this.attrs(item) }, options: [this.button("add", `Add ${form.noun}…`)] },
            ...list.map((r, i) => {
              const label = form.label(r, env), description = form.describe?.(r, env) || "";
              return {
                key: `${i} ${label}`, control: "moz-box-item", controlAttrs: { label, description },
                options: [
                  ...(form.edit === false ? [] : [this.button("edit", "Edit", { icon: EDIT, value: i, what: label })]),
                  this.button("remove", "Remove", { icon: REMOVE, value: i, what: label }),
                ],
              };
            }),
            ...(list.length ? [] : [{ key: "empty", control: "moz-box-item", controlAttrs: { label: form.empty } }]),
          ],
        };
      },
      click: (action, value) => {
        if (action === "add") edit(null);
        else if (action === "edit") edit(Number(value));
        else if (action === "remove") save(rows().filter((_r, i) => i !== Number(value)));
      },
    };
    out.push({ id: this.setting(item, s), control: "moz-box-group", controlAttrs: { type: "list" } });
    form.prepare?.(this.env()).then(() => s.refresh(), e => Health.report(this.pane.id, e, "settings list"));
    return out;
  }

  dialog(params) {
    this.win.gSubDialog.open(DIALOG, { features: "resizable=no" }, { comboOf: this.pane.comboOf, normalizeCombo: this.pane.normalizeCombo, ...params });
  }

  action(item) {
    const id = this.setting(item, {
      click: async () => {
        const { title, text } = item.confirm;
        const r = await Services.prompt.asyncConfirm(this.win.browsingContext, Ci.nsIPrompt.MODAL_TYPE_CONTENT, title, text);
        if (r.get("ok")) item.run();
      },
    });
    return [{ id, control: "moz-box-item", controlAttrs: this.attrs(item), options: [this.button(item.action, item.button)] }];
  }
}
