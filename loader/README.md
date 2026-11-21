# Shared loader

One autoconfig loader for everything in this repo that runs privileged JavaScript: the [kits](../mods/kits/), and uc.js mods through [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig).

## How it works

`config.js` runs at Firefox startup. For every `<profile>/chrome/<folder>` that has both a `chrome.manifest` and a `boot.sys.mjs` (other folders, such as Halo's, are skipped) it:

1. registers the manifest, then
2. imports `chrome://<folder>/content/boot.sys.mjs`.

fx-autoconfig's `utils` folder registers the `userchromejs` package, so the loader imports `chrome://userchromejs/content/boot.sys.mjs` for it and your `chrome/JS/*.uc.js` scripts run as usual. An error in one folder is logged to the Browser Console and doesn't stop the others. A profile without a `chrome` folder is fine. Nothing runs in safe mode.

If you edit `config.js`, keep every line inside `try`: any uncaught error there (including using `console`, which isn't defined in that scope) makes Firefox refuse to start with "Failed to read the configuration file". Save it as UTF-8 without a BOM, because the file must start with `//`.

## Install (once per Firefox install)

Close Firefox first. Under Program Files this needs an elevated shell, and on Linux it may need `sudo`.

1. Copy `config.js` into the Firefox install folder, next to `firefox.exe`. On macOS that's `Firefox.app/Contents/Resources/`.
   - **Already have a `config.js`?** Don't replace it. Append everything from the `// >>> fmk-loader-begin` line through the `// <<< fmk-loader-end` line to the end of your file.
2. Copy `config-prefs.js` into `<install folder>/defaults/pref/`. Skip this if another autoconfig is already set up, but make sure `general.config.sandbox_enabled` is `false`.
3. Delete the profile's `startupCache` folder, or use `about:support` → *Clear startup cache*, then start Firefox.

The kit installers (`mods/kits/*/install*`) do all of this for you, and update an existing install safely.

## Remove

Delete the `fmk-loader` block from `config.js`. If nothing but the first comment line is left, delete `config.js` and `defaults/pref/config-prefs.js` too. A kit's `-Uninstall` keeps the loader on purpose, because other kits may still use it.

## Writing a kit for this loader

- Put everything in `<profile>/chrome/<your-kit>/`.
- Add a `chrome.manifest` whose package name equals the folder name, e.g. `content my-kit ./`.
- Provide `boot.sys.mjs` at that package's content root. Keep startup cheap and catch your own errors.
