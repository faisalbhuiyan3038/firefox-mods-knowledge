/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * PiP Plus boot module. Imported once per session by the autoconfig hook.
 *
 * - Registers pref defaults on the default branch (nothing in prefs.js).
 * - Turns on Firefox's own optional PiP controls (scrubber, seek, audio,
 *   fullscreen, keyboard, text tracks) on the default branch while enabled.
 * - Watches every parent-process document and attaches a PlayerController to
 *   each Picture-in-Picture player window (chrome://global/content/
 *   pictureinpicture/player.xhtml), including windows already open.
 * - Adds a PiP Plus pane to Firefox Settings.
 */
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { PREFIX, DEFAULTS, pref } from "chrome://pipplus/content/core/prefs.sys.mjs";
import { PlayerController } from "chrome://pipplus/content/player/controller.sys.mjs";
import { registerPane } from "chrome://pipplus/content/core/pane.sys.mjs";

const PLAYER_URL = "chrome://global/content/pictureinpicture/player.xhtml";

const NATIVE = {
  "media.videocontrols.picture-in-picture.improved-video-controls.enabled": true,
  "media.videocontrols.picture-in-picture.display-text-tracks.enabled": true,
  "media.videocontrols.picture-in-picture.audio-toggle.enabled": true,
  "media.videocontrols.picture-in-picture.keyboard-controls.enabled": true,
};

function registerDefaults() {
  const branch = Services.prefs.getDefaultBranch(PREFIX);
  for (const [k, v] of Object.entries(DEFAULTS)) {
    try {
      if (typeof v === "boolean") branch.setBoolPref(k, v);
      else if (typeof v === "number") branch.setIntPref(k, v);
      else branch.setStringPref(k, v);
    } catch (e) {
      console.error("[pipplus] default", k, e);
    }
  }
}

const controllers = new Set();
let nativeScope = null;

function syncNative() {
  if (pref("enabled") && !nativeScope) {
    nativeScope = new Scope("pipplus");
    for (const [k, v] of Object.entries(NATIVE)) nativeScope.nativePref(k, v);
  } else if (!pref("enabled") && nativeScope) {
    nativeScope.dispose();
    nativeScope = null;
  }
}

function attach(doc) {
  if (!doc || doc.documentURI !== PLAYER_URL || !doc.nodePrincipal?.isSystemPrincipal) return;
  if (doc.__pipplus) return;
  const start = () => {
    if (doc.__pipplus || Cu.isDeadWrapper(doc)) return;
    const ctl = new PlayerController(doc.defaultView);
    doc.__pipplus = ctl;
    controllers.add(ctl);
    ctl.onDispose = () => controllers.delete(ctl);
    ctl.sync();
  };
  if (doc.readyState === "loading") {
    doc.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

function scanExisting() {
  for (const win of Services.wm.getEnumerator(null)) {
    try {
      attach(win.document);
    } catch (e) {
      console.error("[pipplus]", e);
    }
  }
}

function init() {
  registerDefaults();
  syncNative();
  Services.obs.addObserver(
    { observe: subject => { try { attach(subject); } catch (e) { console.error("[pipplus]", e); } } },
    "document-element-inserted"
  );
  Services.prefs.addObserver(PREFIX, {
    observe: (_s, _t, name) => {
      if (name === PREFIX + "enabled") syncNative();
      for (const ctl of controllers) {
        if (Cu.isDeadWrapper(ctl.doc)) {
          controllers.delete(ctl);
          continue;
        }
        try {
          ctl.onPref(name.slice(PREFIX.length));
        } catch (e) {
          console.error("[pipplus]", e);
        }
      }
    },
  });
  scanExisting();
}

const reportBoot = (tag, e) => {
  try { ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs").Health.report(tag, e, "boot failed"); }
  catch { console.error(`[${tag}] boot failed`, e); }
};
try {
  init();
} catch (e) {
  reportBoot("pipplus", e);
}
try {
  registerPane();
} catch (e) {
  reportBoot("pipplus", e);
}

export const PipPlus = { controllers, version: "1.0.0" };
