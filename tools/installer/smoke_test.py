#!/usr/bin/env python3
"""Smoke test for the installer: the page's server and API, and an apply/remove round trip.

    python tools/installer/smoke_test.py [--firefox PATH] [--expect-install] [--roundtrip compact-tabs,lumen]

Used by CI on Windows, macOS and Linux. Never touches a real profile: it runs isolated
(FIREFOX_MODS_ISOLATED=1) with a throwaway data folder and a throwaway profile. With --roundtrip
it writes the loader's hook into the Firefox folder given (or found) and takes it out again, so
point it at a test copy, or run it on a throwaway machine. Exit code 0 when everything passed.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
failures = []


def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what, flush=True)
    if not ok:
        failures.append(what)


def request(url, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Token"] = token
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except ValueError:
            return e.code, {}


def page_type(url):
    """The Content-Type of a page file, or '' when it isn't served."""
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return r.headers.get("Content-Type", "") if r.read() else ""
    except urllib.error.HTTPError:
        return ""


def make_profile():
    """A throwaway profile with some of 'your own' content that must survive untouched."""
    prof = Path(tempfile.mkdtemp(prefix="firefox-mods-smoke-profile-"))
    (prof / "chrome").mkdir()
    (prof / "prefs.js").write_bytes(b"// prefs\n")
    (prof / "user.js").write_bytes(b'user_pref("my.own.pref", 1);\n')
    (prof / "chrome" / "userChrome.css").write_bytes(b"/* mine */\n#nav-bar { color: red; }\n")
    (prof / "compatibility.ini").write_bytes(b"[Compatibility]\nLastVersion=1.0\n")
    return prof


