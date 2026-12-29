"""Find Firefox and Zen Browser installs and profiles on Windows, macOS and Linux. Standard library only.

An install is the folder Firefox runs from; the loader's autoconfig hook goes into its
"resources" folder (the same folder on Windows and Linux, Contents/Resources on macOS).
A profile is a folder with prefs.js; mods go into its chrome/ folder.
"""

import configparser
import os
import re
import sys
from pathlib import Path

IS_WIN = sys.platform == "win32"
IS_MAC = sys.platform == "darwin"
IS_LINUX = not IS_WIN and not IS_MAC
HOME = Path.home()

# Which profile each channel creates for itself (Firefox's own naming).
CHANNEL_PROFILE = {"release": "default-release", "beta": "default-beta", "nightly": "default-nightly",
                   "aurora": "dev-edition-default", "esr": "default-esr"}
CHANNEL_LABEL = {"release": "Firefox", "beta": "Firefox Beta", "nightly": "Firefox Nightly",
                 "aurora": "Firefox Developer Edition", "esr": "Firefox ESR"}


def data_dir():
    """Where the installer keeps its settings (FIREFOX_MODS_HOME overrides it)."""
    if os.environ.get("FIREFOX_MODS_HOME"):
        return Path(os.environ["FIREFOX_MODS_HOME"])
    if IS_WIN:
        return Path(os.environ.get("LOCALAPPDATA", HOME / "AppData" / "Local")) / "firefox-mods"
    if IS_MAC:
        return HOME / "Library" / "Application Support" / "firefox-mods"
    return Path(os.environ.get("XDG_DATA_HOME", HOME / ".local" / "share")) / "firefox-mods"


def norm(path):
    return os.path.normcase(str(Path(path).expanduser().resolve()))


# ---------------------------------------------------------------- installs

class Install:
    """A Firefox install folder."""

    def __init__(self, location):
        self.location = Path(location)                     # the folder (or Firefox.app)
        self.resources = self.location / "Contents" / "Resources" if self.location.suffix == ".app" else self.location
        programs = self.location / "Contents" / "MacOS" if self.location.suffix == ".app" else self.location
        ext = ".exe" if IS_WIN else ""
        self.zen = (programs / f"zen{ext}").is_file()      # Zen Browser, a Firefox fork
        self.binary = programs / f"{'zen' if self.zen else 'firefox'}{ext}"
        self.version = self._ini_value(self.resources / "application.ini", "App", "Version") or "?"
        self.channel = self._channel()
        self.sandboxed = self._sandboxed()

    def _ini_value(self, path, section, key):
        try:
            cp = configparser.ConfigParser(strict=False, interpolation=None)
            cp.read(path, encoding="utf-8")
            return cp.get(section, key, fallback=None)
        except (configparser.Error, OSError):
            return None

    def _channel(self):
        try:
            text = (self.resources / "defaults" / "pref" / "channel-prefs.js").read_text(encoding="utf-8")
            m = re.search(r'"app\.update\.channel"\s*,\s*"([^"]+)"', text)
            if m:
                return m.group(1)
        except OSError:
            pass
        name = self.location.name.lower()
        for key, word in (("nightly", "nightly"), ("aurora", "developer"), ("esr", "esr"), ("beta", "beta")):
            if word in name:
                return key
        return "release"

    def _sandboxed(self):
        """Snap and Flatpak: the install folder is read-only, so no loader (uc.js, kits)."""
        s = str(self.location)
        if s.startswith("/snap/"):
            return "snap"
        if "/flatpak/" in s:
            return "flatpak"
        return None

    @property
    def label(self):
        return "Zen" if self.zen else CHANNEL_LABEL.get(self.channel, "Firefox")

    def is_valid(self):
        return self.binary.is_file() and (self.resources / "omni.ja").is_file()

    def to_json(self):
        return {"location": str(self.location), "label": self.label, "version": self.version,
                "channel": self.channel, "zen": self.zen, "sandboxed": self.sandboxed, "writable": is_writable(self.resources),
                "jsSupported": self.sandboxed is None}


def resolve_install(path):
    """An Install for a folder, firefox(.exe) or zen(.exe), Firefox.app or something inside it; else None."""
    if not path:
        return None
    p = Path(str(path).strip().strip('"')).expanduser().resolve()
    candidates = [p]
    if p.is_file():
        candidates = [p.parent]
    if IS_MAC:
        for parent in [p] + list(p.parents):
            if parent.suffix == ".app":
                candidates.insert(0, parent)
                break
    for c in candidates:
        inst = Install(c)
        if inst.is_valid():
            return inst
    return None


