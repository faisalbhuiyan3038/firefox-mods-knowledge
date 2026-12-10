# DevTools Refined

A colour theme for Firefox DevTools (Ayu, Cyberpunk 2077, Dracula, LWS, One Monokai, One Dark Pro or Synthwave) plus an optional layer of animations: sliding tab accents, console messages that slide in, ripples and softer corners. Each part has its own `about:config` switch.

| | |
|---|---|
| **Type** | CSS (`userContent.css`) |
| **Tested on** | Firefox 161.0, Windows 11 (live: the toolbox gets the theme, ordinary web pages are left alone) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Conflicts** | [Halo DevTools](../../kits/devtools-skins/README.md): both restyle the same DevTools parts |

Want a bigger DevTools overhaul with a settings page? See the Halo DevTools kit.

## Install

1. In `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
2. Copy this folder into `<profile>/chrome/`, so you have `<profile>/chrome/devtools-refined/` (find the profile via `about:support` → **Profile Folder**).
3. Copy the `@import` lines from this folder's `userContent.css` to the **top** of `<profile>/chrome/userContent.css` (create the file if there is none).
4. In `about:config`, create the switches you want as **Boolean** prefs set to `true`: **one** colour theme, and the animations layer if you like it (see below).
5. Restart Firefox and open DevTools (F12).

[`config/desktop/user.js`](../../../config/desktop/user.js) lists every switch, set to `false`, if you prefer to manage them in a `user.js`.

## Options

| Pref (Boolean) | Turns on |
|---|---|
| `uc.devtools.theme.ayu.enabled` | Ayu |
| `uc.devtools.theme.cyberpunk2077.enabled` | Cyberpunk 2077 |
| `uc.devtools.theme.dracula.enabled` | Dracula (dark and light) |
| `uc.devtools.theme.lws.enabled` | LWS |
| `uc.devtools.theme.one-monokai.enabled` | One Monokai |
| `uc.devtools.theme.onedark-pro.enabled` | One Dark Pro |
| `uc.devtools.theme.synthwave.enabled` | Synthwave |
| `uc.devtools.theme.one-monokai-lightweight.enabled` | One Monokai, colours only (no layout changes) |
| `uc.devtools.theme.onedark-pro-lightweight.enabled` | One Dark Pro, colours only (no layout changes) |
| `uc.devtools.custom-animations.enabled` | The animations and shape layer (`devtools-refined.css`). It has no colours of its own, so pair it with a theme |

Fine-tuning goes in CSS variables at the top of `devtools-refined.css`: `--theme-monospace-font-family`, `--theme-duration-fast` / `--theme-duration-normal`, `--theme-space-xs` / `--theme-space-sm` and `--theme-radius-sm` / `--theme-radius-md`. Each theme file starts with its palette, so an accent colour is changed there. The colour variables DevTools itself reads are listed in [docs/reference/devtools-variables.md](../../../docs/reference/devtools-variables.md).

With reduced motion on, the animations are cut to almost nothing.

## Known issues

- Turn on one colour theme at a time. Two themes fight over the same variables, and the last one loaded wins.
- The CSS is written against DevTools' current class names. A DevTools redesign in a future Firefox can leave some parts unstyled until the files are updated.

## Changes

- **2026-12:** the stylesheets weren't limited to DevTools. Loaded from `userContent.css`, they applied to **every web page**: sites lost their keyboard focus outline (`*:focus-visible` used a DevTools-only colour) and got thin scrollbars. Every file is now scoped to DevTools documents.
- **2026-12:** `userContent.css` imported `./devtools/themes/…`, a folder that doesn't exist when you follow the install steps, so nothing loaded. It now imports from `./devtools-refined/`. The `cyberpunk2077` and `lws` switches were also missing from `config/desktop/user.js`.
- **2026-12:** removed `preferences.json`. It described settings (`theme.firefox_devtools.*`) that nothing reads.
