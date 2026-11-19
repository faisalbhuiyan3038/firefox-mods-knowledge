# Tab Width

`tab_maxwidth.css` sets a maximum tab width (edit `--tab_max_width`). `tabs_take_full_bar_width.css` stretches tabs to fill the whole tab bar.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (`tab_maxwidth.css`) |

## Install

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → Profile Folder).
3. Add the `@import` lines you want to the **top** of `<profile>/chrome/userChrome.css`:

```css
@import url("./tab-width/tab_maxwidth.css");
@import url("./tab-width/tabs_take_full_bar_width.css");
```

To toggle a file from `about:config` without editing CSS, add a condition: `@import url("…") (-moz-pref("uc.my.pref"));`, then create `uc.my.pref` as a Boolean set to `true`.

4. Restart Firefox.
