# Firefox Mods installer (Python)

Stdlib-only Python (3.8+) that installs this repo's mods into a Firefox profile, and takes them out again. It runs on Windows, macOS and Linux and finds Firefox installs and profiles by itself. Most people use it through the [one-line installer](../../docs/getting-started/install-mods.md), which runs `firefox_mods.py ui`. This page is for using it directly and for working on it.

| File | What it is |
|---|---|
| `firefox_mods.py` | the installer: command line, applying and removing mods, the loader's hook |
| `locate.py` | finds Firefox installs and profiles on each system |
| `cityhash.py` | CityHash64, to find the profile Firefox opens for an install (`[Install<hash>]` in `profiles.ini`) |
| `catalog.py` | reads the repo's mods from their folders and READMEs (no manifest) |
| `webui.py`, `ui/` | the local web page (`ui` command) |
| `ui/rules.js` | what a choice brings along and what Apply would change, without page code; `ui/app.js` draws the page |
| `lint_mods.py` | checks that every mod README follows the pattern `catalog.py` reads |
| `smoke_test.py` | the page's server and API, and an apply/remove round trip on a throwaway profile |
| `test_catalog.py`, `test_webui.py`, `test_rules.mjs` | unit tests, on made-up mods, profiles and Firefox folders |
| `test-settings.mjs` | every mod setting, measured in the private test Firefox |
| `test-page.mjs` | the page in a real browser through [incognifox](../incognifox/README.md) |

## Usage

```
python firefox_mods.py ui                          browse and install mods in your web browser
python firefox_mods.py list                        the repo's mods (and their styles)
python firefox_mods.py installs                    Firefox installs and profiles found here
python firefox_mods.py status  --profile P         what this tool installed there, and which of it is outdated
python firefox_mods.py apply   --profile P --select compact-tabs,tab-throbbers:tab_throbber_green.css
python firefox_mods.py apply   --profile P --select tab-width --set uc-tab-width-max=300
python firefox_mods.py remove  --profile P [--keep-loader]
python firefox_mods.py hook install|remove --firefox F
```

| Option | Meaning |
|---|---|
| `--profile P` | The profile folder (`about:support` → Profile Folder) |
| `--firefox F` | The Firefox install: its folder, `firefox.exe`, or `Firefox.app`. Default: the install whose own profile is `P`, else the first one found |
| `--select a,b` | With `apply`: exactly these mods (plus what they require) end up installed; anything this tool installed before and isn't listed is removed. Pick a style with `id:file`, e.g. `devtools-refined:themes/theme-ayu.css` |
| `--set KEY=VALUE` | With `apply`: change a setting from the mod's README (repeatable). Leave out the leading `--` of a CSS setting's key. Settings you don't name stay as they are |
| `--keep-loader` | With `remove`: leave the loader's hook in Firefox's folder |
| `--no-browser` | With `ui`: print the page's address instead of opening it |

- **Firefox can stay open.** `apply` and `remove` work while it runs; the change shows after a restart.
- **Updating:** `apply` copies every selected mod again, so running it with the same `--select` updates them to this copy of the repo. `status` lists in `outdated` the installed mods that have other files in this copy (and `loaderOutdated` for `chrome/fmk`); the page offers those as updates.
- **Your edits:** files you changed yourself are told apart by the fingerprints in `installed.json`. They are listed in `edited`, and `apply` moves them to `chrome/firefox-mods-backup/<time>/` before it puts the originals back. Installs from before fingerprints were kept have none, so there every file that differs counts as outdated and is backed up too.
- **Admin rights:** if Firefox's folder belongs to the system (Program Files, `/usr/lib/firefox`, a root-owned `Firefox.app`), `apply` with a uc.js mod or kit stops with exit code 2 after the profile part. Run it from an Administrator terminal or with `sudo`, or run `hook install` that way. The `ui` page asks for permission by itself (UAC, the macOS password prompt or pkexec) and never runs as admin itself.

## What it changes

In the profile (only what it adds, recorded in `chrome/firefox-mods/installed.json`):

| Path | What |
|---|---|
| `chrome/firefox-mods/<id>/` | CSS mods (the folder, without README and screenshot) |
| `chrome/userChrome.css`, `chrome/userContent.css` | a block between `/* >>> firefox-mods… */` and `/* <<< firefox-mods */` at the top, with one `@import` per file. With the loader installed, each has a condition that follows the mod's switch in Settings → Misc Mods |
| `chrome/JS/<file>` | uc.js mods |
| `chrome/<folder>/` | kits (`lumen`, `vivaldifox`, `pipplus`, `halo`) |
| `chrome/fmk/` | the [shared loader](../../loader/README.md), while a uc.js mod or kit is on |
| `user.js` | a marked block turning on `toolkit.legacyUserProfileCustomizations.stylesheets` while a CSS mod is on, and holding the script mods' settings you changed |
| `chrome/firefox-mods/settings-*.css` | the CSS mods' settings you changed. For `userContent.css` they apply to Firefox's own pages only, so websites can't read them |
| `chrome/firefox-mods-backup/<time>/` | files of yours that applying would have replaced. Never removed |
| `compatibility.ini` | `InvalidateCaches=1`, so Firefox drops its startup cache at the next start |

