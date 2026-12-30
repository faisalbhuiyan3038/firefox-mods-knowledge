# Zen Extension Row

Only for Zen Browser: in the Single Toolbar layout, extension icons sit in their own row below the address bar, always visible, instead of inside it.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Category** | Bars and panels |
| **Zen** | Only |
| **Tested on** | Zen 1.28b, Windows 11 (live: TWP, Decreased Productivity and two test extensions, their popups, typing in the address bar, 11 icons, narrow sidebar, tabs on the right, compact mode, dark, and the other layouts unchanged) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Zen Extension Row](screenshot.png)

- Moves both kinds of icon: the ones an extension shows only on some pages (TWP, Decreased Productivity) and normal extension buttons.
- Zen's own icons, such as copy link and site settings, stay in the address bar.
- Icons that don't fit go on another line. On a page with no extension icons there is no row.

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: choose Zen, switch the mod on and press **Apply**. By hand:

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → **Profile Folder**).
3. Add this line to the **top** of `<profile>/chrome/userChrome.css`:

   ```css
   @import url("./zen-extension-row/zen-extension-row.css");
   ```

4. Restart Zen.

## Known issues

- In a narrow sidebar, Zen puts normal extension buttons in a row of its own. It appears below this one.
- Extension buttons that Zen shows next to Back and Reload stay there.
- The row disappears while the address bar is open for typing. If the icons take two lines or more, the tabs move up until you finish.
- The tabs move by one row when you go from a page with icons to one without.
- With VivaldiFox's address bar at the bottom, the icons stay inside the address bar as usual.
