# Firefox Mods & Knowledge

Custom CSS, uc.js scripts, `user.js` configs, full profile kits, plus the tips and fixes you only learn by breaking Firefox. Everything is in one place, and each mod lives in its own folder with its own install steps.

**New here?** Start with [Find your profile and enable userChrome.css](docs/getting-started/userchrome-css.md).
**Want to add something?** Read [CONTRIBUTING.md](CONTRIBUTING.md). Small tips are as welcome as big mods.

## Layout

```
mods/
  css/<mod>/        userChrome.css / userContent.css mods. No loader needed.
  js/<mod>/         uc.js scripts. Need a uc.js runtime (loader/ + fx-autoconfig).
  kits/<kit>/       multi-file profile setups with their own installer and tests
loader/             one shared autoconfig loader for every kit and for fx-autoconfig
config/             user.js snippets for desktop and Android
forks/<browser>/    things specific to Firefox forks (Floorp, …)
docs/               getting started, tips, troubleshooting, reference
tools/              shared tooling (Incognifox: test mods with AI agents)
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
| [devtools-refined](mods/css/devtools-refined/README.md) | DevTools theme with animations, plus 7 color themes (Dracula, Ayu, Synthwave, …) |
| [tab-throbbers](mods/css/tab-throbbers/README.md) | Classic tab loading throbbers |
| [compact-tabs](mods/css/compact-tabs/README.md) | Shorter tabs, less padding |
| [tab-width](mods/css/tab-width/README.md) | Max tab width, or tabs that fill the bar |

### uc.js

| Mod | What it does |
|---|---|
| [back-forward-button](mods/js/back-forward-button/README.md) | Animated back/forward icons |
| [context-menu-slide-down](mods/js/context-menu-slide-down/README.md) | Context menus slide down into place |
| [firefox-page-transitions](mods/js/firefox-page-transitions/README.md) | WinUI 3 page transitions that follow navigation direction |
| [firefox-connected-page-transitions](mods/js/firefox-connected-page-transitions/README.md) | WinUI 3 connected page transitions |
| [firefox-lock](mods/js/firefox-lock/README.md) | Password overlay on every new window |
| [minimal-url](mods/js/minimal-url/README.md) | Address bar shows only the domain |
| [scroll-in-browser-margins](mods/js/scroll-in-browser-margins/README.md) | Scroll the page from the browser margins |
| [smooth-download-progress](mods/js/smooth-download-progress/README.md) | Smoothly animated download progress |
| [status-panel-under-cursor](mods/js/status-panel-under-cursor/README.md) | Link status panel follows the cursor |
| [winui-settings](mods/js/winui-settings/README.md) | Toolbar button for WinUI theme settings |
| [agent-author-sheets](mods/js/agent-author-sheets/README.md) | Load `userChrome.ag.css` / `.au.css` as agent and author sheets |

### Config, forks, docs

- [config/](config/README.md): desktop `user.js`, plus [Android pref groups](config/android/README.md)
- [forks/floorp](forks/floorp/README.md): unlock Floorp's locked Nova prefs
- [docs/](docs/README.md): every guide, tip and fix

## Compatibility

Firefox changes its UI often. Every mod README has a **Tested on** line. If a mod breaks on a new version, [open an issue](../../issues/new/choose) or send a fix.

## License

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms and credit (see each mod's README). VivaldiFox is [MPL-2.0](mods/kits/vivaldifox/LICENSE).
