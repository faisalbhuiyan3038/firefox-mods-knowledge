# Tab Switch Transition

WinUI 3 style tab switching: the page slides in from the side of the tab you picked, and a newly opened tab rises into place the first time you see it.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Tabs |
| **Zen** | Yes |
| **Tested on** | Firefox 161.0, Windows 11 (live: new tab, both directions, quick switches, closing the selected or the last tab, both styles, reduced motion, together with Page Transitions). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Tab Switch Transition](screenshot.png)

It pairs with [Page Transitions](../page-transitions/README.md), which animates Back and Forward. Either works without the other.

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `tab-switch-transition.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Style | `uc.tab-switch-transition.style` | choice slide / connected | `slide` | How the next tab arrives. See below |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields. By hand, create the pref in `about:config` (String); it applies live.

| Value | Effect |
|---|---|
| `slide` (default, or no pref) | The new tab's page slides in |
| `connected` | A snapshot of the tab you left also slides out the other way |

## Known issues

- With vertical tabs, "right" means further down the list.
- `connected` skips the old page when its snapshot isn't ready within 120 ms, and when you close the tab you were on.
- Does nothing with reduced motion on.

## Changes

- **2026-12-29:** with vertical tabs, pages slide in from above or below instead of from the side. Works in Zen Browser.
- **2026-12:** brings back the tab-switch animations of the removed `firefox-page-transitions` and `firefox-connected-page-transitions`, as their own mod. Quick switches no longer slide the wrong way (the old mods recorded the current tab only after each animation ended), closing the tab you're on slides in from the side of the tab Firefox shows next, no page can be left invisible, and reduced motion is respected.