def _registry_installs():
    out = []
    try:
        import winreg
    except ImportError:
        return out
    for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        for view in (0, winreg.KEY_WOW64_32KEY):
            try:
                root = winreg.OpenKey(hive, r"SOFTWARE\Mozilla", 0, winreg.KEY_READ | view)
            except OSError:
                continue
            with root:
                for i in range(256):
                    try:
                        product = winreg.EnumKey(root, i)
                    except OSError:
                        break
                    if "firefox" not in product.lower():
                        continue
                    try:
                        prod = winreg.OpenKey(root, product, 0, winreg.KEY_READ | view)
                    except OSError:
                        continue
                    with prod:
                        for j in range(64):
                            try:
                                ver = winreg.EnumKey(prod, j)
                            except OSError:
                                break
                            try:
                                with winreg.OpenKey(prod, ver + r"\Main", 0, winreg.KEY_READ | view) as main:
                                    out.append(winreg.QueryValueEx(main, "Install Directory")[0])
                            except OSError:
                                pass
    return out


def candidate_installs():
    if IS_WIN:
        pf = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "LOCALAPPDATA")]
        names = ["Mozilla Firefox", "Firefox Nightly", "Firefox Developer Edition", "Mozilla Firefox ESR", "Firefox Beta",
                 "Zen Browser"]
        return _registry_installs() + [str(Path(b) / n) for b in pf if b for n in names]
    if IS_MAC:
        out = []
        for base in (Path("/Applications"), HOME / "Applications"):
            if base.is_dir():
                out += [str(p) for p in sorted(base.glob("Firefox*.app")) + sorted(base.glob("Zen*.app"))]
        return out
    return ["/usr/lib/firefox", "/usr/lib64/firefox", "/usr/lib/firefox-esr", "/usr/lib64/firefox-esr",
            "/opt/firefox", "/opt/firefox-nightly", "/opt/firefox-developer-edition", str(HOME / "firefox"),
            "/opt/zen", "/opt/zen-browser", "/opt/zen-browser-bin", str(HOME / ".tarball-installations" / "zen"),
            "/snap/firefox/current/usr/lib/firefox",
            "/var/lib/flatpak/app/org.mozilla.firefox/current/active/files/lib/firefox",
            str(HOME / ".local/share/flatpak/app/org.mozilla.firefox/current/active/files/lib/firefox")]


def isolated():
    """FIREFOX_MODS_ISOLATED=1 (tests): see only folders added explicitly, never this computer's own."""
    return os.environ.get("FIREFOX_MODS_ISOLATED") == "1"


def find_installs(extra=()):
    """Installs found on this computer plus the extra folders the user added, without duplicates."""
    seen, out = set(), []
    for path in list(extra) + ([] if isolated() else candidate_installs()):
        inst = resolve_install(path)
        if inst and norm(inst.location) not in seen:
            seen.add(norm(inst.location))
            out.append(inst)
    return out


# ---------------------------------------------------------------- profiles

def zen_root():
    """The folder Zen Browser keeps its profiles.ini in."""
    if IS_WIN:
        return Path(os.environ.get("APPDATA", HOME / "AppData" / "Roaming")) / "zen"
    if IS_MAC:
        return HOME / "Library" / "Application Support" / "zen"
    return HOME / ".zen"


def is_zen_profile(path):
    """True for a profile in Zen's own folder. A profile kept elsewhere can belong to either browser."""
    return norm(zen_root()) in {norm(p) for p in Path(path).parents}


def profile_roots():
    """Folders holding a profiles.ini."""
    if IS_WIN:
        roots = [Path(os.environ.get("APPDATA", HOME / "AppData" / "Roaming")) / "Mozilla" / "Firefox"]
    elif IS_MAC:
        roots = [HOME / "Library" / "Application Support" / "Firefox"]
    else:
        roots = [HOME / ".mozilla" / "firefox", HOME / "snap" / "firefox" / "common" / ".mozilla" / "firefox",
                 HOME / ".var" / "app" / "org.mozilla.firefox" / ".mozilla" / "firefox"]
    return [r for r in roots + [zen_root()] if (r / "profiles.ini").is_file()]


def read_profiles(root):
    """[{name, path, default}] from a profiles.ini. 'default' marks the profiles an install uses."""
    cp = configparser.ConfigParser(strict=False, interpolation=None)
    cp.optionxform = str
    try:
        cp.read(root / "profiles.ini", encoding="utf-8")
    except (configparser.Error, OSError):
        return []
    install_defaults = {cp.get(s, "Default", fallback="") for s in cp.sections() if s.startswith("Install")}
    out = []
    for s in cp.sections():
        if not s.startswith("Profile"):
            continue
        rel, path = cp.get(s, "IsRelative", fallback="1") == "1", cp.get(s, "Path", fallback="")
        if not path:
            continue
        full = (root / path) if rel else Path(path)
        out.append({"name": cp.get(s, "Name", fallback=full.name), "path": str(full),
                    "default": path in install_defaults or cp.get(s, "Default", fallback="0") == "1"})
    return out


