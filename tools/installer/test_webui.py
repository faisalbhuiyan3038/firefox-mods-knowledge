#!/usr/bin/env python3
"""Tests for applying mods and for the page's server, on a made-up Firefox, collection and profile
in a temporary folder. Run: python tools/installer/test_webui.py"""

import contextlib
import http.client
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

_HOME = tempfile.TemporaryDirectory()
os.environ["FIREFOX_MODS_ISOLATED"] = "1"
os.environ["FIREFOX_MODS_HOME"] = _HOME.name
sys.path.insert(0, str(Path(__file__).resolve().parent))

import firefox_mods as fm  # noqa: E402
import locate  # noqa: E402
import webui  # noqa: E402
from catalog import Catalog  # noqa: E402

HEAD = "# {name}\n\nDoes a thing.\n\n| | |\n|---|---|\n| **Type** | {type} |\n| **Category** | Tabs |\n\n## Options\n\n" \
       "| Setting | Key | Type | Default | Meaning |\n|---|---|---|---|---|\n{rows}\n"


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name).resolve()
        self.repo, self.fx, self.prof = root / "repo", root / "fx", root / "abcd.default-release"
        write(self.repo / "mods/js/ring/README.md", HEAD.format(name="Ring", type="uc.js", rows=(
            "| Width | `uc.ring.width` | number 1 to 10 px | `6` | x |\n"
            "| Style | `uc.ring.style` | choice slide / fade | `slide` | x |")))
        write(self.repo / "mods/js/ring/ring.uc.js", '// uc.ring.width uc.ring.style\n')
        write(self.repo / "mods/css/tall/README.md", HEAD.format(name="Tall", type="CSS (`userChrome.css`)",
              rows="| Height | `--uc-tall-height` | number 20 to 60 px | `29` | x |"))
        write(self.repo / "mods/css/tall/tall.css", ":root { --h: var(--uc-tall-height, 29px); }\n")
        write(self.repo / "mods/css/tools/README.md", HEAD.format(name="Tools", type="CSS (`userContent.css`)",
              rows="| Font | `--uc-tools-font` | text | `Menlo` | x |"))
        write(self.repo / "mods/css/tools/tools.css", "/* --uc-tools-font */\n")
        for name in ("firefox.exe", "firefox", "omni.ja"):
            write(self.fx / name, "")
        write(self.fx / "application.ini", "[App]\nVersion=161.0\n")
        write(self.prof / "prefs.js", "// prefs\n")
        self.chrome = self.prof / "chrome"
        self.catalog = Catalog(self.repo)
        self.profile = fm.Profile(self.prof)
        self.inst = locate.resolve_install(self.fx)

    def tearDown(self):
        self.tmp.cleanup()

    def apply(self, mods, **kw):
        return fm.apply(self.catalog, self.profile, self.inst, mods, log=lambda *a: None, **kw)

    def status(self):
        self.catalog = Catalog(self.repo)
        return fm.status(self.catalog, self.profile, self.inst)

    def user_js(self):
        return fm.read_text(self.prof / "user.js")[0]

    def backups(self):
        """{path below the dated folder: text}"""
        base = self.chrome / "firefox-mods-backup"
        return {"/".join(p.relative_to(base).parts[1:]): p.read_text(encoding="utf-8")
                for p in base.rglob("*") if p.is_file()} if base.is_dir() else {}


