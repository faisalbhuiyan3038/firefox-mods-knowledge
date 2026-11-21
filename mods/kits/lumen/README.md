# Lumen

A full UI rework for Firefox in two looks, **Islands** and **Prism**, for every layout (tabs on top, vertical tabs on the left or right), with auto-hide for everything, motion throughout, and 13 features borrowed from other browsers or invented here.

**Tested on** Firefox 160.0.1 and Nightly 163.0a1 (Windows 11).

- **16 independent modules.** Each has its own switch, and none needs another. All are off after installation.
- **Live.** Toggling a module or changing an option takes effect immediately, with no restart. Switching a module off removes everything it added.
- **Failure-isolated.** A module that breaks on a future Firefox is switched off and reported in the settings page, while the rest carry on.
- **Update-friendly.** The theme overrides Firefox's design tokens and uses ids and attributes that are identical in 160 and 163. Nothing in Firefox is patched; everything listens to events Firefox already fires.

> **Security note.** Lumen runs privileged browser code through the repo's [shared autoconfig loader](../../../loader/README.md), like fx-autoconfig. Read it before you install it.

## Install

Close Firefox, then:

```powershell
cd mods\kits\lumen\install
.\install.ps1 -ListProfiles
.\install.ps1 -ProfileDir "<profile folder>"                       # add -FirefoxDir for Nightly
```

```bash
install/install.sh --firefox /usr/lib/firefox --profile ~/.mozilla/firefox/xxxx.default-release
```

Run elevated (or with `sudo`) if Firefox lives in a protected folder. If VivaldiFox or PiP Plus is installed already, the loader is shared and only refreshed.

Then open **Tools → Lumen Settings** (press Alt to show the menu bar), or `chrome://lumen/content/options/options.html`.

To **uninstall**, run `.\install.ps1 -ProfileDir <path> -Uninstall` or `install.sh --profile <path> --uninstall`.

## Modules

### Look

| Module | What it does |
|---|---|
| **Theme** | Two concepts. **Islands**: tabs, toolbar and page float as rounded islands over a frame tinted with your accent colour. **Prism**: the frame takes each site's colour (`theme-color`, or the favicon's main colour), with pill-shaped tabs and address bar. Options: layout (top / left / right), light/dark/auto, accent colour, density, gap, corner radius, glass, fonts (Geist for Islands, Manrope for Prism, both bundled). Context menus, panels, the address bar's results, the find bar, the sidebar and the in-content pages (Settings, Add-ons, New Tab and others) are restyled too. Private windows get a purple tint. |
| **Auto-hide everything** | The toolbars (and top tabs) slide up, and vertical tabs or the sidebar slide out to their own edge. They come back when you touch the edge, focus inside them (Ctrl+L, Ctrl+T, F6) or open one of their menus. **Ctrl+Alt+H** pins the whole interface in place. There's an optional brief reveal on tab switch and an adjustable hide delay. Works with or without the theme, and stays out of the way in fullscreen and in Customize mode. |
| **Motion** | The page slides in from the side of the tab you came from (vertically with vertical tabs). Tabs grow in when opened and fade and shrink when closed. Menus and panels bloom open, and submenus slide in. Toolbar actions respond with a gesture: reload spins, back and forward nudge, new tab turns, the bookmark star pops, downloads bounce, the address bar lifts on focus. Speed: fast, normal or slow. Respects reduced motion. |
| **Smart throbber** | The tab icon tells the truth: a spinning arc while connecting, a ring filling with real progress while loading, a pop when done, and a red ring on error. |

### Tabs

