// ==UserScript==
// @name           Halo DevTools
// @description    JS mods for the Halo Firefox DevTools theme. Every feature is a pref under halo.devtools.* in about:config.
// @version        1.0.0
// @onlyonce
// ==/UserScript==

/* Halo DevTools — privileged module.
 *
 * Loaded once per browser session (parent process) by an autoconfig loader
 * (see loader/ or fx-autoconfig). It:
 *   1. registers default values for every halo.devtools.* pref, so they all
 *      show up in about:config ready to toggle (CSS reads the same prefs),
 *   2. watches for DevTools documents (toolbox + every panel iframe),
 *   3. attaches/detaches small UI mods per document and re-syncs live
 *      whenever a halo.devtools.* pref changes.
 * Nothing is injected into web content.
 */

const PREFIX = "halo.devtools.";

/** name → [default, label]. Booleans without "js." are read by the CSS. */
const PREFS = {
  "enabled":          [true,  "Halo theme"],
  "preset":           ["halo", "Theme preset"],
  "palette":          [true,  "Colour palette"],
  "font":             [true,  "Theme UI font"],
  "mono-font":        [true,  "Theme code font"],
  "tabs":             [true,  "Pill tabs"],
  "toolbars":         [true,  "Toolbars & inputs"],
  "console":          [true,  "Console styling"],
  "inspector":        [true,  "Inspector styling"],
  "debugger":         [true,  "Debugger / editor styling"],
  "netmonitor":       [true,  "Network styling"],
  "scrollbars":       [true,  "Slim scrollbars"],
  "motion":           [true,  "Motion"],
  "glow":             [true,  "Accent glow"],
  "compact":          [false, "Compact density"],
  "terminal.scanlines": [true, "Terminal scanlines"],

  "js.enabled":       [true,  "JS mods"],
  "accent":           ["",    "Accent"],
  "ui-font-size":     [12,    "UI font size"],
  "code-font-size":   [12,    "Code font size"],
  "ui-font-family":   ["",    "UI font family"],
  "mono-font-family": ["",    "Code font family"],
  "js.tab-indicator": [true,  "Sliding tab indicator"],
  "js.ripple":        [true,  "Click ripple"],
  "js.tab-scrollbar": [true,  "Slim sidebar-tab scrollbar"],
  "js.console-copy":  [true,  "Console copy button"],
  "js.toasts":        [true,  "Pref toasts"],
  "js.hotkeys":       [true,  "Hotkeys"],
  "js.live-expressions": [true,  "Live expressions"],
  "js.snippets":         [true,  "Snippets"],
  "js.inspector-copy":   [true,  "Inspector copy items"],
  "js.command-palette":  [true,  "Command palette"],
  "js.css-overview":     [true,  "CSS overview command"],
  "js.geo-override":     [true,  "Geolocation override"],
  "js.auto-open-popups": [false, "Auto-open DevTools for popups"],
  "js.relative-timestamps": [false, "Relative console timestamps"],
};

/** Named accents → [light theme, dark theme]. Any CSS colour also works. */
const ACCENTS = {
  violet: ["#6d4dff", "#a48bff"],
  blue:   ["#2563eb", "#7aa7ff"],
  cyan:   ["#0e7490", "#5fd4e6"],
  green:  ["#15803d", "#6fdc9a"],
  amber:  ["#b45309", "#f5b75a"],
  rose:   ["#e11d48", "#ff8aa5"],
  mono:   ["#3f4456", "#d6dbe6"],
};
// "" = the active preset's own accent.
const ACCENT_ORDER = ["", ...Object.keys(ACCENTS)];

/** Presets that ship a presets/<name>.css. Ctrl+Alt+Shift+P cycles them. */
const PRESETS = ["halo", "glass", "ember", "terminal", "daylight"];

/** Each preset's own accent (mirrors presets/*.css; shown on the settings page). */
const PRESET_ACCENTS = {
  halo:     "light-dark(#6d4dff, #a48bff)",
  glass:    "#8fb4ff",
  ember:    "#ff8a3d",
  terminal: "#6cffa0",
  daylight: "light-dark(#2f5bff, #7b97ff)",
};

const SETTINGS_URL = "chrome://halo/content/js/options/options.html";

const errors = [];
function report(where, e) {
  errors.push(`${where}: ${e}`);
  console.error(`[Halo] ${where}:`, e);
}

/* ------------------------------------------------------------------ prefs */

const branch = Services.prefs.getBranch(PREFIX);

function registerDefaults() {
  const def = Services.prefs.getDefaultBranch(PREFIX);
  for (const [name, [value]] of Object.entries(PREFS)) {
    try {
      if (typeof value === "boolean") def.setBoolPref(name, value);
      else if (typeof value === "number") def.setIntPref(name, value);
      else def.setStringPref(name, value);
    } catch (e) {
      // A user value of a different type already exists; leave it alone.
      report(`default ${name}`, e);
    }
  }
}

function pref(name) {
  const fallback = PREFS[name]?.[0];
  try {
    switch (branch.getPrefType(name)) {
      case Ci.nsIPrefBranch.PREF_BOOL: return branch.getBoolPref(name);
      case Ci.nsIPrefBranch.PREF_INT: return branch.getIntPref(name);
      case Ci.nsIPrefBranch.PREF_STRING: return branch.getStringPref(name);
    }
  } catch (e) {}
  return fallback;
}

function setPref(name, value) {
  if (typeof value === "boolean") branch.setBoolPref(name, value);
  else if (typeof value === "number") branch.setIntPref(name, value);
  else branch.setStringPref(name, value);
}

/* -------------------------------------------------------------- utilities */

const isToolboxDoc = doc =>
  doc.documentURI.startsWith("about:devtools-toolbox") ||
  doc.documentURI.startsWith("chrome://devtools/content/framework/toolbox.xhtml");

const isConsoleDoc = doc =>
  doc.documentURI.startsWith("chrome://devtools/content/webconsole/");

function isDevtoolsDoc(doc) {
  const uri = doc?.documentURI || "";
  if (!uri.startsWith("chrome://devtools/content/") && !uri.startsWith("about:devtools-toolbox")) {
    return false;
  }
  return !!doc.nodePrincipal?.isSystemPrincipal;
}