def find_profiles(extra=()):
    seen, out = set(), []
    for root in ([] if isolated() else profile_roots()):
        for p in read_profiles(root):
            if Path(p["path"]).is_dir() and norm(p["path"]) not in seen:
                seen.add(norm(p["path"]))
                p["root"] = str(root)
                p["zen"] = root == zen_root()
                out.append(p)
    for path in extra:
        if is_profile(path) and norm(path) not in seen:
            seen.add(norm(path))
            out.append({"name": Path(path).name, "path": str(Path(path)), "default": False, "root": None, "added": True})
    return out


def is_profile(path):
    p = Path(str(path).strip().strip('"')).expanduser()
    return p.is_dir() and ((p / "prefs.js").is_file() or (p / "times.json").is_file())


def install_default_profile(install):
    """The profile Firefox itself opens for this install: profiles.ini [Install<CityHash64 of its folder>]."""
    from cityhash import install_hash
    keys = {"Install" + install_hash(p) for p in {str(install.location), str(install.binary.parent)}}
    for root in ([] if isolated() else profile_roots()):
        cp = configparser.ConfigParser(strict=False, interpolation=None)
        cp.optionxform = str
        try:
            cp.read([root / "profiles.ini", root / "installs.ini"], encoding="utf-8")
        except (configparser.Error, OSError):
            continue
        for key in keys:
            path = cp.get(key, "Default", fallback="")
            if path:
                full = Path(path) if Path(path).is_absolute() else root / path
                if full.is_dir():
                    return str(full)
    return None


def suggested_profile(install, profiles):
    """The profile this install uses by default; failing that, the one Firefox names after the channel."""
    own = install_default_profile(install)
    if own:
        return own
    profiles = [p for p in profiles if p.get("zen", install.zen) == install.zen]
    want = CHANNEL_PROFILE.get(install.channel, "default-release")
    snap = install.sandboxed
    pool = [p for p in profiles if (p.get("root") or "").find("snap" if snap == "snap" else "flatpak") != -1] if snap else \
        [p for p in profiles if "snap" not in (p.get("root") or "") and ".var" not in (p.get("root") or "")]
    pool = pool or profiles
    for p in pool:
        if Path(p["path"]).name.endswith(want) or p["name"] == want:
            return p["path"]
    for p in pool:
        if p.get("default"):
            return p["path"]
    return pool[0]["path"] if pool else None


def local_profile_dir(profile):
    """The profile's cache folder (holds startupCache), which lives outside the profile."""
    leaf, zen = Path(profile).name, is_zen_profile(profile)
    if IS_WIN:
        local = Path(os.environ.get("LOCALAPPDATA", HOME / "AppData" / "Local"))
        return (local / "zen" if zen else local / "Mozilla" / "Firefox") / "Profiles" / leaf
    if IS_MAC:
        return HOME / "Library" / "Caches" / ("zen" if zen else "Firefox") / "Profiles" / leaf
    if zen:
        return HOME / ".cache" / "zen" / leaf
    return HOME / ".cache" / "mozilla" / "firefox" / leaf


def profile_in_use(profile):
    """True when a running Firefox has this profile open."""
    p = Path(profile)
    if IS_WIN:
        lock = p / "parent.lock"
        if not lock.exists():
            return False
        try:
            # Firefox holds parent.lock open without sharing, so opening it fails while it runs.
            with open(lock, "a"):
                pass
            return False
        except OSError:
            return True
    lock = p / "lock"
    try:
        target = os.readlink(lock)          # "<ip>:+<pid>"
    except OSError:
        return (p / ".parentlock").exists() and IS_MAC and _mac_locked(p / ".parentlock")
    m = re.search(r"\+(\d+)$", target)
    if not m:
        return True
    try:
        os.kill(int(m.group(1)), 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def _mac_locked(path):
    try:
        import fcntl
        with open(path, "a") as f:
            fcntl.lockf(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.lockf(f, fcntl.LOCK_UN)
        return False
    except OSError:
        return True


def is_writable(folder):
    folder = Path(folder)
    probe = folder / ".firefox-mods-write-test"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        probe.write_text("x")
        probe.unlink()
        return True
    except OSError:
        return False
