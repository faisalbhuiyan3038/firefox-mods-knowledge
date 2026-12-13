# Firefox Mods installer (Python)

Stdlib-only Python (3.8+) that installs this repo's mods into a Firefox profile, and takes them out again. It runs on Windows, macOS and Linux and finds Firefox installs and profiles by itself. Most people use it through the [one-line installer](../../docs/getting-started/install-mods.md), which runs `firefox_mods.py ui`. This page is for using it directly and for working on it.

| File | What it is |
|---|---|
| `firefox_mods.py` | the installer: command line, applying and removing mods, the loader's hook |
| `locate.py` | finds Firefox installs and profiles on each system |
| `cityhash.py` | CityHash64, to find the profile Firefox opens for an install (`[Install<hash>]` in `profiles.ini`) |
| `catalog.py` | reads the repo's mods from their folders and READMEs (no manifest) |
| `webui.py`, `ui/` | the local web page (`ui` command) |
| `lint_mods.py` | checks that every mod README follows the pattern `catalog.py` reads |
| `smoke_test.py` | the page's server and API, and an apply/remove round trip on a throwaway profile |
| `test-page.mjs` | the page in a real browser through [incognifox](../incognifox/README.md) |

## Usage

```
python firefox_mods.py ui                          browse and install mods in your web browser
python firefox_mods.py list                        the repo's mods (and their styles)
python firefox_mods.py installs                    Firefox installs and profiles found here
python firefox_mods.py status  --profile P         what this tool installed there, and which of it is outdated
python firefox_mods.py apply   --profile P --select compact-tabs,tab-throbbers:tab_throbber_green.css
python firefox_mods.py remove  --profile P [--keep-loader]
python firefox_mods.py hook install|remove --firefox F
```

| Option | Meaning |
|---|---|
| `--profile P` | The profile folder (`about:support` → Profile Folder) |
| `--firefox F` | The Firefox install: its folder, `firefox.exe`, or `Firefox.app`. Default: the install whose own profile is `P`, else the first one found |
| `--select a,b` | With `apply`: exactly these mods (plus what they require) end up installed; anything this tool installed before and isn't listed is removed. Pick a style with `id:file`, e.g. `devtools-refined:themes/theme-ayu.css` |
| `--keep-loader` | With `remove`: leave the loader's hook in Firefox's folder |
| `--no-browser` | With `ui`: print the page's address instead of opening it |

`apply` and `remove` work while Firefox is open; the change shows after a restart.

`apply` copies every selected mod again, so running it with the same `--select` updates them to this copy of the repo. `status` lists in `outdated` the installed mods whose files differ from it (and `loaderOutdated` for `chrome/fmk`); the page offers those as updates.

If Firefox's folder belongs to the system (Program Files, `/usr/lib/firefox`, a root-owned `Firefox.app`), `apply` with a uc.js mod or kit stops with exit code 2 after the profile part: run it from an Administrator terminal or with `sudo`, or run `hook install` that way. The `ui` page asks for permission by itself (UAC, the macOS password prompt or pkexec) and never runs as admin itself.

## What it changes

In the profile (only what it adds, recorded in `chrome/firefox-mods/installed.json`):

| Path | What |
|---|---|
| `chrome/firefox-mods/<id>/` | CSS mods (the folder, without README and screenshot) |
| `chrome/userChrome.css`, `chrome/userContent.css` | a block between `/* >>> firefox-mods… */` and `/* <<< firefox-mods */` at the top, with one `@import` per file |
| `chrome/JS/<file>` | uc.js mods |
| `chrome/<folder>/` | kits (`lumen`, `vivaldifox`, `pipplus`, `halo`) |
| `chrome/fmk/` | the [shared loader](../../loader/README.md), while a uc.js mod or kit is on |
| `user.js` | a marked block turning on `toolkit.legacyUserProfileCustomizations.stylesheets` while a CSS mod is on |
| `compatibility.ini` | `InvalidateCaches=1`, so Firefox drops its startup cache at the next start |

