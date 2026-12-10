# Status Panel Under Cursor

The link address Firefox shows when you hover a link appears next to the pointer instead of in the window's corner.

| | |
|---|---|
| **Type** | uc.js |
| **Tested on** | Firefox 161.0, Windows 11 (live: the panel is repositioned in every new window) |
| **Author** | [Lockframe](https://github.com/Lockframe) |

![Status Panel Under Cursor](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `statusPanelUnderCursor.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

`verticalOffset` in the file moves the panel up (positive) or down (negative) from the pointer.

## Known issues

- The panel follows the pointer anywhere in the window, so near a window edge it is pushed back inside.
