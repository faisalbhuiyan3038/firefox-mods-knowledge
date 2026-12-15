#!/usr/bin/env python3
"""Check that every mod's README follows the pattern the installer reads.

    python tools/installer/lint_mods.py

There is no manifest: the installer learns each mod's name, description, dependencies and files
from its folder and README. This script catches the slips that would make it guess wrong.
Exit code 1 if anything is wrong.

What it checks, for every folder under mods/css, mods/js and mods/kits:
  - a `# Title` line and a description paragraph right under it
  - a **Type** and a **Tested on** row
  - a **Category** row with one of the page's categories
  - a settings table under ## Options that the page can use: keys, types, defaults, and each key
    used by the mod's own files
  - files to install (CSS, uc.js scripts, or a kit's chrome folders)
  - every link in **Requires** / **Needs** / **Optional** / **Conflicts** points to a real mod
    folder, and no dependency loops
  - a mod named in those rows is linked, not just written as text
  - images the README shows exist
  - two mods don't install a file or folder with the same name into the profile
  - the root README's catalog links the mod
"""

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from catalog import IMAGE_RE, LINK_RE, REPO, ROW_RE, Catalog  # noqa: E402

DEP_LABELS = ("requires", "needs", "optional", "conflicts")
KIND_DIR = {"css": "css", "js": "js", "kit": "kits"}


def readme_text(mod):
    return mod.readme.read_text(encoding="utf-8") if mod.readme.is_file() else ""


def unlinked_mentions(mod, catalog):
    out = []
    for line in readme_text(mod).splitlines():
        m = ROW_RE.match(line)
        if not m or m.group(1).strip().lower() not in DEP_LABELS:
            continue
        plain = re.sub(r"`[^`]*`", " ", LINK_RE.sub(" ", m.group(2)))
        for other in catalog.mods.values():
            if other.id == mod.id:
                continue
            for word in {other.id, other.name}:
                if len(word) > 3 and re.search(rf"(?<![\w-]){re.escape(word)}(?![\w-])", plain):
                    out.append(f"{mod.id}: names '{word}' in its {m.group(1)} row without a link to its README")
                    break
    return out


def missing_rows(mod):
    text = readme_text(mod)
    labels = {m.group(1).strip().lower() for m in map(ROW_RE.match, text.splitlines()) if m}
    return [f"{mod.id}: no | **{row.title()}** | row" for row in ("type", "tested on") if row not in labels]


def missing_images(mod):
    out = [f"{mod.id}: the Compare row names {p.name}, which doesn't exist"
           for p in (mod.compare or {}).values() if not p.is_file()]
    for m in IMAGE_RE.finditer(readme_text(mod)):
        src = m.group(2).split("#")[0]
        if src.startswith(("http:", "https:", "data:")):
            continue
        if not (mod.folder / src).is_file():
            out.append(f"{mod.id}: README shows {src}, which doesn't exist")
    return out


def clashes(catalog):
    """Two mods writing the same path into <profile>/chrome/."""
    owners, out = {}, []
    for mod in catalog.mods.values():
        paths = [f"JS/{s}".lower() for s in mod.scripts] + [d.lower() for d in mod.kit_dirs]
        for p in paths:
            if p in owners and owners[p] != mod.id:
                out.append(f"{mod.id}: installs {p}, as {owners[p]} does; rename one so both can be on")
            owners.setdefault(p, mod.id)
    return out


def missing_from_catalog(catalog):
    readme = catalog.repo / "README.md"
    if not readme.is_file():
        return []
    text = readme.read_text(encoding="utf-8")
    return [f"{mod.id}: no row in the root README catalog (link mods/{KIND_DIR[mod.kind]}/{mod.id}/README.md)"
            for mod in catalog.mods.values() if f"mods/{KIND_DIR[mod.kind]}/{mod.id}/README.md" not in text]


def lint(repo=REPO):
    catalog = Catalog(repo)
    problems = list(catalog.problems())
    for mod in catalog.mods.values():
        problems += unlinked_mentions(mod, catalog) + missing_rows(mod) + missing_images(mod)
    problems += clashes(catalog) + missing_from_catalog(catalog)
    return catalog, problems


def main():
    catalog, problems = lint()
    print(f"{len(catalog.mods)} mods found.")
    if not problems:
        print("All READMEs follow the pattern.")
        return 0
    print(f"\n{len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
    print("\nSee CONTRIBUTING.md, 'How the installer reads your README'.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
