# WinUI 3 Page Transitions

WinUI 3 style page transitions whose direction follows navigation (back slides one way, forward the other).

| | |
|---|---|
| **Type** | uc.js (needs a uc.js runtime) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (with Claude) |

## Install

1. Set up a uc.js runtime once: the repo's [shared loader](../../../loader/README.md) + [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)'s `profile/chrome/utils/` folder.
2. Copy `firefox-page-transitions.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → Clear startup cache).

## Notes

Use this **or** [firefox-connected-page-transitions](../firefox-connected-page-transitions/README.md), not both.