function el(doc, tag, cls, text) {
  const n = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

function reducedMotion(win) {
  return win.matchMedia("(prefers-reduced-motion: reduce)").matches || !pref("motion");
}

/* --------------------------------------------------------------- features
 * Each feature: { pref, applies(ctl), start(ctl) → stop() }.
 * `ignoresMaster` keeps a feature alive while halo.devtools.enabled is off
 * (so the hotkey can switch the theme back on).
 */

const FEATURES = {};

FEATURES.tabIndicator = {
  pref: "js.tab-indicator",
  applies: ctl => ctl.isToolbox && pref("tabs"),
  start({ doc, win }) {
    const root = doc.documentElement;
    const ind = el(doc, "div", "halo-tab-indicator");
    ind.setAttribute("halo-instant", "");
    ind.style.opacity = "0";
    root.appendChild(ind);
    root.setAttribute("halo-tab-indicator", "");

    let raf = 0;
    let first = true;
    const watched = new WeakSet();
    const update = () => {
      raf = 0;
      const sel = doc.querySelector(".devtools-tab.selected");
      const r = sel?.getBoundingClientRect();
      if (!r || !r.width) {
        ind.style.opacity = "0";
        return;
      }
      if (!watched.has(sel)) {
        watched.add(sel);
        ro.observe(sel);
      }
      Object.assign(ind.style, {
        left: `${r.left}px`, top: `${r.top}px`,
        width: `${r.width}px`, height: `${r.height}px`, opacity: "1",
      });
      if (first) {
        first = false;
        win.requestAnimationFrame(() => win.requestAnimationFrame(() => ind.removeAttribute("halo-instant")));
      }
    };
    const schedule = () => { raf ||= win.requestAnimationFrame(update); };
    const mo = new win.MutationObserver(schedule);
    mo.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    const ro = new win.ResizeObserver(schedule);
    ro.observe(root);
    win.addEventListener("resize", schedule);
    doc.fonts?.ready.then(schedule);
    schedule();

    return () => {
      mo.disconnect();
      ro.disconnect();
      win.removeEventListener("resize", schedule);
      if (raf) win.cancelAnimationFrame(raf);
      ind.remove();
      root.removeAttribute("halo-tab-indicator");
    };
  },
};

FEATURES.ripple = {
  pref: "js.ripple",
  applies: () => true,
  start({ doc, win }) {
    const TARGETS = "button, .devtools-tab, .tabs-menu-item, .devtools-togglebutton, [role='button'], .request-list-item";
    const onDown = e => {
      if (e.button !== 0 || reducedMotion(win)) return;
      const t = e.target?.closest?.(TARGETS);
      if (!t) return;
      const r = t.getBoundingClientRect();
      if (!r.width || r.width > 600 || r.height > 60) return;
      const host = el(doc, "div", "halo-ripple-host");
      Object.assign(host.style, {
        left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
        borderRadius: win.getComputedStyle(t).borderRadius,
      });
      const size = 2 * Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY));
      const dot = el(doc, "span", "halo-ripple");
      Object.assign(dot.style, {
        width: `${size}px`, height: `${size}px`,
        left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px`,
      });
      host.appendChild(dot);
      doc.documentElement.appendChild(host);
      const done = () => host.remove();
      dot.addEventListener("animationend", done, { once: true });
      win.setTimeout(done, 900);
    };
    win.addEventListener("pointerdown", onDown, true);
    return () => {
      win.removeEventListener("pointerdown", onDown, true);
      for (const h of doc.querySelectorAll(".halo-ripple-host")) h.remove();
    };
  },
};

/* Sidebar tab strips (Inspector Layout/Computed/Changes…, Netmonitor details)
 * scroll sideways. Firefox can't draw a scrollbar thinner than `thin`, so the
 * native one is hidden (via :root[halo-tab-scroll] in mods.css) and replaced by
 * a 3px overlay bar that can be dragged or clicked; the plain mouse wheel also
 * scrolls the strip sideways. */
FEATURES.tabScroll = {
  pref: "js.tab-scrollbar",
  applies: () => true,
  start({ doc, win }) {
    const root = doc.documentElement;
    root.setAttribute("halo-tab-scroll", "");
    const strips = new Map(); // .tabs-navigation → { bar, thumb, scroller, geo }
    let raf = 0;

    // The element that actually overflows (stock CSS has varied between versions).
    const scrollerOf = nav => {
      for (const n of [nav.querySelector(":scope > .tabs-menu"), nav]) {
        if (n && n.scrollWidth > n.clientWidth + 1) return n;
      }
      return null;
    };

    const update = () => {
      raf = 0;
      const navs = new Set(doc.querySelectorAll(".tabs .tabs-navigation"));
      for (const [nav, s] of strips) {
        if (!navs.has(nav) || !nav.isConnected) {
          s.bar.remove();
          strips.delete(nav);
        }
      }
      for (const nav of navs) {
        let s = strips.get(nav);
        if (!s) {
          const bar = el(doc, "div", "halo-hscroll");
          const thumb = el(doc, "div", "halo-hscroll-thumb");
          bar.appendChild(thumb);
          root.appendChild(bar);
          s = { bar, thumb, scroller: null, geo: null };
          bindDrag(s);
          strips.set(nav, s);
          ro.observe(nav);
        }
        const sc = scrollerOf(nav);
        const nr = nav.getBoundingClientRect();
        s.scroller = sc;
        if (!sc || !nr.width || !nr.height) {
          s.bar.removeAttribute("halo-visible");
          s.geo = null;
          continue;
        }
        const r = sc.getBoundingClientRect();
        const max = sc.scrollWidth - sc.clientWidth;
        const thumbW = Math.max(24, r.width * (sc.clientWidth / sc.scrollWidth));
        const travel = Math.max(1, r.width - thumbW);
        s.geo = { max, travel, thumbW, left: r.left };
        Object.assign(s.bar.style, {
          left: `${r.left}px`, width: `${r.width}px`, top: `${nr.bottom - 6}px`,
        });
        Object.assign(s.thumb.style, {
          width: `${thumbW}px`,
          transform: `translateX(${(Math.abs(sc.scrollLeft) / max) * travel}px)`,
        });
        s.bar.setAttribute("halo-visible", "");
      }
    };
    const schedule = () => { raf ||= win.requestAnimationFrame(update); };

    function bindDrag(s) {
      let startX = 0, startScroll = 0, dragging = false;
      s.bar.addEventListener("pointerdown", e => {
        const { scroller: sc, geo } = s;
        if (e.button !== 0 || !sc || !geo) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.target !== s.thumb) {
          // Click on the track: centre the thumb under the pointer.
          const x = e.clientX - geo.left - geo.thumbW / 2;
          sc.scrollLeft = Math.min(1, Math.max(0, x / geo.travel)) * geo.max;
        }
        dragging = true;
        startX = e.clientX;
        startScroll = sc.scrollLeft;
        s.bar.setPointerCapture(e.pointerId);
        s.bar.setAttribute("halo-dragging", "");
      });
      s.bar.addEventListener("pointermove", e => {
        if (!dragging || !s.scroller || !s.geo) return;
        s.scroller.scrollLeft = startScroll + (e.clientX - startX) * (s.geo.max / s.geo.travel);
      });
      const end = () => {
        dragging = false;
        s.bar.removeAttribute("halo-dragging");
      };
      s.bar.addEventListener("pointerup", end);
      s.bar.addEventListener("pointercancel", end);
    }

    // Vertical wheel over a strip (or its bar) scrolls it sideways.
    const onWheel = e => {
      if (e.ctrlKey) return;
      const t = e.target;
      let s = null;
      for (const [nav, entry] of strips) {
        if (nav.contains(t) || entry.bar.contains(t)) { s = entry; break; }
      }
      const sc = s?.scroller;
      if (!sc || !s.geo) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? sc.clientWidth : 1;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
      if (!d) return;
      e.preventDefault();
      sc.scrollLeft += d;
    };

    const mo = new win.MutationObserver(schedule);
    mo.observe(root, { subtree: true, childList: true });
    const ro = new win.ResizeObserver(schedule);
    ro.observe(root);
    win.addEventListener("resize", schedule);
    doc.addEventListener("scroll", schedule, true);
    doc.addEventListener("wheel", onWheel, { capture: true, passive: false });
    doc.fonts?.ready.then(schedule);
    schedule();

    return () => {
      mo.disconnect();
      ro.disconnect();
      win.removeEventListener("resize", schedule);
      doc.removeEventListener("scroll", schedule, true);
      doc.removeEventListener("wheel", onWheel, { capture: true });
      if (raf) win.cancelAnimationFrame(raf);
      for (const s of strips.values()) s.bar.remove();
      strips.clear();
      root.removeAttribute("halo-tab-scroll");
    };
  },
};

FEATURES.consoleCopy = {
  pref: "js.console-copy",
  applies: ctl => isConsoleDoc(ctl.doc),
  start({ doc, win }) {
    const btn = el(doc, "button", "halo-copy-btn", "Copy");
    btn.type = "button";
    btn.title = "Copy message text (Halo)";
    doc.documentElement.appendChild(btn);
    let current = null;
    let resetTimer = 0;

    const hide = () => {
      current = null;
      btn.removeAttribute("halo-visible");
    };
    const place = msg => {
      const r = msg.getBoundingClientRect();
      const loc = msg.querySelector(".message-location");
      const lr = loc?.getBoundingClientRect();
      const rightEdge = lr && lr.width ? lr.left - 6 : r.right - 8;
      btn.style.top = `${r.top + Math.max(2, Math.min(r.height, 22) / 2 - 10)}px`;
      btn.style.left = "auto";
      btn.style.right = `${doc.documentElement.clientWidth - rightEdge}px`;
      btn.setAttribute("halo-visible", "");
    };
    const onOver = e => {
      if (btn.contains(e.target)) return;
      const msg = e.target?.closest?.(".webconsole-output .message");
      if (!msg) return hide();
      if (msg !== current) {
        current = msg;
        btn.textContent = "Copy";
        btn.removeAttribute("halo-copied");
        place(msg);
      }
    };
    const onClick = e => {
      e.preventDefault();
      e.stopPropagation();
      if (!current) return;
      const body = current.querySelector(".message-body") || current;
      const text = (body.innerText || body.textContent || "").trim();
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
      btn.textContent = "Copied";
      btn.setAttribute("halo-copied", "");
      win.clearTimeout(resetTimer);
      resetTimer = win.setTimeout(() => {
        btn.textContent = "Copy";
        btn.removeAttribute("halo-copied");
      }, 1200);
    };
    const onLeave = e => { if (!e.relatedTarget) hide(); };

    doc.addEventListener("pointerover", onOver, true);
    doc.addEventListener("scroll", hide, true);
    doc.documentElement.addEventListener("pointerleave", onLeave);
    btn.addEventListener("click", onClick);
    return () => {
      doc.removeEventListener("pointerover", onOver, true);
      doc.removeEventListener("scroll", hide, true);
      doc.documentElement.removeEventListener("pointerleave", onLeave);
      win.clearTimeout(resetTimer);
      btn.remove();
    };
  },
};

FEATURES.toasts = {
  pref: "js.toasts",
  applies: ctl => ctl.isToolbox,
  start(ctl) {
    const { doc, win } = ctl;
    const toast = el(doc, "div", "halo-toast");
    toast.setAttribute("role", "status");
    doc.documentElement.appendChild(toast);
    let timer = 0;
    // name = a PREFS key; label overrides its label (used by say() for plain messages).
    ctl.toast = (name, value, label = PREFS[name]?.[1] ?? name) => {
      let shown = value;
      if (typeof value === "boolean") shown = value ? "On" : "Off";
      else if (name.endsWith("font-size")) shown = `${value}px`;
      else if (value === "" && name) shown = name === "accent" ? "Preset default" : "Default";
      else if (name === "preset") shown = String(value).charAt(0).toUpperCase() + String(value).slice(1);
      toast.replaceChildren(
        el(doc, "span", "halo-toast-dot"),
        el(doc, "span", "halo-toast-label", label),
        el(doc, "span", "halo-toast-pref", name && PREFIX + name),
        el(doc, "span", "halo-toast-value", String(shown)),
      );
      toast.setAttribute("halo-state", value === false ? "off" : "on");
      // restart the entrance transition
      toast.removeAttribute("halo-visible");
      void toast.offsetWidth;
      toast.setAttribute("halo-visible", "");
      win.clearTimeout(timer);
      timer = win.setTimeout(() => toast.removeAttribute("halo-visible"), 2200);
    };
    return () => {
      win.clearTimeout(timer);
      delete ctl.toast;
      toast.remove();
    };
  },
};

FEATURES.hotkeys = {
  pref: "js.hotkeys",
  ignoresMaster: true,
  applies: () => true,
  start({ win }) {
    const onKey = e => {
      if (!(e.ctrlKey && e.altKey && e.shiftKey) || e.metaKey) return;
      let handled = true;
      switch (e.code) {
        case "KeyH": setPref("enabled", !pref("enabled")); break;
        case "KeyD": setPref("compact", !pref("compact")); break;
        case "KeyM": setPref("motion", !pref("motion")); break;
        case "KeyA": {
          const i = ACCENT_ORDER.indexOf(pref("accent"));
          setPref("accent", ACCENT_ORDER[(i + 1) % ACCENT_ORDER.length]);
          break;
        }
        case "KeyP": {
          const i = PRESETS.indexOf(pref("preset"));
          setPref("preset", PRESETS[(i + 1) % PRESETS.length]);
          break;
        }
        case "KeyO": openSettings(); break;
        default: handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    win.addEventListener("keydown", onKey, true);
    return () => win.removeEventListener("keydown", onKey, true);
  },
};

/* ------------------------------------------------------ toolbox access
 * The tools below need the Toolbox behind a devtools document. The DevTools
 * loader is required lazily, so nothing of DevTools loads before it is opened. */

let dtRequire = null;
const dt = id => (dtRequire ??= ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs").require)(id);
const gDevTools = () => dt("devtools/client/framework/devtools").gDevTools;

/** The Toolbox whose frame holds `win` (its toolbox document or one of its panels). */
function toolboxOf(win) {
  const boxes = gDevTools().getToolboxes();
  for (let bc = win?.browsingContext; bc; bc = bc.parent) {
    const t = boxes.find(b => b.win?.browsingContext === bc);
    if (t) return t;
  }
  return null;
}

/** A message in the toolbox toast, or the Browser Console when toasts are off. */
function say(win, label, detail = "") {
  const ctl = toolboxOf(win)?.doc?.__haloController;
  if (ctl?.toast) ctl.toast("", String(detail), label);
  else console.log(`[Halo] ${label} ${detail}`);
}

const copyText = text =>
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);

const consoleShown = tb => tb.currentToolId === "webconsole" || tb.splitConsole;

async function showConsole(tb) {
  if (!consoleShown(tb)) await tb.openSplitConsole({ focusConsoleInput: false });
  return tb.getPanelWhenReady("webconsole");
}

/** Evaluate `code` as if typed into the console: echoed, result shown, $0 and helpers work. */
async function runInConsole(tb, code) {
  (await showConsole(tb)).hud.ui.wrapper.dispatchEvaluateExpression(code);
}

/** Evaluate in the page and return a string result; throws on a page exception. */
async function evalString(tb, code, options) {
  const res = await tb.commands.scriptCommand.execute(code, options);
  if (res.hasException || res.exceptionMessage) {
    const m = res.exceptionMessage;
    throw new Error(String(m?.initial ?? m ?? "exception"));
  }
  return typeof res.result === "string" ? res.result : String(res.result?.initial ?? res.result?.type ?? res.result);
}

/* ------------------------------------------------- <profile>/halo storage */

const storePath = name => PathUtils.join(PathUtils.profileDir, "halo", name);

/** A JSON list shared by every DevTools document: read once, written on each change. */
function sharedList(file, fallback, valid) {
  const listeners = new Set();
  let items = null, loading = null;
  return {
    load() {
      loading ??= IOUtils.readJSON(storePath(file)).then(
        v => (items = Array.isArray(v) ? v.filter(valid) : fallback()),
        async e => {
          if (e.name !== "NotFoundError") {
            // Keep an unreadable file aside instead of overwriting it on the next save.
            report(`read ${file}`, e);
            await IOUtils.move(storePath(file), storePath(`${file}.bad`)).catch(() => {});
          }
          return (items = fallback());
        });
      return loading;
    },
    get items() { return items || []; },
    async set(next, source) {
      items = next;
      for (const f of listeners) f(source);
      try {
        const path = storePath(file);
        await IOUtils.makeDirectory(PathUtils.parent(path), { ignoreExisting: true });
        await IOUtils.writeJSON(path, next, { tmpPath: `${path}.tmp` });
      } catch (e) {
        report(`save ${file}`, e);
      }
    },
    listen(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
  };
}

const liveList = sharedList("live-expressions.json", () => [], x => typeof x === "string");

/* ------------------------------------------------------------- snippets */

const BUILTIN_SNIPPETS = [
  { name: "monitorEvents(el)", code: `// monitorEvents(el, types?) logs the events fired on an element; unmonitorEvents(el) stops.
window.monitorEvents = (el, types = ["mouse", "key", "pointer", "touch", "focus", "input", "form"]) => {
  const groups = {
    mouse: ["click", "dblclick", "mousedown", "mouseup", "mouseover", "mouseout", "wheel", "contextmenu"],
    key: ["keydown", "keyup"], pointer: ["pointerdown", "pointerup", "pointercancel"],
    touch: ["touchstart", "touchmove", "touchend", "touchcancel"], focus: ["focus", "blur", "focusin", "focusout"],
    input: ["input", "change"], form: ["submit", "reset"],
  };
  const names = [].concat(types).flatMap(t => groups[t] || [t]);
  const log = e => console.log(e.type, e);
  window.unmonitorEvents(el);
  names.forEach(n => el.addEventListener(n, log, true));
  window.__monitored.set(el, () => names.forEach(n => el.removeEventListener(n, log, true)));
  return \`monitoring \${names.length} event types\`;
};
window.__monitored ??= new Map();
window.unmonitorEvents = el => { window.__monitored.get(el)?.(); window.__monitored.delete(el); };
"Defined monitorEvents(el, types?) and unmonitorEvents(el). Try monitorEvents($0).";` },
  { name: "Find horizontally overflowing elements", code: `// Elements that stick out of the viewport sideways (the usual cause of a horizontal scrollbar).
(() => {
  const w = document.documentElement.clientWidth;
  const hits = [...document.querySelectorAll("body *")].filter(el => {
    const r = el.getBoundingClientRect();
    return r.width && (r.right > w + 1 || r.left < -1);
  });
  hits.forEach(el => console.log(el, Math.round(el.getBoundingClientRect().right - w) + "px past the right edge"));
  return hits.length + " overflowing element(s)";
})()` },
  { name: "Images missing alt", code: `// <img> elements without an alt attribute (alt="" is fine for decorative images).
(() => {
  const imgs = [...document.querySelectorAll("img:not([alt])")];
  imgs.forEach(img => console.log(img, img.currentSrc || img.src));
  return imgs.length + " image(s) without alt";
})()` },
  { name: "Toggle designMode", code: `// Edit any text on the page in place. Run again to turn it off.
document.designMode = document.designMode === "on" ? "off" : "on";
"designMode " + document.designMode;` },
  { name: "Outline all elements", code: `// Outline every element. Run again to remove. (A constructed sheet, so page CSP can't block it.)
(() => {
  if (window.__haloOutline) {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== window.__haloOutline);
    delete window.__haloOutline;
    return "outlines off";
  }
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("* { outline: 1px solid rgb(255 0 128 / 0.5) !important; outline-offset: -1px !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  window.__haloOutline = sheet;
  return "outlines on";
})()` },
  { name: "z-index stacking dump", code: `// Every element with a z-index, highest first.
(() => {
  const rows = [];
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (cs.zIndex === "auto") continue;
    rows.push({
      zIndex: Number(cs.zIndex), position: cs.position, element: el,
      selector: el.localName + (el.id ? "#" + el.id : "") + [...el.classList].map(c => "." + c).join(""),
    });
  }
  rows.sort((a, b) => b.zIndex - a.zIndex);
  console.table(rows, ["zIndex", "position", "selector"]);
  rows.forEach(r => console.log(r.zIndex, r.element));
  return rows.length + " element(s) with a z-index";
})()` },
];

const snippetList = sharedList("snippets.json", () => BUILTIN_SNIPPETS.map(s => ({ ...s })),
  s => s && typeof s.name === "string" && typeof s.code === "string");

/* Live expressions: a bar above the console input. Each expression is
 * re-evaluated every 250 ms while the console is visible. */
const LIVE_PREVIEW = expr => `(() => {
const v = (
${expr}
);
let s;
if (typeof v === "string") s = JSON.stringify(v);
else if (typeof v === "function") s = "ƒ " + (v.name || "anonymous") + "()";
else if (v && v.nodeType === 1) s = v.localName + (v.id ? "#" + v.id : "") + [...v.classList].map(c => "." + c).join("");
else if (v && typeof v === "object") { try { s = JSON.stringify(v) ?? String(v); } catch (e) { s = Object.prototype.toString.call(v); } }
else s = typeof v === "bigint" ? v + "n" : String(v);
return s.length > 300 ? s.slice(0, 300) + "…" : s;
})()`;

FEATURES.liveExpressions = {
  pref: "js.live-expressions",
  applies: ctl => isConsoleDoc(ctl.doc),
  start({ doc, win }) {
    const bar = el(doc, "div", "halo-live");
    const add = el(doc, "button", "halo-live-add", "+");
    add.type = "button";
    add.title = "Add a live expression (Halo)";
    const head = el(doc, "div", "halo-live-head");
    head.append(el(doc, "span", "halo-live-title", "Live expressions"), add);
    const list = el(doc, "div", "halo-live-list");
    bar.append(head, list);
    let rows = []; // { row, input, out }

    const save = () => liveList.set(rows.map(r => r.input.value.trim()).filter(Boolean), doc);
    const addRow = (expr, focus) => {
      const r = { row: el(doc, "div", "halo-live-row"), input: el(doc, "input", "halo-live-expr"), out: el(doc, "output", "halo-live-value") };
      const del = el(doc, "button", "halo-live-del", "×");
      del.type = "button";
      del.title = "Remove";
      r.input.value = expr;
      r.input.spellcheck = false;
      r.input.placeholder = "Expression, e.g. document.activeElement";
      r.input.setAttribute("aria-label", "Live expression");
      r.row.append(r.input, r.out, del);
      list.append(r.row);
      rows.push(r);
      const drop = () => {
        rows = rows.filter(x => x !== r);
        r.row.remove();
        bar.toggleAttribute("halo-empty", !rows.length);
      };
      r.input.addEventListener("keydown", e => {
        e.stopPropagation(); // keep Escape/Enter away from the console's own shortcuts
        if (e.key === "Enter") r.input.blur();
        else if (e.key === "Escape") { r.input.value = expr; r.input.blur(); }
      });
      r.input.addEventListener("blur", () => {
        if (!r.input.value.trim()) drop();
        expr = r.input.value.trim();
        r.out.textContent = "";
        save();
      });
      del.addEventListener("click", () => { drop(); save(); });
      bar.removeAttribute("halo-empty");
      if (focus) r.input.focus();
    };
    const render = () => {
      list.replaceChildren();
      rows = [];
      liveList.items.forEach(x => addRow(x));
      bar.toggleAttribute("halo-empty", !rows.length);
    };
    add.addEventListener("click", () => addRow("", true));
    const unlisten = liveList.listen(source => source !== doc && render());
    liveList.load().then(render);

    // Keep the bar just above the input; React may re-render around it.
    const place = () => {
      const input = doc.querySelector(".flexible-output-input > .jsterm-input-container");
      if (input && bar.nextSibling !== input) input.parentNode.insertBefore(bar, input);
    };
    const mo = new win.MutationObserver(place);
    mo.observe(doc.body, { childList: true, subtree: true });
    place();

    let timer = 0, alive = true;
    const tick = async () => {
      try {
        const tb = toolboxOf(win);
        if (tb && consoleShown(tb) && doc.visibilityState === "visible" && bar.isConnected) {
          await Promise.all(rows.map(async r => {
            const expr = r.input.value.trim();
            if (!expr || doc.activeElement === r.input) return;
            try {
              r.out.textContent = await evalString(tb, LIVE_PREVIEW(expr));
              r.out.removeAttribute("halo-error");
            } catch (e) {
              r.out.textContent = e.message;
              r.out.setAttribute("halo-error", "");
            }
          }));
        }
      } catch (e) {} // toolbox not ready yet, or closing
      if (alive) timer = win.setTimeout(tick, 250);
    };
    tick();

    return () => {
      alive = false;
      win.clearTimeout(timer);
      mo.disconnect();
      unlisten();
      bar.remove();
    };
  },
};

/* Snippets: a console toolbar button opens a picker to run, edit or delete them. */
FEATURES.snippets = {
  pref: "js.snippets",
  applies: ctl => isConsoleDoc(ctl.doc),
  start({ doc, win }) {
    const btn = el(doc, "button", "devtools-button halo-snip-btn", "Snippets");
    btn.type = "button";
    btn.title = "Run, edit or add JS snippets (Halo)";
    btn.setAttribute("aria-haspopup", "true");
    const pop = el(doc, "div", "halo-pop");
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Snippets");
    doc.documentElement.append(pop);

    const button = (text, onclick, cls = "") => {
      const b = el(doc, "button", `halo-pop-btn ${cls}`, text);
      b.type = "button";
      b.addEventListener("click", onclick);
      return b;
    };
    const close = () => {
      pop.hidden = true;
      btn.removeAttribute("aria-expanded");
    };
    const run = s => {
      close();
      runInConsole(toolboxOf(win), s.code).catch(e => report("snippets.run", e));
    };
    const showList = () => {
      const items = snippetList.items;
      const rows = items.map((s, i) => {
        const del = button("Delete", () => {
          if (!del.hasAttribute("halo-confirm")) {
            del.setAttribute("halo-confirm", "");
            del.textContent = "Sure?";
            return;
          }
          snippetList.set(items.filter((_, j) => j !== i), doc);
          showList();
        }, "halo-danger");
        const name = button(s.name, () => run(s), "halo-pop-name");
        name.title = `Run ${s.name}`;
        const row = el(doc, "div", "halo-pop-row");
        row.append(name, button("Run", () => run(s)), button("Edit", () => showEditor(i)), del);
        return row;
      });
      const foot = el(doc, "div", "halo-pop-foot");
      foot.append(button("New snippet", () => showEditor(-1), "halo-primary"));
      pop.replaceChildren(el(doc, "div", "halo-pop-title", "Snippets"),
        ...(rows.length ? rows : [el(doc, "div", "halo-pop-empty", "No snippets yet.")]), foot);
    };
    const showEditor = i => {
      const s = snippetList.items[i] || { name: "", code: "" };
      const name = el(doc, "input", "halo-pop-input");
      name.value = s.name;
      name.placeholder = "Name";
      name.setAttribute("aria-label", "Snippet name");
      const code = el(doc, "textarea", "halo-pop-code");
      code.value = s.code;
      code.spellcheck = false;
      code.placeholder = "// JavaScript, run in the page like console input";
      code.setAttribute("aria-label", "Snippet code");
      const msg = el(doc, "div", "halo-pop-msg");
      msg.setAttribute("role", "alert");
      const save = button("Save", () => {
        const n = name.value.trim();
        if (!n || !code.value.trim()) {
          msg.textContent = "A snippet needs a name and some code.";
          return;
        }
        const next = snippetList.items.slice();
        if (i >= 0) next[i] = { name: n, code: code.value };
        else next.push({ name: n, code: code.value });
        snippetList.set(next, doc);
        showList();
      }, "halo-primary");
      const foot = el(doc, "div", "halo-pop-foot");
      foot.append(button("Cancel", showList), save);
      pop.replaceChildren(el(doc, "div", "halo-pop-title", i >= 0 ? "Edit snippet" : "New snippet"), name, code, msg, foot);
      name.focus();
    };
    const open = async () => {
      await snippetList.load();
      showList();
      const r = btn.getBoundingClientRect();
      pop.style.top = `${r.bottom + 4}px`;
      pop.style.right = `${Math.max(4, doc.documentElement.clientWidth - r.right)}px`;
      pop.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    };
    btn.addEventListener("click", () => (pop.hidden ? open() : close()));
    const onDown = e => {
      if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) close();
    };
    const onKey = e => {
      if (pop.hidden) return;
      e.stopPropagation(); // typing in the editor must not reach the console's shortcuts
      if (e.key === "Escape") close();
    };
    doc.addEventListener("pointerdown", onDown, true);
    pop.addEventListener("keydown", onKey);

    const place = () => {
      const bar = doc.querySelector(".webconsole-filterbar-primary");
      if (bar && btn.parentNode !== bar) bar.append(btn);
    };
    const mo = new win.MutationObserver(place);
    mo.observe(doc.body, { childList: true, subtree: true });
    place();

    return () => {
      mo.disconnect();
      doc.removeEventListener("pointerdown", onDown, true);
      btn.remove();
      pop.remove();
    };
  },
};

/* Inspector: Copy › "Copy JS Path" and "Copy Styles" in the markup-view context
 * menu. DevTools builds that menu fresh each time with its Menu API, so
 * Menu.prototype.popup is wrapped while any toolbox has the feature on; its
 * `doc` argument is the toolbox document that opened the menu. */

const JS_PATH = `(() => {
const within = (el, root) => {
  const parts = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.id && root.querySelectorAll("#" + CSS.escape(n.id)).length === 1) {
      parts.unshift("#" + CSS.escape(n.id));
      break;
    }
    const sibs = [...(n.parentElement || root).children].filter(c => c.localName === n.localName);
    parts.unshift(CSS.escape(n.localName) + (sibs.length > 1 ? ":nth-of-type(" + (sibs.indexOf(n) + 1) + ")" : ""));
    if (root.querySelectorAll(parts.join(" > ")).length === 1) break;
  }
  return parts.join(" > ");
};
const hops = [];
for (let n = $0; n; ) {
  const root = n.getRootNode();
  hops.unshift(within(n, root));
  n = root.host || null;
}
return "document.querySelector(" + JSON.stringify(hops[0]) + ")" +
  hops.slice(1).map(s => ".shadowRoot.querySelector(" + JSON.stringify(s) + ")").join("");
})()`;

async function copyJSPath(tb, node) {
  const path = await evalString(tb, JS_PATH, { selectedNodeActor: node.actorID });
  copyText(path);
  say(tb.win, "Copied JS path", path);
}

/** The element's own authored declarations (winning value per property) as a CSS block. */
async function copyStyles(tb, node) {
  const entries = await node.inspectorFront.pageStyle.getApplied(node, { inherited: false, matchedSelectors: false, filter: "user" });
  const won = new Map();
  for (const { rule, pseudoElement } of entries) { // most specific first
    if (pseudoElement || !rule) continue;
    for (const d of rule.declarations || []) {
      if (!d.name || d.isValid === false) continue;
      const important = d.priority === "important";
      const prev = won.get(d.name);
      if (!prev || (important && !prev.important)) won.set(d.name, { value: d.value, important });
    }
  }
  const id = node.getAttribute("id");
  const cls = (node.getAttribute("class") || "").trim().split(/\s+/).filter(Boolean);
  const sel = node.displayName + (id ? `#${id}` : "") + cls.map(c => `.${c}`).join("");
  const body = [...won].map(([n, d]) => `  ${n}: ${d.value}${d.important ? " !important" : ""};`);
  copyText(`${sel} {\n${body.join("\n")}\n}`);
  say(tb.win, "Copied styles", `${body.length} declaration(s)`);
}

const copyMenuDocs = new Set();
let menuPopup = null; // the original Menu.prototype.popup while wrapped

function wrapMarkupMenu(doc, on) {
  if (on) copyMenuDocs.add(doc);
  else copyMenuDocs.delete(doc);
  const Menu = dt("devtools/client/framework/menu");
  if (copyMenuDocs.size && !menuPopup) {
    const orig = (menuPopup = Menu.prototype.popup);
    const MenuItem = dt("devtools/client/framework/menu-item");
    Menu.prototype.popup = function (x, y, ownerDoc) {
      try {
        if (this.id === "markup-context-menu" && copyMenuDocs.has(ownerDoc)) {
          const copy = this.menuitems.find(i => i.submenu?.menuitems.some(m => m.id === "node-menu-copyuniqueselector"))?.submenu;
          const tb = toolboxOf(ownerDoc.defaultView);
          const node = tb?.getPanel("inspector")?.selection?.nodeFront;
          if (copy && node?.nodeType === 1) {
            const fail = e => { report("inspectorCopy", e); say(tb.win, "Copy failed", e.message || e); };
            copy.append(new MenuItem({ id: "halo-copy-jspath", label: "Copy JS Path", click: () => copyJSPath(tb, node).catch(fail) }));
            copy.append(new MenuItem({ id: "halo-copy-styles", label: "Copy Styles", click: () => copyStyles(tb, node).catch(fail) }));
          }
        }
      } catch (e) {
        report("inspectorCopy", e);
      }
      return orig.call(this, x, y, ownerDoc);
    };
  } else if (!copyMenuDocs.size && menuPopup) {
    Menu.prototype.popup = menuPopup;
    menuPopup = null;
  }
}

FEATURES.inspectorCopy = {
  pref: "js.inspector-copy",
  applies: ctl => ctl.isToolbox,
  start({ doc }) {
    wrapMarkupMenu(doc, true);
    return () => wrapMarkupMenu(doc, false);
  },
};

/* ------------------------------------------------------ command palette */

const CSS_OVERVIEW = `(() => {
const count = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const text = new Map(), bg = new Map(), fonts = new Map(), sizes = new Map(), media = new Map();
for (const el of document.querySelectorAll("body, body *")) {
  const cs = getComputedStyle(el);
  if (cs.display === "none") continue;
  if (cs.backgroundColor !== "rgba(0, 0, 0, 0)") count(bg, cs.backgroundColor);
  if ([...el.childNodes].some(n => n.nodeType === 3 && n.data.trim())) {
    count(text, cs.color);
    count(fonts, cs.fontFamily);
    count(sizes, cs.fontSize);
  }
}
let blocked = 0;
const walk = rules => {
  for (const r of rules) {
    if (r instanceof CSSMediaRule) count(media, r.conditionText);
    if (r.cssRules) walk(r.cssRules);
  }
};
for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) { blocked++; } }
const table = (title, m) => {
  console.log(title + " (" + m.size + ")");
  console.table(Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, { uses: v }])));
};
console.group("CSS overview: " + (location.host || location.href));
table("Text colours", text);
table("Background colours", bg);
table("Font families", fonts);
table("Font sizes", sizes);
table("Media queries", media);
if (blocked) console.log(blocked + " cross-origin stylesheet(s) could not be read for media queries");
console.groupEnd();
})()`;

async function screenshot(tb, fullpage) {
  const { captureAndSaveScreenshot } = dt("devtools/client/shared/screenshot");
  const msgs = await captureAndSaveScreenshot(tb.target, tb.win, { fullpage });
  say(tb.win, fullpage ? "Full-page screenshot" : "Screenshot", (msgs || []).map(m => m.text).join(" ") || "Saved");
}

function clearSiteData(tb, tab) {
  const principal = tab.linkedBrowser.contentPrincipal;
  if (!principal?.isContentPrincipal) return say(tb.win, "Clear site data", "Not available for this page");
  const C = Ci.nsIClearDataService;
  return new Promise(resolve => Services.clearData.deleteDataFromPrincipal(
    principal, true, C.CLEAR_COOKIES_AND_SITE_DATA | C.CLEAR_ALL_CACHES,
    () => { say(tb.win, "Cleared site data", principal.origin); resolve(); }));
}

/** Subsequence match; earlier and consecutive hits score higher. -1 = no match. */
function fuzzyScore(text, query) {
  const t = text.toLowerCase();
  let score = 0, pos = -1;
  for (const ch of query.toLowerCase().replace(/\s+/g, "")) {
    const next = t.indexOf(ch, pos + 1);
    if (next < 0) return -1;
    score += next === pos + 1 ? 3 : 1;
    score -= next * 0.01;
    pos = next;
  }
  return score;
}

async function paletteCommands(tb) {
  const cmds = [];
  const add = (label, run, extra) => cmds.push({ label, run, ...extra });
  const host = tb.doc.__haloController;
  const cfg = tb.commands.targetConfigurationCommand;
  const conf = cfg.configuration || {};
  const tab = tb.commands.descriptorFront.localTab;

  for (const d of tb.panelDefinitions || []) add(`Panel: ${d.label}`, () => tb.selectTool(d.id));
  const cacheOff = Services.prefs.getBoolPref("devtools.cache.disabled", false);
  add(`${cacheOff ? "Enable" : "Disable"} HTTP cache`, () => {
    Services.prefs.setBoolPref("devtools.cache.disabled", !cacheOff); // the toolbox applies this pref itself
    say(tb.win, "HTTP cache", cacheOff ? "Enabled" : "Disabled");
  });
  const jsOn = conf.javascriptEnabled !== false;
  add(`${jsOn ? "Disable" : "Enable"} JavaScript (reloads the page)`, async () => {
    await cfg.updateConfiguration({ javascriptEnabled: !jsOn });
    await tb.commands.targetCommand.reloadTopLevelTarget();
    say(tb.win, "JavaScript", jsOn ? "Disabled" : "Enabled");
  });
  if (tab) add("Toggle responsive design mode", () => dt("devtools/client/responsive/manager").toggle(tab.ownerGlobal, tab, { trigger: "toolbox" }));
  const scheme = conf.colorSchemeSimulation || null;
  for (const s of ["light", "dark", null]) {
    if (s === scheme) continue;
    add(s ? `Emulate prefers-color-scheme: ${s}` : "Stop emulating prefers-color-scheme", async () => {
      await cfg.updateConfiguration({ colorSchemeSimulation: s });
      say(tb.win, "prefers-color-scheme", s || "Not emulated");
    });
  }
  add("Capture screenshot", () => screenshot(tb, false));
  add("Capture full-page screenshot", () => screenshot(tb, true));
  if (tab) add("Clear site data (cookies, storage, caches)", () => clearSiteData(tb, tab));
  if (pref("js.css-overview")) {
    add("CSS overview (colours, fonts, font sizes, media queries)", async () => {
      await showConsole(tb);
      await evalString(tb, CSS_OVERVIEW);
    });
  }
  if (host?.geo) {
    add("Geolocation: override…", null, {
      prompt: {
        placeholder: "latitude, longitude   e.g. 51.5074, -0.1278",
        hint: "Enter latitude, longitude and press Enter. The real location comes back when this toolbox closes.",
        run(v) {
          const [lat, lng] = v.split(/[\s,]+/).filter(Boolean).map(Number);
          if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new Error("Use: latitude, longitude");
          host.geo.set(lat, lng);
          say(tb.win, "Geolocation overridden", `${lat}, ${lng}`);
        },
      },
    });
    if (host.geo.active()) add("Geolocation: stop overriding", () => { host.geo.clear(); say(tb.win, "Geolocation", "Real location"); });
  }
  if (pref("js.snippets")) {
    await snippetList.load();
    for (const s of snippetList.items) add(`Run snippet: ${s.name}`, () => runInConsole(tb, s.code));
  }
  add("Halo DevTools settings", () => openSettings());
  return cmds;
}

async function openPalette(ctl, tb) {
  const { doc, win } = ctl;
  ctl.closePalette?.();
  const back = el(doc, "div", "halo-palette-backdrop");
  const box = el(doc, "div", "halo-palette");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Command palette");
  const input = el(doc, "input", "halo-palette-input");
  input.placeholder = "Type a command";
  input.spellcheck = false;
  input.setAttribute("aria-label", "Command");
  const list = el(doc, "div", "halo-palette-list");
  list.setAttribute("role", "listbox");
  box.append(input, list);
  back.append(box);
  doc.documentElement.append(back);
  win.focus();
  input.focus();

  let shown = [], sel = 0, prompt = null, commands = [];
  const close = () => {
    back.remove();
    if (ctl.closePalette === close) delete ctl.closePalette;
  };
  ctl.closePalette = close;
  const exec = async f => {
    try {
      await f();
    } catch (e) {
      report("palette", e);
      say(tb.win, "Command failed", e.message || e);
    }
  };
  const choose = () => {
    if (prompt) {
      const p = prompt;
      close();
      return exec(() => p.run(input.value));
    }
    const c = shown[sel];
    if (!c) return;
    if (c.prompt) {
      prompt = c.prompt;
      input.value = "";
      input.placeholder = prompt.placeholder;
      return render();
    }
    close();
    exec(c.run);
  };
  const render = () => {
    if (prompt) return list.replaceChildren(el(doc, "div", "halo-palette-hint", prompt.hint));
    const q = input.value.trim();
    shown = q
      ? commands.map(c => [fuzzyScore(c.label, q), c]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).map(([, c]) => c)
      : commands;
    sel = Math.max(0, Math.min(sel, shown.length - 1));
    list.replaceChildren(...shown.map((c, i) => {
      const item = el(doc, "div", "halo-palette-item", c.label);
      item.setAttribute("role", "option");
      if (i === sel) item.setAttribute("aria-selected", "true");
      item.addEventListener("click", () => { sel = i; choose(); });
      return item;
    }));
    if (!shown.length) list.append(el(doc, "div", "halo-palette-hint", "No matching command"));
    list.children[sel]?.scrollIntoView({ block: "nearest" });
  };
  input.addEventListener("input", () => { sel = 0; render(); });
  input.addEventListener("keydown", e => {
    e.stopPropagation(); // keep Escape and friends away from the toolbox shortcuts
    if (e.key === "ArrowDown") sel = Math.min(sel + 1, shown.length - 1);
    else if (e.key === "ArrowUp") sel = Math.max(sel - 1, 0);
    else if (e.key === "Enter") return void (e.preventDefault(), choose());
    else if (e.key === "Escape") return void (e.preventDefault(), close());
    else return;
    e.preventDefault();
    render();
  });
  back.addEventListener("pointerdown", e => { if (e.target === back) close(); });
  render();
  commands = await paletteCommands(tb);
  if (back.isConnected) render();
}

FEATURES.commandPalette = {
  pref: "js.command-palette",
  applies: () => true,
  start(ctl) {
    const { win } = ctl;
    const onKey = e => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.code !== "KeyP") return;
      const tb = toolboxOf(win);
      const host = tb?.doc?.__haloController;
      if (!host?.openPalette) return;
      e.preventDefault(); // also keeps Ctrl+Shift+P from opening a private window
      e.stopPropagation();
      host.openPalette(tb).catch(err => report("palette", err));
    };
    win.addEventListener("keydown", onKey, true);
    if (ctl.isToolbox) ctl.openPalette = tb => openPalette(ctl, tb);
    return () => {
      win.removeEventListener("keydown", onKey, true);
      ctl.closePalette?.();
      delete ctl.openPalette;
    };
  },
};

