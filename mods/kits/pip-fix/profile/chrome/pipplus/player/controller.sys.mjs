/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * One PlayerController per Picture-in-Picture window.
 *
 * Owns everything PiP Plus adds to the player: the stylesheet, extra controls
 * (timeline, time, speed, A-B loop, snapshot, settings), gestures and keys,
 * the frame script that talks to the originating <video>, and diagnostics.
 * Everything is registered on a Scope, so switching PiP Plus off (pref
 * pipplus.enabled) restores the stock player without reopening the window.
 */
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { pref, setPref, DEFAULTS, PREFIX } from "chrome://pipplus/content/core/prefs.sys.mjs";
import { buildSettings } from "chrome://pipplus/content/player/settings.sys.mjs";
import { FALLBACK_ACCENT, browserAccent, onColor, toRGB } from "chrome://pipplus/content/player/theme.sys.mjs";

const BASE = "chrome://pipplus/content/";
const XHTML = "http://www.w3.org/1999/xhtml";
const NONCE = Date.now().toString(36);
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
let seq = 0;

export function fmtTime(s) {
  if (!Number.isFinite(s)) return "--:--";
  const neg = s < 0;
  s = Math.abs(Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const out = h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
  return (neg ? "-" : "") + out;
}

export class PlayerController {
  constructor(win) {
    this.win = win;
    this.doc = win.document;
    this.scope = null;
    this.info = null;
    this.onDispose = null;
    this.errors = [];
    this.loopA = null;
    this.reports = 0;
    win.addEventListener("unload", () => this.dispose(true), { once: true });
  }

  /** player.js declares `let Player`, which is not a window property. */
  get Player() {
    const { win } = this;
    if (!win.__pipplusPlayer) {
      try {
        Services.scriptloader.loadSubScript(BASE + "player/expose.js", win);
      } catch (e) {
        this.report(e, "expose Player");
      }
    }
    return win.__pipplusPlayer || null;
  }

  report(e, where = "") {
    console.error("[pipplus]", where, e);
    this.errors.push(`${where}: ${e?.message || e}`);
    if (this.errors.length > 30) this.errors.shift();
  }

  el(tag, cls, text, parent) {
    const n = this.doc.createElementNS(XHTML, tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  // ------------------------------------------------------------ lifecycle

  sync() {
    if (pref("enabled")) this.start();
    else this.stop();
  }

  onPref(name) {
    if (name === "enabled") return this.sync();
    if (!this.scope) return;
    try {
      this.apply(name);
    } catch (e) {
      this.report(e, "pref " + name);
    }
  }

  start() {
    if (this.scope) return;
    const scope = (this.scope = new Scope("pipplus"));
    const { win, doc } = this;
    const wu = win.windowUtils;
    const sheet = BASE + "player/pip.css";
    try {
      wu.loadSheetUsingURIString(sheet, wu.AUTHOR_SHEET);
    } catch (e) {
      this.report(e, "sheet");
    }
    scope.add(() => {
      try { wu.removeSheetUsingURIString(sheet, wu.AUTHOR_SHEET); } catch {}
    });
    scope.attr(doc.documentElement, "pipplus", "true");

    this.buildUI(scope);
    this.bindInput(scope);
    this.followTheme(scope);
    this.apply("*");
    this.whenPlayerReady(scope, () => this.connect(scope));
  }

  stop() {
    if (!this.scope) return;
    try { this.tell("unload"); } catch {}
    this.scope.dispose();
    this.scope = null;
    this.mm = null;
    this.info = null;
  }

  dispose(closing) {
    if (closing && pref("debug") && this.scope) {
      // Window is going away; a report can no longer be awaited here.
    }
    this.stop();
    this.onDispose?.();
  }

  whenPlayerReady(scope, fn) {
    const ready = () => {
      const P = this.Player;
      const browser = this.doc.getElementById("browser");
      return P && P._isInitialized && P.actor && browser?.messageManager;
    };
    if (ready()) return fn();
    const id = scope.interval(this.win, () => {
      if (ready()) {
        this.win.clearInterval(id);
        fn();
      }
    }, 100);
  }

  // ------------------------------------------------------------ frame script

  connect(scope) {
    const browser = this.doc.getElementById("browser");
    const mm = browser.messageManager;
    this.mm = mm;
    this.pending = new Map();
    const onReply = m => {
      const p = this.pending.get(m.data?.id);
      if (p) {
        this.pending.delete(m.data.id);
        p(m.data.result);
      }
    };
    mm.addMessageListener("PipPlus:reply", onReply);
    scope.add(() => {
      try { mm.removeMessageListener("PipPlus:reply", onReply); } catch {}
      for (const p of this.pending.values()) p(undefined);
      this.pending.clear();
    });
    try {
      mm.loadFrameScript(`${BASE}content/player-frame.js?${NONCE}`, false);
    } catch (e) {
      this.report(e, "frame script");
      return;
    }
    this.sendStyle();
    this.sendSubs();
    scope.interval(this.win, () => this.poll(), 250);
    this.poll();
    if (pref("debug")) this.startDebug();
  }

  tell(name, data) {
    try {
      this.mm?.sendAsyncMessage("PipPlus:" + name, { data });
    } catch (e) {
      this.report(e, "tell " + name);
    }
  }

  ask(name, data, timeout = 1500) {
    return new Promise(resolve => {
      if (!this.mm || !this.pending) return resolve(undefined);
      const id = ++seq;
      const timer = this.win.setTimeout(() => {
        this.pending?.delete(id);
        resolve(undefined);
      }, timeout);
      this.pending.set(id, v => {
        this.win.clearTimeout(timer);
        resolve(v);
      });
      try {
        this.mm.sendAsyncMessage("PipPlus:" + name, { id, data });
      } catch (e) {
        this.pending.delete(id);
        resolve(undefined);
      }
    });
  }

  async poll() {
    if (this.polling || !this.scope) return;
    this.polling = true;
    try {
      const info = await this.ask("info", null, 1000);
      if (info?.ready && this.scope) {
        this.info = info;
        this.render();
      }
    } finally {
      this.polling = false;
    }
  }

  // ------------------------------------------------------------ UI

  buildUI(scope) {
    const { doc } = this;
    const controls = doc.getElementById("controls");
    const upper = doc.querySelector(".controls-bottom-upper");
    const start = doc.querySelector(".start-controls");
    const end = doc.querySelector(".end-controls");
    const cc = doc.getElementById("closed-caption");
    if (!controls || !upper || !start || !end) {
      this.report("player markup changed; PiP Plus UI skipped", "buildUI");
      return;
    }
    const ui = (this.ui = {});

    // Title (top-left) and settings button (top-right, next to unpip/close).
    ui.title = scope.node(this.el("div", "pp-title control-item", "", controls));
    ui.gear = scope.node(this.el("button", "pp-gear control-item control-button tooltip-under-controls", null, controls));
    ui.gear.setAttribute("tooltip", "PiP Plus settings");

    // Timeline.
    ui.tl = scope.node(this.el("div", "pp-timeline control-item", null, upper));
    ui.tlTrack = this.el("div", "pp-tl-track", null, ui.tl);
    ui.tlBuf = this.el("div", "pp-tl-buf", null, ui.tlTrack);
    ui.tlLoop = this.el("div", "pp-tl-loop", null, ui.tlTrack);
    ui.tlProg = this.el("div", "pp-tl-prog", null, ui.tlTrack);
    ui.tlThumb = this.el("div", "pp-tl-thumb", null, ui.tl);
    ui.tlTip = this.el("div", "pp-tl-tip", "", ui.tl);
    ui.live = scope.node(this.el("button", "pp-live control-item", "LIVE", upper));
    ui.live.setAttribute("tooltip", "Jump to live");

    // Time readout.
    ui.time = scope.node(this.el("button", "pp-time control-item", "--:--", start));
    ui.time.setAttribute("tooltip", "Click: elapsed / remaining");

    // End controls: speed, loop, snapshot, inserted before the CC button.
    const before = cc && cc.parentNode === end ? cc : null;
    const add = (cls, tip, text) => {
      const b = this.el("button", `${cls} control-item control-button tooltip-over-controls center-tooltip`, text);
      b.setAttribute("tooltip", tip);
      end.insertBefore(b, before);
      return scope.node(b);
    };
    ui.speed = add("pp-speed", "Playback speed  [ ]", "1×");
    ui.loop = add("pp-loop", "A-B loop  (L)");
    ui.shot = add("pp-shot", "Snapshot to clipboard + Downloads  (S)");

    // Quiet layout: end-controls becomes a row in the top corner. This opens the rest of it.
    ui.end = end;
    ui.more = scope.node(this.el("button", "pp-more control-item control-button tooltip-under-controls", null, end));
    ui.more.setAttribute("tooltip", "All controls");
    ui.more.setAttribute("aria-label", "All controls");
    ui.more.setAttribute("aria-expanded", "false");

    // Speed panel.
    ui.speedPanel = scope.node(this.el("div", "pp-panel pp-speed-panel", null, controls));
    ui.speedPanel.hidden = true;
    const head = this.el("div", "pp-row pp-head", null, ui.speedPanel);
    this.el("span", null, "Speed", head);
    ui.speedVal = this.el("span", "pp-accent-text", "1×", head);
    ui.speedRange = this.el("input", "pp-range", null, ui.speedPanel);
    Object.assign(ui.speedRange, { type: "range", min: "0.25", max: "3", step: "0.05", value: "1" });
    const presets = this.el("div", "pp-chips", null, ui.speedPanel);
    ui.speedChips = SPEEDS.map(r => {
      const b = this.el("button", "pp-chip", `${r}×`, presets);
      b.dataset.rate = r;
      return b;
    });

    // Settings panel.
    ui.settings = scope.node(this.el("div", "pp-panel pp-settings-panel", null, controls));
    ui.settings.hidden = true;
    buildSettings(this, ui.settings, scope);

    // Toast.
    ui.toast = scope.node(this.el("div", "pp-toast", "", controls));
  }

  toast(text, ms = 1200) {
    const t = this.ui?.toast;
    if (!t) return;
    t.textContent = text;
    t.setAttribute("show", "true");
    this.win.clearTimeout(this.toastTimer);
    this.toastTimer = this.win.setTimeout(() => t.removeAttribute("show"), ms);
  }

  /** Quiet layout: show every button, or only the pinned and active ones. */
  toggleMore(show = !this.moreOpen) {
    this.moreOpen = show;
    this.doc.documentElement.toggleAttribute("pp-more", show);
    this.ui.more.setAttribute("aria-expanded", show);
    this.doc.getElementById("controls").toggleAttribute("donthide", show || this.panelOpen);
    this.fitTitle();
  }

  get panelOpen() {
    return !this.ui.speedPanel.hidden || !this.ui.settings.hidden;
  }

  /** The quiet layout keeps every button in one row; the control bar has some at the window's top. */
  setQuiet(on) {
    const { doc, ui } = this;
    const controls = doc.getElementById("controls");
    const native = ["minimize", "unpip"].map(id => doc.getElementById(id)).filter(Boolean); // minimize: Zen only
    doc.documentElement.toggleAttribute("pp-quiet", on);
    if (on) {
      ui.more.before(ui.gear, ...native);
    } else {
      if (this.moreOpen) this.toggleMore(false);
      controls.prepend(...native);
      ui.title.after(ui.gear);
      ui.title.style.removeProperty("right");
    }
  }

  setPins() {
    const { doc, ui } = this;
    const byId = id => doc.getElementById(id);
    const buttons = {
      cc: byId("closed-caption"), speed: ui.speed, loop: ui.loop, snapshot: ui.shot,
      volume: byId("audio"), fullscreen: byId("fullscreen"), unpip: byId("unpip"),
    };
    for (const [key, b] of Object.entries(buttons)) b?.toggleAttribute("pp-pin", pref("pin." + key));
  }

  /** End the title where the quiet layout's button row starts. */
  fitTitle() {
    const { doc, ui, win } = this;
    if (!doc.documentElement.hasAttribute("pp-quiet")) return;
    ui.title.style.right = `${Math.round(win.innerWidth - ui.end.getBoundingClientRect().left + 4)}px`;
  }

  followTheme(scope) {
    // shortcut: follows the browser window that was active when PiP opened, track focus if windows need their own colours.
    const browserWin = Services.wm.getMostRecentWindow("navigator:browser");
    if (!browserWin) return;
    this.browserWin = browserWin;
    // Zen's workspace colours and Firefox's themes both land on the root element.
    const obs = new this.win.MutationObserver(() => {
      if (!pref("accent")) this.apply("accent");
    });
    obs.observe(browserWin.document.documentElement, { attributes: true });
    scope.add(() => {
      obs.disconnect();
      this.browserWin = null;
    });
  }

  accentRGB() {
    const own = pref("accent") && toRGB(this.win, pref("accent"));
    if (own) return own;
    try {
      if (this.browserWin && !this.browserWin.closed) return browserAccent(this.browserWin) || toRGB(this.win, FALLBACK_ACCENT);
    } catch (e) {
      this.report(e, "theme");
    }
    return toRGB(this.win, FALLBACK_ACCENT);
  }

  togglePanel(panel, force) {
    const ui = this.ui;
    const show = force ?? panel.hidden;
    for (const p of [ui.speedPanel, ui.settings]) if (p !== panel) p.hidden = true;
    panel.hidden = !show;
    const controls = this.doc.getElementById("controls");
    if (this.panelOpen) {
      controls.setAttribute("donthide", "true");
      // Close Firefox's own panels so they don't overlap ours.
      try {
        this.Player?.toggleSubtitlesSettingsPanel({ forceHide: true });
        this.Player?.togglePlaybackRatePanel?.({ forceHide: true });
      } catch {}
      controls.setAttribute("donthide", "true");
    } else if (!this.moreOpen) {
      controls.removeAttribute("donthide");
    }
  }

  render() {
    const { info, ui } = this;
    if (!info || !ui) return;
    const d = info.d;
    const hasTimeline = Number.isFinite(d) && d > 0 && !info.live;
    this.doc.documentElement.toggleAttribute("pp-timeline", hasTimeline);
    this.doc.documentElement.toggleAttribute("pp-live", !!info.live);
    if (hasTimeline && !this.scrubbing) {
      const f = Math.min(1, Math.max(0, info.t / d));
      ui.tlProg.style.width = `${f * 100}%`;
      ui.tlThumb.style.left = `${f * 100}%`;
      let bufEnd = 0;
      for (const [s, e] of info.buffered) if (s <= info.t + 0.5 && e > bufEnd) bufEnd = e;
      ui.tlBuf.style.width = `${Math.min(1, bufEnd / d) * 100}%`;
    }
    // Loop region (or pending A marker).
    const lp = info.loop || (this.loopA != null ? { a: this.loopA, b: this.loopA } : null);
    if (lp && hasTimeline) {
      ui.tlLoop.hidden = false;
      ui.tlLoop.style.left = `${(lp.a / d) * 100}%`;
      ui.tlLoop.style.width = `max(2px, ${((lp.b - lp.a) / d) * 100}%)`;
    } else {
      ui.tlLoop.hidden = true;
    }
    ui.loop.setAttribute("state", info.loop ? "on" : this.loopA != null ? "a" : "off");

    // Time.
    if (info.live) ui.time.textContent = fmtTime(info.t);
    else if (pref("remaining") && hasTimeline) ui.time.textContent = `${fmtTime(info.t - d)} / ${fmtTime(d)}`;
    else ui.time.textContent = `${fmtTime(info.t)} / ${fmtTime(d)}`;

    const rate = Math.round(info.rate * 100) / 100;
    ui.speed.textContent = `${rate}×`;
    ui.speed.toggleAttribute("changed", Math.abs(rate - 1) > 0.001);
    if (!ui.speedPanel.hidden && this.doc.activeElement !== ui.speedRange) ui.speedRange.value = rate;
    ui.speedVal.textContent = `${rate}×`;
    for (const c of ui.speedChips) c.toggleAttribute("active", Math.abs(Number(c.dataset.rate) - rate) < 0.001);

    ui.title.textContent = info.title || info.host || "";
    ui.shot.disabled = !!info.drm;
    this.fitTitle();
    this.settingsRefresh?.();
  }

  // ------------------------------------------------------------ actions

  seekBy(dt) {
    this.tell("seekBy", { dt });
    this.toast(`${dt > 0 ? "+" : "−"}${Math.abs(dt)} s`, 700);
    if (this.info) this.info.t += dt;
  }

  setRate(r) {
    r = Math.min(3, Math.max(0.25, Math.round(r * 100) / 100));
    this.tell("rate", { r });
    if (this.info) {
      this.info.rate = r;
      this.render();
    }
    this.toast(`Speed ${r}×`, 800);
  }

  stepRate(dir) {
    const cur = this.info?.rate ?? 1;
    let next = dir > 0 ? SPEEDS.find(s => s > cur + 0.001) : [...SPEEDS].reverse().find(s => s < cur - 0.001);
    if (next == null) next = dir > 0 ? SPEEDS.at(-1) : SPEEDS[0];
    this.setRate(next);
  }

  cycleLoop() {
    if (!pref("loop")) return;
    const info = this.info;
    if (!info || !Number.isFinite(info.d)) return this.toast("A-B loop needs a seekable video");
    if (info.loop) {
      this.tell("loop", null);
      this.loopA = null;
      info.loop = null;
      this.toast("Loop off");
    } else if (this.loopA == null) {
      this.loopA = info.t;
      this.toast(`Loop start A = ${fmtTime(info.t)}`);
    } else {
      let a = this.loopA, b = info.t;
      if (b < a) [a, b] = [b, a];
      if (b - a < 0.5) b = a + 0.5;
      this.loopA = null;
      this.tell("loop", { a, b });
      info.loop = { a, b };
      this.toast(`Looping ${fmtTime(a)} – ${fmtTime(b)}`);
    }
    this.render();
  }

  async snapshot() {
    if (!pref("snapshot")) return;
    const r = await this.ask("snapshot", null, 5000);
    if (!r || r.error) return this.toast(r?.error || "Snapshot failed", 2500);
    try {
      const bytes = Uint8Array.from(this.win.atob(r.url.split(",")[1]), c => c.charCodeAt(0));
      const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
      const dir = await Downloads.getPreferredDownloadsDirectory();
      const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
      const name = `PiP ${(r.host || "video").replace(/[^\w.-]+/g, "_")} ${stamp} @${fmtTime(r.t).replace(/:/g, "-")}.png`;
      const path = PathUtils.join(dir, name);
      await IOUtils.write(path, bytes);
      let copied = false;
      try {
        const imgTools = Cc["@mozilla.org/image/tools;1"].getService(Ci.imgITools);
        const container = imgTools.decodeImageFromArrayBuffer(bytes.buffer, "image/png");
        const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
        trans.init(null);
        trans.addDataFlavor("image/png");
        trans.setTransferData("image/png", container);
        Services.clipboard.setData(trans, null, Ci.nsIClipboard.kGlobalClipboard);
        copied = true;
      } catch (e) {
        this.report(e, "clipboard");
      }
      this.toast(`${copied ? "Copied + saved" : "Saved"}: ${name}`, 2500);
    } catch (e) {
      this.report(e, "snapshot");
      this.toast("Snapshot failed: " + e.message, 2500);
    }
  }

  snapCorner(h, v) {
    const { win } = this;
    const s = win.screen;
    const x = h === "l" ? s.availLeft : s.availLeft + s.availWidth - win.outerWidth;
    const y = v === "t" ? s.availTop : s.availTop + s.availHeight - win.outerHeight;
    win.moveTo(x, y);
  }

  currentCorner() {
    const { win } = this;
    const s = win.screen;
    const cx = win.screenX + win.outerWidth / 2, cy = win.screenY + win.outerHeight / 2;
    return [cx < s.availLeft + s.availWidth / 2 ? "l" : "r", cy < s.availTop + s.availHeight / 2 ? "t" : "b"];
  }

  sizePreset(frac) {
    const { win, info } = this;
    const s = win.screen;
    const ratio = info?.vw && info?.vh ? info.vw / info.vh : win.innerWidth / win.innerHeight;
    let w = Math.round(s.availWidth * frac);
    let h = Math.round(w / ratio);
    if (h > s.availHeight * 0.9) {
      h = Math.round(s.availHeight * 0.9);
      w = Math.round(h * ratio);
    }
    const [ch, cv] = this.currentCorner();
    win.resizeTo(w, h);
    win.setTimeout(() => this.snapCorner(ch, cv), 50);
  }

  // ------------------------------------------------------------ input

  bindInput(scope) {
    const { win, ui } = this;
    if (!ui) return;

    // Our buttons.
    scope.listen(ui.more, "click", () => this.toggleMore());
    scope.listen(ui.gear, "click", () => {
      if (this.moreOpen) this.toggleMore(false);
      this.togglePanel(ui.settings);
    });
    scope.listen(ui.speed, "click", () => this.togglePanel(ui.speedPanel));
    scope.listen(ui.loop, "click", () => this.cycleLoop());
    scope.listen(ui.shot, "click", () => this.snapshot());
    scope.listen(ui.time, "click", () => setPref("remaining", !pref("remaining")));
    scope.listen(ui.live, "click", () => this.tell("seekBy", { dt: 1e7 }));
    scope.listen(ui.speedRange, "input", () => this.setRate(parseFloat(ui.speedRange.value)));
    for (const c of ui.speedChips) scope.listen(c, "click", () => this.setRate(Number(c.dataset.rate)));

    // Keep mousedown on our controls from starting a window drag / focus steal.
    for (const n of [ui.more, ui.gear, ui.speed, ui.loop, ui.shot, ui.time, ui.live, ui.tl]) {
      scope.listen(n, "mousedown", e => e.preventDefault());
    }

    // Timeline scrubbing.
    const frac = e => {
      const r = ui.tlTrack.getBoundingClientRect();
      return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    };
    let lastSeek = 0;
    const seekTo = (e, force) => {
      const d = this.info?.d;
      if (!Number.isFinite(d)) return;
      const f = frac(e);
      ui.tlProg.style.width = `${f * 100}%`;
      ui.tlThumb.style.left = `${f * 100}%`;
      const now = Date.now();
      if (force || now - lastSeek > 80) {
        lastSeek = now;
        this.tell("seek", { t: f * d });
        this.info.t = f * d;
      }
    };
    scope.listen(ui.tl, "pointerdown", e => {
      if (e.button !== 0) return;
      ui.tl.setPointerCapture(e.pointerId);
      this.scrubbing = true;
      ui.tl.setAttribute("dragging", "true");
      seekTo(e, true);
    });
    scope.listen(ui.tl, "pointermove", e => {
      const d = this.info?.d;
      if (Number.isFinite(d)) {
        const f = frac(e);
        ui.tlTip.textContent = fmtTime(f * d);
        ui.tlTip.style.left = `${f * 100}%`;
      }
      if (this.scrubbing) seekTo(e, false);
    });
    const endScrub = e => {
      if (!this.scrubbing) return;
      seekTo(e, true);
      this.scrubbing = false;
      ui.tl.removeAttribute("dragging");
    };
    scope.listen(ui.tl, "pointerup", endScrub);
    scope.listen(ui.tl, "pointercancel", endScrub);

    // Seek buttons use our step. Capture on the window runs before Player's
    // own (bubbling) window listener, which we then stop.
    scope.listen(win, "click", e => {
      const id = e.target?.id;
      if (id === "seekBackward" || id === "seekForward") {
        e.stopPropagation();
        e.preventDefault();
        this.seekBy((id === "seekForward" ? 1 : -1) * pref("skip"));
        return;
      }
      // Clicking anywhere outside our panels closes them.
      if (!e.target.closest?.(".pp-panel, .pp-gear, .pp-speed")) {
        if (this.panelOpen) this.togglePanel(ui.settings, false);
        if (this.moreOpen && !ui.end.contains(e.target)) this.toggleMore(false);
      }
    }, true);

    // Double-click on the left/right third skips instead of going fullscreen.
    scope.listen(win, "dblclick", e => {
      if (!pref("dblseek") || e.target?.id !== "controls") return;
      const x = e.clientX / win.innerWidth;
      if (x < 0.3 || x > 0.7) {
        e.stopPropagation();
        e.preventDefault();
        this.seekBy((x > 0.7 ? 1 : -1) * pref("skip"));
      }
    }, true);

    // Wheel: volume; Shift+wheel: seek.
    scope.listen(win, "wheel", e => {
      if (!pref("wheel") || e.target.closest?.(".pp-panel, .panel")) return;
      const dir = (e.deltaY || e.deltaX) < 0 ? 1 : -1;
      e.preventDefault();
      if (e.shiftKey) {
        this.seekBy(dir * 5);
      } else {
        this.ask("volumeBy", { dv: dir * 0.05 }).then(r => {
          if (r && r.vol != null) this.toast(`Volume ${Math.round(r.vol * 100)}%`, 700);
        });
      }
    }, { capture: true, passive: false });

    // Keyboard.
    scope.listen(win, "keydown", e => this.onKey(e), true);
  }

  onKey(e) {
    const t = e.target;
    if (t?.closest?.(".pp-panel") && (t.localName === "input" || t.localName === "select")) {
      if (e.key === "Escape") this.togglePanel(this.ui.settings, false);
      return;
    }
    const consume = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (e.key === "Escape" && this.ui && (!this.ui.speedPanel.hidden || !this.ui.settings.hidden)) {
      consume();
      return this.togglePanel(this.ui.settings, false);
    }
    if (e.key === "Escape" && this.moreOpen) {
      consume();
      return this.toggleMore(false);
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.startsWith("Arrow") && pref("snap")) {
      consume();
      let [h, v] = this.currentCorner();
      if (e.key === "ArrowLeft") h = "l";
      if (e.key === "ArrowRight") h = "r";
      if (e.key === "ArrowUp") v = "t";
      if (e.key === "ArrowDown") v = "b";
      return this.snapCorner(h, v);
    }
    if (!plain) return;
    if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      consume();
      setPref("subs.lift", Math.min(60, Math.max(0, pref("subs.lift") + (e.key === "ArrowUp" ? 2 : -2))));
      return this.toast(`Subtitles position ${pref("subs.lift")}`, 700);
    }
    if (e.shiftKey) return;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        if (t?.localName === "input") return;
        consume();
        return this.seekBy((e.key === "ArrowRight" ? 1 : -1) * pref("skip"));
      case "[":
        consume();
        return this.stepRate(-1);
      case "]":
        consume();
        return this.stepRate(1);
      case "\\":
        consume();
        return this.setRate(1);
      case "l":
      case "L":
        consume();
        return this.cycleLoop();
      case "s":
      case "S":
        consume();
        return this.snapshot();
      case "c":
      case "C": {
        consume();
        const tog = this.doc.getElementById("subtitles-toggle");
        if (tog && !this.doc.getElementById("closed-caption")?.disabled) {
          tog.click();
          this.toast(tog.pressed ? "Subtitles on" : "Subtitles off");
        } else {
          this.toast("No subtitles found yet");
        }
        return undefined;
      }
    }
    return undefined;
  }

  // ------------------------------------------------------------ prefs -> UI

  apply(name) {
    const all = name === "*";
    const root = this.doc.documentElement;
    const s = this.scope;
    if (all || name === "accent") {
      const rgb = this.accentRGB();
      root.style.setProperty("--pp-accent", `rgb(${rgb.join(", ")})`);
      root.style.setProperty("--pp-on-accent", onColor(rgb));
      if (all) s.add(() => ["--pp-accent", "--pp-on-accent"].forEach(p => root.style.removeProperty(p)));
    }
    if (this.ui && (all || name === "layout")) this.setQuiet(pref("layout") !== "bar");
    if (this.ui && (all || name.startsWith("pin."))) this.setPins();
    if (this.ui && all) {
      s.add(() => {
        this.setQuiet(false);
        for (const b of this.doc.querySelectorAll("[pp-pin]")) b.removeAttribute("pp-pin");
      });
    }
    if (all || name === "compact") root.toggleAttribute("pp-compact", pref("compact"));
    if (all || name === "title") root.toggleAttribute("pp-notitle", !pref("title"));
    if (all) s.add(() => ["pp-compact", "pp-notitle", "pp-timeline", "pp-live"].forEach(a => root.removeAttribute(a)));
    if (this.ui && (all || ["speed", "loop", "snapshot"].includes(name))) {
      this.ui.speed.hidden = !pref("speed");
      this.ui.loop.hidden = !pref("loop");
      this.ui.shot.hidden = !pref("snapshot");
      if (!pref("loop") && this.info?.loop) this.tell("loop", null);
    }
    if (!all && (name.startsWith("subs.") || name === "fit" || name === "zoom" || name === "compact" || name === "layout")) {
      this.sendStyle();
      if (name === "subs.bridge" || name === "subs.offset") this.sendSubs();
    }
    if (name === "debug") pref("debug") ? this.startDebug() : this.stopDebug();
    if (name === "remaining") this.render();
    this.settingsRefresh?.();
  }

  styleCss() {
    const size = Math.min(300, Math.max(40, pref("subs.size"))) / 100;
    const bg = Math.min(100, Math.max(0, pref("subs.bg"))) / 100;
    const lift = Math.min(60, Math.max(0, pref("subs.lift")));
    const font = pref("subs.font").replace(/[;{}<>]/g, "") || "system-ui";
    const color = /^#[0-9a-f]{3,8}$/i.test(pref("subs.color")) ? pref("subs.color") : "#ffffff";
    const fit = ["contain", "cover", "fill"].includes(pref("fit")) ? pref("fit") : "contain";
    const zoom = Math.min(300, Math.max(100, pref("zoom"))) / 100;
    const compact = pref("compact");
    // What the subtitles have to clear while the controls show: the quiet layout's time readout,
    // or the bar: timeline + 1.2x play button + padding + gap (same --pp-btn formula as pip.css;
    // both documents fill the window).
    const clear = pref("layout") !== "bar" ? "40px" : `clamp(${compact ? "22px, 7vmin, 28px" : "24px, 8.5vmin, 34px"}) * 1.2 + ${compact ? 40 : 52}px`;
    return `
#texttracks {
  background-color: rgba(0, 0, 0, ${bg}) !important;
  opacity: 1 !important;
  color: ${color} !important;
  font-family: ${font}, sans-serif !important;
  font-size: clamp(calc(var(--min-font-size) * ${size}), calc(var(--font-scale) * 100vh * ${size}), calc(var(--max-font-size) * ${size})) !important;
  line-height: 1.3 !important;
  padding: 0.2em 0.6em !important;
  border-radius: 0.35em !important;
  max-width: 92vw !important;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 6px rgba(0, 0, 0, 0.5);
  bottom: calc(var(--texttracks-bottom) + ${lift}vh) !important;
}
#texttracks[overlap-video-controls] {
  bottom: calc(${clear} + ${lift}vh) !important;
}
@media screen and (max-width: 319px) {
  #texttracks { display: block !important; }
}
#playervideo {
  object-fit: ${fit} !important;
  ${zoom !== 1 ? `transform: scale(${zoom}) !important;` : ""}
}`;
  }

  sendStyle() {
    this.tell("style", { css: this.styleCss() });
  }

  sendSubs() {
    this.tell("subs", { enabled: pref("subs.bridge"), offsetMs: pref("subs.offset") });
  }

  // ------------------------------------------------------------ diagnostics

  startDebug() {
    if (this.debugTimers || !this.scope) return;
    const { win } = this;
    const t1 = win.setTimeout(() => this.saveReport("auto-6s"), 6000);
    const t2 = win.setTimeout(() => this.saveReport("auto-20s"), 20000);
    const iv = win.setInterval(() => this.saveReport("auto-60s"), 60000);
    this.debugTimers = [t1, t2, iv];
    this.scope.add(() => this.stopDebug());
  }

  stopDebug() {
    if (!this.debugTimers) return;
    this.win.clearTimeout(this.debugTimers[0]);
    this.win.clearTimeout(this.debugTimers[1]);
    this.win.clearInterval(this.debugTimers[2]);
    this.debugTimers = null;
  }

  async saveReport(reason = "manual") {
    try {
      const dir = PathUtils.join(PathUtils.profileDir, "pipplus-debug");
      await IOUtils.makeDirectory(dir, { ignoreExisting: true });
      const frame = await this.ask("report", null, 4000);
      const prefs = {};
      for (const k of Object.keys(DEFAULTS)) prefs[k] = pref(k);
      const { win } = this;
      const host = (this.info?.host || "unknown").replace(/[^\w.-]+/g, "_");
      const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
      const base = PathUtils.join(dir, `${stamp}-${host}-${++this.reports}-${reason}`);
      const report = {
        reason,
        at: new Date().toISOString(),
        firefox: `${Services.appinfo.version} (${Services.appinfo.appBuildID})`,
        os: Services.appinfo.OS,
        window: { x: win.screenX, y: win.screenY, w: win.outerWidth, h: win.outerHeight },
        info: this.info,
        prefs,
        nativePrefs: Object.fromEntries(
          [
            "media.videocontrols.picture-in-picture.display-text-tracks.enabled",
            "media.videocontrols.picture-in-picture.display-text-tracks.toggle.enabled",
            "media.videocontrols.picture-in-picture.improved-video-controls.enabled",
          ].map(p => [p, Services.prefs.getBoolPref(p, false)])
        ),
        frame: frame ?? "(frame script did not answer)",
        ccButtonDisabled: this.doc.getElementById("closed-caption")?.disabled ?? null,
        errors: this.errors,
      };
      await IOUtils.writeUTF8(base + ".json", JSON.stringify(report, null, 2));
      try {
        const wgp = win.browsingContext.currentWindowGlobal;
        const bmp = await wgp.drawSnapshot(new win.DOMRect(0, 0, win.innerWidth, win.innerHeight), 1, "black");
        const canvas = this.doc.createElementNS(XHTML, "canvas");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        canvas.getContext("2d").drawImage(bmp, 0, 0);
        const blob = await new Promise(r => canvas.toBlob(r, "image/png"));
        await IOUtils.write(base + ".png", new Uint8Array(await blob.arrayBuffer()));
      } catch (e) {
        this.report(e, "screenshot");
      }
      if (reason === "manual") this.toast("Debug report saved to profile/pipplus-debug", 2000);
      return base;
    } catch (e) {
      this.report(e, "saveReport");
      return null;
    }
  }
}

export { PREFIX };