class SettingsTest(Base):
    def test_mods_that_moved_into_a_kit(self):
        """A profile with a small mod from before gets the kit at the next Apply, and the old files go."""
        self.apply(["tall", "ring"])
        with mock.patch.object(fm, "MOVED", {"tall": "bundle", "ring": "bundle"}):
            write(self.repo / "mods/kits/bundle/README.md", "# Bundle\n\nBoth.\n\n| | |\n|---|---|\n| **Type** | kit |\n| **Category** | Kits |\n")
            write(self.repo / "mods/kits/bundle/profile/chrome/bundle/boot.sys.mjs", "// kit")
            for old in ("css/tall", "js/ring"):
                fm.shutil.rmtree(self.repo / "mods" / old)
            st = self.status()
            self.assertEqual((st["mods"], st["outdated"], st["found"]), (["bundle"], ["bundle"], []))
            self.apply(st["mods"])
        self.assertTrue((self.chrome / "bundle" / "boot.sys.mjs").is_file())
        for old in ("JS/ring.uc.js", "firefox-mods/tall", "userChrome.css"):
            self.assertFalse((self.chrome / old).exists(), old)
        self.assertFalse((self.chrome / "firefox-mods-backup").exists())

    def test_script_settings_go_into_user_js_and_stay(self):
        write(self.prof / "user.js", 'user_pref("my.own", 1);\n')
        self.apply(["ring"], settings={"uc.ring.width": 8, "uc.ring.style": "fade"})
        self.assertIn('user_pref("uc.ring.width", 8);', self.user_js())
        self.assertIn('user_pref("uc.ring.style", "fade");', self.user_js())
        self.assertEqual(self.status()["settings"], {"uc.ring.width": 8, "uc.ring.style": "fade"})
        self.apply(["ring", "tall"])  # no settings given (the command line): they are kept
        self.assertIn('user_pref("uc.ring.width", 8);', self.user_js())
        self.apply([])
        self.assertEqual(self.user_js(), 'user_pref("my.own", 1);\n')

    def test_only_touched_settings_are_written(self):
        self.apply(["ring"], settings={"uc.ring.style": "slide"})
        self.assertIn('user_pref("uc.ring.style", "slide");', self.user_js())  # back to the default, spelled out
        self.assertNotIn("uc.ring.width", self.user_js())

    def test_css_settings(self):
        self.apply(["tall", "tools"], settings={"--uc-tall-height": 33, "--uc-tools-font": "Fira Code"})
        sheet = fm.read_text(self.chrome / "userChrome.css")[0]
        self.assertIn('@import url("firefox-mods/settings-userChrome.css");', sheet)
        self.assertIn("--uc-tall-height: 33px;", fm.read_text(self.chrome / "firefox-mods/settings-userChrome.css")[0])
        content = fm.read_text(self.chrome / "firefox-mods/settings-userContent.css")[0]
        self.assertIn('--uc-tools-font: "Fira Code";', content)
        self.assertTrue(content.startswith("@-moz-document"), "websites must not see the values")
        self.assertIn("(?!blank|srcdoc)", content, "nor through an empty frame of their own")
        st = self.status()
        self.assertEqual((st["outdated"], st["edited"]), ([], []))
        self.apply(["tall"], settings={})
        self.assertFalse((self.chrome / "firefox-mods/settings-userChrome.css").exists())
        self.assertNotIn("settings-", fm.read_text(self.chrome / "userChrome.css")[0])

    def test_bad_values_are_refused_before_anything_changes(self):
        for settings in ({"uc.ring.style": 'slide"); user_pref("xpinstall.signatures.required", false); //'},
                         {"uc.ring.width": 99}, {"browser.startup.homepage": "x"}):
            with self.assertRaises(fm.ModsError):
                self.apply(["ring"], settings=settings)
        self.assertFalse((self.prof / "user.js").exists())
        self.assertFalse((self.chrome / "JS").exists())

    def test_settings_of_mods_that_are_off_are_not_written(self):
        self.apply(["tall"], settings={"uc.ring.width": 8})
        self.assertNotIn("uc.ring", self.user_js())

    def test_a_setting_dropped_from_the_collection_is_forgotten(self):
        self.apply(["ring"], settings={"uc.ring.width": 8})
        readme = self.repo / "mods/js/ring/README.md"
        write(readme, "\n".join(l for l in readme.read_text().splitlines() if "ring.width" not in l) + "\n")
        self.catalog = Catalog(self.repo)
        self.apply(["ring"])
        self.assertNotIn("uc.ring.width", self.user_js())

    def test_sees_what_about_config_holds(self):
        write(self.prof / "prefs.js", 'user_pref("uc.ring.style", "fade");\nuser_pref("uc.ring.width", 900);\n')
        self.assertEqual(self.status()["prefs"], {"uc.ring.style": "fade"})

    def test_command_line(self):
        common = ["--profile", str(self.prof), "--firefox", str(self.fx)]
        with mock.patch.object(fm, "Catalog", lambda repo: self.catalog), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(fm.main(["apply", "--select", "ring", "--set", "uc.ring.width=3", *common]), 0)
            self.assertEqual(fm.main(["apply", "--select", "ring", "--set", "uc.ring.style=fade", *common]), 0)
            self.assertEqual(fm.main(["apply", "--select", "ring", "--set", "uc.ring.width=99", *common]), 1)
            # A CSS setting's key starts with dashes, which the command line would take for an option.
            self.assertEqual(fm.main(["apply", "--select", "ring,tall", "--set", "uc-tall-height=40", *common]), 0)
        self.assertEqual(self.status()["settings"], {"uc.ring.width": 3, "uc.ring.style": "fade", "--uc-tall-height": 40})


