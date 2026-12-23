/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * What VivaldiFox adds to its pane in Firefox Settings: the list forms for
 * command chains and web panels, and the side panel's own card.
 * Contract: chrome://fmk/content/settings/forms.sys.mjs
 */
import { normalizeUrl } from "../features/panels.web/main.sys.mjs";

const objects = v => (Array.isArray(v) ? v : []).filter(x => x && typeof x === "object");
/** A full address of any kind stays as typed; "example.com" becomes http(s). */
const address = text => (/^([a-z][a-z0-9+.-]*:\/\/|about:)\S+$/i.test(text) ? text : normalizeUrl(text || " "));

/** The id is part of the command name ("chain.<id>"), so it never changes once made. */
function chainId(name, others) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "chain";
  let id = base;
  for (let n = 2; others.some(c => c.id === id); n++) id = `${base}-${n}`;
  return id;
}

const chains = () => ({
  noun: "chain",
  empty: "No chains yet",
  read: objects,
  write: rows => rows,
  label: c => c.label || c.id || "Unnamed chain",
  describe(c, env) {
    return (Array.isArray(c.steps) ? c.steps : []).map(s => (typeof s === "string" ? env.commandLabel(s)
      : typeof s?.wait === "number" ? `wait ${s.wait} ms`
      : typeof s?.open === "string" ? `open ${s.open}` : "other step")).join(" → ");
  },
  fields: env => [
    { key: "label", type: "text", label: "Name" },
    // A chain can't run another chain.
    { key: "steps", type: "steps", label: "Steps", options: env.commands.filter(c => !c.id.startsWith("chain.")).map(c => ({ value: c.id, label: c.label })).sort((a, b) => a.label.localeCompare(b.label)) },
  ],
  check(v, others) {
    const name = v.label.trim();
    if (!name) return { field: "label", message: "Enter a name." };
    if (others.some(c => (c.label || c.id) === name)) return { field: "label", message: `There is already a chain called “${name}”.` };
    if (!v.steps.length) return { field: "steps", message: "Add at least one step." };
    for (const [i, s] of v.steps.entries()) {
      if (s?.wait !== undefined && !(Number.isInteger(s.wait) && s.wait >= 0 && s.wait <= 60000)) return { field: "steps", message: `Step ${i + 1}: enter a wait from 0 to 60000 milliseconds.` };
      if (s?.open !== undefined && !address(s.open)) return { field: "steps", message: `Step ${i + 1}: enter an address such as https://example.com.` };
    }
    return null;
  },
  accept: (v, row, others) => ({
    ...row, id: row?.id || chainId(v.label, others), label: v.label.trim(),
    steps: v.steps.map(s => (typeof s?.open === "string" ? { ...s, open: address(s.open) } : s)),
  }),
});

const webPanels = () => ({
  noun: "web panel",
  empty: "No web panels yet",
  read: v => objects(v).map(s => ({ ...s, mobile: s.mobile !== false })),
  write: rows => rows,
  label: s => s.title || s.url,
  describe: s => [s.title && s.url, s.mobile ? "Mobile layout" : "Desktop layout"].filter(Boolean).join(" · "),
  fields: () => [
    { key: "url", type: "text", label: "Address", placeholder: "https://example.com" },
    { key: "title", type: "text", label: "Name", description: "Leave empty to use the site’s address." },
    { key: "mobile", type: "checkbox", label: "Ask for the mobile layout" },
  ],
  check: v => (v.url.trim() && normalizeUrl(v.url) ? null : { field: "url", message: "Enter a web address such as https://example.com." }),
  accept(v, row) {
    const { title: _old, ...rest } = row || {};
    const title = v.title.trim();
    return { ...rest, url: normalizeUrl(v.url), ...(title && { title }), mobile: v.mobile };
  },
});

export const SETTINGS_FORMS = { chains, webPanels };

export const PANEL_GROUP = {
  id: "sidepanel", label: "Side panel", description: "Used by whichever panels are turned on.", items: [
    { pref: "vivaldifox.panels.side", type: "enum", values: ["left", "right"], default: "left", label: "Side" },
    { pref: "vivaldifox.panels.width", type: "int", default: 340, min: 180, max: 1000, unit: "px", label: "Width" },
    { pref: "vivaldifox.panels.autohide", type: "bool", default: false, label: "Hide the panel bar until the pointer touches the window edge" },
    { pref: "vivaldifox.panels.hidden", type: "bool", default: false, label: "Turn the panel bar off" },
  ],
};