/* ------------------------------------------------- geolocation override
 * Points Firefox's network geolocation provider at a data: URL. The geo.* prefs
 * it changes are backed up in halo.devtools.geo.saved and restored when the
 * owning toolbox closes, the pref is turned off, or at the next start after a crash. */

const GEO_SAVED = "geo.saved";
let geoOwner = null;

function rootPref(name) {
  const p = Services.prefs;
  switch (p.getPrefType(name)) {
    case p.PREF_BOOL: return p.getBoolPref(name);
    case p.PREF_INT: return p.getIntPref(name);
    case p.PREF_STRING: return p.getStringPref(name);
  }
  return null;
}

function setRootPref(name, value) {
  if (typeof value === "boolean") Services.prefs.setBoolPref(name, value);
  else if (typeof value === "number") Services.prefs.setIntPref(name, value);
  else Services.prefs.setStringPref(name, value);
}

function geoSet(owner, lat, lng) {
  const want = {
    "geo.provider.network.url": `data:application/json,${encodeURIComponent(JSON.stringify({ location: { lat, lng }, accuracy: 10 }))}`,
    // Use the network provider instead of the OS one (only takes effect if no page used geolocation yet this session).
    "geo.provider.testing": true,
    "geo.provider.ms-windows-location": false,
    "geo.provider.use_corelocation": false,
    "geo.provider.use_geoclue": false,
    "geo.provider.use_gpsd": false,
  };
  if (!branch.prefHasUserValue(GEO_SAVED)) { // overriding again keeps the first backup
    const saved = {};
    for (const name of Object.keys(want)) saved[name] = Services.prefs.prefHasUserValue(name) ? rootPref(name) : null;
    setPref(GEO_SAVED, JSON.stringify(saved));
  }
  for (const [name, value] of Object.entries(want)) setRootPref(name, value);
  geoOwner = owner;
}

