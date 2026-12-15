# Tab Throbbers

Swaps the tab loading animation for a classic throbber. Pick **one** file: `chrome_tab_throbber`, `blue`, `blue_fx56`, `green`, `grey_classic` or `orange_ubuntu`.

| | |
|---|---|
| **Type** | CSS (`userChrome.css`) |
| **Category** | Tabs |
| **Tested on** | Firefox 161.0, Windows 11 (every selector checked against a loading tab in the live browser UI) |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (throbber art, except `chrome_tab_throbber.css`) |

![Tab Throbbers](screenshot.png)

| File | Looks like |
|---|---|
| `chrome_tab_throbber.css` | Chrome: a spinning ring in your accent colour, and the site icon grows back in when the page has loaded |
| `tab_throbber_blue.css` | Blue classic throbber |
| `tab_throbber_blue_fx56.css` | Firefox 56's blue throbber (sharp on high-DPI screens) |
| `tab_throbber_green.css` | Green classic throbber |
| `tab_throbber_grey_classic.css` | Grey classic throbber |
| `tab_throbber_orange_ubuntu.css` | Ubuntu's orange throbber |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/` (find the profile via `about:support` → **Profile Folder**). Keep the `image/` folder next to the CSS files.
3. Add **one** of these lines to the **top** of `<profile>/chrome/userChrome.css`:

   ```css
   @import url("./tab-throbbers/chrome_tab_throbber.css");
   @import url("./tab-throbbers/tab_throbber_blue.css");
   @import url("./tab-throbbers/tab_throbber_blue_fx56.css");
   @import url("./tab-throbbers/tab_throbber_green.css");
   @import url("./tab-throbbers/tab_throbber_grey_classic.css");
   @import url("./tab-throbbers/tab_throbber_orange_ubuntu.css");
   ```

4. Restart Firefox.

## Known issues

- The image throbbers are animated PNGs, so they keep moving with reduced motion on.
- The `.tab-throbber-fallback` rules in the image files target an element Firefox no longer has. They do nothing and are kept to stay close to upstream.

## Changes

- **2026-12:** `chrome_tab_throbber.css` showed no spinner, only the shrunken site icon. Its spinner took its colour from `context-fill`, which Firefox only allows for its own `chrome://` images; from the profile's chrome folder the ring was drawn without colour. The spinner is now a mask over your accent colour.
