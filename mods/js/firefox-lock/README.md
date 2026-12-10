# Firefox Lock

A password overlay covers Firefox when it starts, until you type the password. Unlocking one window unlocks them all, and nothing is saved, so the next start locks again.

| | |
|---|---|
| **Type** | uc.js |
| **Tested on** | Firefox 161.0, Windows 11 (live: overlay covers the window, shortcuts blocked, wrong and right password) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## Install

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. **Open `firefox_lock.uc.js` and change `FF_LOCK_PASSWORD` at the top.** The default is `yourSecretPassword123`.
3. Copy the file into `<profile>/chrome/JS/`.
4. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).

## Options

Constants at the top of the file:

| Constant | Default | Meaning |
|---|---|---|
| `FF_LOCK_PASSWORD` | `yourSecretPassword123` | The password |
| `FF_MAX_FAILS` | `5` | Wrong tries before a lockout |
| `FF_LOCKOUT_MS` | `30000` | Lockout length in milliseconds |

## Known issues

- **This is a privacy screen, not security.** The password sits in plain text in the script, and anyone who can start Firefox in safe mode or with another profile gets past it.
- Windows opened after you unlock open unlocked; the lock comes back on the next start.
- F12 and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> / <kbd>J</kbd> still work while locked, on purpose, so a broken lock can be debugged.

## Changes

- **2026-12:** browser shortcuts got past the lock while the password field had focus, because keys aimed at the field were let through. <kbd>Ctrl</kbd>+<kbd>T</kbd>, for example, opened a new tab behind the overlay. Now only typing and the field's own editing shortcuts (select all, copy, paste, cut, undo, redo) work there.
