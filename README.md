# Firefox Mods & Knowledge

Mods that change how Firefox looks and works: wider tabs, page animations, full redesigns, and features from Vivaldi, Arc and Opera. Paste one line, tick the mods you want on a page, and restart Firefox.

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

**Installed Lumen, VivaldiFox or Misc Mods?** Their features start switched off. In Firefox, open **Settings**, click the kit's name at the bottom of the sidebar, and switch on what you want.

## Mods

New here? Try [Misc Mods](mods/kits/misc-mods/README.md) first: small changes you switch on one by one.

Every mod here is a **kit**: a package of features you switch on and off in Firefox's Settings, without a restart. Kits run code inside Firefox; see [Before you install](#before-you-install).

| Mod | What it does | Type | By |
|---|---|---|---|
| [Lumen](mods/kits/lumen/README.md) | A full redesign in two looks, Islands or Prism, for tabs on top or at either side. Adds auto-hide, animations, and features such as Peek, Tab overview and Tab islands. | Kit | faisalbhuiyan3038 |
| [VivaldiFox](mods/kits/vivaldifox/README.md) | Vivaldi's features in Firefox: workspaces, tiling, panels, two-level tabs, sessions, notes and more. | Kit | faisalbhuiyan3038 |
| [Misc Mods](mods/kits/misc-mods/README.md) | Sixteen small mods: wider tabs, tab loading animations, page and tab transitions, lighter pages for slow sites, sliding menus, a short address bar, a download ring, a startup password, DevTools themes and more. | Kit | faisalbhuiyan3038, Lockframe, aris-t2, MrOtherGuy |
| [PiP Plus](mods/kits/pip-fix/README.md) | A new look and more controls for the Picture-in-Picture window, plus subtitles that Firefox normally can't show there. | Kit | faisalbhuiyan3038 |
| [Halo DevTools](mods/kits/devtools-skins/README.md) | For web developers: a DevTools redesign with five looks (Halo, Glass, Ember, Daylight, Terminal). | Kit | faisalbhuiyan3038 |
| [Smart Window for Zen](mods/kits/smart-window/README.md) | Only for Zen Browser: turns on Firefox's AI assistant, Smart Window, and fits it into Zen. | Kit | faisalbhuiyan3038 |

## Zen Browser

Some mods also work in [Zen](https://zen-browser.app/), a browser based on Firefox. Choose Zen at the top right of the installer page, and it lists only these:

- [Smart Window for Zen](mods/kits/smart-window/README.md), which Firefox has built in and Zen leaves out
- [Misc Mods](mods/kits/misc-mods/README.md#zen-browser): Zen Horizontal Tabs, a classic tab bar in place of the sidebar; Zen Extension Row, which moves extension icons out of the address bar into a row below it; Lighter Pages, for sites that scroll slowly; and four more
- [Lumen](mods/kits/lumen/README.md#zen-browser) and [VivaldiFox](mods/kits/vivaldifox/README.md#zen-browser), without the features Zen already has or that clash with it. Settings shows those switched off, with the reason.
- [PiP Plus](mods/kits/pip-fix/README.md) and [Halo DevTools](mods/kits/devtools-skins/README.md)

Checked with Zen 1.28b on Windows 11.

## Before you install

- **Permission.** Kits need a small file in Firefox's program folder, so the first one asks for Administrator permission.
- **Trust.** Kits run with full access to your browser. You can read all the code here first, including the installers: [install.ps1](install.ps1) and [install.sh](install.sh). Without Python, the installer downloads a private copy and changes nothing else on your system.
- **Undo.** **Options → Remove all mods** gives your files back exactly as they were.
- **Snap and Flatpak.** Kits don't work with these versions of Firefox: their program folder is read-only.
- **Firefox updates.** If your mods stop after an update, open **Firefox Mods** and press **Re-apply**. Every mod's page has a **Tested on** line that says which Firefox it was checked with.

## Help

- [Fix an installation problem](docs/getting-started/install-mods.md#if-something-goes-wrong)
- [Guides, tips and fixes](docs/README.md)
- [Report a broken mod](../../issues/new/choose)

## More

- [Add your own CSS](docs/getting-started/userchrome-css.md) or [scripts](docs/getting-started/uc-js.md)
- [Settings files (`user.js`)](config/README.md) for Firefox on desktop and Android
- [Fixes for Floorp](forks/floorp/README.md), a browser based on Firefox
- [Contribute a mod or a tip](CONTRIBUTING.md). Small tips are as welcome as big mods.

## Credits and license

Mods by other authors come from **aris-t2**'s [customcssforfx](https://github.com/aris-t2/customcssforfx), **Lockframe**, and **MrOtherGuy**'s [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig), whose script format the shared loader also reads. Some of my own mods build on an idea or code from another author; each mod's README names its authors.

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms and credit (see each mod's README). VivaldiFox, Lumen and Smart Window for Zen are [MPL-2.0](mods/kits/vivaldifox/LICENSE).
