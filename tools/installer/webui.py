"""Local web page for picking and installing mods. Standard library only.

    python firefox_mods.py ui

Listens on 127.0.0.1 at a random port. The page gets a random token in the URL fragment and
sends it with every API call, and requests with another Host are refused, so other websites
can't drive it. The server stops when the page has been closed for a while, or on Quit.
"""

import contextlib
import hashlib
import io
import json
import mimetypes
import os
import secrets
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse

import firefox_mods as fm
import locate
from catalog import CATEGORIES, IMAGE_EXT, REPO, Catalog

UI_DIR = Path(__file__).resolve().parent / "ui"
REPO_URL = "https://github.com/faisalbhuiyan3038/firefox-mods-knowledge"
RAW_URL = "https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge"
IDLE_LIMIT = 180        # seconds without a ping before the server stops
CLOSE_GRACE = 8         # seconds after the page closes (a reload pings again before this)


def platform_name():
    return "windows" if locate.IS_WIN else "mac" if locate.IS_MAC else "linux"


def key_of(path):
    return hashlib.sha1(locate.norm(path).encode("utf-8")).hexdigest()[:12]


def source_commit():
    """The GitHub commit this copy was downloaded from (written by install.ps1/install.sh), else main."""
    try:
        commit = (REPO / ".firefox-mods-commit").read_text(encoding="ascii").strip()
    except (OSError, ValueError):
        commit = ""
    return commit if len(commit) == 40 and all(c in "0123456789abcdef" for c in commit) else "main"


# ---------------------------------------------------------------- saved settings

