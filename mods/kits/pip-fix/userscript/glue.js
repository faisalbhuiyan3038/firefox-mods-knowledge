/* PiP Plus userscript glue: feeds PipPlusSubtitleCore's text into a real
 * TextTrack ("PiP Plus", mode "showing") on the video. Firefox's
 * Picture-in-Picture window shows showing tracks natively; on the page
 * itself the cue is made invisible with ::cue so nothing is doubled. */
(function () {
  "use strict";
  if (window.__pipplusUserscript) return;
  window.__pipplusUserscript = true;

  const CSS = "video[data-pipplus-subs]::cue{color:transparent!important;background:transparent!important;text-shadow:none!important;outline:none!important}";
  let styled = false;
  function addStyle() {
    if (styled) return;
    styled = true;
    try {
      if (typeof GM_addStyle === "function") return void GM_addStyle(CSS);
    } catch (e) {}
    const s = document.createElement("style");
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  const attached = new WeakSet();

  function hasNativeShowingTrack(video) {
    for (const t of video.textTracks) {
      if (t.label !== "PiP Plus" && t.mode === "showing" && (t.kind === "subtitles" || t.kind === "captions") && t.cues && t.cues.length) return true;
    }
    return false;
  }

  function attach(video) {
    if (attached.has(video)) return;
    if (!(video.duration > 20) && video.duration !== Infinity) return; // skip previews/ads
    if (hasNativeShowingTrack(video)) return; // Firefox PiP already shows these
    attached.add(video);
    let track = null;
    let cue = null;
    const onText = text => {
      if (!track) {
        if (!text) return;
        track = video.addTextTrack("subtitles", "PiP Plus", "und");
        track.mode = "showing";
        video.setAttribute("data-pipplus-subs", "");
        addStyle();
      }
      if (cue) {
        try { track.removeCue(cue); } catch (e) {}
        cue = null;
      }
      if (text) {
        cue = new VTTCue(0, 1e9, text);
        track.addCue(cue);
      }
    };
    PipPlusSubtitleCore.create(video, {
      onText,
      onLog: m => { if (window.localStorage && localStorage.pipplusDebug) console.debug("[PiP Plus]", m); },
    });
  }

  document.addEventListener("play", e => {
    if (e.target instanceof HTMLVideoElement) attach(e.target);
  }, true);
  document.addEventListener("loadedmetadata", e => {
    if (e.target instanceof HTMLVideoElement && !e.target.paused) attach(e.target);
  }, true);
  // Videos already playing when the script arrived (late injection, SPA swaps).
  const scan = () => {
    for (const v of document.querySelectorAll("video")) if (!v.paused) attach(v);
  };
  scan();
  setInterval(scan, 3000);
})();
