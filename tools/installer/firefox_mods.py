#!/usr/bin/env python3
"""Firefox Mods: install this repo's mods into a Firefox profile. Standard library only (Python 3.8+).

    python firefox_mods.py ui                     the local page (what the one-line installer opens)
    python firefox_mods.py list                   the repo's mods
    python firefox_mods.py installs               Firefox installs and profiles found here
    python firefox_mods.py status  --profile P
    python firefox_mods.py apply   --profile P --select compact-tabs,tab-throbbers:tab_throbber_green.css
    python firefox_mods.py remove  --profile P [--keep-loader]
    python firefox_mods.py hook install|remove --firefox F     (the part that may need admin rights)

What it changes (and nothing else):
  <profile>/chrome/firefox-mods/<id>/   CSS mods, imported from a marked block at the top of
                                        userChrome.css / userContent.css
  <profile>/chrome/JS/<file>            uc.js mods
  <profile>/chrome/<kit folder>/        kits
  <profile>/chrome/fmk/                 the shared loader, when a uc.js mod or kit is on
  <profile>/user.js                     a marked block turning on custom stylesheets
  <profile>/chrome/firefox-mods/installed.json   what this tool put there, so it removes only that
  <firefox>/config.js + defaults/pref/  the loader's autoconfig hook (merged with any other autoconfig)
"""

import argparse
import filecmp
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import locate  # noqa: E402
from catalog import REPO, Catalog, parse_selection  # noqa: E402

LOADER = REPO / "loader"
MANAGED = "firefox-mods"                 # <profile>/chrome/firefox-mods/
STATE = "installed.json"
CSS_BEGIN = "/* >>> firefox-mods: added by the Firefox Mods page. Changes inside this block are replaced. */"
CSS_END = "/* <<< firefox-mods */"
PREF_BEGIN = "// >>> firefox-mods: added by the Firefox Mods page. Changes inside this block are replaced."
PREF_END = "// <<< firefox-mods"
STYLESHEETS_PREF = 'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);'
HOOK_BEGIN = "// >>> fmk-loader-begin"
HOOK_END = "// <<< fmk-loader-end"
LEGACY_BLOCKS = [("// >>> vivaldifox-begin", "// <<< vivaldifox-end"), ("// >>> pipplus-begin", "// <<< pipplus-end")]
LEGACY_HALO = re.compile(r"//\s*Halo DevTools [^\r\n]{0,16}standalone autoconfig loader\.[^\r\n]*\r?\n.*?"
                         r'ChromeUtils\.importESModule\("chrome://halo/content/halo\.sys\.mjs"\);.*?Cu\.reportError\(e\);\s*\r?\n\}\r?\n?', re.S)
LEGACY_PREF_FILES = ("vivaldifox-prefs.js", "lumen-prefs.js", "pipplus-prefs.js")
OUR_PREF_FILE = "fmk-prefs.js"
BOOTSTRAP_MARK = "firefox-mods-knowledge autoconfig bootstrap"


class ModsError(Exception):
    pass


class NeedsAdmin(ModsError):
    """Writing the loader's hook into the Firefox folder needs admin rights."""


def say(*args):
    print(*args, flush=True)


# ---------------------------------------------------------------- text files

def read_text(path):
    """(text, had_bom) of a UTF-8 file; ('', False) when it doesn't exist."""
    try:
        data = Path(path).read_bytes()
    except FileNotFoundError:
        return "", False
    bom = data.startswith(b"\xef\xbb\xbf")
    return data[3 if bom else 0:].decode("utf-8", errors="replace"), bom


