# PiP Plus

A userChrome.css + chrome JS mod for Firefox's Picture-in-Picture window. It gives the window a new look and more controls, and it brings subtitles that sites draw in HTML (goplay.su, JW Player, Playerjs, Kodik, custom players) into PiP. Stock Firefox can't show those.

| | |
|---|---|
| **Type** | kit (CSS + privileged JS, on the [shared loader](../../../loader/README.md)); a userscript version of the subtitle fix is included |
| **Category** | Kits |
| **Zen** | Yes |
| **Tested on** | Firefox 161.0, Windows 11 (49 of 51 automated checks headless, see [Testing](#testing)); Firefox 160 and Nightly 162 (51/51); goplay.su by hand on Firefox 160 |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![PiP Plus: a site's own subtitles, which stock PiP can't show, in the Picture-in-Picture window](screenshot.png)

It loads through the repo's [shared loader](../../../loader/README.md), the same one VivaldiFox, Lumen and Halo use, merged next to any other loader in `config.js`. fx-autoconfig is not needed.

## What you get

| | |
|---|---|
| **Look** | Quiet layout: play and skip on the picture, a thin timeline on the bottom edge and one row of buttons next to Close. **More** (`…`) opens every button; you choose which ones stay visible, and a changed speed or a running loop always shows. The frosted control bar is still there as the Classic layout, with a compact mode |
| **Theme match** | The accent follows Zen's workspace color or Firefox's theme while PiP is open, lightened if it would be hard to read. Pick a color to override it |
| **Timeline** | Full-width scrubber with hover time, buffered range and loop region; click the time to switch between elapsed and remaining; LIVE badge with jump-to-live |
| **Speed** | 0.25–3× panel with presets and slider; `[` `]` step, `\` resets |
| **Skipping** | Configurable step (5/10/15/30 s) for the seek buttons and ←/→; double-click the left or right third of the window to skip; mouse wheel = volume, Shift+wheel = seek |
| **A-B loop** | `L` sets A, then B, then clears; the region shows on the timeline |
| **Snapshot** | `S` copies the current frame to the clipboard and saves a PNG to Downloads (unavailable on DRM video) |
| **Window** | Snap to corners (buttons or Ctrl+Arrows), size presets S/M/L/XL |
| **Video** | Fit / Fill (crop) / Stretch, zoom up to 200% |
| **Subtitles** | Page subtitles in PiP; size, background, raise, font, color; sync offset when the subtitle file can be read; `C` toggles; Shift+↑/↓ raises |
| **Settings** | Gear button in the PiP window, or **PiP Plus** in the sidebar of Firefox's Settings; everything also lives under `pipplus.*` in about:config |

## How the subtitle fix works

Firefox PiP only shows WebVTT tracks in "showing" mode, plus captions on a few sites Mozilla wrote wrappers for. Most streaming sites draw captions as HTML over the video, so PiP never sees them.

PiP Plus loads a frame script into the PiP window's own `<browser>`:

- That browser always runs in the same process as the original video, so the script reaches the video through Firefox's built-in `PictureInPicture` actor. (Firefox 159+ refuses runtime JSWindowActors in web content processes, hence the frame script.)
- The script runs `content/subtitle-core.js` in a content-script-style sandbox and feeds each line to PiP's own caption renderer.

The core finds the subtitle text in one of three ways:

1. **track:** a `<track>` the player keeps in "hidden" mode and renders itself (Video.js, Plyr, Shaka…).
2. **dom:** the element the player draws captions into. It is found either by a known selector (JW Player's `.jw-captions` on goplay.su) or by watching which element near the video keeps changing its text while the video plays. The second method covers Playerjs's unnamed `<pjsdiv>`s. It works in cross-site player iframes too.
3. **file:** `.vtt`, `.srt` or `.ass` files the page downloaded, seen through the Resource Timing API, parsed and timed against `currentTime`. This is used when captions are drawn on a canvas, or when you set a sync offset.

If Firefox already shows a real WebVTT track, or a site wrapper supplies captions, PiP Plus steps aside.

**Tested on goplay.su** in Firefox 160, in a normal browser. Cloudflare blocks automated browsers, so the test couldn't run under automation. The bridge locked onto `.jw-captions` about 4 s after PiP opened and stayed in sync.

## Install (Windows)

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you, on Windows, macOS and Linux: switch the kit on and press **Apply**. By hand:

Close Firefox, then run from an **Administrator** PowerShell. The hook goes into the Firefox install folder.

```powershell
.\install\install.ps1 -ListProfiles
.\install\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\<your profile>"
# Other channels: once per install folder
.\install\install.ps1 -FirefoxDir "C:\Program Files\Firefox Nightly" -ProfileDir <path>
```

- The hook is the repo's shared [`loader/`](../../../loader/README.md), which also serves VivaldiFox, Lumen and Halo. If a `config.js` already exists (fx-autoconfig, Sine…), the shared block is appended between `// >>> fmk-loader-begin` / `// <<< fmk-loader-end` markers. A `config.js.fmk-backup` copy is kept, and the file is written as UTF-8 without a BOM (Firefox needs it to start with `//`). An old `pipplus-begin` block from earlier versions is removed.
- Without `-FirefoxDir`, the script installs the hook into the browser that last used the profile (Firefox or Zen). The hook goes in first, so without Administrator rights the script stops before it changes the player.
- **Buttons missing, for example only in Zen?** Then only the CSS restyle is running. The hook is per browser: run the installer again for that browser's profile, and restart it.
- `-Uninstall` removes the mod and the userChrome.css section. The shared loader stays, because other kits may use it; it does nothing without `<profile>/chrome/pipplus`.
- `-CssOnly` installs only the userChrome.css restyle, with no privileged JS and no new features. Set `toolkit.legacyUserProfileCustomizations.stylesheets = true`. The CSS also stays installed in full mode as a fallback, and switches itself off while the JS is running.

### Without the loader: userscript

`userscript/pipplus-subtitles.user.js` (Violentmonkey or Tampermonkey) runs the same subtitle core. It writes each line into a real "PiP Plus" text track, which Firefox PiP shows natively, and hides that track on the page with `::cue`. Rebuild it with `node tools/build-userscript.mjs`.

## Prefs (`about:config`)

| Pref | Default | |
|---|---|---|
| `pipplus.enabled` | true | Master switch (live; restores the stock player) |
| `pipplus.layout` | `quiet` | `quiet`, or `bar` for the Classic control bar |
| `pipplus.pin.cc` / `.speed` | true / true | Keep Subtitles / Speed visible in the quiet layout |
| `pipplus.pin.loop` / `.snapshot` / `.volume` / `.fullscreen` / `.unpip` | false | The same for the other buttons |
| `pipplus.accent` | empty | Accent color; empty follows the browser's theme |
| `pipplus.compact` / `pipplus.title` | false / true | Smaller buttons / show page title |
| `pipplus.skip` | 10 | Seek step in seconds |
| `pipplus.wheel` / `pipplus.dblseek` | true / true | Wheel volume/seek; double-click sides to skip |
| `pipplus.speed` / `pipplus.loop` / `pipplus.snapshot` | true | Show those buttons |
| `pipplus.fit` / `pipplus.zoom` | `contain` / 100 | `contain`, `cover`, `fill`; zoom % |
| `pipplus.subs.bridge` | true | Bring page subtitles into PiP |
| `pipplus.subs.size` / `.bg` / `.lift` | 100 / 65 / 0 | Size %, background opacity %, extra height (vh) |
| `pipplus.subs.offset` | 0 | Sync offset in ms (file mode) |
| `pipplus.subs.font` / `.color` | `system-ui` / `#ffffff` | Subtitle font and color |
| `pipplus.debug` | false | Write reports + screenshots to `<profile>/pipplus-debug/` |

PiP Plus also turns on Firefox's own optional PiP controls on the default branch while enabled: scrubber, seek, audio slider, fullscreen, keyboard and text tracks. Explicit user values still win.

## Debugging a site

Set `pipplus.debug = true`, or use **Save debug report** in the PiP settings. Each report records:
- the player frame's URL
- which subtitle source was chosen
- the caption element's HTML and the other candidates
- any subtitle files seen
- the recent lines, a bridge log, and a PNG of the PiP window

## Layout

```
install/            install.ps1 (installs the repo's shared ../../../loader/)
fallback/           userChrome.css (CSS-only restyle)
profile/chrome/pipplus/
  boot.sys.mjs      prefs, native PiP prefs, attaches to every player.xhtml
  core/             prefs.sys.mjs, pane.sys.mjs (the pane in Firefox Settings); the undo-stack Scope comes from the shared loader
  player/           controller.sys.mjs, settings.sys.mjs, theme.sys.mjs, pip.css, expose.js
  content/          player-frame.js (frame script), subtitle-core.js (shared)
  icons/
userscript/         glue.js + built pipplus-subtitles.user.js
test/               Marionette harness, fixtures, run.mjs
```

## Testing

```
node test/serve.mjs              # fixture server on :8811
node test/run.mjs stable         # needs .test/fx-stable (a private Firefox copy)
node test/run.mjs nightly
node test/run.mjs zen            # needs .test/fx-zen (a private copy of the Zen Browser folder)
```

The suite opens PiP on four fixture pages and checks that the subtitle line reaches PiP from each source:
- Playerjs-style DOM captions
- a hidden track
- an SRT drawn on a canvas
- a cross-site iframe player

It then runs 38 feature checks: seeking, skip step, speed, A-B loop, wheel volume, settings, live prefs, snapshot, corner snap, and disable/re-enable without leftovers. Another 22 cover the quiet layout at three window sizes, pins, Theme Match and the Classic layout.

Current result: **51/51 on Firefox 160 (Release) and 51/51 on Firefox 162 (Nightly).**

Latest run: **49/51 on Firefox 161.0, headless** (`MOZ_HEADLESS=1`).

- The subtitle reached PiP on all four pages, and all 38 feature checks passed.
- The two misses are on the Playerjs and cross-site iframe pages: the subtitle was timed from the downloaded `.vtt` file (`file` source) instead of read from the caption element (`dom`).
- PiP Plus falls back to the file when it hasn't found a caption element after 4 s of playback, so this looks like headless timing. It hasn't been confirmed in a desktop session yet.

Note: on Windows, Hyper-V often reserves TCP 2753–2852, so the harness uses Marionette port 7830.

**Firefox 162: no complete result, because Firefox itself crashes.** The harness reports it as `read ECONNRESET`. On 162.0 the 38 feature checks passed on the Playerjs page, but the full run doesn't finish. Checked on 2026-12-23, headless on Windows 11:

- It isn't PiP Plus: opening stock PiP on the same fixture pages, without the mod, crashes 162.0, 162.0.1, 162.0.2 and Nightly 164.0a1 (build 20261222095517), usually within a minute. Firefox 161.0 survived the same test.
- It needs a PiP window. Without one, 162.0 ran for a minute both idle and playing the fixture videos.
- The crash dumps show corrupted memory in Firefox's main process, so the crash point varies.
- The regression landed between the 2026-11-10 (evening) and 2026-11-16 (morning) Nightlies. The exact change, a workaround and a matching Mozilla bug haven't been found.

Until Mozilla fixes it, run the full suite on Firefox 161.

## Changes

- **2026-12-30:** new quiet layout (the control bar stays as Classic) and an accent that follows the browser's theme. Skip and fullscreen icons are now the same in Firefox and Zen. The install script finds the right browser from the profile and installs the loader first. The CSS-only restyle no longer runs off the window's edge.
- **2026-12-29:** works in Zen Browser, whose extra minimize button now sits in line with the others.
- **2026-12-23:** PiP Plus has a pane in Firefox Settings with the same options as the panel in the PiP window.

## Roadmap (from the design concepts)

Ideas from five scenario concepts that are not built yet:
- Cinema: ambient glow sampled from the frame; a next-episode card.
- Study: chapter ticks on the timeline; `N` to save a timestamped note.
- Live: a "seconds behind live" readout; 1.1× catch-up mode.
- Focus: ghost opacity with click-through while idle.
- Audio: auto-collapse into an audio bar; waveform scrubber; media-session next/previous; sleep timer.

## Known limits

- DRM video (Netflix-style EME) can't be snapshotted, and its frames can't be read.
- Subtitles drawn on a `<canvas>` work only when the subtitle file is downloadable (file mode).
- goplay.su's `subs.vtt` endpoint doesn't return plain WebVTT, so the sync offset has nothing to act on there. Its DOM captions work.
- This kit's own install script is for Windows only. On macOS and Linux, use the [installer](../../../docs/getting-started/install-mods.md).
