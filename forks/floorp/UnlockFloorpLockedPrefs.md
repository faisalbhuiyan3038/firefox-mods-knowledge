# Unlock Floorp's locked Nova prefs

**Symptom:** in Floorp Portable, `browser.nova.enabled` goes back to `false` on every start.

**Cause:** Floorp locks the Nova prefs at startup, and the Portapps launcher (`floorp-portable.exe`) regenerates `app/portapps.cfg` and `app/defaults/pref/autoconfig.js` from its template on every launch, so edits to those files don't last.

Portapps leaves every other file alone, so either fix below survives restarts.

| Fix | Effort | Result |
|---|---|---|
| [1. Extra pref file](#fix-1-extra-pref-file) | No unpacking | Nova stays on, locked |
| [2. Patch `omni.ja`](#fix-2-patch-omnija) | Edit an archive (or run [patch_floorp_nova.py](patch_floorp_nova.py)) | Lock removed; toggle the pref freely |

## Fix 1: extra pref file

Firefox loads every `.js` file in `app/defaults/pref/` alphabetically, and Portapps only rewrites `autoconfig.js`. A file that loads last and locks the prefs to `true` wins over Floorp's own lock.

1. Close Floorp.
2. In `app/defaults/pref/`, create `zzz-nova.js` (`zzz` makes it load last) with:

   ```javascript
   // Force Nova UI enabled
   lockPref("browser.nova.enabled", true);
   lockPref("browser.newtabpage.activity-stream.nova.enabled", true);
   ```

3. Start Floorp with `floorp-portable.exe`. Both prefs show `true` in `about:config`.

## Fix 2: patch `omni.ja`

Portapps never touches `app/omni.ja`. Removing the lock there lets you set `browser.nova.enabled` in `about:config` or `user.js`. Floorp updates replace `omni.ja`, so redo this after each update.

1. Close Floorp.
2. Open `<Floorp folder>\app\omni.ja` in 7-Zip or WinRAR (it's a `.zip` archive).
3. Open `chrome/noraneko/nora-resource/modules/NoranekoStartup.sys.mjs` and comment out lines 31–34:

   ```javascript
   // for (const pref of ["browser.nova.enabled", "browser.newtabpage.activity-stream.nova.enabled"]) {
   // 	Services.prefs.getDefaultBranch("").setBoolPref(pref, false);
   // 	Services.prefs.lockPref(pref);
   // }
   ```

4. Save the file back into `omni.ja`, then start Floorp.