function geoRestore() {
  geoOwner = null;
  if (!branch.prefHasUserValue(GEO_SAVED)) return;
  try {
    for (const [name, value] of Object.entries(JSON.parse(branch.getStringPref(GEO_SAVED)))) {
      if (value === null) Services.prefs.clearUserPref(name);
      else setRootPref(name, value);
    }
  } catch (e) {
    report("geo restore", e);
  }
  branch.clearUserPref(GEO_SAVED);
}

FEATURES.geoOverride = {
  pref: "js.geo-override",
  applies: ctl => ctl.isToolbox,
  start(ctl) {
    ctl.geo = { set: (lat, lng) => geoSet(ctl, lat, lng), clear: geoRestore, active: () => geoOwner !== null };
    return () => {
      delete ctl.geo;
      if (geoOwner === ctl) geoRestore();
    };
  },
};

/* --------------------------------------------- auto-open for popups
 * A tab or window opened by the page in this toolbox's tab gets its own toolbox. */
FEATURES.autoOpenPopups = {
  pref: "js.auto-open-popups",
  applies: ctl => ctl.isToolbox,
  start({ win }) {
    // A module timer: this toolbox's own window is throttled once the popup takes focus.
    const { setTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    const open = (bc, tries = 0) => {
      const browser = bc.embedderElement;
      let tab = null;
      for (const w of browser ? Services.wm.getEnumerator("navigator:browser") : []) {
        tab ||= w.gBrowser?.getTabForBrowser(browser); // a popup window's gBrowser appears once it has loaded
      }
      if (tab) gDevTools().showToolboxForTab(tab).catch(e => report("autoOpenPopups", e));
      else if (tries < 50 && !bc.isDiscarded) setTimeout(() => open(bc, tries + 1), 100);
    };
    const obs = {
      observe(bc) {
        try {
          if (!bc.isContent || bc.parent || !bc.opener) return;
          const tab = toolboxOf(win)?.commands.descriptorFront.localTab;
          if (!tab || bc.opener.top.id !== tab.linkedBrowser.browsingContext?.id) return;
          // With devtools.popups.debug Firefox debugs the popup from this toolbox already.
          if (Services.prefs.getBoolPref("devtools.popups.debug", false)) return;
          open(bc);
        } catch (e) {
          report("autoOpenPopups", e);
        }
      },
    };
    Services.obs.addObserver(obs, "browsing-context-attached");
    return () => Services.obs.removeObserver(obs, "browsing-context-attached");
  },
};

/* --------------------------------------- relative console timestamps
 * With the console's "Show Timestamps" on, each timestamp reads as time since
 * the page's navigation start (the latest one before the message). */
FEATURES.relativeTimestamps = {
  pref: "js.relative-timestamps",
  applies: ctl => isConsoleDoc(ctl.doc),
  start({ doc, win }) {
    let tb = null, origin = 0, raf = 0, retry = 0, watched = null;
    const fmt = ms => `${ms < 0 ? "−" : "+"}${(Math.abs(ms) / 1000).toFixed(3)}s`;
    const update = () => {
      raf = 0;
      const byId = tb?.getPanel("webconsole")?.hud?.ui?.wrapper?.getStore()?.getState().messages.mutableMessagesById;
      if (!byId || !origin) return;
      const navs = [origin];
      for (const m of byId.values()) if (m.type === "navigationMarker") navs.push(m.timeStamp);
      navs.sort((a, b) => a - b);
      for (const span of doc.querySelectorAll(".message[data-message-id] .timestamp")) {
        const ts = byId.get(span.closest(".message").dataset.messageId)?.timeStamp;
        if (!ts) continue;
        const from = navs.findLast(t => t <= ts) ?? origin;
        span.setAttribute("halo-rel", fmt(ts - from));
      }
    };
    const schedule = () => { raf ||= win.requestAnimationFrame(update); };
    const refresh = async () => {
      try {
        origin = Number(await evalString(tb, "String(performance.timeOrigin)")) || origin;
        schedule();
      } catch (e) {}
    };
    const onDocEvent = list => {
      if (list.some(r => r.name === "dom-loading" && r.targetFront?.isTopLevel)) refresh();
    };
    const init = () => {
      tb = toolboxOf(win);
      if (!tb?.commands) return void (retry = win.setTimeout(init, 250));
      const rc = tb.commands.resourceCommand;
      watched = rc;
      rc.watchResources([rc.TYPES.DOCUMENT_EVENT], { onAvailable: onDocEvent, ignoreExistingResources: true })
        .catch(e => report("relativeTimestamps", e));
      refresh();
    };
    init();
    const mo = new win.MutationObserver(schedule);
    mo.observe(doc.body, { childList: true, subtree: true });
    return () => {
      win.clearTimeout(retry);
      if (raf) win.cancelAnimationFrame(raf);
      mo.disconnect();
      try {
        watched?.unwatchResources([watched.TYPES.DOCUMENT_EVENT], { onAvailable: onDocEvent });
      } catch (e) {}
      for (const s of doc.querySelectorAll(".timestamp[halo-rel]")) s.removeAttribute("halo-rel");
    };
  },
};

/* ------------------------------------------------------- CSS variables */

const VAR_NAMES = ["--halo-accent", "--halo-ui-font-size", "--halo-code-font-size",
                   "--halo-ui-font-override", "--halo-mono-font-override"];

/** null = leave the accent to the active preset's CSS. */
function resolveAccent(win, value) {
  const v = String(value || "").trim().toLowerCase();
  if (!v) return null;
  const named = ACCENTS[v];
  if (named) return `light-dark(${named[0]}, ${named[1]})`;
  if (win.CSS.supports("color", value)) return String(value).trim();
  return null;
}

function clampSize(n, fallback) {
  n = Number(n);
  return Number.isFinite(n) && n >= 8 && n <= 28 ? n : fallback;
}

function applyVars({ doc, win }, on) {
  const s = doc.documentElement?.style;
  if (!s) return;
  if (!on) {
    for (const v of VAR_NAMES) s.removeProperty(v);
    return;
  }
  const accent = resolveAccent(win, pref("accent"));
  if (accent) s.setProperty("--halo-accent", accent);
  else s.removeProperty("--halo-accent");
  s.setProperty("--halo-ui-font-size", `${clampSize(pref("ui-font-size"), 12)}px`);
  s.setProperty("--halo-code-font-size", `${clampSize(pref("code-font-size"), 12)}px`);
  for (const [p, v] of [["ui-font-family", "--halo-ui-font-override"], ["mono-font-family", "--halo-mono-font-override"]]) {
    const fam = String(pref(p) || "").trim();
    if (fam && /^[\w\s"',-]+$/.test(fam)) s.setProperty(v, fam);
    else s.removeProperty(v);
  }
}

/* ------------------------------------------------- per-document control */

const controllers = new Set();

class DocController {
  constructor(doc) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.isToolbox = isToolboxDoc(doc);
    this.active = new Map(); // feature name → stop()
    this.onUnload = () => this.destroy();
    this.win.addEventListener("unload", this.onUnload, { once: true });
    controllers.add(this);
    this.sync();
  }

  sync() {
    const master = pref("enabled");
    const js = pref("js.enabled");
    try {
      applyVars(this, master && js);
    } catch (e) {
      report("vars", e);
    }
    for (const [name, f] of Object.entries(FEATURES)) {
      let want = false;
      try {
        want = js && (master || f.ignoresMaster) && pref(f.pref) && f.applies(this);
      } catch (e) {
        report(`${name}.applies`, e);
      }
      const running = this.active.has(name);
      if (want && !running) {
        try {
          this.active.set(name, f.start(this));
        } catch (e) {
          report(`${name}.start`, e);
        }
      } else if (!want && running) {
        this.stop(name);
      }
    }
  }

  stop(name) {
    const stop = this.active.get(name);
    this.active.delete(name);
    try {
      stop?.();
    } catch (e) {
      report(`${name}.stop`, e);
    }
  }

  destroy() {
    for (const name of [...this.active.keys()]) this.stop(name);
    try {
      applyVars(this, false);
    } catch (e) {}
    controllers.delete(this);
  }
}

function attach(doc) {
  if (!isDevtoolsDoc(doc) || doc.__haloController) return;
  try {
    doc.__haloController = new DocController(doc);
  } catch (e) {
    report("attach", e);
  }
}

function watch(doc) {
  if (!isDevtoolsDoc(doc)) return;
  if (doc.readyState === "loading") {
    doc.defaultView?.addEventListener("DOMContentLoaded", () => attach(doc), { once: true });
  } else {
    attach(doc);
  }
}

/** Attach to devtools documents that already exist (module loaded late). */
function scanExisting() {
  const seen = new Set();
  const walk = doc => {
    if (!doc || seen.has(doc)) return;
    seen.add(doc);
    watch(doc);
    for (const f of doc.querySelectorAll("iframe, browser")) {
      try {
        walk(f.contentDocument);
      } catch (e) {}
    }
  };
  for (const win of Services.wm.getEnumerator(null)) walk(win.document);
}

/* ------------------------------------------------------------- bootstrap */

const docObserver = {
  observe(subject) {
    // Cheap string check first: this fires for every document in the parent.
    const uri = subject?.documentURI;
    if (uri && (uri.startsWith("chrome://devtools/") || uri.startsWith("about:devtools"))) {
      watch(subject);
    }
  },
};

const prefObserver = {
  observe(_subject, _topic, data) {
    const name = data.slice(PREFIX.length);
    for (const ctl of [...controllers]) {
      if (Cu.isDeadWrapper(ctl.doc) || !ctl.doc.defaultView) {
        controllers.delete(ctl);
        continue;
      }
      try {
        ctl.sync();
        if (name in PREFS) ctl.toast?.(name, pref(name));
      } catch (e) {
        report("sync", e);
      }
    }
  },
};

/* -------------------------------------------------------- settings page
 * A pane in Firefox Settings when the shared loader is there, else the kit's
 * own page. */

let Settings = null;

function addSettingsPane() {
  // Run by fx-autoconfig, this script has no chrome://fmk/ to build a pane with.
  if (!hasChrome("chrome://fmk/content/settings.sys.mjs") || !hasChrome("chrome://halo/content/js/pane.sys.mjs")) return;
  try {
    Settings = ChromeUtils.importESModule("chrome://halo/content/js/pane.sys.mjs").registerPane(Halo, "chrome://halo/content/icon.svg");
  } catch (e) {
    report("settings pane", e);
  }
}

function hasChrome(url) {
  try {
    return !!Cc["@mozilla.org/chrome/chrome-registry;1"].getService(Ci.nsIChromeRegistry).convertChromeURL(Services.io.newURI(url));
  } catch (e) {
    return false;
  }
}

function openSettings(win) {
  win = win?.gBrowser ? win : Services.wm.getMostRecentWindow("navigator:browser");
  if (!win) return;
  if (Settings) Settings.open(win, "halo");
  else win.switchToTabHavingURI(SETTINGS_URL, true, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  win.focus();
}

/** "Halo DevTools Settings" in the browser's Tools menu (Alt shows the menu bar). */
function addMenuItem(win) {
  try {
    const doc = win.document;
    const popup = doc.getElementById("menu_ToolsPopup");
    if (!popup || doc.getElementById("halo-menu-settings")) return;
    const mi = doc.createXULElement("menuitem");
    mi.id = "halo-menu-settings";
    mi.setAttribute("label", "Halo DevTools Settings");
    mi.addEventListener("command", () => openSettings(win));
    popup.appendChild(mi);
  } catch (e) {
    report("menu", e);
  }
}

const browserObserver = { observe: win => addMenuItem(win) };

function init() {
  registerDefaults();
  geoRestore(); // a geolocation override left behind by a crash
  Services.obs.addObserver(docObserver, "document-element-inserted");
  Services.obs.addObserver(browserObserver, "browser-delayed-startup-finished");
  Services.prefs.addObserver(PREFIX, prefObserver);
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    if (win.gBrowserInit?.delayedStartupFinished) addMenuItem(win);
  }
  scanExisting();
}

export const Halo = {
  version: "1.3.0",
  PREFIX,
  PREFS,
  PRESETS,
  PRESET_ACCENTS,
  ACCENTS,
  errors,
  controllers,
  settingsURL: SETTINGS_URL,
  pref,
  setPref,
  openSettings,
  rescan: scanExisting,
};

init();
addSettingsPane();
