# Lumen

A full UI rework for Firefox in two looks, **Islands** and **Prism**, for every layout (tabs on top, vertical tabs on the left or right), with auto-hide for everything, motion throughout, and 14 features borrowed from other browsers or invented here.

| | |
|---|---|
| **Type** | kit (privileged JS + CSS, on the [shared loader](../../../loader/README.md)) |
| **Category** | Kits |
| **Zen** | Yes, without 5 of its modules (see [Zen Browser](#zen-browser)) |
| **Tested on** | Firefox 162.0, Windows 11 (64 of 66 regression checks, headless); earlier Firefox 161.0, 160.0.1 and Nightly 163.0a1. See [Testing](#testing) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **License** | [MPL-2.0](LICENSE) |

![Lumen](screenshot.png)

Arc, Zen, Opera and Safari each have a few ideas that make browsing nicer: links that open in a floating peek, a tab overview, toolbars that get out of the way. Firefox has none of them built in. Lumen brings them over as one kit, with a look designed around them, and builds on what Firefox already does so they keep working through updates.

What you get:

- **A new look, or none.** Two complete themes, Islands and Prism, for tabs on top or vertical tabs on either side. Or skip the theme and take only the features.
- **19 modules, all optional.** Each has its own switch, none needs another, and all are off after installation.
- **No restarts.** Toggling a module or changing an option takes effect immediately. Switching a module off removes everything it added.
- **One broken module doesn't break the rest.** A module that fails on a future Firefox is switched off and reported in its settings, while the rest carry on.
- **Built to last.** The theme overrides Firefox's design tokens and uses ids and attributes that are identical in 160 and 163. Nothing in Firefox is patched, except one method of its content-script code while Extensions on extension pages is on; everything else listens to events Firefox already fires.

The goal is a Firefox whose new parts look and behave like one browser, on the day you install them and after the next update.

> **Security note.** Lumen runs privileged browser code through the repo's [shared autoconfig loader](../../../loader/README.md), like fx-autoconfig. Read it before you install it.

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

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

Then open Firefox's **Settings** and click **Lumen** near the bottom of the sidebar. **Tools → Lumen Settings** (press Alt to show the menu bar) opens the same place. Shortcuts are recorded by pressing them, and sites and extensions are added from a list.

To **uninstall**, run `.\install.ps1 -ProfileDir <path> -Uninstall` or `install.sh --profile <path> --uninstall`.

## Modules

### Look

| Module | What it does |
|---|---|
| **Theme** | Two concepts, each built to its artboard ([spec](docs/05-concept-spec.md)). **Islands**: tabs, toolbar and page float as rounded islands over a frame tinted with your accent colour. **Prism**: the frame takes each site's colour (`theme-color`, or the favicon's main colour, clamped so text stays readable), with glass pill tabs and round buttons. Options: layout (top / left / right), light/dark/auto, accent, frame tint, density, gap, corner radius, translucent menus. Context menus get the concept's quick actions (Islands: rows, Prism: tiles) that run Firefox's own commands. Menus, panels, the address bar's results, the find bar, the sidebar (including Firefox's expand-on-hover) and Firefox's own pages (Settings, Add-ons, New Tab and others) are restyled too. Private windows get a purple tint. |
| **Fonts** | An interface font (Geist, Instrument Sans, Manrope, Sora, Figtree) and a monospace font (Geist Mono, IBM Plex Mono, JetBrains Mono, DM Mono, Fragment Mono), independent of the theme. "Concept" follows the theme. Applies to the browser and Firefox's own pages, not websites. All bundled (OFL). |
| **Auto-hide everything** | The toolbars (and top tabs) slide up, and vertical tabs or the sidebar slide out to their own edge. They come back when you touch the edge, focus inside them (Ctrl+L, Ctrl+T, F6) or open one of their menus. **Ctrl+Alt+H** pins the whole interface in place. While the sidebar auto-hides, Firefox's expand-on-hover is parked and the edge reveals the full sidebar (restored when auto-hide is off). There's an optional brief reveal on tab switch and an adjustable hide delay. Works with or without the theme, and stays out of the way in fullscreen and in Customize mode. |
| **Motion** | The page slides in from the side of the tab you came from (vertically with vertical tabs). Tabs grow in when opened and fade and shrink when closed. Menus and panels bloom open, and submenus slide in. Toolbar actions respond with a gesture: reload spins, back and forward nudge, new tab turns, the bookmark star pops, downloads bounce, the address bar lifts on focus. Speed: fast, normal or slow. Respects reduced motion. |
| **Smart throbber** | The tab icon tells the truth: a spinning arc while connecting, a ring filling with real progress while loading, a pop when done, and a red ring on error. |

### Tabs

| Module | What it does | From |
|---|---|---|
| **Peek** | Alt-click a link, or hold the left or middle button on it: it flies out of the link as a floating card over the page you were on, which shrinks back and dims. A rail beside the card has Close, **Open in tab** (no reload; hover for *Open here* and *Open in background*), **Split**, Reload (hover for Back/Forward), Copy link, and Firefox's own **Reader view** and **Translate** when the page supports them. **Scroll outside the card** to shrink it to a pill at the top of the page and keep working; click the pill (or the badge on the tab) to bring it back. Links to other sites open in a peek automatically from pinned tabs, and from any sites you list. Esc, Ctrl+W or a click outside closes it. | Arc Peek, Zen Glance, VividPeek |
| **Tab overview** | **Ctrl+Shift+Space**, or its toolbar button, shows every tab as a thumbnail, grouped by tab group. Type to filter, use the arrow keys and Enter to jump, Delete to close. | Safari, Exposé |
| **Tab islands** | Links you open from a tab join a tab group with it. Islands you leave collapse (only the ones this module made). | Opera |
| **Auto-archive** | Tabs idle for 12 hours (adjustable) close into an archive you can search from a toolbar button. Pinned, playing, grouped and selected tabs stay. **Snooze ▸** in the tab menu closes a tab until later today, tomorrow 9:00, next Monday 9:00 or, with VivaldiFox workspaces, the next time you open a workspace; it wakes in the background. The panel lists Snoozed and Archived tabs, reopens in the background with Ctrl, Shift or middle click, and has *Reopen all from the last 24 h* and *Clear*. Reopened tabs rejoin their tab group and workspace. Archiving can be switched off while snoozing stays. | Arc, Vivaldi tab-shelf |
| **Pinned home** | A pinned tab remembers its page. Away from it, a dot appears; double-click the tab (or use its context menu) to go back. | Arc |
| **Undo close** | Closing tabs, a whole tab group or a window shows a toast with Undo and a countdown bar (hover pauses it). A group comes back as the same group; a window comes back with all its tabs, from the window you land in. | Vivaldi undo-toast |
| **Reading ring** | A thin ring around each tab's icon shows how far you've scrolled that page. | — |

### Everyday

| Module | What it does | From |
|---|---|---|
| **Now playing** | A toolbar pill for the tab playing media: previous, play/pause, next, and click to jump to the tab. In a full toolbar it narrows to its icon and buttons and the address bar makes room, so it never covers another button. | Arc, Edge |
| **Download toasts** | Finished downloads show a toast with Open and Show in folder; failed ones offer Retry. The downloads panel stops popping open. | — |
| **Key hints** | Hold Ctrl for a moment: shortcut badges appear on toolbar buttons, with a cheat sheet that includes Lumen's own shortcuts. | — |
| **Little things** | **Alt+Shift+C** copies the page link without tracking parameters, **Alt+Shift+M** copies it as Markdown. Copied links show up as an address bar suggestion. | Arc |
| **Focus session** | A toolbar timer (25, 50 or 90 minutes). During a session, sites on your list are covered by a calm screen (Go back / Allow 5 minutes) and other tab groups collapse. | — |
| **Lazy media** | Videos, audio and images below the fold wait until you scroll to them. It works on the page itself only: iframes, and probes a page parks off-screen on purpose, load normally, so captcha and login checks (hCaptcha on claude.ai, for example) still pass. A list of sites to leave alone is in the options. | — |
| **Extensions on extension pages** | Extensions also work on other extensions' pages (`moz-extension://…`), such as an audio effect, dark mode or translator on a video player or reader that another extension opens. Firefox normally keeps every extension off those pages. Content scripts run in the page, its iframes and toolbar popups with their usual `browser.*` APIs, and `executeScript` and `insertCSS` work there too. Only extensions that can already run on every website get in (or ones you clicked on that tab, with `activeTab`). Background pages are left alone. A page tool can read the pages it runs on, so list password managers and wallets under *Extensions to leave out*. Scripts made for specific sites (say, only YouTube) don't run there. | — |

## Zen Browser

Lumen works in Zen, apart from six modules. Their switches are off and greyed out in Settings:

| Module | Why |
|---|---|
| Theme | Drawn for Firefox's toolbar; clashes with Zen's own themes |
| Auto-hide everything | Zen has Compact Mode |
| Peek | Zen has Glance |
| Now playing | Zen has media controls |
| Pinned home | Zen resets pinned tabs itself |
| Auto-archive | Can lose tabs when it brings back an archived group. Tabs you archived earlier stay in `<profile>/lumen/archive.json` |

- **Tab overview** sees only the tabs of the Space you are in.
- **Tab islands** and **Focus session** leave split views and folders alone.
- **Motion** and Zen can both animate a tab as it opens or closes.

## How it fits together

```
profile/chrome/lumen/
  boot.sys.mjs        lifecycle: prefs, live toggling, failure isolation (VivaldiFox's pattern)
  modules.sys.mjs     the registry: one entry per module, its options and native prefs
  core/               ui helpers (toasts, keys, store, content bridge), core.css
  modules/<id>/       main.sys.mjs, style.css, content.js (frame script), child.sys.mjs (process actor) as needed
  options/            the kit's own settings page, used when Firefox Settings can't show the pane
  fonts/, icons/      Geist, Geist Mono, Manrope (OFL); toolbar icons
```

Prefs live under `lumen.*`: `lumen.<module>.enabled` plus options, and `lumen.enabled` is the master switch. The tab archive is in `<profile>/lumen/archive.json`.

## Known limits

- **Layout writes Firefox's own prefs.** Choosing Top, Left or Right sets `sidebar.verticalTabs` and `sidebar.position_start` as user prefs, and switching the theme off restores what you had. If you flip vertical tabs from Firefox's own menu while the theme is on, the theme follows. The next time you change the layout option, the option wins.
- **No blur over web pages.** `backdrop-filter` does not blur page content (checked on real screen captures), so overlays inside the window (revealed toolbars, overview, peek bar, toasts) are opaque. Native menus can be translucent, without blur.
- **Peek while it is open.** The peek is a real tab, selected but hidden from the strip, so the address bar shows its address. The page behind is a snapshot until you close the peek.
- **Fonts on content-process pages.** New Tab and other about: pages that run in a content process can't load `chrome://` fonts, so they use the system font. Settings and Add-ons get the concept's font.
- **Auto-archive after a restart.** Restored tabs keep their last-used time, so after a long break the first sweep (one minute after start) can archive many tabs at once. A toast tells you how many, and the archive keeps them.
- **Extensions on extension pages** helps only extensions that work through content scripts or `executeScript`, as page tools do. Firefox has no setting for this and [blocks it on purpose](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/content_scripts), so the module relies on internals that a Firefox update can break. It replaces the separate *Extensions on Extension Pages* script mod: the installer removes that one at your next **Apply**, and a copy you installed by hand has to be deleted from `chrome/JS/`. Enter any extensions you had left out again in Lumen's settings.
- **Frame scripts.** Peek, Reading ring and the site colour use frame scripts (runtime JSWindowActors are refused since Fx 159; see VivaldiFox's `core/content.sys.mjs`). They don't see cross-site iframes.

## Testing

- `node mods/kits/lumen/test/unit.test.mjs` runs the pure helpers: shortcut parsing (including Windows' `" "` for Space), tint clamping and link cleaning.
- `node mods/kits/lumen/test/run.mjs stable|nightly` runs the regression cases in a private Firefox copy with Lumen installed through the shared loader, like a real install. Run `node mods/kits/vivaldifox/test/fx.mjs setup <channel>` once first. The cases drive real input paths: held keys with Windows auto-repeat, Alt+click and long-press into the page, and the context menu's own event. They check what users reported, including Peek promoting without a reload, minimizing to its pill and auto-opening from a pinned tab, Lazy media leaving off-page captcha frames alone, the bookmarks-bar spacing, the ring centred on the favicon, no layout jump on expand-on-hover, the page sliding in when you leave a folded or hidden tab, the Now playing pill in a full toolbar (with real audio), the Settings background, and label contrast in both looks and schemes.
- Visual checks use real screen captures (incognifox `screen_capture`), which show native menus and true translucency; see `docs/results/`.
- Latest run: 64 of 66 checks pass on Firefox 162.0, headless (`MOZ_HEADLESS=1`), and the unit tests pass. The other two (minimizing a peek by scrolling, and expand-on-hover) pass in some runs and fail in others, as do more of the Peek checks, which use a live Wikipedia page. A run can also stop early there.

## Changes

- **2026-12-29:** works in [Zen Browser](#zen-browser).
- **2026-12-23:** Now playing no longer overlaps toolbar buttons when the toolbar is full.
- **2026-12-23:** Motion no longer reports an error, and the page slides in again, when you leave a tab that is hidden or in a folded group.
- **2026-12-23:** Lumen's settings moved into Firefox Settings, with Firefox's own controls. Your existing settings stay as they are.

## Credits and licences

MPL-2.0 (see [LICENSE](LICENSE)). The kit structure is adapted from [VivaldiFox](../vivaldifox/README.md). The auto-hide technique is adapted from MrOtherGuy's `autohide_toolbox.css` (firefox-csshacks, MPL-2.0). Fonts are under the SIL Open Font License; see `fonts/OFL-*.txt`. Feature ideas come from Arc, Zen, Opera, Safari and Edge, but all the code was written for this project.
