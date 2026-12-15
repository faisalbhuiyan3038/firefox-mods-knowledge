# Smooth Download Progress

The downloads button's progress becomes a ring that glides to each new value instead of jumping.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Bars and panels |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Firefox 161.0, Windows 11 (live: ring fills to 60%, empties when the download ends). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [Lockframe](https://github.com/Lockframe) |

![Smooth Download Progress](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `smoothDownloadProgress.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Ring radius | `uc.smooth-download-progress.ring-radius` | number 1 to 20 | `12` | Size of the ring, in fortieths of the button's progress box |
| Ring width | `uc.smooth-download-progress.ring-width` | number 1 to 20 | `6` | Thickness of the ring, in the same unit |
| Hole | `uc.smooth-download-progress.inner-radius` | number 0 to 20 | `2` | Size of the hole in the middle, in the same unit |
| Scale | `uc.smooth-download-progress.scale` | number 25 to 200 % | `100` | Size of the whole drawing. Above 100 its edges can get cut off |
| Move sideways | `uc.smooth-download-progress.offset-x` | number -20 to 20 px | `0` | Negative moves it left |
| Move up or down | `uc.smooth-download-progress.offset-y` | number -20 to 20 px | `0` | Negative moves it up |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields. By hand, create the pref in `about:config` (Number) and restart Firefox.

**Colours:** the ring uses `--accentAuto` or `--progressRing` if your theme defines them, else Firefox's attention colour. `--progressRing-bg` sets the empty part of the ring.

## Changes

- **2026-12:** the hole in the middle never showed, because it was cut out with a transparent colour. It matters when the ring is thick enough to reach the middle.
- **2026-12:** the ring's shape and position are settings. Before, you had to edit the file, and the next update overwrote it.
- **2026-12:**
  - The ring was cut off: Firefox draws its outline in a 20 px box that clips its contents, and the ring was 28 px wide (scaled by 1.4), so only fragments of its corners showed and the progress couldn't be seen. It now fills that box and sits inside Firefox's outline.
  - It no longer works while nothing downloads. Two timers ran all the time: one read the progress every 100 ms, and one checked colours every 250 ms, adding and removing an element each time. Both are gone; the ring now reacts to Firefox's own progress changes and to theme switches.
  - A theme without any accent colour threw an error instead of using the red fallback.
  - A new value arriving mid-animation made the ring jump back first. It now continues from what it shows.
