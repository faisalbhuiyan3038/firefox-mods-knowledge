/* MPL-2.0. Lumen settings page (privileged chrome:// page). */
"use strict";
const { Lumen } = ChromeUtils.importESModule("chrome://lumen/content/boot.sys.mjs");
const P = Services.prefs, PREF = Lumen.PREF;
const $ = s => document.querySelector(s);
const el = (tag, props = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [kids].flat()) if (c != null) e.append(c);
  return e;
};

function control(def, key, o) {
  const label = o.label + (o.unit ? ` (${o.unit})` : "");
  const name = `${PREF}${def.id}.${key}`, id = `opt-${def.id}-${key}`, val = Lumen.opt(def.id, key);
  let input;
  if (o.type === "bool") {
    input = el("input", { type: "checkbox", id });
    input.checked = val;
    input.addEventListener("change", () => P.setBoolPref(name, input.checked));
    return el("label", { class: "opt check", for: id }, [input, el("span", { text: o.label })]);
  }
  if (o.type === "enum") {
    input = el("select", { id }, o.values.map(v => el("option", { value: v, text: v[0].toUpperCase() + v.slice(1) })));
    input.value = val;
    input.addEventListener("change", () => P.setStringPref(name, input.value));
  } else if (o.type === "int") {
    input = el("input", { type: "number", id, value: String(val) });
    input.addEventListener("change", () => { if (/^-?\d+$/.test(input.value)) P.setIntPref(name, Number(input.value)); });
  } else if (key === "accent") {
    input = el("input", { type: "color", id, value: /^#[0-9a-f]{6}$/i.test(val) ? val : "#8b7bff" });
    input.addEventListener("change", () => P.setStringPref(name, input.value));
  } else if (o.multiline) {
    input = el("textarea", { id, rows: "8", spellcheck: "false" });
    input.value = val;
    input.addEventListener("change", () => P.setStringPref(name, input.value));
    return el("label", { class: "opt wide", for: id }, [el("span", { text: o.label }), input, o.description ? el("small", { text: o.description }) : null]);
  } else {
    input = el("input", { type: "text", id, value: val });
    input.addEventListener("change", () => P.setStringPref(name, input.value));
  }
  return el("label", { class: "opt", for: id }, [el("span", { text: label }), input]);
}

function render() {
  const status = new Map(Lumen.status().map(s => [s.id, s]));
  const q = $("#filter").value.trim().toLowerCase();
  const main = $("#modules");
  const frag = document.createDocumentFragment();
  let cat = null, section = null;
  for (const def of Lumen.MODULES) {
    if (q && !`${def.id} ${def.title} ${def.desc} ${def.cat}`.toLowerCase().includes(q)) continue;
    if (def.cat !== cat) {
      cat = def.cat;
      section = el("section", {}, [el("h2", { text: cat })]);
      frag.append(section);
    }
    const st = status.get(def.id);
    const tid = `mod-${def.id}`;
    const toggle = el("input", { type: "checkbox", id: tid, role: "switch" });
    toggle.checked = st.enabled;
    toggle.disabled = !!st.blocked;
    toggle.addEventListener("change", () => { P.setBoolPref(`${PREF}${def.id}.enabled`, toggle.checked); setTimeout(render, 200); });
    section.append(el("article", { class: "card", "data-on": String(st.running), "data-error": String(!!st.error) }, [
      el("div", { class: "head" }, [
        el("label", { for: tid, class: "text" }, [el("h3", { text: def.title }), el("p", { text: st.blocked ? `Not available in Zen: ${st.blocked}` : def.desc })]),
        el("span", { class: "switch" }, [toggle]),
      ]),
      st.error ? el("pre", { class: "error", text: `Switched off for this session after an error:\n${st.error}` }) : null,
      def.options && st.enabled ? el("div", { class: "opts" }, Object.entries(def.options).map(([k, o]) => control(def, k, o))) : null,
    ]));
  }
  main.replaceChildren(frag);
  const on = [...status.values()].filter(s => s.running).length, failed = [...status.values()].filter(s => s.error).length;
  $("#summary").textContent = `${on} of ${status.size} modules on` + (failed ? ` · ${failed} failed` : "");
  $("#master").checked = P.getBoolPref(`${PREF}enabled`, true);
}

$("#master").addEventListener("change", e => { P.setBoolPref(`${PREF}enabled`, e.target.checked); setTimeout(render, 200); });
$("#filter").addEventListener("input", render);
$("#all-off").addEventListener("click", () => {
  for (const def of Lumen.MODULES) P.clearUserPref(`${PREF}${def.id}.enabled`);
  setTimeout(render, 200);
});
// Follow about:config and other windows, but never while the user is typing.
let timer = 0;
const obs = { observe() {
  clearTimeout(timer);
  timer = setTimeout(() => { if (!document.activeElement?.matches("input[type=text], input[type=number], input[type=search], textarea")) render(); }, 250);
} };
P.addObserver(PREF, obs);
window.addEventListener("unload", () => P.removeObserver(PREF, obs));
render();
