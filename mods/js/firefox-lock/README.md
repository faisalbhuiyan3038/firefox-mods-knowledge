# Firefox Lock

A password overlay covers Firefox when it starts, until you type your password (you choose it on the first start). Unlocking one window unlocks them all, and the unlock isn't remembered, so the next start locks again.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Tools |
| **Zen** | Yes |
| **Tested on** | Firefox 161.0, Windows 11 (live: overlay covers the window, shortcuts blocked, wrong and right password). Settings: Firefox 162.0, Windows 11 (measured live) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Firefox Lock](screenshot.png)

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `firefox_lock.uc.js` into `<profile>/chrome/JS/`.
3. Restart Firefox. If it doesn't load, clear the startup cache (`about:support` → **Clear startup cache**).
4. On that first start, choose your password (typed twice). From then on Firefox asks for it at every start.

**Forgot it, or want a new one?** Start Firefox in [troubleshoot mode](https://support.mozilla.org/kb/diagnose-firefox-issues-using-troubleshoot-mode) (no mods run there), reset `uc.firefox-lock.password-hash` in `about:config`, and restart normally: you'll be asked to choose a password again.

## Options

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Wrong tries | `uc.firefox-lock.max-tries` | number 1 to 50 | `5` | Wrong passwords allowed before a lockout |
| Lockout | `uc.firefox-lock.lockout-seconds` | number 1 to 3600 s | `30` | How long the lockout lasts |

The [installer page](../../../docs/getting-started/install-mods.md#change-a-mods-settings) shows these as fields. By hand, create the pref in `about:config` (Number) and restart Firefox.

The password isn't on that page:

| Where | Default | Meaning |
|---|---|---|
| `uc.firefox-lock.password-hash` (about:config) | set on first start | Your password as a salted SHA-256 hash. Reset it to choose a new password |
| `FF_LOCK_PASSWORD` (top of the file) | empty | A fixed password instead of the one chosen on first start |

## Known issues

- **This is a privacy screen, not security.** Anyone who can start Firefox in troubleshoot mode or with another profile gets past it.
- Windows opened after you unlock open unlocked; the lock comes back on the next start.
- F12 and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> / <kbd>J</kbd> still work while locked, on purpose, so a broken lock can be debugged.

## Changes

- **2026-12-29:** works in Zen Browser, and names the browser it runs in.
- **2026-12:** the number of tries and the lockout length are settings. Before, you had to edit the file, and the next update overwrote it.
- **2026-12:** the lock icon above the title never showed: the card's SVG had no namespace, so Firefox's XHTML window treated it as an unknown HTML element.
- **2026-12:** no more editing the file: the first start asks you to choose a password, and only a salted hash of it is stored (`uc.firefox-lock.password-hash`). Before, the password sat in plain text in the script, and the shipped default `yourSecretPassword123` locked anyone out who installed it without editing.
- **2026-12:** browser shortcuts got past the lock while the password field had focus, because keys aimed at the field were let through. <kbd>Ctrl</kbd>+<kbd>T</kbd>, for example, opened a new tab behind the overlay. Now only typing and the field's own editing shortcuts (select all, copy, paste, cut, undo, redo) work there.