class Store:
    def __init__(self):
        self.dir = locate.data_dir()
        self.path = self.dir / "config.json"
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.data = {}
        for k in ("installs", "profiles"):
            self.data.setdefault(k, [])
        self.data.setdefault("selections", {})

    def save(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        fm.write_text(self.path, json.dumps(self.data, indent=2) + "\n")

    def selection(self, profile):
        return self.data["selections"].get(key_of(profile))

    def set_selection(self, profile, **values):
        sel = self.data["selections"].setdefault(key_of(profile), {"profile": str(profile)})
        sel.update(values)
        self.save()

    def add(self, kind, path):
        if locate.norm(path) not in {locate.norm(p) for p in self.data[kind]}:
            self.data[kind].append(str(path))
            self.save()

    def forget(self, kind, path):
        """Take a folder off the list. Nothing in the folder itself changes."""
        self.data[kind] = [p for p in self.data[kind] if locate.norm(p) != locate.norm(path)]
        self.save()


# ---------------------------------------------------------------- the app

class App:
    def __init__(self):
        self.store = Store()
        self.token = secrets.token_urlsafe(24)
        self.lock = threading.Lock()
        self.last_ping = time.time()
        self.closed_at = None
        self.pinged = False
        self.stop = threading.Event()

    def catalog(self):
        return Catalog(REPO)

    def mods_json(self):
        catalog = self.catalog()
        return {"mods": catalog.to_json(), "categories": list(CATEGORIES), "problems": catalog.problems()}

    def installs(self):
        return locate.find_installs(self.store.data["installs"])

    def profiles(self):
        return locate.find_profiles([p for p in self.store.data["profiles"] if Path(p).is_dir()])

    def state(self):
        installs, profiles = self.installs(), self.profiles()
        # Only a folder that isn't found any other way is really gone when forgotten.
        added = bool(self.store.data["installs"])
        found = {locate.norm(i.location) for i in locate.find_installs()} if added else set()
        return {
            "platform": platform_name(),
            # profile: preselected; ownProfile: the one Firefox's profiles.ini names for this install, if any.
            "installs": [dict(i.to_json(), key=key_of(i.location), profile=locate.suggested_profile(i, profiles),
                              ownProfile=locate.install_default_profile(i),
                              removable=added and locate.norm(i.location) not in found) for i in installs],
            "profiles": [dict(p, key=key_of(p["path"]), removable=bool(p.get("added")), inUse=locate.profile_in_use(p["path"])) for p in profiles],
            "repoUrl": REPO_URL,
            "ref": os.environ.get("FIREFOX_MODS_REF", ""),
            "dataDir": str(self.store.dir),
        }

    def _install(self, location):
        if not location:
            return None
        inst = locate.resolve_install(location)
        if inst is None:
            raise fm.ModsError(f"Firefox isn't at {location} any more.")
        return inst

    def profile_state(self, location, profile_path):
        inst = self._install(location)
        profile = fm.Profile(profile_path)
        catalog = self.catalog()
        st = fm.status(catalog, profile, inst)
        sel = self.store.selection(profile_path) or {}
        st.update({
            "profile": str(profile.path),
            "chrome": str(profile.chrome),
            "selection": {"mods": sel.get("mods") if "mods" in sel else None, "variants": sel.get("variants", {}),
                          "settings": fm.kept_settings(catalog, sel.get("settings"))},
            # The profile was last set up with another Firefox (e.g. Nightly): its loader hook lives there.
            "otherFirefox": st["firefox"] and inst is not None and locate.norm(st["firefox"]) != locate.norm(inst.location),
        })
        return st

    def forget(self, kind, path):
        self.store.forget(kind, path)

    def add_install(self, path):
        inst = locate.resolve_install(path)
        if inst is None:
            raise fm.ModsError("No Firefox found there. Pick the folder that holds firefox.exe or zen.exe (or Firefox.app, "
                               "or the folder with the firefox program on Linux).")
        self.store.add("installs", inst.location)
        return str(inst.location)

    def add_profile(self, path):
        p = Path(str(path).strip().strip('"')).expanduser().resolve()
        if not locate.is_profile(p):
            raise fm.ModsError("That isn't a Firefox profile folder. Open about:support in that Firefox and "
                               "copy the path shown under Profile Folder.")
        self.store.add("profiles", p)
        return str(p)

    # ---- apply / remove
    def apply(self, location, profile_path, mods, variants, settings=None, drop=()):
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            catalog = self.catalog()
            inst = self._install(location)
            profile = fm.Profile(profile_path)
            settings = fm.check_settings(catalog, settings or {})

            def remember():
                self.store.set_selection(profile_path, mods=list(mods), variants=variants, settings=settings,
                                         firefox=str(inst.location) if inst else None)
            try:
                res = fm.apply(catalog, profile, inst, mods, variants, settings, drop)
                remember()
            except fm.NeedsAdmin:
                remember()      # the profile has the mods already, also when permission is refused now
                run_elevated(["hook", "install", "--firefox", str(inst.location)])
                res = {"mods": catalog.resolve(mods), "loader": True}
        return {"log": out.getvalue(), "mods": res["mods"], "running": profile.in_use()}

    def remove(self, location, profile_path):
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            inst = self._install(location)
            profile = fm.Profile(profile_path)
            try:
                fm.remove(self.catalog(), profile, inst, profiles_using=fm.profiles_with_loader(self.profiles()))
                self.store.set_selection(profile_path, mods=[], variants={})
            except fm.NeedsAdmin:
                self.store.set_selection(profile_path, mods=[], variants={})
                run_elevated(["hook", "remove", "--firefox", str(inst.location)])
        return {"log": out.getvalue(), "running": profile.in_use()}


# ---------------------------------------------------------------- admin rights

def run_elevated(args):
    """Run firefox_mods.py with admin rights (UAC, the macOS password prompt or pkexec) and print
    its output. Only the loader's hook in Firefox's program folder ever needs this."""
    script = str(Path(fm.__file__).resolve())
    fd, log = tempfile.mkstemp(prefix="firefox-mods-", suffix=".log")
    os.close(fd)
    cmd = [sys.executable, script, "--log", log] + args   # --log first: the subcommands don't know it
    print("Firefox's program folder needs admin rights for the loader: asking for permission...")
    try:
        if locate.IS_WIN:
            def psq(s):
                return "'" + s.replace("'", "''") + "'"
            ps = (f"$p = Start-Process -FilePath {psq(cmd[0])} -ArgumentList {psq(subprocess.list2cmdline(cmd[1:]))} "
                  "-Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode")
            r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], capture_output=True, text=True)
        elif locate.IS_MAC:
            shell = " ".join(shlex.quote(c) for c in cmd).replace("\\", "\\\\").replace('"', '\\"')
            r = subprocess.run(["osascript", "-e", f'do shell script "{shell}" with administrator privileges'],
                               capture_output=True, text=True)
        elif shutil.which("pkexec") and (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            r = subprocess.run(["pkexec"] + cmd, capture_output=True, text=True)
        else:
            raise fm.ModsError("Firefox's program folder needs admin rights. Run this in a terminal, then reload this page:\n"
                               f"  sudo {' '.join(shlex.quote(c) for c in [sys.executable, script] + args)}")
        try:
            print(Path(log).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            pass
        if r.returncode != 0:
            detail = (r.stderr or "").strip().splitlines()[-1:] or [""]
            raise fm.ModsError("Admin permission was refused, so the loader isn't in Firefox's program folder yet. "
                               "CSS mods are installed; uc.js mods and kits start working after you press Apply again and allow it. " + detail[0])
    finally:
        with contextlib.suppress(OSError):
            os.unlink(log)


# ---------------------------------------------------------------- HTTP

class Handler(BaseHTTPRequestHandler):
    app = None  # set by serve()
    server_version = "FirefoxMods/1"

    def log_message(self, *args):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8", headers=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def _token_ok(self, query):
        token = self.headers.get("X-Token") or (query.get("t") or [""])[0]
        return secrets.compare_digest(token, self.app.token)

    def _json_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1_000_000:
            raise ValueError("request too large")
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def do_GET(self):
        if not self._host_ok():
            return self._send(403, {"error": "bad host"})
        url = urlparse(self.path)
        path, query = unquote(url.path), parse_qs(url.query)
        if path in ("/", "/index.html"):
            return self._static("index.html")
        if path in ("/app.js", "/rules.js", "/markdown.js", "/style.css", "/schibsted-grotesk.woff2"):
            return self._static(path[1:])
        if path.startswith("/file/"):
            return self._repo_file(path[len("/file/"):])
        if not path.startswith("/api/"):
            return self._send(404, {"error": "not found"})
        if not self._token_ok(query):
            return self._send(403, {"error": "bad token"})
        q = lambda k: (query.get(k) or [""])[0]  # noqa: E731
        try:
            if path == "/api/state":
                return self._send(200, self.app.state())
            if path == "/api/mods":
                return self._send(200, self.app.mods_json())
            if path == "/api/profile":
                return self._send(200, self.app.profile_state(q("firefox"), q("profile")))
            if path == "/api/readme":
                file = self._safe_repo_path(q("path"))
                if not file or file.name != "README.md":
                    return self._send(404, {"error": "not found"})
                return self._send(200, {"markdown": file.read_text(encoding="utf-8"), "path": q("path")})
        except (fm.ModsError, ValueError, OSError) as e:
            return self._send(400, {"error": str(e)})
        return self._send(404, {"error": "not found"})

    do_HEAD = do_GET

    def do_POST(self):
        if not self._host_ok():
            return self._send(403, {"error": "bad host"})
        url = urlparse(self.path)
        path, query = url.path, parse_qs(url.query)
        if not self._token_ok(query):
            return self._send(403, {"error": "bad token"})
        app = self.app
        try:
            body = self._json_body() if path != "/api/bye" else {}
            if path == "/api/ping":
                app.last_ping, app.closed_at, app.pinged = time.time(), None, True
                return self._send(200, {"ok": True})
            if path == "/api/bye":
                app.closed_at = time.time()
                return self._send(200, {"ok": True})
            if path == "/api/quit":
                self._send(200, {"ok": True})
                app.stop.set()
                return None
            if path == "/api/installs":
                return self._send(200, {"location": app.add_install(body.get("path", ""))})
            if path == "/api/profiles":
                return self._send(200, {"path": app.add_profile(body.get("path", ""))})
            if path == "/api/forget" and body.get("kind") in ("installs", "profiles"):
                app.forget(body["kind"], body.get("path", ""))
                return self._send(200, {"ok": True})
            if path == "/api/apply":
                mods = [str(m) for m in body.get("mods", [])]
                variants = {str(k): str(v) for k, v in (body.get("variants") or {}).items()}
                return self._send(200, app.apply(body.get("firefox"), body.get("profile", ""), mods, variants,
                                                 body.get("settings") or {}, [str(m) for m in body.get("drop") or []]))
            if path == "/api/remove":
                return self._send(200, app.remove(body.get("firefox"), body.get("profile", "")))
        except fm.ModsError as e:
            return self._send(400, {"error": str(e)})
        except PermissionError as e:
            return self._send(400, {"error": f"Permission denied: {e.filename or e}. Is Firefox's folder or the profile read-only?"})
        except (ValueError, OSError) as e:
            return self._send(400, {"error": str(e)})
        return self._send(404, {"error": "not found"})

    def _static(self, name):
        file = UI_DIR / name
        if not file.is_file():
            return self._send(404, "not found", "text/plain")
        # Windows takes types from the registry, which may not know fonts.
        ctype = "font/woff2" if name.endswith(".woff2") else mimetypes.guess_type(name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or name.endswith(".js"):
            ctype = ("text/javascript" if name.endswith(".js") else ctype) + "; charset=utf-8"
        csp = ("default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; "
               "script-src 'self'; connect-src 'self'; frame-ancestors 'none'")
        return self._send(200, file.read_bytes(), ctype, {"Content-Security-Policy": csp})

    @staticmethod
    def _safe_repo_path(rel):
        if not rel:
            return None
        file = (REPO / rel).resolve()
        allowed = (REPO / "mods").resolve()
        if not str(file).startswith(str(allowed) + os.sep) or not file.is_file():
            return None
        return file

    def _repo_file(self, rel):
        if Path(rel).suffix.lower() not in IMAGE_EXT:
            return self._send(404, "not found", "text/plain")
        file = self._safe_repo_path(rel)
        if not file:
            # The one-line installers' download leaves pictures out (.gitattributes): send the
            # browser to GitHub's copy, of the same commit when the installer recorded it.
            target = (REPO / rel).resolve()
            if not str(target).startswith(str((REPO / "mods").resolve()) + os.sep):
                return self._send(404, "not found", "text/plain")
            url = f"{RAW_URL}/{source_commit()}/{quote(target.relative_to(REPO).as_posix())}"
            return self._send(302, "", "text/plain", {"Location": url})
        ctype = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        return self._send(200, file.read_bytes(), ctype, {"Cache-Control": "max-age=3600"})


# ---------------------------------------------------------------- entry

def _watchdog(app, server):
    started = time.time()
    while not app.stop.wait(2):
        now = time.time()
        if app.closed_at and now - app.closed_at > CLOSE_GRACE:
            break
        if app.pinged and now - app.last_ping > IDLE_LIMIT:
            break
        if not app.pinged and now - started > 15 * 60:
            break
    server.shutdown()


def serve(open_browser=True, port=0):
    app = App()
    Handler.app = app
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    url = f"http://127.0.0.1:{server.server_address[1]}/#t={app.token}"
    if open_browser:
        print("\nFirefox Mods is opening in your web browser.")
        print(f"If it didn't open, copy this address into your browser:\n  {url}\n")
    else:
        print(f"\nOpen this address in your web browser:\n  {url}\n")
    print("Leave this window open while you use the page. It closes by itself when you close the page.")
    sys.stdout.flush()
    threading.Thread(target=_watchdog, args=(app, server), daemon=True).start()
    if open_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    print("Closed. Run the same command again any time to change your mods.")
    return 0