| Module | What it does | From |
|---|---|---|
| **Peek** | Alt-click or long-press a link to open it in a floating card. Esc or a click outside closes it. **Open in tab** and **Split** promote it. | Arc Peek, Zen Glance |
| **Tab overview** | **Ctrl+Shift+Space** shows every tab as a thumbnail, grouped by tab group. Type to filter, use the arrow keys and Enter to jump, Delete to close. | Safari, Exposé |
| **Tab islands** | Links you open from a tab join a tab group with it. Islands you leave collapse (only the ones this module made). | Opera |
| **Auto-archive** | Tabs idle for 12 hours (adjustable) close into an archive you can search from a toolbar button. Pinned, playing, grouped and selected tabs stay. | Arc |
| **Pinned home** | A pinned tab remembers its page. Away from it, a dot appears; double-click the tab (or use its context menu) to go back. | Arc |
| **Undo close** | Closing tabs shows a toast with Undo. | — |
| **Reading ring** | A thin ring around each tab's icon shows how far you've scrolled that page. | — |

### Everyday

| Module | What it does | From |
|---|---|---|
| **Now playing** | A toolbar pill for the tab playing media: previous, play/pause, next, and click to jump to the tab. | Arc, Edge |
| **Download toasts** | Finished downloads show a toast with Open and Show in folder; failed ones offer Retry. The downloads panel stops popping open. | — |
| **Key hints** | Hold Ctrl for a moment: shortcut badges appear on toolbar buttons, with a cheat sheet that includes Lumen's own shortcuts. | — |
| **Little things** | **Alt+Shift+C** copies the page link without tracking parameters, **Alt+Shift+M** copies it as Markdown. Copied links show up as an address bar suggestion. | Arc |
| **Focus session** | A toolbar timer (25, 50 or 90 minutes). During a session, sites on your list are covered by a calm screen (Go back / Allow 5 minutes) and other tab groups collapse. | — |

## How it fits together

```
profile/chrome/lumen/
  boot.sys.mjs        lifecycle: prefs, live toggling, failure isolation (VivaldiFox's pattern)
  modules.sys.mjs     the registry: one entry per module, its options and native prefs
  core/               scope (teardown), ui helpers (toasts, keys, store, content bridge), core.css
  modules/<id>/       main.sys.mjs, style.css, content.js (frame script) as needed
  options/            the settings page
  fonts/, icons/      Geist, Geist Mono, Manrope (OFL); toolbar icons
```

Prefs live under `lumen.*`: `lumen.<module>.enabled` plus options, and `lumen.enabled` is the master switch. The tab archive is in `<profile>/lumen/archive.json`.

## Known limits

- **Layout writes Firefox's own prefs.** Choosing Top, Left or Right sets `sidebar.verticalTabs` and `sidebar.position_start` as user prefs, and switching the theme off restores what you had. If you flip vertical tabs from Firefox's own menu while the theme is on, the theme follows. The next time you change the layout option, the option wins.
- **Peek promotes by reloading.** "Open in tab" and "Split" load the page again in a real tab rather than moving the live page.
- **Glass over web pages.** The frosted glass behind revealed toolbars and menus depends on the GPU compositor. On menus it needs Windows 11's popup Mica.
- **Fonts on content-process pages.** New Tab and other about: pages that run in a content process can't load `chrome://` fonts, so they use the system font. Settings and Add-ons get the concept's font.
- **Auto-archive after a restart.** Restored tabs keep their last-used time, so after a long break the first sweep (one minute after start) can archive many tabs at once. A toast tells you how many, and the archive keeps them.
- **Frame scripts.** Peek, Reading ring and the site colour use frame scripts (runtime JSWindowActors are refused since Fx 159; see VivaldiFox's `core/content.sys.mjs`). They don't see cross-site iframes.

## Credits and licences

MPL-2.0 (see [LICENSE](LICENSE)). The kit structure is adapted from [VivaldiFox](../vivaldifox/README.md). The auto-hide technique is adapted from MrOtherGuy's `autohide_toolbox.css` (firefox-csshacks, MPL-2.0). Fonts are under the SIL Open Font License; see `fonts/OFL-*.txt`. Feature ideas come from Arc, Zen, Opera, Safari and Edge, but all the code was written for this project.
