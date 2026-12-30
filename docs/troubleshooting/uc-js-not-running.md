# uc.js scripts not running

**Symptom:** scripts in `chrome/JS/` do nothing.

| Cause | Fix |
|---|---|
| No autoconfig hook | Install the [shared loader](../../loader/README.md) into the Firefox install folder |
| Autoconfig sandbox is on | `general.config.sandbox_enabled` must be `false` in `defaults/pref/` |
| `<profile>/chrome/fmk/` is missing | Run the [loader installer](../../loader/README.md#install-once-per-firefox-install) for this profile |
| Stale startup cache | `about:support` → *Clear startup cache* |
| Script error | Open the Browser Console (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>) and look for `[fmk]` or the script's name |
| Script disabled | Switch it on in **Settings → Misc Mods**, or remove its file name from `userChromeJS.scriptsDisabled`, and check `userChromeJS.enabled` isn't `false` |
| Script needs a UC_API part the loader lacks | Install fx-autoconfig's `utils/` folder; the loader then hands `chrome/JS/` to it |
| A Firefox update replaced `config.js` | Reinstall the loader |
