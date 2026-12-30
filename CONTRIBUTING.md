# Contributing

Thanks for helping! A one-line tip and a whole new kit are equally welcome.

## Layout

```
mods/
  css/<mod>/        userChrome.css / userContent.css mods. No loader needed.
  js/<mod>/         uc.js scripts. Run on the shared loader (loader/).
  kits/<kit>/       multi-file profile setups with their own installer and tests
loader/             one shared loader for every kit and every uc.js script
config/             user.js snippets for desktop and Android
forks/<browser>/    things specific to Firefox forks (Floorp, …)
docs/               getting started, tips, troubleshooting, reference
tools/              the installer (tools/installer) and Incognifox (test mods with AI agents)
dev/install.ps1     runs the installer on this checkout or on a branch
dev/screenshots/    takes the mods' pictures
_template/          copy this to start a new mod
```

## Adding a mod

1. Copy [`_template/`](_template/) to the right place:
   - a small mod joins [Misc Mods](mods/kits/misc-mods/README.md), so it gets a switch that works without a restart: add it to `mods.sys.mjs`, its files to `mods/<mod-name>/`, a check to `test/cases.js` and a row to the kit's README
   - `mods/css/<mod-name>/` for CSS that must work without the loader
   - `mods/js/<mod-name>/` for a uc.js script that can't be a kit feature
   - `mods/kits/<kit-name>/` for multi-file setups with their own installer
   - `forks/<browser>/` if it only works in one Firefox fork
2. Fill in its `README.md`. Every field matters, **Tested on** most of all.
3. Add a screenshot or GIF (`screenshot.png`, under 1 MB, ideally 1280×720) for anything visual, and show it under the README's facts table. The installer page shows it in the mod's details. If a before and after picture say more, add `before.png` and `after.png` of the same size and a **Compare** row. [dev/screenshots](dev/screenshots/README.md) can take it for you in a throwaway Firefox.
4. Add a row to the root [README](README.md), in the table for your mod's **Category**. Put the original author under **By** if you're bringing in someone else's mod.
5. Run `python tools/installer/lint_mods.py`. It must say *All READMEs follow the pattern*.

### How the installer reads your README

The [installer page](docs/getting-started/install-mods.md) has no list of mods to update: it reads every folder under `mods/css/`, `mods/js/` and `mods/kits/`. Write the README like `_template/` and your mod appears there in the right place, with the right name, description, styles, settings and conflicts:

| Write | The installer uses it as |
|---|---|
| `# Tab Width` as the first heading | the mod's name |
| One plain paragraph right under the title | the description in the list and the details. Keep it to what changes for the user |
| `\| **Type** \| CSS (\`userContent.css\`) \|` | for CSS mods, which sheet imports it (`userChrome.css` unless the row says `userContent.css`) |
| `\| **Category** \| Tabs \|` | where the page lists it: Tabs, Look, Pages and media, Bars and panels, Kits or Tools. Lint fails without it |
| `\| **Requires** \| [other](../other/README.md) \|` | mods switched on along with yours. Link them; a name without a link is ignored. Across kinds: `../../kits/<id>/README.md` |
| `\| **Conflicts** \| [halo](../../kits/devtools-skins/README.md): … \|` | mods that can't be on with yours |
| `\| **Zen** \| Yes \|` | also offered to people who use Zen Browser. `Only` offers it to them and not to Firefox users. Without the row, the mod isn't offered for Zen |
| `\| **Tested on** \| Firefox 161.0, Windows 11 (…) \|` | shown in the details |
| `![...](screenshot.png)` | the picture (the first image in the README, else `screenshot.*`) |
| `\| **Compare** \| [before](before.png), [after](after.png) \|` | a slider between the two, instead of the picture |
| a settings table under `## Options` (below) | fields in the mod's details |

### Settings

Don't ask people to edit your file: their change is gone with the next update. Add a table with exactly these columns under `## Options`, and the page turns each row into a field:

```md
| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Ring width | `uc.my-mod.ring-width` | number 1 to 20 px | `6` | Thickness of the ring |
| Style | `uc.my-mod.style` | choice slide / fade | `slide` | How it moves |
```

