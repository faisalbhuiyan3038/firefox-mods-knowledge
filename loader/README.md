# Shared loader

One autoconfig loader for everything in this repo that runs privileged JavaScript: the [kits](../mods/kits/) and plain uc.js scripts, yours or anyone else's. It reads fx-autoconfig's script format, so most scripts written for [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) run here unchanged.

## How it works

Two parts, installed once:

| Part | Where | What it does |
|---|---|---|
| `config.js` + `config-prefs.js` | Firefox install folder | A small hook that imports `<profile>/chrome/fmk/boot.sys.mjs` at startup. It never changes between versions. |
| `fmk/` | `<profile>/chrome/fmk/` | The loader itself. Updating it needs no admin rights. |

At startup the loader:

1. **Boots every kit.** Each `<profile>/chrome/<folder>` with a `chrome.manifest` and a `boot.sys.mjs` is registered, then `chrome://<folder>/content/boot.sys.mjs` is imported. An error in one kit goes to the Browser Console and the others still load.
2. **Runs uc.js scripts** from `<profile>/chrome/JS/` (see below).

If real fx-autoconfig is installed too (its `<profile>/chrome/utils/` folder), the loader starts fx-autoconfig and leaves `chrome/JS/` to it, so nothing runs twice. Nothing runs in safe mode.

### Problem record

The loader keeps what went wrong in `Loader.health` (`fmk/health.sys.mjs`): errors caught later inside a kit's listeners, observers, prefs and timers, kit boot failures, and each kit's `status()`. Nothing changes for the mods themselves: every error still goes to the Browser Console. VivaldiFox's `diagnostics.doctor` reads this record, together with `Loader.kits` and the uc.js script list, to show a red dot and a report when something broke.

## Install (once per Firefox install)

The [installer page](../docs/getting-started/install-mods.md) sets up the loader by itself when you switch on a uc.js mod or kit. To do it by hand, or for your own uc.js scripts, close Firefox first. Under Program Files this needs an elevated shell, and on Linux it may need `sudo`.

```powershell
.\loader\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>"   # add -FirefoxDir for Nightly etc.
```

```sh
loader/install.sh --firefox /usr/lib/firefox --profile ~/.mozilla/firefox/<profile>
```

The kit installers (`mods/kits/*/install*`) run this for you. The installer:

- copies `fmk/` into `<profile>/chrome/fmk/`;
- writes the hook into `config.js`. If another autoconfig already owns `config.js`, the hook is appended between `// >>> fmk-loader-begin` and `// <<< fmk-loader-end`, and a backup is kept as `config.js.fmk-backup`;
- removes older per-kit hooks from this repo (the standalone Halo block, `pipplus-begin`, `vivaldifox-begin`), because this loader boots those kits too;
- installs `defaults/pref/config-prefs.js`, or only turns the autoconfig sandbox off if another autoconfig is set up;
- clears the profile's startup cache.

Running it again is safe and only refreshes things.

**By hand:**

1. Copy `fmk/` to `<profile>/chrome/fmk/`.
2. Copy `config.js` next to `firefox.exe` (on macOS `Firefox.app/Contents/Resources/`). If you already have a `config.js`, append everything from the `fmk-loader-begin` line through `fmk-loader-end` instead of replacing it. Save as UTF-8 without a BOM, because the file must start with `//`.
3. Copy `config-prefs.js` into `<install folder>/defaults/pref/`.
4. Delete the profile's `startupCache` folder.

## Remove

```powershell
.\loader\install.ps1 -ProfileDir <profile> -Uninstall
```

It removes `chrome/fmk` and the hook block, and deletes `config.js` / `config-prefs.js` if nothing else is left in them. A kit's own `-Uninstall` keeps the loader on purpose, because other kits may still use it.

## uc.js scripts

Put scripts in `<profile>/chrome/JS/` and restart Firefox. Files in `<profile>/chrome/resources/` are served as `chrome://userchrome/content/`, and the scripts themselves as `chrome://userscripts/content/`, like fx-autoconfig.

| File | Runs |
|---|---|
| `*.uc.js` | as a classic script in every matching chrome window, when its document is parsed (`DOMContentLoaded`) |
| `*.uc.mjs` | as an ES module in every matching window; with `// @backgroundmodule`, once at startup outside any window |
| `*.sys.mjs` | once at startup, as a background ES module |

Header lines read from the `// ==UserScript==` block:

