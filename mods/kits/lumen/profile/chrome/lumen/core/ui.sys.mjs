/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/** Small helpers shared by Lumen modules: DOM, toasts, keys, storage, content bridge. */
const XHTML = "http://www.w3.org/1999/xhtml";
const BASE = "chrome://lumen/content/";
// Cache-buster so an updated content.js is picked up after a browser restart.
const NONCE = Date.now().toString(36);

/** h(doc, "div", {class, text, onclick, ...attrs}, [children]) — HTML element. */
export function h(doc, tag, props = {}, kids = []) {
  const el = doc.createElementNS(XHTML, tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [kids].flat()) if (c != null) el.append(c);
  return el;
}

export const reducedMotion = win => win.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Animate with the Web Animations API unless the user asked for reduced motion. */
export function animate(el, frames, opts) {
  if (!el || reducedMotion(el.ownerDocument.defaultView)) return null;
  try { return el.animate(frames, { easing: "cubic-bezier(.2,.8,.2,1)", ...opts }); } catch { return null; }
}

/**
 * toast(win, text, {actions: [{label, run}], ms, icon}) — stacked, animated,
 * self-dismissing. Returns a function that dismisses it.
 */
export function toast(win, text, { actions = [], ms = 3500, icon = null, progress = false } = {}) {
  const doc = win.document;
  let host = doc.getElementById("lumen-toasts");
  if (!host) {
    host = h(doc, "div", { id: "lumen-toasts", role: "status", "aria-live": "polite" });
    doc.documentElement.append(host);
  }
  let timer = 0;
  const close = () => {
    win.clearTimeout(timer);
    if (!el.isConnected || el.hasAttribute("leaving")) return;
    el.setAttribute("leaving", "");
    win.setTimeout(() => { el.remove(); if (!host.childElementCount) host.remove(); }, reducedMotion(win) ? 0 : 180);
  };
  const el = h(doc, "div", { class: "lumen-toast" }, [
    icon ? h(doc, "img", { class: "lumen-toast-icon", src: icon, alt: "" }) : null,
    h(doc, "span", { class: "lumen-toast-text", text }),
    ...actions.map(a => h(doc, "button", { class: "lumen-toast-action", text: a.label, onclick: () => { close(); try { a.run(); } catch (e) { console.error("[lumen] toast action", e); } } })),
    h(doc, "button", { class: "lumen-toast-close", "aria-label": "Dismiss", text: "✕", onclick: close }),
    // Optional countdown bar: shows how long the action stays available.
    progress ? h(doc, "div", { class: "lumen-toast-bar", style: { animationDuration: `${ms}ms` } }) : null,
  ]);
  // Hovering pauses the countdown so an action button can't vanish under the pointer;
  // leaving resumes it with the time that was left (at least 1.5 s).
  let left = ms, since = Date.now();
  el.addEventListener("mouseenter", () => { win.clearTimeout(timer); left -= Date.now() - since; el.setAttribute("paused", ""); });
  el.addEventListener("mouseleave", () => { left = Math.max(left, 1500); since = Date.now(); el.removeAttribute("paused"); timer = win.setTimeout(close, left); });
  host.append(el);
  while (host.childElementCount > 4) host.firstElementChild.remove();
  timer = win.setTimeout(close, ms);
  return close;
}

/** "Ctrl+Shift+K" style combo of a keydown event (modifiers in fixed order). */
export function comboOf(e) {
  // Letters, digits and Space by physical key: e.key is " " for Space, a symbol for Shift+digit,
  // and a non-Latin letter on other layouts.
  const byCode = /^Key([A-Z])$|^Digit(\d)$|^(Space)$/.exec(e.code || "");
  const k = byCode ? byCode[1] || byCode[2] || byCode[3] : e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", k].filter(Boolean).join("+");
}
export function normalizeCombo(s) {
  const parts = String(s || "").split("+").map(p => p.trim()).filter(Boolean);
  if (!parts.length) return "";
  const key = parts.pop();
  const has = m => parts.some(p => p.toLowerCase() === m.toLowerCase());
  const k = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
  return [has("Ctrl") && "Ctrl", has("Alt") && "Alt", has("Shift") && "Shift", has("Meta") && "Meta", k].filter(Boolean).join("+");
}

