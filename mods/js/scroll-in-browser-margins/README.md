# Scroll in Browser Margins

Scroll the page with the mouse wheel while the pointer is just outside it, in the strip between the page and the sidebar or window edge.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Pages and media |
| **Tested on** | Firefox 161.0, Windows 11 (live: with vertical tabs, wheeling over the sidebar's edge scrolls the page). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (with Claude) |

The live strips are 4px wide on the left, right and bottom of the page, and 1px above it. That matters where the page doesn't reach the window edge: next to vertical tabs or a sidebar, or with a theme that floats the page with a gap around it.

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `scroll-in-browser-margins.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Left strip | `uc.scroll-in-browser-margins.left` | number 0 to 100 px | `4` | Width of the strip left of the page |
| Right strip | `uc.scroll-in-browser-margins.right` | number 0 to 100 px | `4` | Width of the strip right of the page |
| Bottom strip | `uc.scroll-in-browser-margins.bottom` | number 0 to 100 px | `4` | Height of the strip below the page |
| Top strip | `uc.scroll-in-browser-margins.top` | number 0 to 100 px | `1` | Height of the strip above the page |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields. By hand, create the pref in `about:config` (Number); it applies live.

Scrolling follows your `mousewheel.default.delta_multiplier_x` / `_y` prefs.

## Known issues

- With the page touching the window edges (Firefox's default layout) there is no margin, so nothing changes.
- Off in fullscreen.

## Changes

- **2026-12:** the strip widths are settings. Before, you had to edit the file, and the next update overwrote it.