- **Settings:** only those changed on the page (or with `--set`) are written; the others can still be changed in `about:config`. Going back to a default writes the default, because Firefox keeps the old pref in `prefs.js` otherwise. Values are checked against the README's table first: `user.js` controls the whole browser, so nothing else may get in.
- **Removal** gives the profile back byte for byte (`smoke_test.py --roundtrip` checks this).

In Firefox's program folder (only for uc.js mods and kits):

- **The loader's hook**, exactly as [`loader/install.ps1`](../../loader/install.ps1) writes it: `config.js` and `defaults/pref/config-prefs.js`. Another autoconfig's `config.js` gets it merged in between `fmk-loader` markers, with a `.fmk-backup`.
- `remove` takes it out again, unless another profile still has the loader.
- Snap and Flatpak Firefox can't take the hook: there, only CSS mods are offered.

## How mods are found

There's no manifest. `catalog.py` reads each folder under `mods/css/`, `mods/js/` and `mods/kits/`:

| From | It takes |
|---|---|
| `# Title` | the name |
| the first paragraph under the title | the description |
| `\| **Type** \|` row | for CSS: `userContent.css` in it means the userContent sheet, else userChrome |
| `\| **Zen** \| Yes \|` row | the mod is also offered for Zen Browser |
| `\| **Category** \|` row | where the page lists the mod |
| `\| **Requires** \|` / `\| **Needs** \|` row | links to `../<id>/README.md` (or `../../<kind>/<id>/README.md`) are required mods; a link after "optional", or followed by "(optional)", is optional |
| `\| **Optional** \|` row | optional mods |
| `\| **Conflicts** \|` row | mods that can't be on together (both ways) |
| `\| **Tested on** \|` row | shown in the details |
| the first image in the README, else `screenshot.*` | the mod's picture |
| `\| **Compare** \|` row | links to `before.png` and `after.png`, shown as a slider instead of the picture |
| the table under `## Options` with the columns Setting, Key, Type, Default, Meaning | the settings ([format](../../CONTRIBUTING.md#settings)) |

The one-line installers download GitHub's archive of the repo, which leaves out pictures, kit docs and tests ([.gitattributes](../../.gitattributes)):

- **Pictures** are taken from the README's links without checking the disk. `/file/` redirects a picture that isn't there to its copy on raw.githubusercontent.com, at the commit the installer recorded in `.firefox-mods-commit` (else `main`).
- **Anything a mod installs** must stay in the archive: don't add its files to `.gitattributes` (`test_catalog.py` checks).
- **Downloads are skipped** when GitHub's commit for the ref matches that file.

What gets installed:

| Kind | Files |
|---|---|
| CSS | every `.css` directly in the folder. With a `themes/` folder, its files are a choice (pick one) and the top-level files are always added. Without one, a README saying "Pick **one**" makes the top-level files the choice. The default is the first style the README names in backticks |
| uc.js | every `*.uc.js`, `*.uc.mjs` and `*.sys.mjs` directly in the folder |
| kit | every folder in `profile/chrome/` (or `chrome/`); a `userChrome.css` / `userContent.css` there holds `@import` lines added to that sheet |

Run `python tools/installer/lint_mods.py` after changing a README.

## The `ui` page

`python firefox_mods.py ui` serves a page on `127.0.0.1` at a random port. The address carries a random token that every API call must send, and requests with another `Host` are refused, so other websites can't drive it. The server stops a few seconds after the page is closed.

It keeps its state in a per-user folder (`%LOCALAPPDATA%\firefox-mods`, `~/Library/Application Support/firefox-mods` or `~/.local/share/firefox-mods`; `FIREFOX_MODS_HOME` overrides it): `config.json` holds the Firefox and profile folders you added and your choices and settings per profile. They are used only while they match what `installed.json` in the profile says is installed, so changes made on the command line aren't undone.

## Tests

```sh
python tools/installer/lint_mods.py
python tools/installer/test_catalog.py
python tools/installer/test_webui.py
node --test tools/installer/test_rules.mjs                 # Node 22+
python tools/installer/smoke_test.py                       # the page's server, isolated
python tools/installer/smoke_test.py --firefox <test copy> --roundtrip compact-tabs,minimal-url,lumen,devtools-skins
node tools/installer/test-settings.mjs [--firefox=<test copy>]
node tools/installer/test-page.mjs [--firefox=<test copy>] [--shots=<folder>]
```

- **Isolated:** all of them use throwaway profiles and `FIREFOX_MODS_ISOLATED=1` (only folders added explicitly, never this computer's own installs or profiles).
- **Use a test copy of Firefox:** the round trip and `test-settings.mjs` write the loader's hook into the Firefox folder they're given and remove it again. Give them a copy such as `mods/kits/vivaldifox/.test/fx-stable`, never your everyday Firefox.
- **CI** (`.github/workflows/test-installer.yml`) runs the lint and unit tests on Linux, the smoke test with a round trip on Windows, macOS and Linux, and the settings and browser tests on Linux.