def snapshot(folder):
    out = {}
    for p in sorted(Path(folder).rglob("*")):
        if p.is_file() and p.name != "compatibility.ini":
            out[p.relative_to(folder).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def roundtrip(selection, firefox):
    import firefox_mods as fm
    import locate
    from catalog import Catalog, parse_selection

    inst = locate.resolve_install(firefox) if firefox else (locate.find_installs() or [None])[0]
    check(inst is not None, f"a Firefox to test with ({firefox or 'found automatically'})")
    if inst is None:
        return
    print(f"     round trip on {inst.label} {inst.version} at {inst.location}")
    prof = make_profile()
    before = snapshot(prof)
    base = [sys.executable, str(HERE / "firefox_mods.py")]

    def run(args):
        # Isolated like the page below: this computer's own profiles must not decide what happens to the test copy.
        return subprocess.run(args, capture_output=True, text=True, env=dict(os.environ, FIREFOX_MODS_ISOLATED="1"))

    common = ["--profile", str(prof), "--firefox", str(inst.location)]

    r = run(base + ["apply", "--select", selection] + common)
    print(r.stdout + r.stderr)
    check(r.returncode == 0, "apply exits 0")
    if r.returncode != 0:
        return
    catalog = Catalog()
    ids = catalog.resolve(parse_selection(selection)[0])
    chrome = prof / "chrome"
    for mod_id in ids:
        mod = catalog[mod_id]
        if mod.kind == "css":
            sheet = (chrome / mod.sheet).read_text(encoding="utf-8")
            check(f'firefox-mods/{mod.id}/' in sheet, f"{mod.sheet} imports {mod.id}")
        for s in mod.scripts:
            check((chrome / "JS" / s).is_file(), f"chrome/JS/{s}")
        for d in mod.kit_dirs:
            check((chrome / d).is_dir(), f"chrome/{d}/")
    uc = (chrome / "userChrome.css").read_text(encoding="utf-8")
    check(uc.rstrip().endswith("#nav-bar { color: red; }") and uc.startswith(fm.CSS_BEGIN) or not any(
        catalog[i].kind == "css" and catalog[i].sheet == "userChrome.css" for i in ids), "the block sits above your own rules")
    needs_loader = any(catalog[i].needs_loader for i in ids)
    if needs_loader:
        check((chrome / "fmk" / "boot.sys.mjs").is_file(), "the loader is in chrome/fmk")
        check(fm.hook_state(inst)["installed"], "the loader's hook is in Firefox's folder")
    check("InvalidateCaches=1" in (prof / "compatibility.ini").read_text(encoding="utf-8"), "startup cache is invalidated")

    r = run(base + ["status"] + common)
    st = json.loads(r.stdout) if r.returncode == 0 else {}
    check(sorted(st.get("mods", [])) == sorted(ids), "status lists what was applied")
    check(not st.get("needsReapply"), "status: nothing to re-apply")
    check(st.get("outdated") == [] and not st.get("loaderOutdated"), "status: nothing to update right after apply")

    # An older version of a mod in the profile (here: one different and one extra file, both on record
    # as installed by us) shows as outdated, and applying the same selection again brings it up to date.
    def older(path, data):
        path.write_bytes(data)
        state_file = chrome / "firefox-mods" / "installed.json"
        state = json.loads(state_file.read_text(encoding="utf-8"))
        state["hashes"][path.relative_to(chrome).as_posix()] = hashlib.sha256(data).hexdigest()
        state_file.write_text(json.dumps(state), encoding="utf-8")

    target = ids[0]
    installed = sorted(p for _, d in fm.plan_files(catalog, [target], {})[0] if d != "fmk"
                       for p in ([chrome / d] if (chrome / d).is_file() else (chrome / d).rglob("*")) if p.is_file())
    older(installed[0], installed[0].read_bytes() + b"\n/* old */\n")
    extra = installed[0].with_name("dropped-in-a-newer-version.css")
    older(extra, b"/* old */")
    st = json.loads(run(base + ["status"] + common).stdout or "{}")
    check(st.get("outdated") == [target], f"status: a changed {target} is outdated ({st.get('outdated')})")
    if needs_loader:
        older(chrome / "fmk" / "boot.sys.mjs", b"// old")
        st = json.loads(run(base + ["status"] + common).stdout or "{}")
        check(st.get("loaderOutdated"), "status: a changed loader is outdated")
    r = run(base + ["apply", "--select", selection] + common)
    st = json.loads(run(base + ["status"] + common).stdout or "{}")
    check(r.returncode == 0 and st.get("outdated") == [] and not st.get("loaderOutdated") and not extra.exists(),
          "applying the same mods again updates them")
    backup = chrome / "firefox-mods-backup"
    check(not backup.exists(), "an update leaves no backup behind")

    # A file you edited is no update, and applying keeps your version.
    edit = installed[0].read_bytes() + b"\n/* my edit */\n"
    installed[0].write_bytes(edit)
    st = json.loads(run(base + ["status"] + common).stdout or "{}")
    check(st.get("edited") == [target] and st.get("outdated") == [], f"status: an edited {target} is edited, not outdated")
    run(base + ["apply", "--select", selection] + common)
    kept = [p for p in backup.rglob("*") if p.is_file()]
    check(len(kept) == 1 and kept[0].read_bytes() == edit and installed[0].read_bytes() != edit, "applying moves your version to the backup")
    shutil.rmtree(backup, ignore_errors=True)

    r = run(base + ["remove"] + common)
    print(r.stdout + r.stderr)
    check(r.returncode == 0, "remove exits 0")
    after = snapshot(prof)
    check(after == before, "the profile is byte-for-byte as before" +
          ("" if after == before else f" (differs: {sorted(set(after.items()) ^ set(before.items()))})"))
    if needs_loader:
        check(not fm.hook_state(inst)["installed"], "the loader's hook is out of Firefox's folder again")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--firefox", help="Firefox folder for the round trip and the page")
    ap.add_argument("--expect-install", action="store_true", help="fail unless the page finds a usable Firefox")
    ap.add_argument("--roundtrip", metavar="MODS", help="apply these mods to a throwaway profile, check, remove")
    args = ap.parse_args()
    if args.roundtrip:
        roundtrip(args.roundtrip, args.firefox)

    env = dict(os.environ, FIREFOX_MODS_ISOLATED="1", PYTHONUNBUFFERED="1")
    env.setdefault("FIREFOX_MODS_HOME", tempfile.mkdtemp(prefix="firefox-mods-smoke-"))
    proc = subprocess.Popen([sys.executable, str(HERE / "firefox_mods.py"), "ui", "--no-browser"],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    url = token = None
    try:
        deadline = time.time() + 30
        while time.time() < deadline and url is None:
            line = proc.stdout.readline()
            if not line:
                break
            m = re.search(r"(http://127\.0\.0\.1:\d+)/#t=(\S+)", line)
            if m:
                url, token = m.group(1), m.group(2)
        if url is None:
            check(False, "the server printed its address")
            return 1
        check(request(url + "/api/state")[0] == 403, "API refuses a request without the token")
        status, mods = request(url + "/api/mods", token)
        check(status == 200 and len(mods.get("mods", [])) > 10, f"lists mods ({len(mods.get('mods', []))})")
        check(not mods.get("problems"), "no README problems: " + "; ".join(mods.get("problems", [])))
        check(all(m.get("category") in mods.get("categories", []) for m in mods.get("mods", [])), "every mod has a category")
        for name, kind in (("", "text/html"), ("app.js", "text/javascript"), ("rules.js", "text/javascript"),
                           ("markdown.js", "text/javascript"), ("style.css", "text/css"),
                           ("schibsted-grotesk.woff2", "font/woff2")):
            check(page_type(f"{url}/{name}").startswith(kind), f"serves /{name}")
        status, state = request(url + "/api/state", token)
        check(status == 200 and state.get("installs") == [] and state.get("profiles") == [], "isolated: sees no real Firefox or profile")

        prof = make_profile()
        status, res = request(url + "/api/profiles", token, {"path": str(prof)})
        check(status == 200, f"adds a profile folder: {res}")
        if args.firefox or args.expect_install:
            import locate
            fx = args.firefox or str((locate.find_installs() or [None])[0] and locate.find_installs()[0].location)
            status, res = request(url + "/api/installs", token, {"path": fx})
            check(status == 200, f"adds a Firefox folder: {res}")
            status, state = request(url + "/api/state", token)
            for inst in state.get("installs", []):
                print(f"     found {inst['label']} {inst['version']} at {inst['location']}")
            check(any(i.get("version") not in (None, "?") for i in state.get("installs", [])), "reads the Firefox version")
            if state.get("installs"):
                loc = state["installs"][0]["location"]
                q = urllib.request.quote
                status, pst = request(f"{url}/api/profile?firefox={q(loc)}&profile={q(str(prof))}", token)
                check(status == 200 and pst.get("mods") == [], "profile status for a fresh profile")
                status, res = request(url + "/api/apply", token, {"firefox": loc, "profile": str(prof), "mods": ["compact-tabs"], "variants": {}})
                check(status == 200 and res.get("mods") == ["compact-tabs"], f"applies a CSS mod through the page: {res.get('error', '')}")
                status, res = request(url + "/api/remove", token, {"firefox": loc, "profile": str(prof)})
                check(status == 200, f"removes it through the page: {res.get('error', '')}")
    finally:
        try:
            if url:
                request(url + "/api/quit", token, {})
        except OSError:
            pass
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            proc.kill()
    check(proc.returncode is not None, "server stops on Quit")
    print("\nAll passed." if not failures else f"\n{len(failures)} failed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