- **uc.js mods** use a pref, `uc.<mod folder>.<name>`, and read it with the default built in: `Services.prefs.getIntPref("uc.my-mod.ring-width", 6)` for a number, `getStringPref` for the rest.
- **CSS mods** use a variable, `--uc-<mod folder>-<name>`, also with the default: `height: var(--uc-my-mod-height, 29px)`. The page adds the unit from the Type column.
- **Types:** `number A to B` (whole numbers, with an optional unit), `choice a / b / c`, and `text` (letters, digits, spaces, `-` and `_`).
- Write the key out in full in the mod's file, because lint looks for it there.
- **Kits** bring their own settings page.

What gets copied into the profile:

- **CSS:** every `.css` directly in the folder, imported from the profile's `userChrome.css` or `userContent.css`; images and subfolders come along. Several files that are alternatives: say "Pick **one**" in the README, or put them in a `themes/` folder (then the top-level files are always added). The first file the README names in backticks is the default. Keep by-hand helper snippets in the README, not as extra `.css` files.
- **uc.js:** every `*.uc.js`, `*.uc.mjs` and `*.sys.mjs` directly in the folder goes to `chrome/JS/`, so file names must be unique across mods.
- **Kits:** every folder in `profile/chrome/` (or `chrome/`) goes to `<profile>/chrome/`; a `userChrome.css` / `userContent.css` beside them holds `@import` lines for that sheet.

Details: [tools/installer/README.md](tools/installer/README.md#how-mods-are-found).

### Rules

- **One mod per folder.** The folder name is kebab-case and says what the mod does.
- **Self-contained.** Images and helper files live inside the mod's folder and are referenced with relative paths.
- **Credit and license.** If you adapted someone else's work, name them, link the source, and make sure its license allows sharing.
- **No binaries.** No zips, exes or minified bundles you didn't build from source in the repo. Downloads go in GitHub Releases.
- **No personal data.** No absolute paths from your machine, tokens or passwords. Use placeholders like `<profile>`.
- **uc.js mods** must run on the [shared loader](loader/README.md) (fx-autoconfig's script format; check with `node loader/test/run.mjs`). **Kits** must follow the loader's [kit convention](loader/README.md#writing-a-kit-for-this-loader) instead of shipping their own `config.js` or installer logic; use `createKit` for switchable features.

## Adding knowledge

| You have… | Put it in |
|---|---|
| A trick | `docs/tips/<what-you-get>.md` |
| A problem you solved | `docs/troubleshooting/<symptom>.md`, written as Symptom → Cause → Fix |
| Notes on internals (selectors, variables, prefs) | `docs/reference/` |
| A setup walkthrough | `docs/getting-started/` |

Keep it short, link to it from [docs/README.md](docs/README.md), and say which Firefox version you checked it on.

## Fixing a broken mod

Open an issue with the **Bug** template, or send a PR that fixes it and updates **Tested on**.

## Testing the installer before it's on main

On Windows, from the repo root:

```powershell
.\dev\install.ps1                  # this checkout, uncommitted changes included
.\dev\install.ps1 -Branch feat/x   # a branch pushed to GitHub, with its own install.ps1
```

It runs the real installer with its files and your picks in `%LOCALAPPDATA%\firefox-mods-dev`, so your normal Firefox Mods folder and shortcut stay as they are. **Apply still changes the profile you pick on the page**, and for uc.js mods and kits also that Firefox's program folder. Use a throwaway profile, and a separate copy of Firefox for uc.js mods and kits.

On macOS and Linux, from the repo root:

```sh
FIREFOX_MODS_SOURCE="$PWD" FIREFOX_MODS_HOME="$HOME/.firefox-mods-dev" FIREFOX_MODS_NO_SHORTCUT=1 sh install.sh
```

For a branch, check it out first.

## Testing

- **Use a fresh profile** (`about:profiles` → Create a New Profile) so other mods don't interfere.
- **Put your mod in and take it out** with the [installer](tools/installer/README.md): `python tools/installer/firefox_mods.py apply --profile <path> --select <your-mod>`, check, then `remove`.
- **Kits** come with their own test suites; see their READMEs.
- **AI agents** can drive a real Firefox through [tools/incognifox](tools/incognifox/README.md).
