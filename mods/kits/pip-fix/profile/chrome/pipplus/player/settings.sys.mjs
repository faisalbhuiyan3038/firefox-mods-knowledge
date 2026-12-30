/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * The in-PiP settings panel. Every control writes a pipplus.* pref; the pref
 * observer in boot.sys.mjs pushes the change to all open PiP windows, so the
 * panel only needs to reflect pref values (ctl.settingsRefresh).
 */
import { pref, setPref, DEFAULTS } from "chrome://pipplus/content/core/prefs.sys.mjs";

const ACCENTS = ["#8b7cff", "#3fb6ff", "#2ed3a0", "#ffb020", "#ff5c7a", "#ffffff"];
const SUB_COLORS = ["#ffffff", "#ffe45c", "#7df9ff", "#b8ff7a"];
/** Buttons the quiet layout can keep visible: [pin.<key>, label]. */
export const PINS = [
  ["cc", "Subtitles"],
  ["speed", "Speed"],
  ["loop", "A-B loop"],
  ["snapshot", "Snapshot"],
  ["volume", "Mute"],
  ["fullscreen", "Fullscreen"],
  ["unpip", "Back to tab"],
];
export const FONTS = [
  ["system-ui", "System"],
  ["Georgia, serif", "Serif"],
  ["'Segoe UI Rounded', 'Arial Rounded MT Bold', system-ui", "Rounded"],
  ["ui-monospace, Consolas, monospace", "Mono"],
];

