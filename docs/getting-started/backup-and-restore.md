# Back up and restore

- **Before modding:** copy the whole profile folder (`about:support` → Profile Folder) while Firefox is closed.
- **What a mod setup is made of:** `<profile>/chrome/`, `<profile>/user.js`, and for JS mods `config.js` + `defaults/pref/*.js` in the Firefox install folder.
- **Firefox updates** keep the profile, but a big update can replace files in the install folder. If JS mods stop loading after an update, check that `config.js` is still there.
- **A mod broke the browser?** Start in safe mode (hold <kbd>Shift</kbd> while launching). Neither the loader nor userChrome.css load there, so you can undo the change.
