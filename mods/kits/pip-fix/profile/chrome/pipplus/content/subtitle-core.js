/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * PiP Plus subtitle core. Finds the subtitles a web player shows for a
 * <video> and reports the current line of text, however the site renders it.
 *
 * It is plain web JavaScript with no privileges, so the same file runs:
 *   - inside PiP Plus (loaded into a sandbox whose prototype is the page's
 *     window, from the PiP player frame script), and
 *   - inside the standalone userscript (userscript/pipplus-subtitles.user.js).
 *
 * Sources, best first:
 *   1. "track": a <track>/TextTrack in mode "hidden" that the player renders
 *      itself (Video.js, Plyr, Shaka, ...). Exact timing.
 *   2. "dom":   the HTML element the player draws captions into (Playerjs,
 *      Kodik, Alloha, JW, custom players). Found by known selectors and by
 *      watching which element near the video changes its text while it plays.
 *   3. "file":  .vtt/.srt/.ass files the page downloaded (seen through the
 *      Resource Timing API), parsed and timed against video.currentTime.
 *      Used when there is no DOM caption box, or when a sync offset is set.
 *
 * API: PipPlusSubtitleCore.create(video, { onText(text), onLog(msg), offsetMs })
 *      -> { setOffset(ms), stop(), state() }
 * onText receives the full current text ("" when nothing is shown), only
 * when it changes.
 */
