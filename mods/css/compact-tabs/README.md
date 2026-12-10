# Compact Tabs

Shorter tabs with less space between them. Use either file, or both.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Tested on** | Firefox 161.0, Windows 11 (every selector checked against the live browser UI) |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) |

![Compact Tabs](screenshot.png)

| File | What it does |
|---|---|
| `default_tabs_reduce_height.css` | Tabs are 29px tall (36px with touch density; compact density keeps Firefox's own height) |
| `default_tabs_reduce_spaces.css` | 1px padding beside each tab, and no gap between the pinned tabs and the first normal tab |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → **Profile Folder**).
3. Add the lines you want to the **top** of `<profile>/chrome/userChrome.css`:

   ```css
   @import url("./compact-tabs/default_tabs_reduce_height.css");
   @import url("./compact-tabs/default_tabs_reduce_spaces.css");
   ```

4. Restart Firefox.

## Options

Change `--tab-min-height` in `default_tabs_reduce_height.css` for another tab height.
