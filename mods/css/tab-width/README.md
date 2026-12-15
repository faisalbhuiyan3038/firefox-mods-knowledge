# Tab Width

Wider tabs: give them a maximum width of your choice, or let them stretch to fill the whole tab bar. Pick **one** file.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Category** | Tabs |
| **Tested on** | Firefox 161.0, Windows 11 (every selector checked against the live browser UI). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (`tab_maxwidth.css`) |

![Tab Width](screenshot.png)

| File | What it does |
|---|---|
| `tab_maxwidth.css` | Tabs grow up to 250px (Firefox stops at 225px). The maximum is a [setting](#options) |
| `tabs_take_full_bar_width.css` | Tabs share the whole tab bar, however few there are |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → **Profile Folder**).
3. Add **one** of these lines to the **top** of `<profile>/chrome/userChrome.css`:

   ```css
   @import url("./tab-width/tab_maxwidth.css");
   @import url("./tab-width/tabs_take_full_bar_width.css");
   ```

4. Restart Firefox.

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Maximum width | `--uc-tab-width-max` | number 80 to 2000 px | `250` | How wide a tab may grow. Only for the `tab_maxwidth.css` style |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields and keeps your values when you apply again. By hand, set the variable on `:root` in your own `userChrome.css`.

For the **minimum** width, use Firefox's own pref `browser.tabs.tabMinWidth` in `about:config`.

## Known issues

- With both files on, `tabs_take_full_bar_width.css` wins and the maximum width is ignored.
- Vertical tabs are not affected; they always fill the sidebar.

## Changes

- **2026-12:** the maximum width is a setting. Before, you had to edit the file, and the next update overwrote it.
- **2026-12:** `tab_maxwidth.css` also capped vertical tabs at 250px, so in a wide sidebar they stopped short of its edge. It now applies to horizontal tabs only.