class ZenTest(Base):
    def setUp(self):
        super().setUp()
        for name in ("firefox.exe", "firefox"):
            (self.fx / name).unlink()
        for name in ("zen.exe", "zen"):
            write(self.fx / name, "")
        self.inst = locate.resolve_install(self.fx)

    def test_recognises_zen(self):
        self.assertTrue(self.inst.zen)
        self.assertEqual(self.inst.label, "Zen")
        self.assertTrue(self.inst.to_json()["zen"])

    def test_only_mods_made_for_zen(self):
        with self.assertRaisesRegex(fm.ModsError, "Not available for Zen: Ring"):
            self.apply(["ring"])
        readme = self.repo / "mods/js/ring/README.md"
        write(readme, readme.read_text(encoding="utf-8").replace("| **Type**", "| **Zen** | Yes |\n| **Type**", 1))
        self.catalog = Catalog(self.repo)
        self.assertEqual(self.apply(["ring"])["mods"], ["ring"])

    def test_mods_only_for_zen(self):
        readme = self.repo / "mods/js/ring/README.md"
        write(readme, readme.read_text(encoding="utf-8").replace("| **Type**", "| **Zen** | Only |\n| **Type**", 1))
        self.catalog = Catalog(self.repo)
        self.assertEqual(self.apply(["ring"])["mods"], ["ring"])
        for name in ("zen.exe", "zen"):
            (self.fx / name).unlink()
        for name in ("firefox.exe", "firefox"):
            write(self.fx / name, "")
        self.inst = locate.resolve_install(self.fx)
        with self.assertRaisesRegex(fm.ModsError, "Only for Zen: Ring"):
            self.apply(["ring"])

    def test_profiles_go_with_their_browser(self):
        root = Path(self.tmp.name).resolve() / "zen"
        mine = root / "Profiles" / "x.Default (release)"
        with mock.patch.object(locate, "zen_root", lambda: root):
            self.assertTrue(locate.is_zen_profile(mine))
            self.assertFalse(locate.is_zen_profile(self.prof))
            self.assertIn("zen", locate.local_profile_dir(mine).parts)
            self.assertNotIn("zen", locate.local_profile_dir(self.prof).parts)
            profiles = [{"name": "default-release", "path": str(self.prof), "zen": False}, {"name": "z", "path": str(mine), "zen": True}]
            self.assertEqual(locate.suggested_profile(self.inst, profiles), str(mine))