/** Bind a configurable shortcut on a window for the scope's lifetime. */
export function hotkey(scope, win, combo, fn) {
  const want = normalizeCombo(combo);
  if (!want) return;
  scope.listen(win, "keydown", e => {
    if (comboOf(e) !== want) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    fn(e);
  }, true);
}

/** JSON file in <profile>/lumen/<name>.json. Corrupt or missing → fallback. */
export const Store = {
  path: name => PathUtils.join(PathUtils.profileDir, "lumen", `${name}.json`),
  async read(name, fallback) {
    try { return await IOUtils.readJSON(this.path(name)); } catch { return fallback; }
  },
  async write(name, data) {
    try {
      await IOUtils.makeDirectory(PathUtils.join(PathUtils.profileDir, "lumen"), { ignoreExisting: true });
      await IOUtils.writeJSON(this.path(name), data, { tmpPath: this.path(name) + ".tmp" });
    } catch (e) { console.error("[lumen] store", name, e); }
  },
};

export const systemPrincipal = () => Services.scriptSecurityManager.getSystemPrincipal();

/**
 * Set a Firefox *user* pref for the scope's lifetime and restore the previous
 * user value (or default) afterwards. For settings the user picked in Lumen
 * that must win over what Firefox has, e.g. the tab layout.
 */
export function userPref(scope, name, value) {
  const P = Services.prefs;
  const kind = typeof value === "boolean" ? "Bool" : typeof value === "number" ? "Int" : "String";
  const had = P.prefHasUserValue(name), old = had ? P[`get${kind}Pref`](name) : null;
  P[`set${kind}Pref`](name, value);
  scope.add(() => (had ? P[`set${kind}Pref`](name, old) : P.clearUserPref(name)));
}

/* Colour helpers (sRGB → OKLCH), for picking frame tints that stay readable. */
const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
export function rgbToOklch([r, g, b]) {
  const [R, G, B] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, Bb), (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360];
}
/**
 * A site colour made fit for a frame: lightness and chroma clamped so white
 * text stays readable on it (dark scheme) and it never goes muddy or neon.
 * Near-greys (logos in black/white) return null: the caller falls back to the accent.
 */
export function frameTint(rgb) {
  const [L, C, H] = rgbToOklch(rgb);
  if (C < 0.045) return null;
  const l = Math.min(0.62, Math.max(0.46, L)), c = Math.min(0.17, Math.max(0.08, C));
  return `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${H.toFixed(1)})`;
}

/*
 * Content bridge: frame scripts (modules/<id>/content.js). Runtime
 * JSWindowActors are refused for web content since Fx 159 (see VivaldiFox
 * core/content.sys.mjs); this is the one place that knows the transport.
 */
export function contentScript(scope, win, id) {
  const url = `${BASE}modules/${id}/content.js?${NONCE}`;
  const mm = win.messageManager;
  mm.loadFrameScript(url, true);
  scope.add(() => {
    try { mm.removeDelayedFrameScript(url); } catch {}
    // Frame scripts can't be unloaded; each removes its own listeners on this message.
    try { mm.broadcastAsyncMessage(`lumen:${id}:unload`); } catch {}
  });
}
export function listen(scope, win, name, fn) {
  const mm = win.messageManager;
  const l = m => { try { fn(m.data, m.target); } catch (e) { console.error("[lumen]", e); } };
  mm.addMessageListener(name, l);
  scope.add(() => { try { mm.removeMessageListener(name, l); } catch {} });
}
export function tell(browser, name, data) {
  try { browser.messageManager?.sendAsyncMessage(name, data); } catch {}
}

/**
 * The tab's ordinary tab group, or null. In Zen Browser a split view and a folder are
 * tab groups too, but their tabs must not be moved, rebuilt or collapsed as a group.
 */
export const isPlainGroup = g => !!g && g.localName === "tab-group" && !g.hasAttribute("split-view-group");
export const plainGroupOf = tab => (isPlainGroup(tab.group) ? tab.group : null);
