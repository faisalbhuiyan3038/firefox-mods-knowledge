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
export function toast(win, text, { actions = [], ms = 3500, icon = null } = {}) {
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
  ]);
  // Hovering pauses the countdown so an action button can't vanish under the pointer.
  el.addEventListener("mouseenter", () => win.clearTimeout(timer));
  el.addEventListener("mouseleave", () => { timer = win.setTimeout(close, 1500); });
  host.append(el);
  while (host.childElementCount > 4) host.firstElementChild.remove();
  timer = win.setTimeout(close, ms);
  return close;
}

/** "Ctrl+Shift+K" style combo of a keydown event (modifiers in fixed order). */
export function comboOf(e) {
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key === " " ? "Space" : e.key;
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
