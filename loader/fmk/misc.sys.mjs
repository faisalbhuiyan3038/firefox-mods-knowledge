/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * "Misc Mods" in Firefox Settings: a switch for every mod that isn't a kit.
 * chrome://fmk/content/misc.sys.mjs
 *
 * CSS mods   the installer imports each with `not -moz-pref("fmk.misc.<id>.off")`, so they
 *            switch right away. No pref means on: styles also stay on if the loader is lost.
 * uc.js      userChromeJS.scriptsDisabled, read at startup, so they switch after a restart.
 *
 * Names and descriptions come from the installer's chrome/firefox-mods/installed.json ("misc").
 * Scripts it doesn't know (the user's own) are listed with what their header says.
 */
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { Settings } from "chrome://fmk/content/settings.sys.mjs";
import { PREF_DISABLED, scripts, toggleScript } from "chrome://fmk/content/scripts.sys.mjs";

const ROOT = "fmk.misc.";
const offPref = id => `${ROOT}${id}.off`;

function installed(chromeDir) {
  const file = chromeDir.clone();
  for (const name of ["firefox-mods", "installed.json"]) file.append(name);
  return file.exists() ? JSON.parse(Cu.readUTF8File(file)).misc || [] : [];
}

export function startMisc(chromeDir) {
  const mods = installed(chromeDir);
  const styles = mods.filter(m => !m.scripts.length);

  // A mod that was removed while off starts on when it comes back.
  const known = new Set(styles.map(m => offPref(m.id)));
  for (const name of Services.prefs.getChildList(ROOT)) if (!known.has(name)) Services.prefs.clearUserPref(name);

  const find = f => scripts.find(s => s.filename === f);
  const named = mods.map(m => ({ ...m, scripts: m.scripts.map(find).filter(Boolean) })).filter(m => m.scripts.length);
  const own = scripts.filter(s => !named.some(m => m.scripts.includes(s))).map(s => ({ name: s.name, description: s.description, scripts: [s] }));
  const atStart = new Map(scripts.map(s => [s, s.isEnabled]));
  if (!styles.length && !scripts.length) return;

  const byName = (a, b) => a.name.localeCompare(b.name);
  const toggle = m => ({ type: "bool", toggle: true, default: true, label: m.name, description: m.description });
  const app = AppConstants.MOZ_APP_NAME === "zen" ? "Zen" : "Firefox";
  Settings.register({
    id: "miscmods", title: "Misc Mods",
    groups: () => [
      {
        id: "styles", label: "Styles", description: "Changes apply right away.",
        items: styles.sort(byName).map(m => ({
          ...toggle(m), pref: offPref(m.id),
          get: () => !Services.prefs.getBoolPref(offPref(m.id), false),
          set: on => (on ? Services.prefs.clearUserPref(offPref(m.id)) : Services.prefs.setBoolPref(offPref(m.id), true)),
        })),
      },
      {
        id: "scripts", label: "Scripts", description: `Changes apply after you restart ${app}.`,
        items: [...named, ...own].sort(byName).map(m => ({
          ...toggle(m), pref: PREF_DISABLED,
          get: () => m.scripts.every(s => s.isEnabled),
          set: on => { for (const s of m.scripts) if (s.isEnabled !== on) toggleScript(s.filename); },
        })).concat(scripts.length ? {
          action: "restart", label: `Restart ${app} to finish`, button: "Restart…",
          watch: [PREF_DISABLED], visible: () => scripts.some(s => s.isEnabled !== atStart.get(s)),
          confirm: { title: `Restart ${app} now?`, text: "Your windows and tabs come back afterwards. Private windows don't." },
          run: () => ChromeUtils.importESModule("chrome://fmk/content/uc_api.sys.mjs").Runtime.restart(true),
        } : []),
      },
    ],
  });
}
