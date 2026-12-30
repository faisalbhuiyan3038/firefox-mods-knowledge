# Firefox Mods & Knowledge

Mods that change how Firefox looks and works: compact tabs, page animations, full redesigns, and features from Vivaldi, Arc and Opera. Paste one line, tick the mods you want on a page, and restart Firefox.

This is also where I keep everything I know about Firefox, written up as [guides and tips](docs/README.md). Using Vivaldi? See [vivaldi-mods-knowledge](https://github.com/faisalbhuiyan3038/vivaldi-mods-knowledge).

| [Lumen](mods/kits/lumen/README.md): a new look | [VivaldiFox](mods/kits/vivaldifox/README.md): Vivaldi's features |
|---|---|
| ![Firefox with Lumen: the window takes the site's colour, with rounded tabs and buttons](mods/kits/lumen/screenshot.png) | ![Firefox with VivaldiFox: two rows of tabs, a side panel with notes and a status bar](mods/kits/vivaldifox/docs/screenshot.png) |

## Install

**Windows**: open the Start menu, type `PowerShell`, press Enter, then paste this and press Enter:

```powershell
irm https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.ps1 | iex
```

**macOS and Linux**: open Terminal, then paste this and press Enter:

```sh
curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.sh | sh
```

A page opens in your web browser:

![The Firefox Mods page: pick your Firefox and profile, switch mods on, press Apply](docs/images/installer-page.png)

1. Check that it shows the right Firefox and profile, at the top right.
2. Tick the mods you want and press **Apply**.
3. Close every Firefox window and open Firefox again.

To change something later, open **Firefox Mods** from your Start menu, Desktop or app menu (the installer offers to add it), or paste the line again. The [step-by-step guide](docs/getting-started/install-mods.md) covers each system in detail.

**Installed Lumen or VivaldiFox?** Their features start switched off. In Firefox, open **Settings**, click **Lumen** or **VivaldiFox** at the bottom of the sidebar, and switch on what you want.

## Mods

New here? Try [Compact Tabs](mods/css/compact-tabs/README.md) or [Tab Width](mods/css/tab-width/README.md) first. They only change styling and need no Administrator permission.

The categories are the same as on the installer page. **CSS** mods only change styling. **Script** mods and **kits** run code inside Firefox; see [Before you install](#before-you-install).

### Kits

Bigger packages with many features and their own settings.

| Mod | What it does | Type | By |
|---|---|---|---|
| [Lumen](mods/kits/lumen/README.md) | A full redesign in two looks, Islands or Prism, for tabs on top or at either side. Adds auto-hide, animations, and features such as Peek, Tab overview and Tab islands. | Kit | faisalbhuiyan3038 |
| [VivaldiFox](mods/kits/vivaldifox/README.md) | Vivaldi's features in Firefox: workspaces, tiling, panels, two-level tabs, sessions, notes and more. | Kit | faisalbhuiyan3038 |
| [PiP Plus](mods/kits/pip-fix/README.md) | A new look and more controls for the Picture-in-Picture window, plus subtitles that Firefox normally can't show there. | Kit | faisalbhuiyan3038 |
| [Halo DevTools](mods/kits/devtools-skins/README.md) | For web developers: a DevTools redesign with five looks (Halo, Glass, Ember, Daylight, Terminal). | Kit | faisalbhuiyan3038 |
| [Smart Window for Zen](mods/kits/smart-window/README.md) | Only for Zen Browser: turns on Firefox's AI assistant, Smart Window, and fits it into Zen. | Kit | faisalbhuiyan3038 |

### Tabs

| Mod | What it does | Type | By |
|---|---|---|---|
| [Compact Tabs](mods/css/compact-tabs/README.md) | Shorter tabs, less padding | CSS | aris-t2 |
| [Tab Width](mods/css/tab-width/README.md) | Max tab width, or tabs that fill the bar | CSS | aris-t2 (max width) |
| [Tab Throbbers](mods/css/tab-throbbers/README.md) | Classic loading animations on tabs | CSS | aris-t2 (most of the art) |
| [Tab Switch Transition](mods/js/tab-switch-transition/README.md) | Switching tabs slides the page in from that tab's side; new tabs rise in | Script | faisalbhuiyan3038 |

### Look

| Mod | What it does | Type | By |
|---|---|---|---|
| [Back/Forward Button Animation](mods/js/back-forward-button/README.md) | Back and Forward arrows squeeze and bounce when pressed | Script | faisalbhuiyan3038 |
| [Animate Context Menus](mods/js/context-menu-slide-down/README.md) | Right-click menus slide into place | Script | Lockframe & Gemini |

### Pages and media

| Mod | What it does | Type | By |
|---|---|---|---|
| [Page Transitions](mods/js/page-transitions/README.md) | New pages rise in; Back and Forward slide in from their side | Script | faisalbhuiyan3038 |
| [Scroll in Browser Margins](mods/js/scroll-in-browser-margins/README.md) | Scroll the page with the pointer just outside it, e.g. over the sidebar's edge | Script | faisalbhuiyan3038 |

### Bars and panels

| Mod | What it does | Type | By |
|---|---|---|---|
| [Minimal URL](mods/js/minimal-url/README.md) | Address bar shows only the site's name until you click it | Script | faisalbhuiyan3038 |
| [Smooth Download Progress](mods/js/smooth-download-progress/README.md) | Download progress as a smoothly animated ring | Script | Lockframe |
| [Status Panel Under Cursor](mods/js/status-panel-under-cursor/README.md) | The hovered link's address shows next to the pointer | Script | Lockframe |
| [Zen Extension Row](mods/css/zen-extension-row/README.md) | Only for Zen Browser: extension icons in a row below the address bar instead of inside it (Single Toolbar layout) | CSS | faisalbhuiyan3038 |

### Tools

| Mod | What it does | Type | By |
|---|---|---|---|
| [Firefox Lock](mods/js/firefox-lock/README.md) | Password overlay at startup (a privacy screen) | Script | faisalbhuiyan3038 |
| [DevTools Refined](mods/css/devtools-refined/README.md) | For web developers: 7 DevTools colour themes (Dracula, Ayu, Synthwave, …) plus optional animations | CSS | faisalbhuiyan3038 |
| [Agent & Author Sheets](mods/js/agent-author-sheets/README.md) | For people who write their own CSS: loads two extra stylesheets that reach parts `userChrome.css` can't | Script | MrOtherGuy |

## Zen Browser

Some mods also work in [Zen](https://zen-browser.app/), a browser based on Firefox. Choose Zen at the top right of the installer page, and it lists only these:

- [Smart Window for Zen](mods/kits/smart-window/README.md), which Firefox has built in and Zen leaves out
- [Zen Extension Row](mods/css/zen-extension-row/README.md), which moves extension icons out of the address bar into a row below it
- [Lumen](mods/kits/lumen/README.md#zen-browser) and [VivaldiFox](mods/kits/vivaldifox/README.md#zen-browser), without the features Zen already has or that clash with it. Settings shows those switched off, with the reason.
- [PiP Plus](mods/kits/pip-fix/README.md) and [Halo DevTools](mods/kits/devtools-skins/README.md)
- [DevTools Refined](mods/css/devtools-refined/README.md), [Firefox Lock](mods/js/firefox-lock/README.md), [Page Transitions](mods/js/page-transitions/README.md) and [Tab Switch Transition](mods/js/tab-switch-transition/README.md)

Checked with Zen 1.28b on Windows 11.

## Before you install

- **Permission.** Script mods and kits need a small file in Firefox's program folder, so the first one asks for Administrator permission. CSS mods never ask.
- **Trust.** Script mods and kits run with full access to your browser. You can read all the code here first, including the installers: [install.ps1](install.ps1) and [install.sh](install.sh). Without Python, the installer downloads a private copy and changes nothing else on your system.
- **Undo.** **Options → Remove all mods** gives your files back exactly as they were.
- **Snap and Flatpak.** Only CSS mods work with these versions of Firefox.
- **Firefox updates.** If your mods stop after an update, open **Firefox Mods** and press **Re-apply**. Every mod's page has a **Tested on** line that says which Firefox it was checked with.

## Help

- [Fix an installation problem](docs/getting-started/install-mods.md#if-something-goes-wrong)
- [Guides, tips and fixes](docs/README.md)
- [Report a broken mod](../../issues/new/choose)

## More

- [Install mods by hand](docs/getting-started/userchrome-css.md)
- [Settings files (`user.js`)](config/README.md) for Firefox on desktop and Android
- [Fixes for Floorp](forks/floorp/README.md), a browser based on Firefox
- [Contribute a mod or a tip](CONTRIBUTING.md). Small tips are as welcome as big mods.

## Credits and license

Mods by other authors come from **aris-t2**'s [customcssforfx](https://github.com/aris-t2/customcssforfx), **Lockframe**, and **MrOtherGuy**'s [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig), whose script format the shared loader also reads. Some of my own mods build on an idea or code from another author; each mod's README names its authors.

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms and credit (see each mod's README). VivaldiFox, Lumen and Smart Window for Zen are [MPL-2.0](mods/kits/vivaldifox/LICENSE).
