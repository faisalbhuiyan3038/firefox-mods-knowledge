# Agent instructions

Firefox customisation repo: CSS mods, uc.js scripts, multi-file "kits", `user.js` configs and docs. Nothing is built or packaged; files are copied into a Firefox profile (and, for the loader, into the Firefox install folder). Human-facing rules are in [CONTRIBUTING.md](CONTRIBUTING.md) and [README.md](README.md); this file covers what an agent needs to change the repo correctly.

If the checkout also has a machine-specific instruction file (for example an untracked `CLAUDE.md` that says where commands must run), follow its environment rules. They take precedence over the commands' working directory as written here.

## Repository map

| Path | What it is | Key rule |
|---|---|---|
| `mods/css/<mod>/`, `mods/js/<mod>/` | Stand-alone CSS mods and uc.js scripts. None at the moment: small mods are features of `mods/kits/misc-mods` | The installer still reads both folders. CSS: no JS, no loader. Scripts: must run on the shared loader |
| `mods/kits/<kit>/` | Multi-file profile setups: `lumen`, `vivaldifox`, `pip-fix` (PiP Plus), `devtools-skins` (Halo DevTools), `smart-window` (Zen only), `misc-mods` (the small mods) | Own README, installer and test suite each |
| `loader/` | The one shared autoconfig loader: `config.js`, `config-prefs.js`, `fmk/` (installed to `<profile>/chrome/fmk/`), installers, tests | Every kit and uc.js script depends on it |
| `config/` | `user.js` snippets (`desktop/`, `android/`) | |
| `forks/<browser>/` | Fork-specific material (Floorp) | |
| `docs/` | `getting-started/`, `tips/`, `troubleshooting/`, `reference/` | Index every page in `docs/README.md` |
| `tools/incognifox/` | MCP server that drives a real Firefox without automation mode (Node 20+, no dependencies) | Use it to test mods visually; rules in its `AGENTS.md` |
| `tools/installer/` | The installer: stdlib-only Python 3.8+ (`firefox_mods.py`: CLI, apply/remove, the loader's hook), the local page (`webui.py`, `ui/`), `lint_mods.py`, and tests (`test_*.py`, `test_rules.mjs`, `smoke_test.py`, `test-page.mjs`) | Reads mods from their READMEs; see its `README.md` |
| `install.ps1`, `install.sh` | One-line installers: download the repo, find or fetch Python, run `firefox_mods.py ui` | |
| `dev/install.ps1` | Runs `install.ps1` on this checkout, or on a pushed branch with `-Branch`, in its own data folder | Apply on its page still changes the profile picked there |
| `dev/screenshots/` | Takes the mods' `screenshot.png` and the installer pictures in `docs/images/` | Look at every picture before installing it; no personal data (read its `README.md`) |
| `_template/README.md` | Starting point for every new mod | |

## Adding or changing a mod

- **A small mod goes into `mods/kits/misc-mods`** (CONTRIBUTING.md, "Adding a mod"): no restart, one switch, undone through its scope, off by default. Otherwise copy `_template/` into the right folder (table above). One mod per folder, kebab-case name that says what it does.
- Fill in every README row, especially **Tested on** (Firefox version + OS, and in brackets how it was checked: live in the harness, selectors only, by hand). Update **Tested on** whenever you fix or re-verify a mod. Never claim a version you did not run.
- **The README is the installer's metadata** (no manifest): `# Name`, the first paragraph, the **Type** row (which CSS sheet), **Category** (where the page lists it; lint fails without it), **Requires**/**Conflicts** links, a `themes/` folder or "Pick **one**" for style choices, the settings table under `## Options`, and which files sit in the folder all change what the installer does. Files: every `.css` (CSS), every `*.uc.js`/`*.uc.mjs`/`*.sys.mjs` (uc.js) directly in the folder gets installed, and a kit's `profile/chrome/` (or `chrome/`) folders. Keep helpers and tests out of those names. Rules: CONTRIBUTING.md, "How the installer reads your README". After any README change or a new or renamed mod, run `python tools/installer/lint_mods.py`.
- Anything a user may want to change is a **setting** (`uc.<mod>.<name>` pref or `--uc-<mod>-<name>` variable, default built in, declared in the README), never a constant to edit: Apply replaces the files. Rules: CONTRIBUTING.md, "Settings". In a kit it is an `options` entry instead, measured by the kit's suite.
- `.gitattributes` leaves pictures *about* mods out of the installer's download. Never exclude a file that a mod installs.
- READMEs follow `_template/README.md`: `# Name`, one plain description paragraph, the facts table, then Install / Options / Known issues / Changes. Link mods in **Requires** and **Conflicts** rows (`../<id>/README.md`). When you fix a bug, add a dated **Changes** entry saying what was broken and what it does now.
- Add a catalog row to the root `README.md` for a new mod, in the table for its **Category**; link new docs pages from `docs/README.md`.
- Keep mods self-contained: assets and helpers live in the mod folder and are referenced by relative path.
- No binaries (zips, exes, minified bundles not built from source here), no absolute paths from your machine, no tokens. Use placeholders like `<profile>`.
- Credit adapted work: name the author, link the source, check the licence allows sharing. Mods by the repo owner are credited as `[faisalbhuiyan3038](https://github.com/faisalbhuiyan3038)` in Author rows. Do not edit the copyright line in `LICENSE`.
- Add `screenshot.png` (under 1 MB) for visual changes.
- Docs: troubleshooting pages are written as **Symptom → Cause → Fix**; each page states the Firefox version it was checked on.
- `userContent.css` styles every web page too. Scope DevTools or `about:` page CSS with `@-moz-document` (see `docs/troubleshooting/websites-styled-by-usercontent.md`).

## Privileged JS: loader and kits

Read [loader/README.md](loader/README.md) before touching `loader/`, a kit's `boot.sys.mjs`, or any uc.js script.

- uc.js scripts use fx-autoconfig headers (`@include`, `@exclude`, `@onlyonce`, `@loadOrder`, `@backgroundmodule`, …). Unsupported: `@startup`, `@shutdown`, `@stylemode`, `.uc.css`, `@WindowActor`. Only the `UC_API` subset listed in the loader README exists.
- Kits must not ship their own `config.js` or loader logic. A kit is `<profile>/chrome/<kit>/` with a `chrome.manifest` whose package name equals the folder name, plus `boot.sys.mjs`. Use `createKit` from `chrome://fmk/content/kit.sys.mjs` for switchable features. Options are documented in `loader/fmk/kit.sys.mjs`, helpers in `loader/fmk/scope.sys.mjs`.
- In `createKit` features, register every side effect on `scope` (`scope.listen`, `scope.node`, `scope.attr`, `scope.nativePref`, `scope.add`) so turning the feature off undoes it. The VivaldiFox suite asserts that nothing is left behind.
- `loader/config.js`: keep every line inside `try`, and do not use `console` there. Any uncaught error stops Firefox from starting. Save as UTF-8 without BOM; the file must start with `//`.
- Do not use runtime-registered JSWindowActors (Firefox 159+ refuses them). Kits reach page content through frame scripts; VivaldiFox isolates this in `core/content.sys.mjs`.
- VivaldiFox's design rules are in the "Update resilience" section of [its README](mods/kits/vivaldifox/README.md). Follow them when adding features to it or to Lumen: native first, no hard-coded module URLs, own elements instead of patched ones, no rewriting of `<key>` elements.

## Generated files

- `mods/kits/pip-fix/userscript/pipplus-subtitles.user.js` is generated. Edit `profile/chrome/pipplus/content/subtitle-core.js` or `userscript/glue.js`, then run `node tools/build-userscript.mjs` from `mods/kits/pip-fix/`.
- `.test/`, `test/screenshots/` and `node_modules/` are git-ignored outputs. Never commit them.

## Testing

CI (`.github/workflows/test-installer.yml`) covers the installer, the READMEs and the page on Windows, macOS and Linux. The kit and loader suites below run locally only; choose them by what you changed. They need Node 20+ (Halo and the installer use Python).

Real-browser suites run in a **private Firefox copy**, never the user's install or profile. Create it once per channel (about 0.5 GB, git-ignored):

```sh
node mods/kits/vivaldifox/test/fx.mjs setup stable      # or nightly; add --from <folder> if not auto-found
```

| Changed | Run (from repo root unless noted) |
|---|---|
| Any mod README, or a mod added or renamed | `python tools/installer/lint_mods.py` (must say *All READMEs follow the pattern*) |
| `tools/installer/`, `install.ps1`, `install.sh` | `python -m py_compile tools/installer/*.py` (list the files in PowerShell), `python tools/installer/test_catalog.py`, `python tools/installer/test_webui.py`, `node --test tools/installer/test_rules.mjs` (Node 22+), `python tools/installer/smoke_test.py --firefox mods/kits/vivaldifox/.test/fx-stable --roundtrip misc-mods,lumen,devtools-skins`, `node tools/installer/test-page.mjs`; `shellcheck -s sh install.sh` if available. The installer must stay **Python 3.8 compatible and stdlib-only** |
| Misc Mods | `node mods/kits/misc-mods/test/run.mjs stable` (every mod on, measured, off, nothing left behind; the lock at startup) |
| Anything that works in Zen | `node loader/test/zen.mjs` (needs a private copy of Zen; see the top of the file) |
| `loader/` or anything in `mods/js/` | `node loader/test/run.mjs stable` (header rules, load order, failure isolation, UC_API, fx-autoconfig hand-off, the kits' panes in Settings) |
| Lumen pure helpers | `node mods/kits/lumen/test/unit.test.mjs` (no browser) |
| Lumen | `node mods/kits/lumen/test/run.mjs stable` |
| VivaldiFox | from `mods/kits/vivaldifox/`: `node test/fx.mjs start stable`, then `node test/run.mjs [<case>] [--all-on]`, then `node test/fx.mjs stop` |
| PiP Plus | from `mods/kits/pip-fix/`: `node test/serve.mjs` (fixture server on :8811), then `node test/run.mjs stable` |
| Halo DevTools | from `mods/kits/devtools-skins/`: `python -I test/harness.py --geckodriver <path>`. This overwrites the clipboard |
| CSS mods, docs, config | No suite. Check in a fresh profile or with incognifox (below) |

- Each kit README's **Testing** section describes its suite and the last recorded result. Update that line if you re-run it.
- PiP Plus has its own `test/fx.mjs` and looks for the private copy in `mods/kits/pip-fix/.test/fx-stable`, not VivaldiFox's. A directory junction to `mods/kits/vivaldifox/.test/fx-stable` avoids a second 0.5 GB copy. It uses Marionette port 7830; the other suites use 2829 (`FX_PORT` picks another when a program holds it) and share one profile folder, so don't run two suites at once.
- Halo's harness needs a real `geckodriver.exe` (`--geckodriver <path>`) and defaults to the installed Firefox; pass `--firefox` to use the private copy instead.
- **The test Firefox never appears on the user's screen.** `fx.mjs` starts it on a hidden Windows desktop when there is a desktop session, and headless without one (SSH, a service, CI: there Firefox would get no graphics device and die at startup). `FX_MODE=visible` shows it; only do that when the user asks. A test browser left idle for `FX_IDLE_MIN` (15) minutes is closed by a reaper. Rules: [tools/incognifox/AGENTS.md](tools/incognifox/AGENTS.md).
- Headless can't show native menus or move OS focus between windows, so `extensions.stickyPopups`' last step (stock behaviour on focus loss) fails there, and PiP Plus' caption-element detection may fall back to the subtitle file. Note headless runs as such in README results.
- A stand-alone uc.js mod has no suite of its own. To check that it works, drive it in the private copy through Marionette (see how `loader/test/run.mjs` and `mods/kits/lumen/test/run.mjs` use `FX_KIT` and `FX_CHROME` with `vivaldifox/test/fx.mjs`) or with incognifox, and verify the behaviour, not just the absence of errors.

### Testing with incognifox

For visual or interaction checks, and for any site that checks for bots (Cloudflare), use the `incognifox` MCP server ([tools/incognifox/README.md](tools/incognifox/README.md) is written for agents; follow [tools/incognifox/AGENTS.md](tools/incognifox/AGENTS.md)). Key points:

- It runs hidden (or headless) by default and must stay that way unless the user asks to see it.
- Use real input paths that work in every mode: `hold_ms` (auto-repeat), `modifiers`, long-press. `os: true` input and `screen_capture` (native menus, translucency, backdrop blur) need visible mode and the user's OK.
- Never point `INCOGNIFOX_PROFILE` at a personal profile, and never install the loader into the real Firefox install for testing; use a private copy via `INCOGNIFOX_BINARY`.
- If a site's bot challenge blocks it, stop and tell the user. Do not try to bypass it.

## Kit working notes

- `mods/kits/lumen/TASKS.md` and `mods/kits/vivaldifox/TASKS.md` track work (`[x]` done and tested in real Firefox, `[!]` done with a README-recorded limitation, `[ ]` open). Update them when you finish or change a tracked item; record limitations in the kit README's known-limits section.
- Lumen design history is in `mods/kits/lumen/docs/01-…05-*.md`; visual references in `docs/results/`.
- Licences: VivaldiFox, Lumen and Smart Window for Zen are MPL-2.0 (own `LICENSE`); bundled fonts are OFL with licence files beside them; the rest is MIT.

## Safety

- Installers modify the Firefox install folder and a profile. Run them only when the user asks, against the profile they name: `install.ps1` / `install.sh` / `dev/install.ps1`, `firefox_mods.py apply|remove|hook` or Apply on its page, `loader/install.*`, `mods/kits/*/install*`.
- The installer's tests are safe to run: they are isolated (`FIREFOX_MODS_ISOLATED=1`, throwaway profiles). But `smoke_test.py --roundtrip` writes the loader's hook into the Firefox folder it is given: give it the private copy (`mods/kits/vivaldifox/.test/fx-stable`), never the user's Firefox.
- Do not edit or delete anything in a user's real Firefox profile or install unless asked.

## Commits

Commits use Conventional Commits with the kit as scope, e.g. `feat(lumen): …`, `fix(vivaldifox): …`, `fix: …` for repo-wide changes. Commit only when asked.
