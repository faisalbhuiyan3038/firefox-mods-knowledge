# Status Panel Under Cursor

The link-preview status panel appears below the mouse cursor instead of in the window corner.

| | |
|---|---|
| **Type** | uc.js (needs a uc.js runtime) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [Lockframe](https://github.com/Lockframe) |

## Install

1. Set up a uc.js runtime once: the repo's [shared loader](../../../loader/README.md) + [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)'s `profile/chrome/utils/` folder.
2. Copy `statusPanelUnderCursor.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → Clear startup cache).
