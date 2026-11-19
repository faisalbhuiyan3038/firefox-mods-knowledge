/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * PiP Plus frame script. Loaded by the PlayerController into the PiP
 * window's <xul:browser> (message manager group "pip-player"), so it runs in
 * the same content process as the originating video.
 *
 * Why a frame script: Firefox 159+ refuses JSWindowActors registered at
 * runtime in web content processes. The player browser always lives in the
 * video's process, so from here the built-in PictureInPictureChild actor
 * (and through it the originating <video>) is directly reachable.
 *
 * Protocol: chrome sends "PipPlus:<name>" { id?, data }. When id is set the
 * script answers "PipPlus:reply" { id, result }.
 */
(function () {
  "use strict";
  const { utils: Cu } = Components;
  const NS = "PipPlus:";
  const BASE = "chrome://pipplus/content/";
  const listeners = [];
  let bridge = null;
  let bridgeSandbox = null;
  let bridgeVideo = null;
  let bridgeLog = [];
  let loop = null; // { a, b, video, fn }
  let subsOpts = { enabled: false, offsetMs: 0 };
  let foreignAt = 0; // last time something else (a site wrapper) wrote captions
  let wrote = null; // last text we put into #texttracks
  let ttObserver = null;
  let styleURI = null;

  const log = msg => {
    bridgeLog.push(`${new Date().toISOString().slice(11, 23)} ${msg}`);
    if (bridgeLog.length > 120) bridgeLog.shift();
  };

  function pip() {
    try {
      return content.windowGlobalChild.getActor("PictureInPicture");
    } catch (e) {
      return null;
    }
  }

  function video() {
    try {
      return pip()?.getWeakVideo() || null;
    } catch (e) {
      return null;
    }
  }

  function wrapper() {
    return pip()?.videoWrapper || null;
  }

  // Use the site wrapper when Firefox has one for this site, else the element.
  const W = {
    time(v) {
      try { return wrapper()?.getCurrentTime(v) ?? v.currentTime; } catch (e) { return v.currentTime; }
    },
    duration(v) {
      try { return wrapper()?.getDuration(v) ?? v.duration; } catch (e) { return v.duration; }
    },
    seek(v, t) {
      const d = W.duration(v);
      if (Number.isFinite(d)) t = Math.min(Math.max(0, t), Math.max(0, d - 0.25));
      else t = Math.max(0, t);
      try {
        const w = wrapper();
        if (w) return w.setCurrentTime(v, t, !v.paused);
      } catch (e) {}
      v.currentTime = t;
    },
    rate(v, r) {
      try {
        const w = wrapper();
        if (w) return w.setPlaybackRate(v, r);
      } catch (e) {}
      v.playbackRate = r;
    },
    volume(v, vol) {
      vol = Math.min(1, Math.max(0, vol));
      try {
        const w = wrapper();
        if (w) {
          w.setVolume(v, vol);
          w.setMuted(v, vol === 0);
          return;
        }
      } catch (e) {}
      v.volume = vol;
      v.muted = vol === 0;
    },
  };

  function on(name, fn) {
    const l = msg => {
      const id = msg.data?.id;
      let r;
      try {
        r = fn(msg.data?.data);
      } catch (e) {
        Cu.reportError(e);
        r = { error: String(e) };
      }
      if (id) {
        Promise.resolve(r).then(
          result => sendAsyncMessage(NS + "reply", { id, result }),
          e => sendAsyncMessage(NS + "reply", { id, result: { error: String(e) } })
        );
      }
    };
    addMessageListener(NS + name, l);
    listeners.push([NS + name, l]);
  }

  // ---------------- info / transport ----------------

  on("info", () => {
    const v = video();
    if (!v) return { ready: false };
    const d = W.duration(v);
    const buffered = [];
    try {
      for (let i = 0; i < v.buffered.length && i < 16; i++) buffered.push([v.buffered.start(i), v.buffered.end(i)]);
    } catch (e) {}
    let live = false;
    try { live = wrapper()?.isLive(v) ?? !Number.isFinite(d); } catch (e) { live = !Number.isFinite(d); }
    let title = "";
    try { title = v.ownerDocument.title || ""; } catch (e) {}
    return {
      ready: true,
      t: W.time(v),
      d: Number.isFinite(d) ? d : null,
      live,
      paused: v.paused,
      rate: v.playbackRate,
      vol: v.volume,
      muted: v.muted,
      vw: v.videoWidth,
      vh: v.videoHeight,
      buffered,
      title,
      host: (() => { try { return v.ownerDocument.location.host; } catch (e) { return ""; } })(),
      drm: !!v.mediaKeys,
      loop: loop ? { a: loop.a, b: loop.b } : null,
      subs: bridge ? { on: true } : { on: false },
    };
  });

  on("seek", ({ t }) => {
    const v = video();
    if (v) W.seek(v, t);
  });

  on("seekBy", ({ dt }) => {
    const v = video();
    if (v) W.seek(v, W.time(v) + dt);
  });

  on("rate", ({ r }) => {
    const v = video();
    if (v) W.rate(v, Math.min(16, Math.max(0.0625, r)));
  });

  on("volumeBy", ({ dv }) => {
    const v = video();
    if (!v) return null;
    const base = v.muted ? 0 : v.volume;
    W.volume(v, Math.round((base + dv) * 100) / 100);
    return { vol: v.muted ? 0 : v.volume };
  });

  // ---------------- A-B loop ----------------

  function clearLoop() {
    if (loop) {
      try { loop.video.removeEventListener("timeupdate", loop.fn); } catch (e) {}
      loop = null;
    }
  }

  on("loop", data => {
    clearLoop();
    const v = video();
    if (!v || !data) return null;
    const { a, b } = data;
    if (!(b > a)) return null;
    const fn = () => {
      if (v.currentTime >= b || v.currentTime < a - 1) W.seek(v, a);
    };
    v.addEventListener("timeupdate", fn);
    loop = { a, b, video: v, fn };
    if (v.currentTime < a || v.currentTime > b) W.seek(v, a);
    return { a, b };
  });

  // ---------------- player document styling ----------------

  on("style", ({ css }) => {
    const wu = content.windowUtils;
    if (styleURI) {
      try { wu.removeSheetUsingURIString(styleURI, wu.AUTHOR_SHEET); } catch (e) {}
      styleURI = null;
    }
    if (css) {
      styleURI = "data:text/css;charset=utf-8," + encodeURIComponent(css);
      try { wu.loadSheetUsingURIString(styleURI, wu.AUTHOR_SHEET); } catch (e) { Cu.reportError(e); }
    }
  });

  // ---------------- snapshot ----------------

  on("snapshot", () => {
    const v = video();
    if (!v) return { error: "no video" };
    if (v.mediaKeys) return { error: "This video is DRM-protected; Firefox does not allow capturing it." };
    if (!v.videoWidth) return { error: "The video has no frame yet." };
    const doc = content.document;
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(v, 0, 0);
    let host = "";
    try { host = v.ownerDocument.location.host; } catch (e) {}
    return { url: canvas.toDataURL("image/png"), w: canvas.width, h: canvas.height, t: v.currentTime, host };
  });

  // ---------------- subtitle bridge ----------------

  function texttracks() {
    try {
      return content.document.getElementById("texttracks");
    } catch (e) {
      return null;
    }
  }

  function watchForeignCaptions() {
    if (ttObserver) return;
    const tt = texttracks();
    if (!tt) return;
    ttObserver = new content.MutationObserver(() => {
      const now = tt.textContent;
      if (now && now !== wrote) foreignAt = Date.now();
    });
    ttObserver.observe(tt, { childList: true, characterData: true, subtree: true });
  }

  function showText(text) {
    const p = pip();
    if (!p) return;
    // Real WebVTT tracks and site wrappers win: Firefox already shows those.
    if (p._currentWebVTTTrack) return;
    if (Date.now() - foreignAt < 5000) return;
    wrote = text;
    try {
      if (p.videoWrapper?.updatePiPTextTracks) {
        p.videoWrapper.updatePiPTextTracks(text);
        return;
      }
    } catch (e) {
      log("updatePiPTextTracks failed: " + e);
    }
    const tt = texttracks();
    if (tt) {
      tt.textContent = text;
      if (text && !p.isSubtitlesEnabled) {
        try {
          p.isSubtitlesEnabled = true;
          p.sendAsyncMessage("PictureInPicture:EnableSubtitlesButton");
        } catch (e) {}
      }
    }
  }

  function stopBridge() {
    if (bridge) {
      try { bridge.stop(); } catch (e) {}
      bridge = null;
    }
    if (bridgeSandbox) {
      try { Cu.nukeSandbox(bridgeSandbox); } catch (e) {}
      bridgeSandbox = null;
    }
    bridgeVideo = null;
    if (ttObserver) {
      ttObserver.disconnect();
      ttObserver = null;
    }
  }

  function startBridge() {
    const v = video();
    if (!v) return false;
    if (bridge && bridgeVideo === v) return true;
    stopBridge();
    const win = v.ownerDocument.defaultView;
    const principal = v.ownerDocument.nodePrincipal;
    // Content-script style sandbox: the page's DOM through Xrays, page origin
    // for fetch(), no access to the page's own JS objects.
    const sb = Cu.Sandbox([principal], {
      sandboxPrototype: win,
      wantXrays: true,
      sameZoneAs: win,
      sandboxName: "PiP Plus subtitle bridge",
    });
    Services.scriptloader.loadSubScript(BASE + "content/subtitle-core.js", sb);
    const opts = Cu.cloneInto(
      {
        offsetMs: subsOpts.offsetMs,
        onText: t => showText(String(t ?? "")),
        onLog: m => log(String(m)),
      },
      sb,
      { cloneFunctions: true }
    );
    sb.__pipplusVideo = v;
    sb.__pipplusOpts = opts;
    // The sandbox only holds our own code, so waiving Xrays on its result is safe.
    bridge = Cu.waiveXrays(Cu.evalInSandbox("PipPlusSubtitleCore.create(__pipplusVideo, __pipplusOpts)", sb));
    bridgeSandbox = sb;
    bridgeVideo = v;
    watchForeignCaptions();
    return true;
  }

  let bridgeRetry = null;
  on("subs", data => {
    subsOpts = { ...subsOpts, ...data };
    if (bridgeRetry) {
      content.clearInterval(bridgeRetry);
      bridgeRetry = null;
    }
    if (!subsOpts.enabled) {
      stopBridge();
      if (wrote) showText("");
      return { on: false };
    }
    if (bridge) {
      try { bridge.setOffset(subsOpts.offsetMs); } catch (e) {}
      return { on: true };
    }
    // The video reference appears once SetupPlayer finished; retry briefly.
    let tries = 0;
    const attempt = () => {
      try {
        if (startBridge() || ++tries > 40) {
          content.clearInterval(bridgeRetry);
          bridgeRetry = null;
        }
      } catch (e) {
        log("bridge start failed: " + e);
        Cu.reportError(e);
        content.clearInterval(bridgeRetry);
        bridgeRetry = null;
      }
    };
    bridgeRetry = content.setInterval(attempt, 250);
    attempt();
    return { on: true };
  });

  // ---------------- diagnostics ----------------

  on("report", () => {
    const v = video();
    const p = pip();
    let state = null;
    try { state = bridge ? JSON.parse(bridge.state()) : null; } catch (e) { state = { error: String(e) }; }
    const frames = [];
    try {
      for (let w = v?.ownerDocument?.defaultView; w; w = w.parent === w ? null : w.parent) {
        let href = "";
        try { href = w.location.href; } catch (e) { href = "(cross-process)"; }
        frames.push(href);
        if (frames.length > 6) break;
      }
    } catch (e) {}
    let tracks = [];
    try {
      tracks = Array.from(v.textTracks, t => ({ kind: t.kind, label: t.label, mode: t.mode, cues: t.cues?.length ?? null }));
    } catch (e) {}
    return {
      hasVideo: !!v,
      frames,
      video: v
        ? { src: String(v.currentSrc).slice(0, 300), t: v.currentTime, d: v.duration, w: v.videoWidth, h: v.videoHeight, paused: v.paused, drm: !!v.mediaKeys, tracks }
        : null,
      nativeWebVTT: !!p?._currentWebVTTTrack,
      foreignCaptionsRecently: Date.now() - foreignAt < 5000,
      pipTexttracks: texttracks()?.textContent ?? null,
      subs: subsOpts,
      bridge: state,
      log: bridgeLog.slice(-80),
    };
  });

  on("unload", () => {
    stopBridge();
    clearLoop();
    for (const [n, l] of listeners) removeMessageListener(n, l);
  });

  sendAsyncMessage(NS + "hello", {});
})();
