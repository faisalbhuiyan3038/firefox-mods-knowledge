# Minimal URL

The address bar shows only the site's host (with `www.` stripped) until you focus it.

| | |
|---|---|
| **Type** | uc.js (needs the [shared loader](../../../loader/README.md) or fx-autoconfig) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## Install

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `minimalURL.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → Clear startup cache).
