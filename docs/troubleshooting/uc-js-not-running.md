# uc.js scripts not running

**Symptom:** scripts in `chrome/JS/` do nothing.

| Cause | Fix |
|---|---|
| No autoconfig hook | Install the [shared loader](../../loader/README.md) into the Firefox install folder |
| Autoconfig sandbox is on | `general.config.sandbox_enabled` must be `false` in `defaults/pref/` |
| fx-autoconfig's `utils/` is missing | Copy it into `<profile>/chrome/utils/` |
| Stale startup cache | `about:support` → *Clear startup cache* |
| Script error | Open the Browser Console (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>) and look for `boot.sys.mjs` or the script's name |
| A Firefox update replaced `config.js` | Reinstall the loader |
