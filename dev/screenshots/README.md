# Mod screenshots

Takes the mods' pictures (`screenshot.png` in each mod folder, and `before.png` / `after.png` for the installer page's slider) and the installer page pictures in `docs/images/`. Each mod is shown in the private test Firefox with a fresh, throwaway profile, on local pages served by the script, and the picture is 1280×720 (16:9).

## Run

```
node dev/screenshots/capture.mjs                               # every mod that has a scene
node dev/screenshots/capture.mjs tab-width,minimal-url         # just these
node dev/screenshots/capture.mjs tab-width --install           # also copy to mods/css/tab-width/screenshot.png
node dev/screenshots/installer.mjs                             # docs/images/installer-*.png
```

Needs Node 22+, Python (the mod list comes from the installer's own catalog) and the private Firefox copy (`node mods/kits/vivaldifox/test/fx.mjs setup stable` once; `FX_DIR` points elsewhere). The browser never shows on your screen: hidden on a Windows desktop, headless over SSH (see [tools/incognifox/AGENTS.md](../../tools/incognifox/AGENTS.md)). `installer.mjs` shows the page in incognifox and swaps the profile's name for a typical one.

Pictures land in `dev/screenshots/out/` (git-ignored). **Look at every one before `--install`**: a scene can go wrong quietly and still produce a picture. Then add `![Name](screenshot.png)` under the README's facts table.

## How a scene is built

Mods are injected live: CSS as a user sheet (what `userChrome.css` is), uc.js through `loadSubScript` like the loader. Kits only start through the loader at launch, so a kit scene installs them first with the installer (`start: { install, prefs }`, see `lumen`).

| Kind | For | Example |
|---|---|---|
| a plain shot | mods with something to show | `firefox-lock`, `lumen` |
| compare | a thin strip of the window, stock above, with the mod below, both enlarged (re-rendered at that size, so they stay sharp). With two pictures of the same size it also saves them as `<id>-before.png` and `<id>-after.png`; the slider needs a **Compare** row in the README. `status-panel-under-cursor` has none on purpose: without the drawn pointer the pair says little | `compact-tabs`, `minimal-url`, `tab-throbbers` |
| film | animations: three frames of one transition | `page-transitions`, `tab-switch-transition`, `back-forward-button` |

No scene, so the mod has no picture: `agent-author-sheets` and `scroll-in-browser-margins` (nothing visible in a still), `context-menu-slide-down` (a native menu, which snapshots don't include). VivaldiFox and Halo DevTools have their own pictures in their `docs/`. PiP Plus's picture is a crop of a real PiP window taken on a desktop: the PiP window needs a real video, and the headless test video decodes garbled. Crop such pictures to the mod itself, with no address bar, toolbar or site around it.

## Rules

- **No personal data.** Local pages only, except Minimal URL, which needs a real https address (MDN). Never real browsing captures: no tabs, accounts, notifications or location-based content of yours.
- Marionette shows a striped "remote control" address bar; the script hides it, since pages and users never see it.
- Some mods wait for `DOMContentLoaded` (the loader runs them then). Injected later, they need that event replayed (`status-panel-under-cursor`).
