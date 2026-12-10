# Smooth Download Progress

The downloads button's progress becomes a ring that glides to each new value instead of jumping.

| | |
|---|---|
| **Type** | uc.js |
| **Tested on** | Firefox 161.0, Windows 11 (live: ring fills to 60%, empties when the download ends) |
| **Author** | [Lockframe](https://github.com/Lockframe) |

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `smoothDownloadProgress.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

- **Colours:** the ring uses `--accentAuto` or `--progressRing` if your theme defines them, else Firefox's attention colour. `--progressRing-bg` sets the empty part of the ring.
- **Shape:** `RING_WIDTH`, `INNER_RADIUS`, `CANVAS_SCALE` and `POSITION_OFFSET_X` / `_Y` at the top of the file.

## Changes

- **2026-12:**
  - It no longer works while nothing downloads. Two timers ran all the time: one read the progress every 100 ms, and one checked colours every 250 ms, adding and removing an element each time. Both are gone; the ring now reacts to Firefox's own progress changes and to theme switches.
  - A theme without any accent colour threw an error instead of using the red fallback.
  - A new value arriving mid-animation made the ring jump back first. It now continues from what it shows.