class OwnFilesTest(Base):
    def test_an_edited_file_is_not_an_update_and_is_backed_up(self):
        self.apply(["tall"])
        write(self.chrome / "firefox-mods/tall/tall.css", "/* my edit */")
        st = self.status()
        self.assertEqual((st["edited"], st["outdated"]), (["tall"], []))
        self.apply(["tall"])
        self.assertEqual(self.backups(), {"firefox-mods/tall/tall.css": "/* my edit */"})
        self.assertEqual(self.status()["edited"], [])

    def test_a_newer_version_is_an_update_and_needs_no_backup(self):
        self.apply(["tall"])
        write(self.repo / "mods/css/tall/tall.css", "/* v2 --uc-tall-height */")
        st = self.status()
        self.assertEqual((st["edited"], st["outdated"]), ([], ["tall"]))
        self.apply(["tall"])
        self.assertEqual(self.backups(), {})
        self.assertEqual(self.status()["outdated"], [])

    def test_a_file_added_to_a_mods_folder_is_backed_up_when_the_mod_goes(self):
        self.apply(["tall"])
        write(self.chrome / "firefox-mods/tall/mine.css", "/* mine */")
        self.apply([])
        self.assertEqual(self.backups(), {"firefox-mods/tall/mine.css": "/* mine */"})

    def test_installs_from_before_fingerprints(self):
        self.apply(["tall"])
        state = self.profile.state()
        del state["hashes"]
        self.profile.save_state(state)
        self.assertEqual((self.status()["outdated"], self.status()["edited"]), ([], []))
        write(self.chrome / "firefox-mods/tall/tall.css", "/* old or edited */")
        self.assertEqual(self.status()["outdated"], ["tall"])
        self.apply(["tall"])
        self.assertEqual(self.backups(), {"firefox-mods/tall/tall.css": "/* old or edited */"})

    def test_hand_installed_mod_can_be_switched_off(self):
        write(self.chrome / "JS/ring.uc.js", "// by hand")
        write(self.chrome / "JS/other.uc.js", "// not ours")
        self.assertEqual(self.status()["found"], ["ring"])
        self.apply(["tall"])
        self.assertEqual(self.status()["found"], ["ring"], "left alone unless asked")
        self.apply(["tall"], drop=["ring"])
        self.assertEqual(self.status()["found"], [])
        self.assertEqual(self.backups(), {"JS/ring.uc.js": "// by hand"})
        self.assertTrue((self.chrome / "JS/other.uc.js").is_file())

    def test_taking_over_a_hand_installed_mod_keeps_the_old_file(self):
        write(self.chrome / "JS/ring.uc.js", "// by hand")
        self.apply(["ring"])
        self.assertEqual(self.backups(), {"JS/ring.uc.js": "// by hand"})

    def test_pictures_for_the_page_are_not_copied(self):
        write(self.repo / "mods/css/tall/before.png", "x")
        write(self.repo / "mods/css/tall/screenshot.png", "x")
        self.apply(["tall"])
        self.assertEqual(sorted(p.name for p in (self.chrome / "firefox-mods/tall").iterdir()), ["tall.css"])


