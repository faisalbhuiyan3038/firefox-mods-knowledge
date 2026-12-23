/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * One form dialog for every kit setting that isn't edited in place.
 * window.arguments[0]: { title, fields, values, check(values), accept(values), comboOf, normalizeCombo }
 *
 * field: { key, type, label, description?, placeholder?, options? }
 *   text, checkbox
 *   select   options: [{ value, label }]
 *   combo    keyboard shortcut: press it, or type its name
 *   key      a single key
 *   stroke   mouse movement built from direction buttons ("DR")
 *   steps    ordered steps: a command id, { wait } or { open, background }
 *            (options: the commands)
 */
"use strict";

const params = window.arguments[0];
document.documentElement.setAttribute("title", params.title);

const MODIFIERS = new Set(["Control", "Alt", "Shift", "Meta", "OS", "AltGraph", "CapsLock", "NumLock", "Dead", "Process", "Unidentified"]);
const MOVE_ON = new Set(["Tab", "Enter", "Escape"]);
const TEXT_KEYS = new Set(["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Home", "End"]);

const make = (tag, attrs = {}, kids = []) => {
  const n = document.createElementNS("http://www.w3.org/1999/xhtml", tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined) n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};
const button = (label, onclick, attrs) => make("moz-button", { label, onclick, ...attrs });
const iconButton = (name, icon, onclick) => make("moz-button", { title: name, "aria-label": name, iconsrc: `chrome://global/skin/icons/${icon}.svg`, onclick });
const select = (options, value, attrs) => {
  const s = make("moz-select", attrs, options.map(o => make("moz-option", { value: o.value, label: o.label })));
  s.value = value ?? options[0]?.value ?? "";
  return s;
};
const resize = () => window.resizeDialog?.();

