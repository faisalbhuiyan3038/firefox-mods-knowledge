# Animate Context Menus

Context menus and their submenus slide into place instead of popping in. A page menu opened low on the screen slides up instead.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Look |
| **Tested on** | Firefox 161.0, Windows 11 (live: menus get the slide; the upward variant applies near the bottom) |
| **Author** | [Lockframe](https://github.com/Lockframe) & Gemini |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `contextMenuSlideDown.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Known issues

- Dropdowns (`<select>` lists and menulists) and arrow panels keep Firefox's own animation.
- A menu that sets `animate="false"` is left alone.

## Changes

- **2026-12:** a page menu opened in the lower part of the window slid up but was clipped as if it slid down, because the clip used `var(none, …)` instead of its variable. It now clips from the side it slides in from. Menus also stop animating with reduced motion on.