def write_text(path, text, bom=False):
    """Write UTF-8 (no BOM unless the file had one) through a temporary file."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".fmk-tmp")
    tmp.write_bytes((b"\xef\xbb\xbf" if bom else b"") + text.encode("utf-8"))
    os.replace(tmp, path)


def block_re(begin, end):
    return re.compile(re.escape(begin) + r".*?" + re.escape(end) + r"\r?\n?", re.S)


def set_block(path, begin, end, lines):
    """Put a marked block at the top of a file (after an @charset line), or take it out when there
    are no lines. Adding then removing gives the file back byte for byte; a file left empty is deleted."""
    path = Path(path)
    text, bom = read_text(path)
    rest = block_re(begin, end).sub("", text, count=1)
    if lines:
        block = begin + "\n" + "\n".join(lines) + "\n" + end + "\n"
        m = re.match(r"\s*@charset[^;]*;[^\n]*\n", rest)
        cut = m.end() if m else 0
        new = rest[:cut] + block + rest[cut:]
    else:
        new = rest
    if new == text and path.exists():
        return
    if not new.strip():
        if path.exists():
            path.unlink()
        return
    write_text(path, new, bom)


def remove_path(path):
    path = Path(path)
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    elif path.exists() or path.is_symlink():
        path.unlink()


# ---------------------------------------------------------------- the loader's hook (Firefox folder)

def _pref_dir(install):
    return install.resources / "defaults" / "pref"


def _config_name(pref_dir):
    """(autoconfig file name, another autoconfig set it?)"""
    for f in sorted(pref_dir.glob("*.js")) if pref_dir.is_dir() else []:
        m = re.search(r'pref\(\s*"general\.config\.filename"\s*,\s*"([^"]+)"', read_text(f)[0])
        if m:
            return m.group(1), True
    return "config.js", False


def _strip_ours(text):
    text = block_re(HOOK_BEGIN, HOOK_END).sub("\n", text)
    for b, e in LEGACY_BLOCKS:
        text = block_re(b, e).sub("\n", text)
    return LEGACY_HALO.sub("", text)


def _only_comments(text):
    return not re.sub(r"(?m)^\s*//.*$", "", text).strip()


def hook_state(install):
    """{'installed': bool, 'file': path}: is the loader's hook in place and able to run?"""
    pref_dir = _pref_dir(install)
    name, _ = _config_name(pref_dir)
    cfg = install.resources / name
    text = read_text(cfg)[0]
    sandbox_off = any(re.search(r'pref\(\s*"general\.config\.sandbox_enabled"\s*,\s*false', read_text(f)[0])
                      for f in (pref_dir.glob("*.js") if pref_dir.is_dir() else []))
    return {"installed": HOOK_BEGIN in text and sandbox_off, "file": str(cfg)}


def install_hook(install):
    if install.sandboxed:
        raise ModsError(f"This Firefox is a {install.sandboxed} package, whose program folder can't be changed, "
                        "so uc.js mods and kits can't run in it. CSS mods still work.")
    pref_dir = _pref_dir(install)
    if not locate.is_writable(install.resources) or not locate.is_writable(pref_dir):
        raise NeedsAdmin(f"Writing to {install.resources} needs admin rights.")
    for f in LEGACY_PREF_FILES:
        remove_path(pref_dir / f)
    name, has_autoconfig = _config_name(pref_dir)
    sandbox_off = any(re.search(r'pref\(\s*"general\.config\.sandbox_enabled"\s*,\s*false', read_text(f)[0])
                      for f in pref_dir.glob("*.js"))
    cfg = install.resources / name
    hook = read_text(LOADER / "config.js")[0]
    block = "\n".join(hook.splitlines()[1:])
    if cfg.exists():
        rest = _strip_ours(read_text(cfg)[0])
        if _only_comments(rest):
            write_text(cfg, hook)
            say(f"Updated {cfg}")
        else:
            backup = cfg.with_name(cfg.name + ".fmk-backup")
            if not backup.exists():
                shutil.copy2(cfg, backup)
                say(f"{cfg.name} also holds another autoconfig. Backup: {backup.name}")
            write_text(cfg, rest.rstrip() + "\n" + block.strip() + "\n")
            say(f"Merged the loader into {cfg}")
    else:
        write_text(cfg, hook)
        say(f"Installed {cfg}")
    if not has_autoconfig:
        shutil.copyfile(LOADER / "config-prefs.js", pref_dir / "config-prefs.js")
        say(f"Installed {pref_dir / 'config-prefs.js'}")
    elif not sandbox_off:
        write_text(pref_dir / OUR_PREF_FILE, "// firefox-mods-knowledge loader: privileged code needs the autoconfig sandbox off.\n"
                   'pref("general.config.sandbox_enabled", false);\n')
        say(f"Added {pref_dir / OUR_PREF_FILE} (autoconfig sandbox off)")


