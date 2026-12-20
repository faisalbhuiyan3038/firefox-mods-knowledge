# Firefox Mods & Knowledge

Custom CSS, uc.js scripts, `user.js` configs, full profile kits, plus the tips and fixes you only learn by breaking Firefox. Everything is in one place, and each mod lives in its own folder with its own install steps.

## Install mods (no coding needed)

Copy one line, paste it, press Enter. A page opens in your web browser where you switch mods on and off.

**Windows**: open the Start menu, type `PowerShell`, press Enter, then paste:

```powershell
irm https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.ps1 | iex
```

**macOS and Linux**: open Terminal, then paste:

```sh
curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.sh | sh
```

![The Firefox Mods page: pick your Firefox and profile, switch mods on, press Apply](docs/images/installer-page.png)

Then:

1. Check the Firefox and the profile at the top right (the page picks the profile Firefox opens by default).
2. Browse by category, tick what you like and change its settings. **Review** shows what you have now beside what you will have. Press **Apply**, then restart Firefox. Firefox can stay open while you apply.
3. Change your mind any time: open **Firefox Mods** from your Start menu, Desktop or app menu (the installer offers to add it), or paste the line again.

The first time you turn on a script mod or a kit, your computer asks for permission once: their loader needs a small hook in Firefox's program folder. CSS mods only change your profile and never ask. **Options → Remove all mods** gives your files back exactly as they were. If you don't have Python, the installer downloads a private copy and changes nothing else on your system. You can read [install.ps1](install.ps1) and [install.sh](install.sh) before you run them. The [step-by-step guide](docs/getting-started/install-mods.md) covers each system, the permission prompt, Firefox updates, and how to remove everything.

**Rather do it by hand?** Each mod's README has its install steps; start with [Find your profile and enable userChrome.css](docs/getting-started/userchrome-css.md).
**Want to add something?** Read [CONTRIBUTING.md](CONTRIBUTING.md). Small tips are as welcome as big mods.

## Layout

```
mods/
  css/<mod>/        userChrome.css / userContent.css mods. No loader needed.
  js/<mod>/         uc.js scripts. Run on the shared loader (loader/).
  kits/<kit>/       multi-file profile setups with their own installer and tests
loader/             one shared loader for every kit and every uc.js script
config/             user.js snippets for desktop and Android
forks/<browser>/    things specific to Firefox forks (Floorp, …)
docs/               getting started, tips, troubleshooting, reference
tools/              the installer (tools/installer) and Incognifox (test mods with AI agents)
_template/          copy this to start a new mod
```

## Catalog

### Kits

| Kit | What it does |
|---|---|
| [Lumen](mods/kits/lumen/README.md) | A full UI rework, Islands or Prism, for horizontal or vertical tabs (left or right), with auto-hide for everything, motion, and 13 features such as Peek, Tab overview and Tab islands. Every module has its own switch. |
| [VivaldiFox](mods/kits/vivaldifox/README.md) | Vivaldi's features in Firefox: workspaces, tiling, panels, two-level tabs, sessions, notes and more. Every feature has its own switch. |
| [PiP Plus](mods/kits/pip-fix/README.md) | A new look and more controls for the Picture-in-Picture window, plus subtitles that sites draw in HTML, which stock PiP can't show. A userscript version is included. |
| [Halo DevTools](mods/kits/devtools-skins/README.md) | A DevTools redesign with presets (Halo, Glass, Ember, Daylight, Terminal), bundled fonts and a settings page |

### CSS

| Mod | What it does |
|---|---|
| [devtools-refined](mods/css/devtools-refined/README.md) | 7 DevTools colour themes (Dracula, Ayu, Synthwave, …) plus an optional animations layer, each switched in `about:config` |
| [tab-throbbers](mods/css/tab-throbbers/README.md) | Classic tab loading throbbers |
| [compact-tabs](mods/css/compact-tabs/README.md) | Shorter tabs, less padding |
| [tab-width](mods/css/tab-width/README.md) | Max tab width, or tabs that fill the bar |

### uc.js

| Mod | What it does |
|---|---|
| [page-transitions](mods/js/page-transitions/README.md) | New pages rise in; Back and Forward slide in from their side (WinUI 3 style) |
| [tab-switch-transition](mods/js/tab-switch-transition/README.md) | Switching tabs slides the page in from that tab's side; new tabs rise in (WinUI 3 style) |
| [back-forward-button](mods/js/back-forward-button/README.md) | Back and Forward arrows squeeze and bounce when pressed |
| [context-menu-slide-down](mods/js/context-menu-slide-down/README.md) | Context menus slide into place |
| [firefox-lock](mods/js/firefox-lock/README.md) | Password overlay at startup (a privacy screen) |
| [minimal-url](mods/js/minimal-url/README.md) | Address bar shows only the site's name until you click it |
| [scroll-in-browser-margins](mods/js/scroll-in-browser-margins/README.md) | Scroll the page with the pointer just outside it, e.g. over the sidebar's edge |
| [smooth-download-progress](mods/js/smooth-download-progress/README.md) | Download progress as a smoothly animated ring |
| [status-panel-under-cursor](mods/js/status-panel-under-cursor/README.md) | The hovered link's address shows next to the pointer |
| [extensions-on-extension-pages](mods/js/extensions-on-extension-pages/README.md) | Extensions also work on other extensions' pages, e.g. an audio effect on another extension's video player |
| [agent-author-sheets](mods/js/agent-author-sheets/README.md) | Load `userChrome.ag.css` / `.au.css` as agent and author sheets |

### Config, forks, docs

- [config/](config/README.md): desktop `user.js`, plus [Android pref groups](config/android/README.md)
- [forks/floorp](forks/floorp/README.md): unlock Floorp's locked Nova prefs
- [docs/](docs/README.md): every guide, tip and fix

## Compatibility

Firefox changes its UI often. Every mod README has a **Tested on** line. If a mod breaks on a new version, [open an issue](../../issues/new/choose) or send a fix.

## License

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms and credit (see each mod's README). VivaldiFox and Lumen are [MPL-2.0](mods/kits/vivaldifox/LICENSE).
