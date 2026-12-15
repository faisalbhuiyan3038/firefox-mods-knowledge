# Compact Tabs

Shorter tabs with less space between them. Use either file, or both.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Firefox 161.0, Windows 11 (every selector checked against the live browser UI). Settings: Firefox 162.0, Windows 11 (measured live) |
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

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Tab height | `--uc-compact-tabs-height` | number 20 to 60 px | `29` | Height of a tab at normal density. Touch and compact density are not affected |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields and keeps your values when you apply again. By hand, set the variable on `:root` in your own `userChrome.css`.

## Changes

- **2026-12:** the tab height is a setting. Before, you had to edit the file, and the next update overwrote it.