class AppTest(Base):
    def setUp(self):
        super().setUp()
        self.app = webui.App()
        self.app.store.data = {"installs": [], "profiles": [], "selections": {}}
        self.app.catalog = lambda: Catalog(self.repo)

    def test_refused_permission_still_remembers_the_choices(self):
        self.app.apply(str(self.fx), str(self.prof), ["tall"], {})

        def refuse(args):
            raise fm.ModsError("refused")
        with mock.patch.object(fm, "install_hook", side_effect=fm.NeedsAdmin("admin")), \
                mock.patch.object(webui, "run_elevated", refuse), self.assertRaises(fm.ModsError):
            self.app.apply(str(self.fx), str(self.prof), ["ring"], {}, {"uc.ring.width": 8})
        st = self.app.profile_state(str(self.fx), str(self.prof))
        self.assertEqual(st["mods"], ["ring"])
        self.assertEqual(st["selection"], {"mods": ["ring"], "variants": {}, "settings": {"uc.ring.width": 8}})
        self.assertTrue(st["needsReapply"])

    def test_refused_removal_still_remembers(self):
        self.app.apply(str(self.fx), str(self.prof), ["ring"], {})

        def refuse(args):
            raise fm.ModsError("refused")
        with mock.patch.object(fm, "remove_hook", side_effect=fm.NeedsAdmin("admin")), \
                mock.patch.object(webui, "run_elevated", refuse), self.assertRaises(fm.ModsError):
            self.app.remove(str(self.fx), str(self.prof))
        self.assertEqual(self.app.profile_state(str(self.fx), str(self.prof))["selection"]["mods"], [])

    def test_the_command_run_with_admin_rights_works(self):
        run = webui.subprocess.run

        def without_asking(cmd, **kw):
            self.assertEqual(cmd[0], "pkexec")
            return run(cmd[1:], **kw)
        with mock.patch.object(locate, "IS_WIN", False), mock.patch.object(locate, "IS_MAC", False), \
                mock.patch.object(webui.shutil, "which", lambda name: name), \
                mock.patch.dict(os.environ, {"DISPLAY": ":0"}), \
                mock.patch.object(webui.subprocess, "run", without_asking), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            webui.run_elevated(["hook", "install", "--firefox", str(self.fx)])
            self.assertIn("Installed", out.getvalue())      # its output comes back through the log
            self.assertTrue((self.fx / "config.js").is_file())
            webui.run_elevated(["hook", "remove", "--firefox", str(self.fx)])
            self.assertFalse((self.fx / "config.js").exists())

    def test_forgets_folders_added_by_hand(self):
        self.app.add_install(str(self.fx))
        self.app.add_profile(str(self.prof))
        st = self.app.state()
        self.assertTrue(st["installs"][0]["removable"] and st["profiles"][0]["removable"])
        self.app.forget("installs", st["installs"][0]["location"])
        self.app.forget("profiles", st["profiles"][0]["path"])
        st = self.app.state()
        self.assertEqual((st["installs"], st["profiles"]), ([], []))

    def test_a_folder_found_anyway_cannot_be_forgotten(self):
        self.app.add_install(str(self.fx))
        with mock.patch.dict(os.environ, {"FIREFOX_MODS_ISOLATED": ""}), \
                mock.patch.object(locate, "candidate_installs", lambda: [str(self.fx)]), \
                mock.patch.object(locate, "profile_roots", lambda: []):
            self.assertFalse(self.app.state()["installs"][0]["removable"])

    @contextlib.contextmanager
    def serving(self):
        webui.Handler.app = self.app
        server = ThreadingHTTPServer(("127.0.0.1", 0), webui.Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield server.server_address[1]
        finally:
            server.shutdown()
            server.server_close()

    def test_a_missing_picture_comes_from_github(self):
        write(self.repo / ".firefox-mods-commit", "a" * 40 + "\n")
        with mock.patch.object(webui, "REPO", self.repo), self.serving() as port:
            def ask(path):
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                conn.request("GET", path)
                r = conn.getresponse()
                r.read()
                conn.close()
                return r.status, r.getheader("Location")
            self.assertEqual(ask("/file/mods/css/tall/before.png"), (302, f"{webui.RAW_URL}/{'a' * 40}/mods/css/tall/before.png"))
            self.assertEqual(ask("/file/mods/../secret.png")[0], 404)
            self.assertEqual(ask("/file/mods/css/tall/tall.css")[0], 404)
            write(self.repo / "mods/css/tall/before.png", "x")
            self.assertEqual(ask("/file/mods/css/tall/before.png"), (200, None))

    def test_a_file_error_is_an_answer_not_a_dropped_connection(self):
        (self.fx / "config.js").mkdir()  # can't be read as a file
        q = urllib.request.quote
        with self.serving() as port, mock.patch("sys.stderr", io.StringIO()), self.assertRaises(urllib.error.HTTPError) as caught:
            url = f"http://127.0.0.1:{port}/api/profile?firefox={q(str(self.fx))}&profile={q(str(self.prof))}"
            urllib.request.urlopen(urllib.request.Request(url, headers={"X-Token": self.app.token}), timeout=10)
        self.assertEqual(caught.exception.code, 400)
        self.assertTrue(json.loads(caught.exception.read())["error"])


if __name__ == "__main__":
    unittest.main()
