# Misc Mods

Sixteen small mods for tabs, menus, pages, the address bar and DevTools, each with its own switch in Firefox's Settings. Everything starts switched off, and every change applies right away.

| | |
|---|---|
| **Type** | kit (privileged JS + CSS, on the [shared loader](../../../loader/README.md)) |
| **Category** | Kits |
| **Zen** | Yes |
| **Tested on** | Firefox 162.0.2, Windows 11 (automated: every mod switched on, measured, given other options and switched off, in open windows). Zen 1.28b, Windows 11 (automated: the mods listed under [Zen Browser](#zen-browser) start and stop, and Zen Extension Row, Zen Horizontal Tabs and Lighter Pages are measured) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038), [Lockframe](https://github.com/Lockframe), [aris-t2](https://github.com/aris-t2/customcssforfx), [MrOtherGuy](https://github.com/MrOtherGuy/fx-autoconfig); see the tables |

![Misc Mods in Settings](screenshot.png)

After installing, open **Settings** and click **Misc Mods** near the bottom of the sidebar (or **Tools → Misc Mods Settings**). A mod's options appear under it when it is on.

## The mods

### Tabs

| Mod | What it does | By |
|---|---|---|
| [Zen Horizontal Tabs](docs/zen-horizontal-tabs.png) | Zen only: a classic tab bar above or below the address bar, in place of the sidebar. See [below](#zen-horizontal-tabs) | faisalbhuiyan3038 |
| [Tab Width](docs/tab-width.png) | Wider tabs: up to a width you choose, or filling the tab bar. For tabs on top | aris-t2 (maximum width) |
| [Tab Throbbers](docs/tab-throbbers.png) | Another loading animation: Chrome's ring, or classic blue, green, grey and orange ones | aris-t2 (all but the ring) |
| [Tab Switch Transition](docs/tab-switch-transition.png) | Switching tabs slides the page in from that tab's side (from above or below with vertical tabs). New tabs rise in | faisalbhuiyan3038 |

### Look

| Mod | What it does | By |
|---|---|---|
| [Back/Forward Button Animation](docs/back-forward-button.png) | The arrows squeeze and bounce when you press them | faisalbhuiyan3038 |
| Animate Context Menus | Right-click menus slide into place. Low on the screen, the page's menu slides up | Lockframe & Gemini |

### Pages and media

| Mod | What it does | By |
|---|---|---|
| [Page Transitions](docs/page-transitions.png) | New pages rise in. Back slides in from the left, Forward from the right | faisalbhuiyan3038 |
| Scroll in Browser Margins | The wheel also scrolls the page with the pointer just outside it, for example over the edge of the sidebar. You choose how wide those strips are | faisalbhuiyan3038 |
| Lighter Pages | Takes costly effects out of heavy sites, so they scroll and respond faster: on the sites you choose, or on every site. See [below](#lighter-pages) | faisalbhuiyan3038 |

### Bars and panels

| Mod | What it does | By |
|---|---|---|
| [Zen Extension Row](docs/zen-extension-row.png) | Zen only: in the Single Toolbar layout, extension icons sit in their own row below the address bar, always visible | faisalbhuiyan3038 |
| [Minimal URL](docs/minimal-url.png) | The address bar shows only the site's name (`example.com`) until you click it | faisalbhuiyan3038 |
| [Smooth Download Progress](docs/smooth-download-progress.png) | Download progress as a ring that glides instead of jumping. You choose its shape and place | Lockframe |
| [Status Panel Under Cursor](docs/status-panel-under-cursor.png) | The address of a link you hover shows next to the pointer | Lockframe |

### Tools

| Mod | What it does | By |
|---|---|---|
| [Firefox Lock](docs/firefox-lock.png) | Asks for a password at every start. See [below](#firefox-lock) | faisalbhuiyan3038 |
| [DevTools Refined](docs/devtools-refined.png) | For web developers: nine colour themes for DevTools, and animations with softer shapes. An open toolbox changes right away | faisalbhuiyan3038 |
| Agent & Author Sheets | For people who write their own CSS. See [below](#agent--author-sheets) | MrOtherGuy |

## Lighter Pages

For sites that scroll or respond slowly, such as film and TV catalogues.

- **One site:** right-click the page and choose **Lighten This Site**. It changes right away. Choose it again to put the site back. Subdomains are included.
- **Every site:** switch on **Use on every site**. The menu item then adds a site to the ones left alone, or takes it off that list.
- **What goes:** background blur, animations, transitions, fixed backgrounds and requests for extra layers. Each has its own switch.
- **For more speed:** also remove shadows, filters and blend modes. Pages look flatter, and icons can get the wrong colour.
- **Still slow to scroll?** Switch on **Stop sites from taking over the mouse wheel** and reload the page. Firefox then scrolls without waiting for the page.

It can't help with slow page scripts, 3D graphics or video. If every site is slow, look in `about:support` under **Graphics**: when **Compositing** says *WebRender (Software)*, Firefox isn't using your graphics card, and that matters more than any mod.

In a test page with 900 blurred, animated cards, scrolling went from about 105 to about 177 frames in 3 seconds (Firefox 162.0.2, without a graphics card's help). Your sites will differ.

## Firefox Lock

- Switching it on locks every window right away. The first time you choose the password; after that, it asks for it at every start.
- Unlocking one window unlocks them all, until you close the browser.
- **This is a privacy screen, not security.** Anyone who can start Firefox in troubleshoot mode or with another profile gets past it.
- **Forgot the password, or want a new one?** Start Firefox in [troubleshoot mode](https://support.mozilla.org/kb/diagnose-firefox-issues-using-troubleshoot-mode) (no mods run there), reset `uc.firefox-lock.password-hash` in `about:config`, and restart. It holds a salted SHA-256 hash, never the password itself.
- F12 and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> / <kbd>J</kbd> still work while locked, on purpose, so a broken lock can be debugged.

## Agent & Author Sheets

Loads two stylesheets of yours that reach parts plain `userChrome.css` can't. Put either or both in `<profile>/chrome/resources/`:

| File | Loaded as |
|---|---|
| `userChrome.ag.css` | an **agent sheet**: scrollbars and Firefox's inner parts. It applies to **every** document, web pages included, so scope your selectors carefully |
| `userChrome.au.css` | an **author sheet** in every browser window |

After you edit one, switch the mod off and on.

## Zen Horizontal Tabs

Puts Zen's own tabs in a row across the top of the window. Spaces, Essentials, folders, split view, Glance and the tab menus stay Zen's.

- **Position:** above the address bar (the default) or below it.
- From left to right: your Spaces and the **+** menu, Essentials, pinned tabs and folders, then your tabs. Essentials and pinned tabs show only their icon. Click a folder to open it in the row.
- With many tabs, they shrink first, then the row scrolls with the mouse wheel.
- Zen's **media player** sits at the end of the row while something plays in another tab. Point at it for the title, the progress and your other players. In a small window only its last button shows until you do.
- To add your first Essential by dragging, drop a tab right after the **+** menu.
- **Compact Mode** hides the bar. Move the pointer to the top of the page to bring it back.
- Your sidebar layout isn't changed. Switch the mod off and it is back.

## Install

Use the [installer](../../../docs/getting-started/install-mods.md): switch on **Misc Mods** and press **Apply**. By hand, close Firefox first.

Windows, from an **Administrator** PowerShell:

```powershell
.\install\install.ps1 -ListProfiles
.\install\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\<your profile>"
```

Linux / macOS (`--firefox` is the folder that contains `defaults/`; on macOS `Firefox.app/Contents/Resources`):

```sh
sudo install/install.sh --firefox /usr/lib/firefox --profile ~/.mozilla/firefox/<your profile>
```

Then restart. `-Uninstall` / `--uninstall` removes the kit.

## Coming from the separate mods

These were mods of their own before 2026-12-30. The installer replaces the ones you had with this kit at your next **Apply**. After the restart, switch on the ones you want in **Settings → Misc Mods**. Compact Tabs is gone: it broke in Firefox's Compact density, which Firefox 162 picks by itself in small windows. Your Firefox Lock password stays. Other settings you had changed start at their defaults again.

Installed by hand? Delete the old files from `chrome/JS/` and their `@import` lines from `userChrome.css` or `userContent.css`, or both versions run.

## Options in about:config

Settings writes ordinary prefs: `miscmods.<mod>.enabled`, and `miscmods.<mod>.<option>` for its options. [mods.sys.mjs](profile/chrome/miscmods/mods.sys.mjs) lists them all with their defaults.

## Zen Browser

Available there: Zen Horizontal Tabs, Zen Extension Row, Tab Switch Transition, Page Transitions, Lighter Pages, Firefox Lock and DevTools Refined. Settings shows the others switched off, with the reason.

## Known issues

- **DevTools Refined and [Halo DevTools](../devtools-skins/README.md)** restyle the same parts. Use one of them.
- **DevTools Refined** is written against DevTools' current class names. A redesign in a future Firefox can leave parts unstyled.
- **Page Transitions:** reloads and in-page jumps aren't animated. A slow page can finish sliding in before it has painted. In both transitions, the old page is left out when its picture isn't ready within 120 ms.
- **Reduced motion:** the transitions, the Back/Forward animation and the sliding menus do nothing then. The classic throbbers are animated pictures and keep moving.
- **Scroll in Browser Margins** does nothing where the page touches the window's edges, which is Firefox's default layout, or in fullscreen.
- **Lighter Pages:** a menu or dialog that waits for its transition to finish can stay open or half closed; switch **Skip transitions** off for that. A player or frame from another site needs that site on the list too. The mouse wheel option doesn't reach frames, and sites that move one screen at a time can stop scrolling. Sites you add in a private window are saved like any other.
- **Animate Context Menus:** dropdown lists and arrow panels keep Firefox's own animation.
- **Zen Extension Row:** Zen puts some extension buttons beside Back and Reload, or in a row of its own when the sidebar is narrow; those stay there. The row disappears while you type in the address bar, and the tabs move by one row between pages with and without icons. With VivaldiFox's address bar at the bottom, icons stay inside the bar.
- **Zen Horizontal Tabs:** to drop a tab beside a folder instead of into it, aim for the top or bottom edge of the folder's name. In Compact Mode with the address bar still showing, the bar above it covers it while open. Zen's Library opens over the page instead of pushing it aside. Zen Extension Row does nothing while this mod is on. It builds on Zen's inner code, so a big Zen update can break it until the mod is updated. Not tested on macOS or Linux.
- **Colours of the download ring** come from `--accentAuto` or `--progressRing` if your theme defines them, else Firefox's attention colour. `--progressRing-bg` sets the empty part.

## Testing

`node mods/kits/misc-mods/test/run.mjs stable` in the private Firefox copy ([AGENTS.md](../../../AGENTS.md)). It switches every mod on and off in open windows, measures each option, and compares attributes, elements and listeners before and after, so nothing may stay behind. A second start checks that the lock is there from the first paint. Zen: `node loader/test/zen.mjs`. Last run: 2027-01-01, Firefox 162.0.2 and Zen 1.28b, all passed.

## Changes

- **2027-01-01, Zen Horizontal Tabs:**
  - Zen's media player had no width in the bar, so its buttons lay over the window buttons in every tab but the playing one. It now has a place of its own and opens downwards.
  - Opening a private window switched the mod off in all windows until the next restart. It now waits for Zen to finish setting the window up.
  - The notification after a Zen update opened half outside the window. It now hangs below the bar.
  - Dragging a tab onto a folder coloured the whole bar, and a first Essential couldn't be added by dragging. Only the folder is coloured now, and there is a place to drop the tab.
  - The small second line in a narrow tab ran into the next tab.
