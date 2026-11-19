# Compact Tabs

Shorter tabs and less padding around them.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Tested on** | Not recorded yet. Add your Firefox version in a PR. |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) |

## Install

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → Profile Folder).
3. Add the `@import` lines you want to the **top** of `<profile>/chrome/userChrome.css`:

```css
@import url("./compact-tabs/default_tabs_reduce_height.css");
@import url("./compact-tabs/default_tabs_reduce_spaces.css");
```

To toggle a file from `about:config` without editing CSS, add a condition: `@import url("…") (-moz-pref("uc.my.pref"));`, then create `uc.my.pref` as a Boolean set to `true`.

4. Restart Firefox.
