# Agent & Author Sheets

Loads two extra stylesheets that plain `userChrome.css` can't reach: `userChrome.ag.css` as an agent sheet (scrollbars, native anonymous content, every document) and `userChrome.au.css` as an author sheet in each browser window.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Tools |
| **Tested on** | Firefox 162.0, Windows 11 (loader suite in the harness: both scripts load, also with no `userChrome.au.css`). Earlier: Firefox 161.0 (live: both sheets load and apply) |
| **Author** | [MrOtherGuy](https://github.com/MrOtherGuy) |
| **Upstream** | [MrOtherGuy/fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) |

| File | Loads |
|---|---|
| `userChrome_ag_css.sys.mjs` | `<profile>/chrome/resources/userChrome.ag.css` as an **agent sheet**, once at startup. Agent sheets apply to **every** document, web pages included, so scope your selectors carefully |
| `userChrome_au_css.uc.js` | `<profile>/chrome/resources/userChrome.au.css` as an **author sheet** in every browser window |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (fx-autoconfig works too).
2. Copy both files into `<profile>/chrome/JS/`.
3. Create `<profile>/chrome/resources/userChrome.ag.css` and/or `userChrome.au.css` with your CSS.
4. Restart Firefox. After editing either sheet, restart again.

## Known issues

- A missing sheet is reported in the Browser Console (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>) and nothing else happens.

## Changes

- **2026-12:** with no `resources/userChrome.au.css`, `userChrome_au_css.uc.js` failed to load (`NS_ERROR_FILE_NOT_FOUND`, listed as a problem by Mod Doctor). It now logs a warning in the Browser Console and does nothing, like the agent-sheet script.