Removing everything gives the profile back byte for byte (`smoke_test.py --roundtrip` checks this).

In Firefox's program folder (only for uc.js mods and kits): the loader's hook, exactly as [`loader/install.ps1`](../../loader/install.ps1) writes it. `config.js` and `defaults/pref/config-prefs.js`; merged into another autoconfig's `config.js` between `fmk-loader` markers, with a `.fmk-backup`. `remove` takes it out again, unless another profile still has the loader.

Snap and Flatpak Firefox can't take the hook: there, only CSS mods are offered.

## How mods are found

There's no manifest. `catalog.py` reads each folder under `mods/css/`, `mods/js/` and `mods/kits/`:

| From | It takes |
|---|---|
| `# Title` | the name |
| the first paragraph under the title | the description |
| `\| **Type** \|` row | for CSS: `userContent.css` in it means the userContent sheet, else userChrome |
| `\| **Requires** \|` / `\| **Needs** \|` row | links to `../<id>/README.md` (or `../../<kind>/<id>/README.md`) are required mods; a link after "optional", or followed by "(optional)", is optional |
| `\| **Optional** \|` row | optional mods |
| `\| **Conflicts** \|` row | mods that can't be on together (both ways) |
| `\| **Tested on** \|` row | shown on the card |
| the first image in the README, else `screenshot.*` | the card picture |

The one-line installers download GitHub's archive of the repo, which leaves out pictures, kit docs and tests ([.gitattributes](../../.gitattributes)). So the card picture is taken from the README's image link without checking the disk, and `/file/` redirects a picture that isn't there to its copy on raw.githubusercontent.com, at the commit the installer recorded in `.firefox-mods-commit` (else `main`). Anything a mod installs must stay in the archive: don't add its files to `.gitattributes`. The installers ask GitHub for the ref's commit first and skip the download when it matches that file.

What gets installed:

| Kind | Files |
|---|---|
| CSS | every `.css` directly in the folder. With a `themes/` folder, its files are a choice (pick one) and the top-level files are always added. Without one, a README saying "Pick **one**" makes the top-level files the choice. The default is the first style the README names in backticks |
| uc.js | every `*.uc.js`, `*.uc.mjs` and `*.sys.mjs` directly in the folder |
| kit | every folder in `profile/chrome/` (or `chrome/`); a `userChrome.css` / `userContent.css` there holds `@import` lines added to that sheet |

Run `python tools/installer/lint_mods.py` after changing a README.

## The `ui` page

`python firefox_mods.py ui` serves a page on `127.0.0.1` at a random port. The address carries a random token that every API call must send, and requests with another `Host` are refused, so other websites can't drive it. The server stops a few seconds after the page is closed.

It keeps its state in a per-user folder (`%LOCALAPPDATA%\firefox-mods`, `~/Library/Application Support/firefox-mods` or `~/.local/share/firefox-mods`; `FIREFOX_MODS_HOME` overrides it): `config.json` holds the Firefox and profile folders you added and your picks per profile.

## Tests

```sh
python tools/installer/lint_mods.py
python tools/installer/smoke_test.py                       # the page's server, isolated
python tools/installer/smoke_test.py --firefox <test copy> --roundtrip compact-tabs,minimal-url,lumen,devtools-skins
node tools/installer/test-page.mjs [--firefox=<test copy>] [--shots=<folder>]
```

All of them run isolated (`FIREFOX_MODS_ISOLATED=1`: only folders added explicitly, never this computer's own installs or profiles) with throwaway profiles. The round trip writes the loader's hook into the Firefox folder it's given and removes it again: give it a test copy such as `mods/kits/vivaldifox/.test/fx-stable`, never your everyday Firefox. CI (`.github/workflows/test-installer.yml`) runs the lint and the smoke test with a round trip on Windows, macOS and Linux, and the browser test on Linux.