var PipPlusSubtitleCore = (function () {
  "use strict";

  // Named players: an element matching one of these is trusted at once.
  const KNOWN_SELECTORS = [
    ".vjs-text-track-display",
    ".jw-captions",
    ".jw-text-track-container",
    ".plyr__captions",
    ".shaka-text-container",
    ".fp-captions",
    ".mejs__captions-text",
    ".mejs-captions-text",
    ".player-timedtext",
    ".dplayer-subtitle",
    ".art-subtitle",
    ".xgplayer-subtitles",
    ".media-captions",
    "[id$='_subtitle']",
    "[id$='_subtitles']",
  ];
  // Generic names: trusted after the element shows two different lines.
  const GENERIC_RE = /(subtitle|caption|texttrack|text-track|\bsubs?\b|[-_]subs?\b|\bcue)/i;

  const FILE_RE = /\.(vtt|srt|ass|ssa|webvtt)(?:$|[?#&])/i;
  const FILE_HINT_RE = /(subtitle|caption|\/subs?\/|[?&](sub|subs|caption)=)/i;
  const TIME_ONLY_RE = /^[\s\d:.,/%+\-–|]*$/;
  const MAX_TEXT = 420;
  const MAX_FILES = 16;

  function cssPath(el) {
    const parts = [];
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 6; n = n.parentElement, i++) {
      let p = n.localName;
      if (n.id) {
        p += "#" + n.id;
        parts.unshift(p);
        break;
      }
      const cls = (typeof n.className === "string" ? n.className : "").trim().split(/\s+/).filter(Boolean).slice(0, 3);
      if (cls.length) p += "." + cls.join(".");
      parts.unshift(p);
    }
    return parts.join(" > ");
  }

  function textOf(el) {
    // innerText respects display:none and <br>; fall back to textContent.
    let t = "";
    try {
      t = el.innerText;
    } catch (e) {}
    if (typeof t !== "string") t = el.textContent || "";
    return t.replace(/\r/g, "").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
  }

  function isShown(el, win) {
    if (!el || !el.isConnected) return false;
    try {
      if (typeof el.checkVisibility === "function" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      const cs = win.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    } catch (e) {
      return true;
    }
  }

  function intersects(a, b, pad) {
    return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
  }

  // ---------- Subtitle file parsing ----------

  function parseTime(s) {
    s = s.trim().replace(",", ".");
    const p = s.split(":").map(Number);
    if (p.some(isNaN)) return NaN;
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    if (p.length === 2) return p[0] * 60 + p[1];
    return p[0];
  }

  function stripTags(t) {
    return t
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .trim();
  }

  function parseVttSrt(text) {
    const cues = [];
    const blocks = text.replace(/\r/g, "").replace(/^﻿/, "").split(/\n{2,}/);
    for (const block of blocks) {
      const lines = block.split("\n");
      const i = lines.findIndex(l => l.includes("-->"));
      if (i < 0) continue;
      const [a, b] = lines[i].split("-->");
      const start = parseTime(a);
      const end = parseTime(b.trim().split(/\s+/)[0]);
      const body = stripTags(lines.slice(i + 1).join("\n"));
      if (!isNaN(start) && !isNaN(end) && body) cues.push({ start, end, text: body });
    }
    return cues;
  }

  function parseAss(text) {
    const cues = [];
    let format = null;
    for (const raw of text.replace(/\r/g, "").split("\n")) {
      const line = raw.trim();
      if (/^Format:/i.test(line) && !format) {
        format = line.slice(7).split(",").map(s => s.trim().toLowerCase());
      } else if (/^Dialogue:/i.test(line)) {
        const f = format || ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
        const parts = line.slice(9).split(",");
        const fields = parts.slice(0, f.length - 1).concat(parts.slice(f.length - 1).join(","));
        const get = k => fields[f.indexOf(k)] || "";
        const body = stripTags(get("text").replace(/\\N/gi, "\n").replace(/\\h/g, " "));
        const start = parseTime(get("start"));
        const end = parseTime(get("end"));
        if (!isNaN(start) && !isNaN(end) && body) cues.push({ start, end, text: body });
      }
    }
    return cues;
  }

  function parseSubtitleFile(text) {
    if (/^\s*\[Script Info\]/i.test(text) || /^Dialogue:/im.test(text)) return { format: "ass", cues: parseAss(text) };
    return { format: /^\s*(﻿)?WEBVTT/.test(text) ? "vtt" : "srt", cues: parseVttSrt(text) };
  }

  function cueTextAt(cues, t) {
    // Cues are few thousand at most; binary search on start then scan overlap.
    let lo = 0, hi = cues.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= t) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    const out = [];
    for (let i = idx; i >= 0 && i > idx - 8; i--) {
      if (cues[i].start <= t && cues[i].end > t) out.unshift(cues[i].text);
    }
    return out.join("\n");
  }

  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

  // ---------- The bridge ----------

  function create(video, opts) {
    opts = opts || {};
    const win = video.ownerDocument.defaultView;
    const doc = video.ownerDocument;
    let offsetMs = Number(opts.offsetMs) || 0;
    let stopped = false;
    let lastText = null;
    const history = [];
    const timers = [];
    const cleanups = [];

    const log = msg => {
      try {
        opts.onLog && opts.onLog(String(msg));
      } catch (e) {}
    };

    const st = {
      mode: "none",
      track: null,
      box: null,
      boxPath: "",
      boxHow: "",
      candidates: new Map(), // element -> { changes, texts:Set, last }
      files: [], // { url, format, cues, at }
      fileUrls: new Set(),
      matchedFile: null,
    };

    function emit(text, source) {
      text = text || "";
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
      if (text === lastText) return;
      lastText = text;
      history.push({ t: Math.round(video.currentTime * 10) / 10, source, text: text.slice(0, 120) });
      if (history.length > 40) history.shift();
      try {
        opts.onText && opts.onText(text);
      } catch (e) {
        log("onText failed: " + e);
      }
    }

    // ----- 1. hidden text tracks rendered by the player itself -----
    function pickTrack() {
      const list = video.textTracks;
      if (!list) return null;
      let best = null;
      for (let i = 0; i < list.length; i++) {
        const tr = list[i];
        if (!tr || tr.label === "PiP Plus") continue;
        if (tr.kind !== "subtitles" && tr.kind !== "captions") continue;
        if (tr.mode === "showing") return null; // Firefox PiP shows these natively
        if (tr.mode === "hidden" && tr.cues && tr.cues.length) best = tr;
      }
      return best;
    }

    function readTrack() {
      const tr = st.track;
      if (!tr) return;
      const cues = tr.activeCues ? Array.from(tr.activeCues) : [];
      emit(cues.map(c => stripTags(c.text || "")).filter(Boolean).join("\n"), "track");
    }

    // ----- 2. DOM caption box -----
    function playerRoot() {
      // Highest ancestor that is still roughly the video's size: the player box.
      const vr = video.getBoundingClientRect();
      let root = video.parentElement || doc.body;
      for (let n = video.parentElement, i = 0; n && n !== doc.documentElement && i < 12; n = n.parentElement, i++) {
        const r = n.getBoundingClientRect();
        if (r.width > vr.width * 1.6 + 40 || r.height > vr.height * 1.6 + 40) break;
        root = n;
      }
      return root || doc.body;
    }

    function badElement(el) {
      if (!el || el.nodeType !== 1) return true;
      if (el === video || el.contains(video)) return true;
      const tag = el.localName;
      if (tag === "script" || tag === "style" || tag === "noscript" || tag === "svg" || tag === "button" || tag === "input" || tag === "select" || tag === "option" || tag === "textarea" || tag === "video" || tag === "audio" || tag === "canvas" || tag === "img") return true;
      if (el.closest && el.closest("button, input, select, textarea, [role='slider'], [role='menu'], [role='menuitem'], [role='button'], [role='tooltip'], [contenteditable='true']")) return true;
      return false;
    }

    function boxFor(el) {
      // Climb to the element that wraps all caption lines, without swallowing
      // unrelated UI (stop when the parent has much more text or holds the video).
      let box = el;
      for (let i = 0; i < 4; i++) {
        const p = box.parentElement;
        if (!p || p === doc.body || p.contains(video)) break;
        const pt = (p.textContent || "").trim().length;
        const bt = (box.textContent || "").trim().length;
        if (pt > Math.max(MAX_TEXT, bt * 1.6 + 8)) break;
        if (p.querySelector("button, input, select, [role='slider']")) break;
        box = p;
      }
      return box;
    }

    function plausibleText(t) {
      if (!t || t.length > MAX_TEXT) return false;
      if (TIME_ONLY_RE.test(t)) return false;
      return /\p{L}/u.test(t);
    }

    function nearVideo(el) {
      try {
        const vr = video.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return true; // empty right now, judge by later text
        return intersects(r, vr, 24);
      } catch (e) {
        return false;
      }
    }

    function looksLikeCaption(el) {
      for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
        const id = n.id || "";
        const cls = typeof n.className === "string" ? n.className : "";
        if (GENERIC_RE.test(id) || GENERIC_RE.test(cls)) return true;
      }
      return false;
    }

    function lockBox(el, how) {
      if (st.box === el) return;
      st.box = el;
      st.boxPath = cssPath(el);
      st.boxHow = how;
      log(`caption box locked (${how}): ${st.boxPath}`);
      if (st.mode !== "track") st.mode = "dom";
    }

    function considerMutation(node) {
      let el = node && (node.nodeType === 3 ? node.parentElement : node);
      if (!el || badElement(el)) return;
      const box = boxFor(el);
      if (badElement(box)) return;
      const text = textOf(box);
      let c = st.candidates.get(box);
      if (!c) {
        if (st.candidates.size > 60) st.candidates.clear();
        c = { changes: 0, texts: new Set(), last: "", path: "" };
        st.candidates.set(box, c);
      }
      if (text === c.last) return;
      c.last = text;
      if (!text) {
        c.changes++;
        return;
      }
      if (!plausibleText(text)) return;
      c.changes++;
      c.texts.add(text.slice(0, 80));
      // Locks when the element showed several different lines near the video
      // while it played (fewer needed when its class/id says "subtitle").
      if (st.box || !nearVideo(box)) return;
      // Text equal to the current cue of a captured subtitle file: certain.
      if (st.files.length && textMatchesFile(text)) return lockBox(box, "file-match");
      const generic = looksLikeCaption(box);
      if (generic && c.texts.size >= 2) lockBox(box, "name+watch");
      else if (!video.paused && c.texts.size >= 3) lockBox(box, "watch");
    }

    function scanKnown() {
      const root = playerRoot();
      const scopes = root === doc.body ? [doc] : [root, doc];
      for (const scope of scopes) {
        for (const sel of KNOWN_SELECTORS) {
          let list;
          try {
            list = scope.querySelectorAll(sel);
          } catch (e) {
            continue;
          }
          for (const el of list) {
            if (badElement(el)) continue;
            if (el.querySelector("video, button, input")) continue;
            if (!nearVideo(el)) continue;
            const t = textOf(el);
            if (t && plausibleText(t) && isShown(el, win)) {
              lockBox(boxFor(el), "selector " + sel);
              return true;
            }
          }
        }
      }
      return false;
    }

    function readBox() {
      const box = st.box;
      if (!box) return;
      if (!box.isConnected) {
        log("caption box removed from the page; searching again");
        st.box = null;
        st.boxPath = "";
        return;
      }
      emit(isShown(box, win) ? textOf(box) : "", "dom");
    }

    // ----- 3. subtitle files -----
    function collectFileUrls() {
      const urls = [];
      try {
        for (const e of win.performance.getEntriesByType("resource")) {
          const n = e.name;
          if (FILE_RE.test(n) || (FILE_HINT_RE.test(n) && (e.initiatorType === "xmlhttprequest" || e.initiatorType === "fetch") && !/\.(m3u8|mpd|ts|m4s|mp4|js|css|png|jpe?g|webp|gif|json)(\?|$)/i.test(n))) {
            urls.push({ url: n, at: e.startTime });
          }
        }
      } catch (e) {}
      try {
        for (const t of doc.querySelectorAll("track[src]")) urls.push({ url: t.src, at: 0 });
      } catch (e) {}
      return urls;
    }

    async function loadFiles() {
      for (const { url, at } of collectFileUrls()) {
        if (st.fileUrls.has(url) || st.fileUrls.size >= MAX_FILES) continue;
        st.fileUrls.add(url);
        try {
          const res = await win.fetch(url, { credentials: "include" });
          const text = await res.text();
          if (!/-->|Dialogue:/.test(text)) continue;
          const parsed = parseSubtitleFile(text);
          if (parsed.cues.length) {
            parsed.cues.sort((a, b) => a.start - b.start);
            st.files.push({ url, at, format: parsed.format, cues: parsed.cues });
            st.files.sort((a, b) => b.at - a.at); // most recently requested first
            log(`subtitle file: ${parsed.format}, ${parsed.cues.length} cues, ${url.slice(0, 160)}`);
          }
        } catch (e) {
          log(`could not read subtitle file ${url.slice(0, 160)}: ${e}`);
        }
      }
    }

    function matchFileToDom(domText) {
      // Which captured file is the one the page shows? Compare current lines.
      if (!domText || !st.files.length) return;
      const n = norm(domText);
      if (!n) return;
      const t = video.currentTime;
      for (const f of st.files) {
        for (const dt of [0, -0.5, 0.5, -1.5, 1.5]) {
          const ft = norm(cueTextAt(f.cues, t + dt));
          if (ft && (ft === n || ft.includes(n) || n.includes(ft))) {
            if (st.matchedFile !== f) {
              st.matchedFile = f;
              log("page captions match file " + f.url.slice(0, 160));
            }
            return;
          }
        }
      }
    }

    function textMatchesFile(text) {
      const n = norm(text);
      if (n.length < 2) return false;
      const t = video.currentTime;
      for (const f of st.files) {
        for (const dt of [0, -0.7, 0.7]) {
          const ft = norm(cueTextAt(f.cues, t + dt));
          if (ft && (ft === n || (n.length > 8 && (ft.includes(n) || n.includes(ft))))) return true;
        }
      }
      return false;
    }

    function fileText() {
      const f = st.matchedFile || st.files[0];
      if (!f) return "";
      return cueTextAt(f.cues, video.currentTime + offsetMs / 1000);
    }

    // ----- main loop -----
    let domSince = 0;
    function tick() {
      if (stopped) return;
      if (!st.track) {
        const tr = pickTrack();
        if (tr) {
          st.track = tr;
          st.mode = "track";
          tr.addEventListener("cuechange", readTrack);
          cleanups.push(() => tr.removeEventListener("cuechange", readTrack));
          log(`using hidden text track "${tr.label || tr.language || "?"}" (${tr.cues.length} cues)`);
          readTrack();
        }
      } else if (st.track.mode === "disabled") {
        emit("", "track");
      }
      if (st.mode === "track") return;

      if (!st.box) scanKnown();
      if (st.box) {
        readBox();
        if (lastText) matchFileToDom(lastText);
      }

      // File mode: when a sync offset is set and we know the file, or when
      // there is no caption box at all after a few seconds of playback.
      const haveBox = !!st.box;
      if (!haveBox && !video.paused) domSince = domSince || Date.now();
      const useFile = st.files.length && ((offsetMs !== 0 && st.matchedFile) || (!haveBox && domSince && Date.now() - domSince > 4000));
      if (useFile) {
        if (st.mode !== "file") log("timing subtitles from file" + (offsetMs ? ` (offset ${offsetMs} ms)` : ""));
        st.mode = "file";
        emit(fileText(), "file");
      } else if (haveBox) {
        st.mode = "dom";
      } else if (st.mode === "file") {
        st.mode = "none";
      }
    }

    // DOM watching: one observer on the document (players often render the
    // caption box outside the video's immediate parent).
    const MO = win.MutationObserver;
    const mo = new MO(records => {
      if (stopped) return;
      for (const r of records) {
        if (r.type === "characterData") considerMutation(r.target);
        else {
          considerMutation(r.target);
          for (const n of r.addedNodes) if (n.nodeType === 3 || n.nodeType === 1) considerMutation(n);
        }
        if (st.box && (st.box === r.target || st.box.contains(r.target))) readBox();
      }
    });
    mo.observe(doc.documentElement, { subtree: true, childList: true, characterData: true });
    cleanups.push(() => mo.disconnect());

    const onTime = () => {
      if (st.mode === "file") emit(fileText(), "file");
    };
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("seeked", onTime);
    cleanups.push(() => {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("seeked", onTime);
    });

    timers.push(win.setInterval(tick, 250));
    timers.push(win.setInterval(() => loadFiles(), 3000));
    loadFiles();
    tick();
    log("subtitle bridge started on " + (doc.location && doc.location.host));

    return {
      setOffset(ms) {
        offsetMs = Number(ms) || 0;
        tick();
      },
      stop() {
        if (stopped) return;
        stopped = true;
        for (const id of timers) win.clearInterval(id);
        for (const fn of cleanups) {
          try {
            fn();
          } catch (e) {}
        }
        emit("", "stop");
      },
      state() {
        const cands = [...st.candidates.entries()]
          .sort((a, b) => b[1].changes - a[1].changes)
          .slice(0, 6)
          .map(([el, c]) => ({ path: cssPath(el), changes: c.changes, distinct: c.texts.size, sample: [...c.texts].slice(-3) }));
        let sample = "";
        try {
          sample = st.box ? st.box.outerHTML.slice(0, 1500) : "";
        } catch (e) {}
        const tracks = [];
        try {
          for (let i = 0; i < video.textTracks.length; i++) {
            const t = video.textTracks[i];
            tracks.push({ kind: t.kind, label: t.label, lang: t.language, mode: t.mode, cues: t.cues ? t.cues.length : null });
          }
        } catch (e) {}
        return JSON.stringify({
          page: String(doc.location && doc.location.href),
          mode: st.mode,
          offsetMs,
          box: st.boxPath,
          boxHow: st.boxHow,
          boxHTML: sample,
          candidates: cands,
          tracks,
          files: st.files.map(f => ({ url: f.url, format: f.format, cues: f.cues.length, matched: f === st.matchedFile })),
          fileUrlsSeen: [...st.fileUrls],
          current: lastText,
          history,
        });
      },
    };
  }

  return { create, parseSubtitleFile, cueTextAt };
})();
