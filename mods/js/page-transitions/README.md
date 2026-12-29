# Page Transitions

WinUI 3 style page transitions: a new page rises into place, Back slides it in from the left and Forward from the right.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Pages and media |
| **Zen** | Yes |
| **Tested on** | Firefox 161.0, Windows 11 (live: new page, Back, Forward, same-page Back, reload, both styles, reduced motion). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Page Transitions](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `page-transitions.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Style | `uc.page-transitions.style` | choice entrance / connected | `entrance` | How a new page arrives. See below |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields. By hand, create the pref in `about:config` (String); it applies live.

| Value | Effect |
|---|---|
| `entrance` (default, or no pref) | The new page slides in |
| `connected` | A snapshot of the old page also slides out the other way |

## Known issues

- Switching tabs isn't animated; add [Tab Switch Transition](../tab-switch-transition/README.md) for that.
- Reloads and in-page jumps (anchors, single-page apps adding history) aren't animated; their Back and Forward are.
- The animation starts when the navigation commits, so a slow page can finish sliding in before it has painted.
- `connected` skips the old page when its snapshot isn't ready within 120 ms.
- Does nothing with reduced motion on.

## Changes

- **2026-12:** replaces `firefox-page-transitions` and `firefox-connected-page-transitions`. Their READMEs promised Back/Forward transitions, but they only animated switching tabs, and quick switches slid the wrong way. This is a port of the Vivaldi repo's Page Transitions mod: it follows navigation, and the connected look is now the `connected` style. Their tab-switch animations moved to [Tab Switch Transition](../tab-switch-transition/README.md).
