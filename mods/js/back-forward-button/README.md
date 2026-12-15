# Back/Forward Button Animation

Pressing Back or Forward squeezes its arrow and bounces it back to size.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Look |
| **Tested on** | Firefox 161.0, Windows 11 (live: the arrow animates on press, a disabled button doesn't) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Back/Forward Button Animation](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `back-forward-button.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Known issues

- Does nothing with reduced motion on.
- If Back or Forward is removed from the toolbar, the Browser Console says so and the other button still animates.

## Changes

- **2026-12:** nothing moved on stock Firefox. The animation ran on the buttons' `::after`, which only some themes draw, so the arrow itself never changed. It now animates the arrow icon, skips disabled buttons, restarts on a quick second press, and respects reduced motion.
