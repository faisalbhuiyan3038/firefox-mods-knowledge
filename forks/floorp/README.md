# Floorp

| File | What it does |
|---|---|
| [UnlockFloorpLockedPrefs.md](UnlockFloorpLockedPrefs.md) | Why Floorp Portable (Portapps) resets `browser.nova.enabled`, and two fixes that survive restarts |
| [patch_floorp_nova.py](patch_floorp_nova.py) | Patches `omni.ja` to unlock the Nova prefs. Edit `FLOORP_EXE`, or pass the path as an argument. `--restore` puts the backup back. Re-run after every Floorp update. |
| [panel-sidebar-hover-to-expand.css](panel-sidebar-hover-to-expand.css) | `userChrome.css`: the panel sidebar collapses to a 9px strip and expands to full width on hover |