/** Each type returns { el, get, focus? }. */
const TYPES = {
  text(f, value = "") {
    const el = make("moz-input-text", { label: f.label, description: f.description, placeholder: f.placeholder });
    el.value = value;
    return { el, get: () => el.value };
  },
  checkbox(f, value = false) {
    const el = make("moz-checkbox", { label: f.label, description: f.description });
    el.checked = value;
    return { el, get: () => el.checked };
  },
  select(f, value) {
    const el = select(f.options, value, { label: f.label, description: f.description });
    return { el, get: () => el.value };
  },
  stroke(f, value = "") {
    let stroke = value;
    const names = { L: ["←", "Left"], U: ["↑", "Up"], R: ["→", "Right"], D: ["↓", "Down"] };
    const shown = make("div", { class: "stroke", role: "status", "data-empty": "Choose the directions in order" });
    const undo = button("Undo", () => { stroke = stroke.slice(0, -1); show(); });
    const dirs = Object.entries(names).map(([d, [arrow, name]]) => button(arrow, () => { stroke += d; show(); }, { title: name, "aria-label": name, "data-dir": d }));
    const show = () => {
      shown.textContent = [...stroke].map(c => names[c]?.[0] || c).join(" ");
      shown.setAttribute("aria-label", [...stroke].map(c => names[c]?.[1] || c).join(", "));
      undo.disabled = !stroke;
      // A gesture never holds the same direction twice in a row.
      for (const b of dirs) b.disabled = stroke.endsWith(b.dataset.dir);
    };
    show();
    const el = make("div", { role: "group", "aria-label": f.label }, [
      make("div", { class: "field-label", text: f.label }),
      make("div", { class: "row" }, [shown, ...dirs, undo]),
    ]);
    return { el, get: () => stroke, focus: () => dirs.find(b => !b.disabled).focus() };
  },
  steps(f, value = []) {
    const KINDS = [["command", "Run a command"], ["wait", "Wait (ms)"], ["open", "Open address"], ["openBackground", "Open in background"]];
    const known = s => typeof s === "string" ? { kind: "command", v: s }
      : typeof s?.wait === "number" ? { kind: "wait", v: String(s.wait), raw: s }
      : typeof s?.open === "string" ? { kind: s.background ? "openBackground" : "open", v: s.open, raw: s }
      : { kind: "other", v: "", raw: s };
    let steps = value.map(known);
    const list = make("ol", { class: "steps" });
    const move = (i, by) => { [steps[i], steps[i + by]] = [steps[i + by], steps[i]]; draw(); };
    const input = step => {
      if (step.kind === "other") return make("span", { class: "grow", text: "Kept as it is" });
      const label = KINDS.find(k => k[0] === step.kind)[1];
      const el = step.kind === "command"
        ? select(f.options.some(o => o.value === step.v) ? f.options : [{ value: step.v, label: `${step.v} (not available now)` }, ...f.options], step.v, { class: "grow", "aria-label": label })
        : make(step.kind === "wait" ? "moz-input-number" : "moz-input-text", { class: "grow", "aria-label": label, placeholder: step.kind === "wait" ? "200" : "https://example.com" });
      el.value = step.v;
      const keep = () => { step.v = el.value; };
      el.addEventListener("input", () => setTimeout(keep));
      el.addEventListener("change", () => setTimeout(keep));
      return el;
    };
    const draw = () => {
      list.replaceChildren(...steps.map((step, i) => {
        const kinds = (step.kind === "other" ? [["other", "Other step"], ...KINDS] : KINDS).map(([v, l]) => ({ value: v, label: l }));
        const kind = select(kinds, step.kind, { class: "kind", "aria-label": `Step ${i + 1}` });
        kind.addEventListener("change", () => setTimeout(() => {
          if (kind.value === step.kind) return;
          steps[i] = { kind: kind.value, v: kind.value === "command" ? f.options[0].value : kind.value === "wait" ? "200" : "" };
          draw();
        }));
        const up = iconButton("Move up", "arrow-up", () => move(i, -1)), down = iconButton("Move down", "arrow-down", () => move(i, 1));
        up.disabled = i === 0;
        down.disabled = i === steps.length - 1;
        return make("li", { class: "row" }, [kind, input(step), up, down, iconButton("Remove step", "delete", () => { steps = steps.filter(s => s !== step); draw(); })]);
      }));
      resize();
    };
    draw();
    const add = button("Add step", () => { steps.push({ kind: "command", v: f.options[0].value }); draw(); });
    const el = make("div", { role: "group", "aria-label": f.label }, [make("div", { class: "field-label", text: f.label }), list, add]);
    const store = { command: s => s.v, wait: s => ({ ...s.raw, wait: Number(s.v) }), open: s => ({ ...s.raw, open: s.v.trim() }), openBackground: s => ({ ...s.raw, open: s.v.trim(), background: true }), other: s => s.raw };
    return { el, get: () => steps.map(s => store[s.kind](s)), focus: () => add.focus() };
  },
};
TYPES.combo = TYPES.key = (f, value = "") => {
  const single = f.type === "key";
  const field = TYPES.text({ ...f, description: single ? "Click here and press the key." : "Click here and press the keys, or type a shortcut such as Ctrl+Shift+Y." }, value);
  const { el } = field;
  const onKey = e => {
    if (document.activeElement !== el) return;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    if (plain && MOVE_ON.has(e.key)) return;
    if (single ? !plain || e.key === "Backspace" : plain && (e.key.length === 1 || TEXT_KEYS.has(e.key))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!MODIFIERS.has(e.key)) el.value = params.comboOf(e);
  };
  // The window root sees keys before the browser window does, so pressing a
  // shortcut that is already in use records it instead of running it.
  const root = window.browsingContext.topChromeWindow.windowRoot;
  root.addEventListener("keydown", onKey, true);
  window.addEventListener("unload", () => root.removeEventListener("keydown", onKey, true));
  return { el, get: () => (params.normalizeCombo ? params.normalizeCombo(el.value) : el.value.trim()) };
};

window.addEventListener("DOMContentLoaded", async () => {
  const error = document.getElementById("error");
  const fields = new Map(params.fields.map(f => [f.key, TYPES[f.type](f, params.values[f.key])]));
  const form = document.getElementById("form");
  for (const [key, { el }] of fields) {
    el.dataset.field = key;
    form.append(el);
  }
  const focus = key => { const f = fields.get(key); (f.focus || (() => f.el.focus()))(); };
  document.addEventListener("dialogaccept", e => {
    const values = Object.fromEntries([...fields].map(([k, f]) => [k, f.get()]));
    const problem = params.check(values);
    error.textContent = problem?.message || "";
    if (problem) {
      e.preventDefault();
      resize();
      focus(problem.field);
    } else {
      params.accept(values);
    }
  });
  await Promise.all([...form.children].map(el => el.updateComplete));
  resize();
  focus(params.fields[0].key);
});