def remove_hook(install):
    pref_dir = _pref_dir(install)
    name, _ = _config_name(pref_dir)
    cfg = install.resources / name
    if not cfg.exists() and not (pref_dir / OUR_PREF_FILE).exists():
        return
    if not locate.is_writable(install.resources):
        raise NeedsAdmin(f"Writing to {install.resources} needs admin rights.")
    if cfg.exists():
        rest = _strip_ours(read_text(cfg)[0])
        if _only_comments(rest):
            cfg.unlink()
            ours = pref_dir / "config-prefs.js"
            if ours.exists() and BOOTSTRAP_MARK in read_text(ours)[0]:
                ours.unlink()
            say(f"Removed {cfg} (it held only the loader)")
        else:
            write_text(cfg, rest.rstrip() + "\n")
            say(f"Took the loader out of {cfg}; the other autoconfig in it is untouched")
    remove_path(pref_dir / OUR_PREF_FILE)


# ---------------------------------------------------------------- a profile

class Profile:
    def __init__(self, path):
        self.path = Path(path)
        if not locate.is_profile(self.path):
            raise ModsError(f"{self.path} isn't a Firefox profile folder (no prefs.js).")
        self.chrome = self.path / "chrome"
        self.state_file = self.chrome / MANAGED / STATE

    def state(self):
        try:
            data = json.loads(self.state_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        data.setdefault("mods", {})
        data.setdefault("files", [])
        return data

    def save_state(self, data):
        write_text(self.state_file, json.dumps(data, indent=2) + "\n")

    def in_use(self):
        return locate.profile_in_use(self.path)

    def refresh_caches(self):
        """Make Firefox drop its startup cache at the next start (works while it's running, too)."""
        ini = self.path / "compatibility.ini"
        text, bom = read_text(ini)
        if text and "InvalidateCaches=1" not in text:
            if "InvalidateCaches=" in text:
                text = re.sub(r"InvalidateCaches=\d", "InvalidateCaches=1", text)
            elif "[Compatibility]" in text:
                text = text.replace("[Compatibility]", "[Compatibility]\nInvalidateCaches=1", 1)
            write_text(ini, text, bom)
        if not self.in_use():
            for d in (self.path / "startupCache", locate.local_profile_dir(self.path) / "startupCache"):
                shutil.rmtree(d, ignore_errors=True)

    def found(self, catalog):
        """Mods from this repo already in the profile but not put there by this tool (installed by hand)."""
        managed = set(self.state()["files"])
        by_script = {s.lower(): m.id for m in catalog.mods.values() for s in m.scripts}
        by_dir = {d.lower(): m.id for m in catalog.mods.values() for d in m.kit_dirs}
        out, unknown = [], []
        js = self.chrome / "JS"
        if js.is_dir():
            for p in sorted(js.iterdir()):
                if f"JS/{p.name}" in managed:
                    continue
                mod_id = by_script.get(p.name.lower())
                if mod_id:
                    out.append(mod_id)
                elif p.is_file():
                    unknown.append(f"JS/{p.name}")
        for name, mod_id in by_dir.items():
            if (self.chrome / name).is_dir() and not any(f.lower() == name for f in managed):
                out.append(mod_id)
        return sorted(set(out)), unknown


def plan_files(catalog, ids, variants):
    """[(source, destination relative to chrome/)] for these mods, and the sheet lines."""
    copies, sheets = [], {"userChrome.css": [], "userContent.css": []}
    for mod_id in ids:
        mod = catalog[mod_id]
        if mod.kind == "css":
            copies.append((mod.folder, f"{MANAGED}/{mod.id}"))
            for f in mod.css_files(variants.get(mod.id)):
                sheets[mod.sheet].append(f'@import url("{MANAGED}/{mod.id}/{f}");')
        elif mod.kind == "js":
            copies += [(mod.folder / s, f"JS/{s}") for s in mod.scripts]
        else:
            copies += [(mod.kit_chrome / d, d) for d in mod.kit_dirs]
            for sheet, lines in mod.kit_sheets.items():
                sheets[sheet] += lines
    if any(catalog[i].needs_loader for i in ids):
        copies.append((LOADER / "fmk", "fmk"))
    return copies, sheets


def _skipped(src, folder, name):
    """A CSS mod's README and screenshot aren't needed in the profile."""
    return Path(folder) == src and (name == "README.md" or name.startswith("screenshot."))


def _copy(src, dest):
    remove_path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if src.is_dir():
        shutil.copytree(src, dest, ignore=lambda d, names: [n for n in names if _skipped(src, d, n)])
    else:
        shutil.copy2(src, dest)


def _files_under(root, skip=None):
    out = set()
    for folder, _, names in os.walk(root):
        out.update(Path(folder, n).relative_to(root).as_posix() for n in names if not (skip and skip(folder, n)))
    return out


def _same(src, dest):
    """Does dest hold exactly what _copy(src, dest) would put there? Mods keep their data outside
    chrome/, so any other file there means the mod changed (a file was renamed or dropped)."""
    if src.is_file():
        return dest.is_file() and filecmp.cmp(src, dest, shallow=False)
    if not dest.is_dir():
        return False
    files = _files_under(src, lambda d, n: _skipped(src, d, n))
    return files == _files_under(dest) and all(filecmp.cmp(src / f, dest / f, shallow=False) for f in files)


def outdated(catalog, profile, ids, variants):
    """(mod ids whose files in the profile differ from this copy of the repo, loader differs?)"""
    def differs(copies):
        return any(not _same(src, profile.chrome / dest) for src, dest in copies)
    mods = [i for i in ids if differs(c for c in plan_files(catalog, [i], variants)[0] if c[1] != "fmk")]
    loader = any(catalog[i].needs_loader for i in ids) and differs([(LOADER / "fmk", "fmk")])
    return mods, loader


def apply(catalog, profile, install, selected, variants=None, log=say):
    """Make the profile hold exactly these mods (plus what they require). Returns what was applied.
    Raises NeedsAdmin after the profile part is done when the hook still has to go into the Firefox folder."""
    variants = dict(variants or {})
    unknown = [i for i in selected if i not in catalog]
    if unknown:
        raise ModsError("Not in this collection: " + ", ".join(unknown))
    ids = catalog.resolve(selected)
    clash = catalog.conflicts_in(ids)
    if clash:
        raise ModsError("These can't be on together: " + "; ".join(f"{catalog[a].name} and {catalog[b].name}" for a, b in clash))
    needs_loader = any(catalog[i].needs_loader for i in ids)
    if needs_loader and (install is None or install.sandboxed):
        why = f"a {install.sandboxed} package" if install else "no Firefox install was chosen"
        raise ModsError(f"uc.js mods and kits need the loader in Firefox's program folder, and this is {why}. CSS mods still work.")

    state = profile.state()
    copies, sheets = plan_files(catalog, ids, variants)
    new_files = [dest for _, dest in copies]
    for old in state["files"]:
        if old not in new_files:
            remove_path(profile.chrome / old)
            log(f"Removed {old}")
    for src, dest in copies:
        _copy(src, profile.chrome / dest)
    log(f"Installed {len(ids)} mod(s) into {profile.chrome}" if ids else "No mods selected")
    for sheet, lines in sheets.items():
        set_block(profile.chrome / sheet, CSS_BEGIN, CSS_END, lines)
    uses_css = any(sheets.values())
    set_block(profile.path / "user.js", PREF_BEGIN, PREF_END, [STYLESHEETS_PREF] if uses_css else [])

    state.update({
        "mods": {i: ({"variant": variants.get(i) or catalog[i].default_variant} if catalog[i].variants else {}) for i in ids},
        "files": new_files,
        "firefox": str(install.location) if install else state.get("firefox"),
        "appliedAt": int(time.time()),
    })
    if ids:
        profile.save_state(state)
    else:
        remove_path(profile.chrome / MANAGED)
    profile.refresh_caches()

    if needs_loader and not hook_state(install)["installed"]:
        install_hook(install)            # may raise NeedsAdmin
    return {"mods": ids, "loader": needs_loader}


def remove(catalog, profile, install, keep_loader=False, profiles_using=None, log=say):
    """Take every mod this tool installed out of the profile. The loader's hook goes too, unless
    another profile of this Firefox still has the loader (profiles_using lists them)."""
    apply(catalog, profile, install, [], log=log)
    if keep_loader or install is None or install.sandboxed:
        return {"hookRemoved": False}
    others = [p for p in (profiles_using or []) if locate.norm(p) != locate.norm(profile.path)]
    if others:
        log("The loader stays in Firefox's folder: other profiles still use it (" + ", ".join(Path(p).name for p in others) + ").")
        return {"hookRemoved": False}
    remove_hook(install)                 # may raise NeedsAdmin
    return {"hookRemoved": True}


def profiles_with_loader(profiles):
    return [p["path"] for p in profiles if (Path(p["path"]) / "chrome" / "fmk").is_dir()]


def status(catalog, profile, install):
    state = profile.state()
    found, unknown = profile.found(catalog)
    applied = [i for i in state["mods"] if i in catalog]
    needs_loader = any(catalog[i].needs_loader for i in applied)
    hook = hook_state(install) if install else {"installed": False, "file": None}
    variants = {i: v.get("variant") for i, v in state["mods"].items() if isinstance(v, dict) and v.get("variant")}
    stale, loader_stale = outdated(catalog, profile, applied, variants)
    return {
        "mods": applied,
        "variants": variants,
        # Applied, but this copy of the repo has newer (or other) files: Apply updates them.
        "outdated": stale,
        "loaderOutdated": loader_stale,
        "found": [i for i in found if i not in applied],
        "unknown": unknown,
        "needsLoader": needs_loader,
        "hook": hook,
        # uc.js mods or kits are on, but the hook isn't in this Firefox's folder (a Firefox update or reinstall removed it).
        "needsReapply": needs_loader and not hook["installed"],
        "inUse": profile.in_use(),
        "firefox": state.get("firefox"),
        "appliedAt": state.get("appliedAt"),
    }


# ---------------------------------------------------------------- command line

def pick_install(path, profile_path=None):
    if path:
        inst = locate.resolve_install(path)
        if not inst:
            raise ModsError(f"No Firefox found at {path}.")
        return inst
    installs = locate.find_installs()
    if profile_path:
        for inst in installs:
            own = locate.install_default_profile(inst)
            if own and locate.norm(own) == locate.norm(profile_path):
                return inst
    return installs[0] if installs else None


def main(argv=None):
    ap = argparse.ArgumentParser(description="Install this repo's Firefox mods into a profile.")
    sub = ap.add_subparsers(dest="cmd")
    ui = sub.add_parser("ui", help="open the Firefox Mods page")
    ui.add_argument("--no-browser", action="store_true", help="print the page's address instead of opening it")
    sub.add_parser("list", help="list the repo's mods")
    sub.add_parser("installs", help="Firefox installs and profiles found here")
    for name in ("status", "apply", "remove"):
        p = sub.add_parser(name)
        p.add_argument("--profile", required=True, help="the profile folder")
        p.add_argument("--firefox", help="the Firefox install folder (default: the one that uses this profile)")
        if name == "apply":
            p.add_argument("--select", default="", help="mod ids, comma-separated; id:file picks a style")
        if name == "remove":
            p.add_argument("--keep-loader", action="store_true", help="leave the loader's hook in Firefox's folder")
    hk = sub.add_parser("hook", help="install or remove the loader's hook in a Firefox folder")
    hk.add_argument("action", choices=["install", "remove"])
    hk.add_argument("--firefox", required=True)
    ap.add_argument("--log", help=argparse.SUPPRESS)  # used when re-run with admin rights
    args = ap.parse_args(argv)

    if args.log:
        sys.stdout = sys.stderr = open(args.log, "a", encoding="utf-8")
    try:
        if args.cmd in (None, "ui"):
            import webui
            return webui.serve(open_browser=not getattr(args, "no_browser", False))
        catalog = Catalog(REPO)
        if args.cmd == "list":
            for m in catalog.mods.values():
                extra = f"  styles: {', '.join(m.variants)}" if m.variants else ""
                say(f"{m.kind:4} {m.id:28} {m.name}{extra}")
            return 0
        if args.cmd == "installs":
            profiles = locate.find_profiles()
            for inst in locate.find_installs():
                say(f"{inst.label} {inst.version}: {inst.location}  (its profile: {locate.suggested_profile(inst, profiles)})")
            for p in profiles:
                say(f"  profile {p['name']}: {p['path']}")
            return 0
        if args.cmd == "hook":
            inst = pick_install(args.firefox)
            (install_hook if args.action == "install" else remove_hook)(inst)
            return 0
        profile = Profile(args.profile)
        inst = pick_install(args.firefox, args.profile)
        if args.cmd == "status":
            say(json.dumps(status(catalog, profile, inst), indent=2))
            return 0
        if args.cmd == "apply":
            ids, variants = parse_selection(args.select)
            res = apply(catalog, profile, inst, ids, variants)
            say(f"Done: {', '.join(res['mods']) or 'no mods'}. Restart Firefox to see the change.")
            return 0
        if args.cmd == "remove":
            remove(catalog, profile, inst, args.keep_loader, profiles_with_loader(locate.find_profiles()))
            say("Removed. Restart Firefox.")
            return 0
    except NeedsAdmin as e:
        say(f"{e} Run this again from an Administrator terminal (Windows) or with sudo.")
        return 2
    except ModsError as e:
        say(f"Error: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
