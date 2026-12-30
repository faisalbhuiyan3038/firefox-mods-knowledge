# Mod screenshots

Takes the mods' pictures (`screenshot.png` of Lumen and Misc Mods, and `mods/kits/misc-mods/docs/<mod>.png` for its mods) and the installer page pictures in `docs/images/`. Each mod is shown in the private test Firefox with a fresh, throwaway profile, on local pages served by the script, and the picture is 1280×720 (16:9).

## Run

```
node dev/screenshots/capture.mjs                               # every mod that has a scene
node dev/screenshots/capture.mjs tab-width,minimal-url         # just these
node dev/screenshots/capture.mjs tab-width --install           # also copy to mods/kits/misc-mods/docs/tab-width.png
node dev/screenshots/installer.mjs                             # docs/images/installer-*.png
```

Needs Node 22+, Python (the installer puts the kits into the throwaway profile) and the private Firefox copy (`node mods/kits/vivaldifox/test/fx.mjs setup stable` once; `FX_DIR` points elsewhere). The browser never shows on your screen: hidden on a Windows desktop, headless over SSH (see [tools/incognifox/AGENTS.md](../../tools/incognifox/AGENTS.md)). `installer.mjs` shows the page in incognifox and swaps the profile's name for a typical one.

Pictures land in `dev/screenshots/out/` (git-ignored). **Look at every one before `--install`**: a scene can go wrong quietly and still produce a picture. Then add `![Name](screenshot.png)` under the README's facts table.

## How a scene is built

Kits only start through the loader at launch, so the script installs one first with the installer: Misc Mods, unless the scene says otherwise (`start: { install, prefs }`, see `lumen`). A scene then switches its mod on with `await mod(id, options)`.

| Kind | For | Example |
|---|---|---|
| a plain shot | mods with something to show | `firefox-lock`, `lumen` |
| compare | a thin strip of the window, stock above, with the mod below, both enlarged (re-rendered at that size, so they stay sharp). | `compact-tabs`, `minimal-url`, `tab-throbbers` |
| film | animations: three frames of one transition | `page-transitions`, `tab-switch-transition`, `back-forward-button` |

No scene, so the mod has no picture: `agent-author-sheets` and `scroll-in-browser-margins` (nothing visible in a still), `context-menu-slide-down` (a native menu, which snapshots don't include). `zen-extension-row`'s picture was taken in Zen by hand. VivaldiFox and Halo DevTools have their own pictures in their `docs/`. PiP Plus's picture is a crop of a real PiP window taken on a desktop: the PiP window needs a real video, and the headless test video decodes garbled. Crop such pictures to the mod itself, with no address bar, toolbar or site around it.

## Rules

- **No personal data.** Local pages only, except Minimal URL, which needs a real https address (MDN). Never real browsing captures: no tabs, accounts, notifications or location-based content of yours.
- Marionette shows a striped "remote control" address bar; the script hides it, since pages and users never see it.