| Header | Meaning |
|---|---|
| `@name`, `@description`, `@version`, `@author` | shown by `UC_API.Scripts.getScriptData()` |
| `@include <url>` | windows to run in. `main` is the browser window, `*` is a wildcard. Default: `main` |
| `@exclude <url>` | windows to skip, same syntax |
| `@onlyonce` | run only in the first matching window |
| `@loadOrder <n>` | lower runs first. Default 10 |
| `@ignorecache` | bypass the startup cache for this script |
| `@backgroundmodule` | for `.uc.mjs`: run once at startup, not per window |

- **Errors:** a script that throws is marked failed, and the next one still runs.
- **Switching scripts off** uses fx-autoconfig's prefs, after a restart: `userChromeJS.enabled = false` stops them all, and `userChromeJS.scriptsDisabled` takes a comma-separated list of file names.
- **Not supported:** `@startup`, `@shutdown`, `@stylemode`, `.uc.css` files, `@WindowActor`, and fx-autoconfig's "User Scripts" menu. Scripts that need these still work once you install real fx-autoconfig's `utils/` folder; the loader then hands `chrome/JS/` to it.

### UC_API

Window scripts get a global `UC_API`. Modules import it from `chrome://userchromejs/content/uc_api.sys.mjs` (when fx-autoconfig isn't installed) or `chrome://fmk/content/uc_api.sys.mjs`. It is a subset of fx-autoconfig's API with the same shapes:

| Part | Members |
|---|---|
| `Windows` | `getAll(onlyBrowsers)`, `forEach(fn(document, window))`, `getLastFocused(type)`, `isBrowserWindow(win)`, `onCreated(fn(win))`, `waitWindowLoading(win)` |
| `Prefs` | `get(name)` → `{ value, type, exists(), setTo(), defaultTo(), orFallback(), hasUserValue(), reset(), addListener(fn), removeListener(fn) }`, `set(name, value)`, `setIfUnset()`, `addListener(name, fn(pref, name))`, `removeListener(handle)` |
| `Runtime` | `appVariant`, `brandName`, `loaderVersion`, `restart(clearCache)`, `startupFinished()` |
| `Scripts` | `getScriptData(filter?)`, `toggleScript(filename)` |

`Hotkeys`, `Notifications`, `SharedStorage`, `Utils` and `FileSystem` aren't provided.

## Writing a kit for this loader

- Put everything in `<profile>/chrome/<your-kit>/`.
- Add a `chrome.manifest` whose package name equals the folder name, e.g. `content my-kit ./`.
- Provide `boot.sys.mjs` at that package's content root. Keep startup cheap and catch your own errors.

Kits with switchable features can use the shared runtime instead of writing their own lifecycle:

```js
import { createKit } from "chrome://fmk/content/kit.sys.mjs";

export const MyKit = createKit({
  tag: "mykit",                       // log prefix, root attribute <html mykit="true">
  prefRoot: "mykit.",                 // mykit.enabled (master switch), mykit.<id>.enabled, mykit.<id>.<option>
  base: "chrome://mykit/content/",
  dir: "features",                    // features/<id>/main.sys.mjs and style.css
  defs: [{ id: "hello", module: true, css: true, options: { name: { type: "string", default: "world" } } }],
  menuLabel: "MyKit Settings",        // Tools menu item opening options/options.html
});
```

`createKit` registers default prefs (nothing is written to `prefs.js`), starts and stops each feature live when its pref changes, attaches features to every browser window, and rolls back a feature that throws without affecting the others. A feature module's default export may have `start(scope, ctx)` and `window(win, scope, ctx)`; everything registered on `scope` is undone when the feature turns off. [`fmk/kit.sys.mjs`](fmk/kit.sys.mjs) documents every option, and [`fmk/scope.sys.mjs`](fmk/scope.sys.mjs) the `Scope` helpers. VivaldiFox and Lumen are built this way.

## Tests

```sh
node mods/kits/vivaldifox/test/fx.mjs setup stable   # once per channel
node loader/test/run.mjs stable
```

The run installs the loader into a private Firefox copy and checks the header rules, load order, failure isolation, UC_API, every script in `mods/js/`, and the hand-off to fx-autoconfig.

## Editing `config.js`

Keep every line inside `try`. Any uncaught error there, including using `console` (not defined in that scope), makes Firefox refuse to start with "Failed to read the configuration file".
