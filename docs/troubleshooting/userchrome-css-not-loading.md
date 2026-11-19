# userChrome.css not loading

**Symptom:** your CSS has no effect.

| Cause | Fix |
|---|---|
| Custom stylesheets are disabled | Set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true` |
| Wrong profile | Check `about:support` → Profile Folder. Many setups have more than one profile. |
| Wrong file or folder name | It must be `chrome/userChrome.css` (case matters on Linux and macOS). Watch for `userChrome.css.txt` on Windows. |
| `@import` after other rules | Move every `@import` to the top of the file |
| Firefox wasn't fully restarted | Quit from the menu so no Firefox process is left, then start it again |
| The selector changed in a newer Firefox | Re-inspect with the [Browser Toolbox](../tips/inspect-browser-ui.md) |