export function buildSettings(ctl, panel, scope) {
  const refreshers = [];
  const el = (tag, cls, text, parent) => ctl.el(tag, cls, text, parent);

  const section = title => {
    const s = el("section", "pp-sec", null, panel);
    el("h3", "pp-sec-title", title, s);
    return s;
  };

  const toggle = (parent, label, key, hint) => {
    const row = el("label", "pp-row pp-toggle", null, parent);
    const text = el("span", "pp-label", label, row);
    if (hint) el("small", "pp-hint", hint, text);
    const box = el("input", null, null, row);
    box.type = "checkbox";
    scope.listen(box, "change", () => setPref(key, box.checked));
    refreshers.push(() => (box.checked = pref(key)));
    return row;
  };

  const slider = (parent, label, key, min, max, step, unit = "") => {
    const row = el("div", "pp-row pp-slider", null, parent);
    el("span", "pp-label", label, row);
    const val = el("span", "pp-val", "", row);
    const r = el("input", "pp-range", null, parent);
    Object.assign(r, { type: "range", min: String(min), max: String(max), step: String(step) });
    scope.listen(r, "input", () => {
      setPref(key, Number(r.value));
      val.textContent = r.value + unit;
    });
    scope.listen(r, "dblclick", () => setPref(key, DEFAULTS[key]));
    refreshers.push(() => {
      if (ctl.doc.activeElement !== r) r.value = pref(key);
      val.textContent = pref(key) + unit;
    });
  };

  const segmented = (parent, label, key, options) => {
    const row = el("div", "pp-row", null, parent);
    if (label) el("span", "pp-label", label, row);
    const seg = el("div", "pp-seg", null, row);
    const btns = options.map(([value, text]) => {
      const b = el("button", null, text, seg);
      scope.listen(b, "click", () => setPref(key, value));
      return [b, value];
    });
    refreshers.push(() => {
      for (const [b, v] of btns) b.toggleAttribute("active", pref(key) === v);
    });
  };

  const swatches = (parent, label, key, colors) => {
    const row = el("div", "pp-row", null, parent);
    el("span", "pp-label", label, row);
    const box = el("div", "pp-swatches", null, row);
    const items = colors.map(c => {
      const b = el("button", "pp-swatch", null, box);
      b.style.setProperty("--c", c);
      b.setAttribute("aria-label", c);
      scope.listen(b, "click", () => setPref(key, c));
      return [b, c];
    });
    refreshers.push(() => {
      for (const [b, c] of items) b.toggleAttribute("active", pref(key).toLowerCase() === c);
    });
    return box;
  };

  // ---- Subtitles
  const subs = section("Subtitles");
  toggle(subs, "Page subtitles in PiP", "subs.bridge", "Copies subtitles drawn by the site's player");
  slider(subs, "Size", "subs.size", 50, 250, 5, "%");
  slider(subs, "Background", "subs.bg", 0, 100, 5, "%");
  slider(subs, "Raise", "subs.lift", 0, 60, 1, "");
  const off = el("div", "pp-row", null, subs);
  el("span", "pp-label", "Sync offset", off);
  const offBox = el("div", "pp-stepper", null, off);
  const minus = el("button", null, "−", offBox);
  const offVal = el("span", "pp-val", "0 ms", offBox);
  const plus = el("button", null, "+", offBox);
  scope.listen(minus, "click", () => setPref("subs.offset", pref("subs.offset") - 100));
  scope.listen(plus, "click", () => setPref("subs.offset", pref("subs.offset") + 100));
  scope.listen(offVal, "click", () => setPref("subs.offset", 0));
  refreshers.push(() => {
    const v = pref("subs.offset");
    offVal.textContent = `${v > 0 ? "+" : ""}${v} ms`;
  });
  el("small", "pp-note", "Offset applies when the subtitle file could be read.", subs);
  const fontRow = el("div", "pp-row", null, subs);
  el("span", "pp-label", "Font", fontRow);
  const sel = el("select", "pp-select", null, fontRow);
  for (const [v, t] of FONTS) {
    const o = el("option", null, t, sel);
    o.value = v;
  }
  scope.listen(sel, "change", () => setPref("subs.font", sel.value));
  refreshers.push(() => (sel.value = pref("subs.font")));
  swatches(subs, "Color", "subs.color", SUB_COLORS);

  // ---- Video
  const video = section("Video");
  segmented(video, "Fit", "fit", [["contain", "Fit"], ["cover", "Fill"], ["fill", "Stretch"]]);
  slider(video, "Zoom", "zoom", 100, 200, 5, "%");

  // ---- Controls
  const controls = section("Controls");
  segmented(controls, "Skip", "skip", [[5, "5s"], [10, "10s"], [15, "15s"], [30, "30s"]]);
  toggle(controls, "Wheel = volume", "wheel", "Shift+wheel seeks 5 s");
  toggle(controls, "Double-click sides to skip", "dblseek");
  toggle(controls, "Compact controls", "compact");
  toggle(controls, "Show page title", "title");
  toggle(controls, "Speed button", "speed");
  toggle(controls, "A-B loop button", "loop");
  toggle(controls, "Snapshot button", "snapshot");

  // ---- Window
  const win = section("Window");
  const grid = el("div", "pp-row", null, win);
  el("span", "pp-label", "Snap", grid);
  const corners = el("div", "pp-corners", null, grid);
  for (const [h, v, t] of [["l", "t", "↖"], ["r", "t", "↗"], ["l", "b", "↙"], ["r", "b", "↘"]]) {
    const b = el("button", null, t, corners);
    b.setAttribute("aria-label", `Snap ${v === "t" ? "top" : "bottom"} ${h === "l" ? "left" : "right"}`);
    scope.listen(b, "click", () => ctl.snapCorner(h, v));
  }
  const sizes = el("div", "pp-row", null, win);
  el("span", "pp-label", "Size", sizes);
  const sizeSeg = el("div", "pp-seg", null, sizes);
  for (const [f, t] of [[0.18, "S"], [0.28, "M"], [0.4, "L"], [0.55, "XL"]]) {
    const b = el("button", null, t, sizeSeg);
    scope.listen(b, "click", () => ctl.sizePreset(f));
  }
  el("small", "pp-note", "Ctrl+Arrows snap to edges.", win);

  // ---- Look
  const look = section("Look");
  segmented(look, "Layout", "layout", [["quiet", "Quiet"], ["bar", "Classic"]]);
  const auto = el("button", "pp-chip", "Auto");
  auto.title = "Match the browser's theme";
  scope.listen(auto, "click", () => setPref("accent", ""));
  refreshers.push(() => auto.toggleAttribute("active", !pref("accent")));
  swatches(look, "Accent", "accent", ACCENTS).prepend(auto);
  el("small", "pp-note", "Always visible in the quiet layout:", look);
  const pins = el("div", "pp-chips pp-pins", null, look);
  for (const [key, label] of PINS) {
    const b = el("button", "pp-chip", label, pins);
    scope.listen(b, "click", () => setPref("pin." + key, !pref("pin." + key)));
    refreshers.push(() => {
      b.toggleAttribute("active", pref("pin." + key));
      b.setAttribute("aria-pressed", pref("pin." + key));
    });
  }

  // ---- Footer
  const foot = el("div", "pp-foot", null, panel);
  const dbg = el("button", "pp-btn", "Save debug report", foot);
  scope.listen(dbg, "click", () => ctl.saveReport("manual"));
  const reset = el("button", "pp-btn", "Reset", foot);
  scope.listen(reset, "click", () => {
    for (const k of Object.keys(DEFAULTS)) {
      if (k !== "enabled" && k !== "debug") Services.prefs.clearUserPref("pipplus." + k);
    }
  });
  el("small", "pp-note pp-keys", "Keys: ←/→ skip · [ ] speed · \\ 1× · L loop · S snapshot · C subtitles · Shift+↑/↓ raise subtitles", panel);

  ctl.settingsRefresh = () => {
    if (panel.hidden) return;
    for (const r of refreshers) r();
  };
  scope.listen(panel, "mousedown", e => {
    // Keep clicks inside the panel from dragging the window.
    e.stopPropagation();
  });
  const obs = new ctl.win.MutationObserver(() => ctl.settingsRefresh());
  obs.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  scope.add(() => obs.disconnect());
}
