# Minimal URL

The address bar shows only the site's name (`example.com`, without `www.`) until you click into it. Then the full address is there to edit or copy.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Bars and panels |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Firefox 161.0, Windows 11 (live: address bar shows the host of an https page) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Minimal URL](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `minimalURL.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Known issues

- Only `http` and `https` addresses are shortened. `about:`, `file:` and other addresses look as usual.
- It replaces Firefox's `BrowserUIUtils.trimURL`, so a future Firefox that formats the address bar another way would show full addresses again.

## Changes

- **2026-12:** any host that merely began with `www` lost its first four letters, so `wwwhatsnew.com` showed as `atsnew.com`. Only a real `www.` prefix is removed now.
