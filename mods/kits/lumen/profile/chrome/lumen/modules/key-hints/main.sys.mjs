/* MPL-2.0. Key hints: hold Ctrl alone for a moment → shortcut badges on
 * toolbar buttons plus a cheat sheet. Labels come from Firefox's own <key>
 * elements, so they follow the user's locale and any remaps. */
import { h, animate } from "../../core/ui.sys.mjs";

const { ShortcutUtils } = ChromeUtils.importESModule("resource://gre/modules/ShortcutUtils.sys.mjs");

const BADGES = {
  "back-button": "goBackKb", "forward-button": "goForwardKb", "reload-button": "key_reload",
  "urlbar-container": "focusURLBar", "new-tab-button": "key_newNavigatorTab", "tabs-newtab-button": "key_newNavigatorTab",
  "downloads-button": "key_openDownloads", "sidebar-button": "toggleSidebarKb", "star-button-box": "addBookmarkAsKb",
};
const SHEET = [
  ["key_newNavigatorTab", "New tab"], ["key_close", "Close tab"], ["key_restoreLastClosedTabOrWindowOrSession", "Reopen closed tab"],
  ["key_newNavigator", "New window"], ["key_privatebrowsing", "Private window"], ["key_find", "Find in page"],
  ["key_reload", "Reload"], ["focusURLBar", "Address bar"], ["addBookmarkAsKb", "Bookmark page"],
  ["key_openDownloads", "Downloads"], ["key_savePage", "Save page"], ["printKb", "Print"],
  ["key_fullZoomEnlarge", "Zoom in"], ["key_fullZoomReduce", "Zoom out"], ["key_fullZoomReset", "Reset zoom"],
  ["key_sanitize", "Clear recent history"],
];
// Lumen's own shortcuts, shown when their module is on.
const OWN = [
  ["overview", "key", "Tab overview"], ["autohide", "key", "Pin / unpin the interface"],
];

export default {
  window(win, scope, ctx) {
    const doc = win.document;
    const label = id => {
      const k = doc.getElementById(id);
      try { return k ? ShortcutUtils.prettifyShortcut(k) : ""; } catch { return ""; }
    };
    let timer = 0, layer = null;
    const hide = () => {
      win.clearTimeout(timer);
      timer = 0;
      layer?.remove();
      layer = null;
    };
    const show = () => {
      const { Lumen } = ChromeUtils.importESModule("chrome://lumen/content/boot.sys.mjs");
      layer = h(doc, "div", { id: "lumen-keyhints", "aria-hidden": "true" });
      const badges = [];
      for (const [id, keyId] of Object.entries(BADGES)) {
        const el = doc.getElementById(id), text = label(keyId);
        if (!el || !text) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue; // hidden or auto-hidden
        const b = h(doc, "span", { class: "lumen-kh-badge", text });
        badges.push({ b, cx: r.left + r.width / 2, top: r.bottom + 4 });
        layer.append(b);
      }
      const rows = SHEET.map(([id, what]) => [what, label(id)]).filter(r => r[1]);
      for (const [mod, key, what] of OWN) if (Lumen.isRunning(mod)) rows.push([what, Lumen.opt(mod, key)]);
      if (Lumen.isRunning("little-things")) rows.push(["Copy clean link", "Alt+Shift+C"], ["Copy as Markdown", "Alt+Shift+M"]);
      if (Lumen.isRunning("peek")) rows.push(["Peek a link", `${Lumen.opt("peek", "modifier").replace(/\b\w/g, c => c.toUpperCase())}+Click`]);
      const sheet = h(doc, "div", { class: "lumen-kh-sheet" }, rows.map(([what, key]) =>
        h(doc, "div", { class: "lumen-kh-row" }, [h(doc, "span", { text: what }), h(doc, "kbd", { text: key })])));
      layer.append(sheet);
      doc.documentElement.append(layer);
      // Centre each badge under its button, then push neighbours apart and keep all on screen.
      // offsetWidth: layout size, unaffected by the pop-in scale animation.
      const placed = badges.map(x => ({ ...x, w: x.b.offsetWidth })).sort((a, b) => a.top - b.top || a.cx - b.cx);
      let rowTop = null, right = 0;
      for (const p of placed) {
        if (rowTop === null || Math.abs(p.top - rowTop) > 8) { rowTop = p.top; right = 4; }
        const left = Math.min(Math.max(p.cx - p.w / 2, right), win.innerWidth - p.w - 4);
        Object.assign(p.b.style, { left: `${left}px`, top: `${p.top}px` });
        right = left + p.w + 4;
      }
      animate(sheet, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 200 });
    };
    scope.listen(win, "keydown", e => {
      if (e.key === "Control") {
        // Holding Ctrl auto-repeats keydown on Windows: repeats keep the timer (and overlay) alive.
        if (e.repeat || timer || layer) return;
        if (e.shiftKey || e.altKey || e.metaKey) return;
        timer = win.setTimeout(() => { timer = 0; show(); }, 650);
      } else {
        hide(); // any other key means a shortcut is being typed
      }
    }, true);
    scope.listen(win, "keyup", e => { if (e.key === "Control") hide(); }, true);
    scope.listen(win, "blur", hide);
    scope.listen(win, "mousedown", hide, true);
    scope.add(hide);
  },
};
