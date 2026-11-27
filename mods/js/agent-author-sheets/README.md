# Agent & Author Sheets

Two helper scripts that load extra stylesheets that plain `userChrome.css` can't:

- `userChrome_ag_css.sys.mjs` loads `<profile>/chrome/resources/userChrome.ag.css` as an **agent sheet**. Agent sheets can style things author sheets can't reach, such as scrollbars and native anonymous content. They apply to **every** document, web pages included, so scope your selectors carefully.
- `userChrome_au_css.uc.js` loads `<profile>/chrome/resources/userChrome.au.css` as an **author sheet** into each browser window.

| | |
|---|---|
| **Type** | uc.js (needs the [shared loader](../../../loader/README.md) or fx-autoconfig) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [MrOtherGuy](https://github.com/MrOtherGuy) |
| **Upstream** | [MrOtherGuy/fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) |

## Install

1. Set up the repo's [shared loader](../../../loader/README.md) once (fx-autoconfig works too).
2. Copy both files into `<profile>/chrome/JS/`.
3. Create `<profile>/chrome/resources/userChrome.ag.css` and/or `userChrome.au.css`.
4. Restart Firefox.
