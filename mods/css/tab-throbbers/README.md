# Tab Throbbers

Swap the tab loading spinner for a classic throbber. Pick **one** file.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (except `chrome_tab_throbber.css`) |

## Install

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → Profile Folder).
3. Add the `@import` lines you want to the **top** of `<profile>/chrome/userChrome.css`:

```css
@import url("./tab-throbbers/chrome_tab_throbber.css");
@import url("./tab-throbbers/tab_throbber_blue.css");
@import url("./tab-throbbers/tab_throbber_blue_fx56.css");
@import url("./tab-throbbers/tab_throbber_green.css");
@import url("./tab-throbbers/tab_throbber_grey_classic.css");
@import url("./tab-throbbers/tab_throbber_orange_ubuntu.css");
```

To toggle a file from `about:config` without editing CSS, add a condition: `@import url("…") (-moz-pref("uc.my.pref"));`, then create `uc.my.pref` as a Boolean set to `true`.

4. Restart Firefox.

## Notes

The images live in `image/`. Keep that folder next to the CSS files.
