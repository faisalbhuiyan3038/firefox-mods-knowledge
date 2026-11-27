# Contributing

Thanks for helping! A one-line tip and a whole new kit are equally welcome.

## Adding a mod

1. Copy [`_template/`](_template/) to the right place:
   - `mods/css/<mod-name>/` for CSS only
   - `mods/js/<mod-name>/` for uc.js scripts
   - `mods/kits/<kit-name>/` for multi-file setups with their own installer
   - `forks/<browser>/` if it only works in one Firefox fork
2. Fill in its `README.md`. Every field matters, **Tested on** most of all.
3. Add a screenshot or GIF (`screenshot.png`, under 1 MB) for anything visual.
4. Add a row to the catalog in the root [README](README.md).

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

## Testing

Test in a fresh profile (`about:profiles` → Create a New Profile) so other mods don't interfere. Kits come with their own test suites, see their READMEs. To let an AI agent drive a real Firefox, see [tools/incognifox](tools/incognifox/README.md).
