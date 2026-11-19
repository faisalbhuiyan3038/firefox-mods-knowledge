# Firefox Lock

Password-locks every new browser window with a full-screen overlay. Unlock state is shared across windows in RAM only, so every fresh start locks again.

| | |
|---|---|
| **Type** | uc.js (needs a uc.js runtime) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## Install

1. Set up a uc.js runtime once: the repo's [shared loader](../../../loader/README.md) + [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)'s `profile/chrome/utils/` folder.
2. Copy `firefox_lock.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → Clear startup cache).

## Notes

**Change `FF_LOCK_PASSWORD` at the top of the file before installing.** It's stored in plain text. Treat it as a privacy screen, not as security.
