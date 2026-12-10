# Tab Width

Wider tabs: give them a maximum width of your choice, or let them stretch to fill the whole tab bar. Pick **one** file.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Tested on** | Firefox 161.0, Windows 11 (every selector checked against the live browser UI) |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (`tab_maxwidth.css`) |

![Tab Width](screenshot.png)

| File | What it does |
|---|---|
| `tab_maxwidth.css` | Tabs grow up to 250px (Firefox stops at 225px). Edit `--tab_max_width` to change it |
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

- `--tab_max_width` in `tab_maxwidth.css` (default `250px`).
- For the **minimum** width, use Firefox's own pref `browser.tabs.tabMinWidth` in `about:config`.

## Known issues

- With both files on, `tabs_take_full_bar_width.css` wins and the maximum width is ignored.
- Vertical tabs are not affected; they always fill the sidebar.

## Changes

- **2026-12:** `tab_maxwidth.css` also capped vertical tabs at 250px, so in a wide sidebar they stopped short of its edge. It now applies to horizontal tabs only.
