/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * VivaldiFox boot module. Imported once per session by the shared loader
 * (<repo>/loader, installed as <profile>/chrome/fmk).
 *
 * The feature lifecycle (default prefs, live start/stop, per-window attach,
 * failure isolation) is the loader's kit runtime, chrome://fmk/content/kit.sys.mjs,
 * which also documents the feature contract. This file only adds what is
 * specific to VivaldiFox: commands, the store, the panel host, and the
 * toolbar-layout snapshot taken before any feature can change it.
 */
import { createKit, setDefaultPref } from "chrome://fmk/content/kit.sys.mjs";
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { FEATURES } from "./features.sys.mjs";
import { Commands } from "./core/commands.sys.mjs";
import { Store } from "./core/store.sys.mjs";
import { Panels } from "./core/panels.sys.mjs";
import { captureLayout } from "./core/relocate.sys.mjs";
import { Fx } from "./core/fx.sys.mjs";
import { comboOf, normalizeCombo } from "./core/keys.sys.mjs";
import { SETTINGS_FORMS, PANEL_GROUP } from "./core/settingsForms.sys.mjs";

export const BASE = "chrome://vivaldifox/content/";
export const PREF = "vivaldifox.";

function boot() {
  // Shared panel host settings (not a feature: used by whichever panels are on).
  setDefaultPref(PREF + "panels.side", "string", "left");
  setDefaultPref(PREF + "panels.width", "int", 340);
  setDefaultPref(PREF + "panels.autohide", "bool", false);
  setDefaultPref(PREF + "panels.hidden", "bool", false);

  const kit = createKit({
    tag: "vivaldifox",
    prefRoot: PREF,
    base: BASE,
    dir: "features",
    defs: FEATURES,
    title: "VivaldiFox",
    icon: BASE + "icons/settings.svg",
    comboOf, normalizeCombo,
    commands: win => Commands.list(win),
    forms: SETTINGS_FORMS,
    extraGroups: [PANEL_GROUP],
    menuLabel: "VivaldiFox Settings",
    menuId: "vfx-menu-options",
    widgetClass: "vfx-widget",
    sheets: ["core/core.css", "core/panels.css", "core/sidebarPeek.css"],
    customizableUI: () => Fx.CustomizableUI,
    extraCtx: () => ({ Commands, Store, Fx, get CustomizableUI() { return Fx.CustomizableUI; } }),
    // Record the pristine toolbar layout before any feature can change it.
    onFirstWindow: win => captureLayout(win),
    onWindow: win => captureLayout(win),
    onAttach: (_st, win) => captureLayout(win),
  });

  Commands.register(new Scope("vivaldifox"), { id: "vfx.options", label: "VivaldiFox settings", run: w => kit.openOptions(w) });
  Commands.register(new Scope("vivaldifox"), { id: "panels.toggle", label: "Toggle side panel", run: w => Panels.toggleLast(w) });
  Commands.register(new Scope("vivaldifox"), { id: "panels.toggleBar", label: "Show / hide the panel bar", run: () => Panels.toggleBar() });
  Commands.register(new Scope("vivaldifox"), { id: "panels.toggleAutohide", label: "Auto-hide the panel bar on / off", run: () => Panels.toggleAutohide() });
  return kit;
}

let kit = null;
const reportBoot = (tag, e) => {
  try { ChromeUtils.importESModule("chrome://fmk/content/health.sys.mjs").Health.report(tag, e, "boot failed"); }
  catch { console.error(`[${tag}] boot failed`, e); }
};
try {
  kit = boot();
} catch (e) {
  reportBoot("vivaldifox", e);
}

export const VivaldiFox = { ...kit, FEATURES, Commands, Store, Panels };
